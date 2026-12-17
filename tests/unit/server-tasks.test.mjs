// Aufgaben schicken (nur an Mitglieder gemeinsamer Gruppen) und Eltern-Ansicht (nur Gruppen-Admins).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

let proc; let base; let dir;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const post = (path, body, token, method = 'POST') => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body || {}) });
const get = (path, token) => fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
const json = async (p) => (await p).json();
const login = async (name) => (await json(post('/api/login', { name, password: 'geheim123' }))).token;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'schach-tasks-'));
  const { scryptSync } = await import('node:crypto');
  const pw = (salt) => scryptSync('geheim123', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  writeFileSync(join(dir, 'accounts.json'), JSON.stringify({
    users: [
      { id: 'aaaaaaaaaaaaaaaa', name: 'Papa', key: 'papa', created: 1, salt: 's1', hash: pw('s1'), groups: ['111111111111'] },
      { id: 'bbbbbbbbbbbbbbbb', name: 'Lena', key: 'lena', created: 2, salt: 's2', hash: pw('s2'), groups: ['111111111111'] },
      { id: 'cccccccccccccccc', name: 'Fremd', key: 'fremd', created: 3, salt: 's3', hash: pw('s3'), groups: ['222222222222'] },
    ],
    groups: [{ id: '111111111111', name: 'Familie', invite: 'fam1234567', created: 1, admins: ['aaaaaaaaaaaaaaaa'] },
      { id: '222222222222', name: 'Andere', invite: 'and1234567', created: 1, admins: ['cccccccccccccccc'] }],
    tokens: [],
  }));
  mkdirSync(join(dir, 'users'));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: '', ADMIN_NAMES: 'nobody' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

const FEN = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
test('Aufgabe schicken, lösen, Ergebnis sehen; fremde Gruppen ausgeschlossen', async () => {
  const papa = await login('Papa'); const lena = await login('Lena'); const fremd = await login('Fremd');
  assert.equal((await post('/api/tasks', { to: ['cccccccccccccccc'], fen: FEN }, papa)).status, 403, 'nur gemeinsame Gruppe');
  assert.equal((await post('/api/tasks', { to: ['bbbbbbbbbbbbbbbb'], fen: 'kaputt' }, papa)).status, 400);
  const t = await json(post('/api/tasks', { to: ['bbbbbbbbbbbbbbbb'], fen: FEN, title: 'Matt in 1', note: 'Schau auf die Grundreihe' }, papa));
  assert.equal(t.title, 'Matt in 1');
  const lr = await json(get('/api/tasks', lena));
  assert.equal(lr.received.length, 1); assert.equal(lr.received[0].from.name, 'Papa'); assert.equal(lr.received[0].result, null);
  assert.equal((await get('/api/tasks', fremd).then((r) => r.json())).received.length, 0);
  assert.equal((await post(`/api/tasks/${t.id}/result`, { solved: false, tries: 1, move: 'a1a7' }, papa)).status, 403, 'nur Empfänger melden');
  await post(`/api/tasks/${t.id}/result`, { solved: true, tries: 2, move: 'a1a8' }, lena);
  const sent = (await json(get('/api/tasks', papa))).sent[0];
  assert.equal(sent.to[0].name, 'Lena'); assert.equal(sent.to[0].result.solved, true); assert.equal(sent.to[0].result.tries, 2);
  assert.equal((await post(`/api/tasks/${t.id}`, {}, lena, 'DELETE')).status, 403);
  assert.equal((await post(`/api/tasks/${t.id}`, {}, papa, 'DELETE')).status, 200);
  assert.equal((await json(get('/api/tasks', lena))).received.length, 0);
});

test('Eltern-Ansicht: Gruppen-Admin sieht Fortschritt, Mitglieder nicht; abschaltbar', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const summary = { puzzleRating: 1234, puzzlesSolved: 50, streak: 3, lessonsDone: 7, shareProgress: true, recent: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], week7: { puzzle: 12, game: 2 }, mistakesDue: 4, weak: ['hanging'], accuracy: 81 };
  const sync = await json(get('/api/sync', lena));
  assert.equal((await post('/api/sync', { baseRev: sync.rev, data: { v: 1, kv: {}, games: [], summary } }, lena, 'PUT')).status, 200);
  assert.equal((await get('/api/groups/111111111111/progress', lena)).status, 403, 'nur Gruppen-Admins');
  const rows = await json(get('/api/groups/111111111111/progress', papa));
  const l = rows.find((r) => r.displayName === 'Lena');
  assert.equal(l.summary.puzzleRating, 1234); assert.deepEqual(l.summary.weak, ['hanging']); assert.equal(l.summary.recent.length, 14); assert.equal(l.summary.accuracy, 81);
  // Mitglied schaltet die Details ab: nur noch die Grundwerte
  const s2 = await json(get('/api/sync', lena));
  await post('/api/sync', { baseRev: s2.rev, data: { v: 1, kv: {}, games: [], summary: { puzzleRating: 1234, shareProgress: false } } }, lena, 'PUT');
  const l2 = (await json(get('/api/groups/111111111111/progress', papa))).find((r) => r.displayName === 'Lena');
  assert.equal(l2.summary.shareProgress, false); assert.equal(l2.summary.weak, undefined); assert.equal(l2.summary.recent, undefined);
});
