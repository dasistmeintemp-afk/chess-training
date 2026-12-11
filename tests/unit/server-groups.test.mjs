// Gruppen: Übernahme bestehender Konten, Einladung pro Gruppe, Sichtbarkeit, Gruppen-Admins,
// offene Herausforderung, Passwort zurücksetzen, Sperren.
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
const register = async (name, invite) => (await json(post('/api/register', { name, password: 'geheim123', invite }))).token;
const login = async (name, password = 'geheim123') => (await json(post('/api/login', { name, password }))).token;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'schach-groups-'));
  // Altbestand ohne Gruppen: zwei Konten und ein Einladungscode in settings.json
  const { scryptSync } = await import('node:crypto');
  const pw = (salt) => scryptSync('geheim123', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  writeFileSync(join(dir, 'accounts.json'), JSON.stringify({ users: [
    { id: 'aaaaaaaaaaaaaaaa', name: 'Papa', key: 'papa', created: 1, salt: 's1', hash: pw('s1') },
    { id: 'bbbbbbbbbbbbbbbb', name: 'Lena', key: 'lena', created: 2, salt: 's2', hash: pw('s2') },
  ], tokens: [] }));
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ invite: 'altcode123' }));
  mkdirSync(join(dir, 'users'));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: '' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

let papa; let lena; let familie; let freunde; let tom; let tomId;
test('Übernahme: bestehende Konten sind in der Gruppe „Familie“ mit dem alten Code', async () => {
  papa = await login('Papa'); lena = await login('Lena');
  const gs = await json(get('/api/groups', papa));
  assert.equal(gs.length, 1); familie = gs[0];
  assert.equal(familie.name, 'Familie'); assert.equal(familie.invite, 'altcode123'); assert.equal(familie.members, 2); assert.equal(familie.admin, true);
  const lg = await json(get('/api/groups', lena));
  assert.equal(lg[0].admin, false); assert.equal(lg[0].invite, undefined, 'Code nur für Admins');
});

test('neue Gruppe mit eigenem Code; wer sich damit anmeldet, sieht nur diese Gruppe', async () => {
  assert.equal((await post('/api/groups', { name: 'Schachfreunde' }, lena)).status, 403, 'nur der Administrator legt Gruppen an');
  freunde = await json(post('/api/groups', { name: 'Schachfreunde' }, papa));
  assert.match(freunde.invite, /^[a-z0-9]{10}$/);
  tom = await register('Tom', freunde.invite);
  assert.ok(tom);
  const tp = await json(get('/api/online/players', tom));
  assert.deepEqual(tp.map((p) => p.displayName).sort(), ['Papa', 'Tom'], 'Tom sieht Papa (gemeinsame Gruppe), aber nicht Lena');
  tomId = tp.find((p) => p.me).id;
  const lp = await json(get('/api/online/players', lena));
  assert.ok(!lp.some((p) => p.displayName === 'Tom'), 'Lena sieht Tom nicht');
  assert.equal((await post('/api/online/challenge', { opponent: tomId, tc: { mode: 'corr', days: 3 } }, lena)).status, 404, 'keine Herausforderung ohne gemeinsame Gruppe');
  const pp = await json(get('/api/online/players', papa));
  assert.deepEqual(pp.find((p) => p.displayName === 'Tom').groups, [freunde.id]);
});

test('Rangliste pro Gruppe', async () => {
  for (const [t, r] of [[papa, 1300], [lena, 1400], [tom, 1500]]) {
    const doc = await json(get('/api/sync', t));
    await fetch(`${base}/api/sync`, { method: 'PUT', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: doc.rev, data: { kv: {}, games: [], summary: { puzzleRating: r } } }) });
  }
  const names = async (t, q = '') => (await json(get(`/api/leaderboard${q}`, t))).map((r) => r.displayName).sort();
  assert.deepEqual(await names(papa), ['Lena', 'Papa', 'Tom']);
  assert.deepEqual(await names(papa, `?group=${freunde.id}`), ['Papa', 'Tom']);
  assert.deepEqual(await names(tom), ['Papa', 'Tom']);
  assert.deepEqual(await names(tom, `?group=${familie.id}`), [], 'fremde Gruppe: nichts');
});

test('beitreten mit Code, Gruppen-Admin ernennen, Code erneuern, Mitglied entfernen, austreten', async () => {
  assert.equal((await post('/api/groups/join', { code: 'falsch-123' }, lena)).status, 404);
  const j = await json(post('/api/groups/join', { code: freunde.invite }, lena));
  assert.equal(j.member, true);
  assert.ok((await json(get('/api/online/players', tom))).some((p) => p.displayName === 'Lena'));
  // Tom wird Gruppen-Admin der Schachfreunde
  assert.equal((await post(`/api/groups/${freunde.id}/members/${tomId}`, { admin: true }, lena)).status, 403);
  assert.equal((await post(`/api/groups/${freunde.id}/members/${tomId}`, { admin: true }, papa)).status, 200);
  assert.equal((await json(get('/api/profile', tom))).groupAdmin, true);
  const neu = await json(post(`/api/groups/${freunde.id}`, { newInvite: true }, tom));
  assert.notEqual(neu.invite, freunde.invite);
  assert.equal((await post('/api/register', { name: 'Zu spät', password: 'geheim123', invite: freunde.invite })).status, 403);
  assert.equal((await post(`/api/groups/${familie.id}`, { newInvite: true }, tom)).status, 404, 'Tom ist nicht in der Familie');
  const lenaId = (await json(get('/api/online/players', tom))).find((p) => p.displayName === 'Lena').id;
  assert.equal((await post(`/api/groups/${freunde.id}/members/${lenaId}`, {}, tom, 'DELETE')).status, 200);
  assert.ok(!(await json(get('/api/online/players', tom))).some((p) => p.displayName === 'Lena'));
  await post('/api/groups/join', { code: neu.invite }, lena);
  assert.equal((await post(`/api/groups/${freunde.id}/leave`, {}, lena)).status, 200);
  assert.equal((await json(get('/api/groups', lena))).length, 1);
});

test('offene Herausforderung: alle in der Gruppe sehen sie, wer zuerst annimmt, spielt', async () => {
  const g = await json(post('/api/online/challenge', { open: freunde.id, color: 'w', tc: { mode: 'live', base: 300000, inc: 0 } }, tom));
  assert.equal(g.status, 'challenge'); assert.equal(g.black.name, 'offen'); assert.equal(g.openGroup, 'Schachfreunde');
  assert.equal((await post('/api/online/challenge', { open: familie.id, tc: { mode: 'corr', days: 3 } }, tom)).status, 404, 'nur in eigenen Gruppen');
  const pl = await json(get('/api/online/list', papa));
  assert.ok(pl.games.some((x) => x.id === g.id && x.open === freunde.id && !x.you));
  assert.ok(!(await json(get('/api/online/list', lena))).games.some((x) => x.id === g.id), 'Lena ist nicht in der Gruppe');
  assert.equal((await post(`/api/online/game/${g.id}/accept`, {}, lena)).status, 404);
  const a = await json(post(`/api/online/game/${g.id}/accept`, {}, papa));
  assert.equal(a.status, 'active'); assert.equal(a.you, 'b'); assert.equal(a.white.name, 'Tom');
  await post(`/api/online/game/${g.id}/abort`, {}, papa);
});

test('Administrator: vorläufiges Passwort und Sperren', async () => {
  const r = await json(post(`/api/admin/users/${tomId}/password`, {}, papa));
  assert.match(r.password, /^[a-z0-9]{10}$/);
  assert.equal((await get('/api/me', tom)).status, 401, 'alte Anmeldung ungültig');
  tom = await login('Tom', r.password);
  assert.equal((await json(get('/api/profile', tom))).mustChangePassword, true);
  const ch = await json(post('/api/password', { old: r.password, password: 'neuesPW123' }, tom));
  tom = ch.token;
  assert.equal((await json(get('/api/profile', tom))).mustChangePassword, false);
  assert.equal((await post(`/api/admin/users/${tomId}/block`, { blocked: true }, lena)).status, 403);
  assert.equal((await post(`/api/admin/users/${tomId}/block`, { blocked: true }, papa)).status, 200);
  assert.equal((await get('/api/me', tom)).status, 401);
  assert.equal((await post('/api/login', { name: 'Tom', password: 'neuesPW123' })).status, 403);
  assert.ok(!(await json(get('/api/online/players', papa))).some((p) => p.displayName === 'Tom'), 'Gesperrte erscheinen nicht');
  await post(`/api/admin/users/${tomId}/block`, { blocked: false }, papa);
  assert.equal((await post('/api/login', { name: 'Tom', password: 'neuesPW123' })).status, 200);
});
