// Tagespuzzle (Rangliste der Gruppe, erster Versuch zählt) und Puzzle-Duell (gleiche Puzzles, nur Gruppenmitglieder).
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
  dir = mkdtempSync(join(tmpdir(), 'schach-comp-'));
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
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: '', ADMIN_NAMES: 'nobody', BACKUP_KEEP: '0' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });


const today = () => new Date().toISOString().slice(0, 10);
test('Tagespuzzle: Ergebnisse der Gruppe, erster Versuch zählt, fremde Gruppen unsichtbar, alte Tage gesperrt', async () => {
  const papa = await login('Papa'); const lena = await login('Lena'); const fremd = await login('Fremd');
  const day = today();
  assert.equal((await post('/api/daily', { day, id: 123, ok: true, ms: 41000 }, papa)).status, 200);
  await post('/api/daily', { day, id: 123, ok: true, ms: 18000 }, lena);
  await post('/api/daily', { day, id: 123, ok: false, ms: 9000 }, lena); // zweiter Versuch zählt nicht
  await post('/api/daily', { day, id: 123, ok: true, ms: 5000 }, fremd);
  const r = (await json(get(`/api/daily?day=${day}`, papa))).results;
  assert.deepEqual(r.map((x) => [x.name, x.ok, x.ms]), [['Lena', true, 18000], ['Papa', true, 41000]], 'schnellste zuerst, ohne fremde Gruppe');
  assert.equal(r.find((x) => x.name === 'Papa').me, true);
  assert.equal((await post('/api/daily', { day: '2020-01-01', id: 1, ok: true, ms: 1 }, papa)).status, 400, 'alte Tage nicht nachtragen');
  assert.equal((await get('/api/daily?day=kaputt', papa)).status, 400);
});

test('Puzzle-Duell: Puzzles vom Server, gleiche für alle, Ergebnis einmal, nur in der eigenen Gruppe', async () => {
  const papa = await login('Papa'); const lena = await login('Lena'); const fremd = await login('Fremd');
  assert.equal((await post('/api/duels', { group: '222222222222' }, papa)).status, 404, 'nicht in fremder Gruppe');
  const d = await json(post('/api/duels', { group: '111111111111', seconds: 120 }, papa));
  assert.equal(d.seconds, 120);
  assert.equal(d.puzzles.length, 40);
  assert.ok(d.puzzles[0].rating < d.puzzles[39].rating, 'steigend schwerer');
  assert.ok(d.puzzles.every((p) => p.fen && p.moves.length >= 2));
  const seen = await json(get(`/api/duels/${d.id}`, lena));
  assert.deepEqual(seen.puzzles.map((p) => p.id), d.puzzles.map((p) => p.id), 'gleiche Puzzles für alle');
  assert.equal((await get(`/api/duels/${d.id}`, fremd)).status, 404);
  assert.equal((await json(get('/api/duels', fremd))).duels.length, 0);
  await post(`/api/duels/${d.id}/result`, { solved: 7, errors: 2, ms: 120000 }, lena);
  await post(`/api/duels/${d.id}/result`, { solved: 30, errors: 0, ms: 1 }, lena); // zweites Mal zählt nicht
  await post(`/api/duels/${d.id}/result`, { solved: 9, errors: 3, ms: 118000 }, papa);
  const fin = await json(get(`/api/duels/${d.id}`, lena));
  assert.deepEqual(fin.results.map((x) => [x.name, x.solved]), [['Papa', 9], ['Lena', 7]]);
  assert.equal(fin.played, true);
  const list = (await json(get('/api/duels', lena))).duels;
  assert.equal(list[0].id, d.id); assert.equal(list[0].groupName, 'Familie'); assert.equal(list[0].puzzles, undefined, 'Liste ohne Puzzles');
  // Datenexport enthält die eigenen Ergebnisse
  const exp = await json(get('/api/me/export', lena));
  assert.equal(exp.puzzleDuels[0].result.solved, 7);
  assert.equal(exp.dailyPuzzles.length, 1);
});

test('Live-Puzzle-Battle: Warteraum, Start für alle, Zwischenstände steigend, Ergebnis nur für Mitspieler', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const d = await json(post('/api/duels', { group: '111111111111', seconds: 120, live: true }, papa));
  assert.equal(d.live, true); assert.equal(d.startAt, null); assert.deepEqual(d.players.map((p) => p.me), [true]);
  assert.equal((await post(`/api/duels/${d.id}/start`, {}, papa)).status, 409, 'allein nicht starten');
  assert.equal((await post(`/api/duels/${d.id}/progress`, { solved: 3 }, papa)).status, 409, 'vor dem Start kein Zwischenstand');
  const j = await json(post(`/api/duels/${d.id}/join`, {}, lena));
  assert.equal(j.players.length, 2); assert.equal(j.joined, true);
  assert.equal((await post(`/api/duels/${d.id}/start`, {}, lena)).status, 403, 'nur der Ersteller startet');
  const s = await json(post(`/api/duels/${d.id}/start`, {}, papa));
  assert.ok(s.startAt > s.serverNow && s.startAt - s.serverNow <= 5000, 'Countdown 5 s');
  assert.equal((await post(`/api/duels/${d.id}/join`, {}, lena)).status, 409, 'nach dem Start kein Beitritt');
  await new Promise((r) => setTimeout(r, s.startAt - s.serverNow + 100));
  await post(`/api/duels/${d.id}/progress`, { solved: 4, errors: 1 }, lena);
  await post(`/api/duels/${d.id}/progress`, { solved: 2, errors: 0 }, lena); // nur steigend
  await post(`/api/duels/${d.id}/progress`, { solved: 3, errors: 0 }, papa);
  const v = await json(get(`/api/duels/${d.id}`, papa));
  assert.deepEqual(v.progress.map((p) => [p.solved, p.errors]), [[4, 1], [3, 0]]);
  assert.equal((await post(`/api/duels/${d.id}/result`, { solved: 5, errors: 1, ms: 120000 }, lena)).status, 200);
  const after = await json(get(`/api/duels/${d.id}`, papa));
  assert.ok(after.progress.find((p) => !p.me).done);
});

test('Geteilte Studien: teilen in der eigenen Gruppe, sehen nur Mitglieder, ändern nur der Besitzer', async () => {
  const papa = await login('Papa'); const lena = await login('Lena'); const fremd = await login('Fremd');
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const body = { id: 'studie123', name: 'Papas Fallen', group: '111111111111', chapters: [{ name: 'Schäfermatt', fen: START, tree: { u: null, c: [{ u: 'e2e4', m: 'Los geht es', c: [] }] } }] };
  assert.equal((await post('/api/studies', { ...body, group: '222222222222' }, papa)).status, 404, 'fremde Gruppe');
  assert.equal((await post('/api/studies', body, papa)).status, 200);
  const list = await json(get('/api/studies', lena));
  assert.deepEqual(list.map((s) => [s.name, s.owner, s.mine]), [['Papas Fallen', 'Papa', false]]);
  const full = await json(get('/api/studies/studie123', lena));
  assert.equal(full.chapterList[0].tree.c[0].m, 'Los geht es');
  assert.equal((await get('/api/studies/studie123', fremd)).status, 404, 'nicht in der Gruppe');
  assert.equal((await post('/api/studies', { ...body, name: 'Gekapert' }, lena)).status, 403, 'nur der Besitzer');
  assert.equal((await post('/api/studies/studie123', {}, lena, 'DELETE')).status, 403);
  assert.equal((await post('/api/studies/studie123', {}, papa, 'DELETE')).status, 200);
  assert.equal((await json(get('/api/studies', lena))).length, 0);
});
