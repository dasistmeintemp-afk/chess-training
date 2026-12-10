// Sync-Server: Profil, Rangliste, Verwaltung (Einladungscode, Konten).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

let proc; let base; let dir;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const post = (path, body, token) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (path, token) => fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
const register = async (name, invite = 'start1234') => (await (await post('/api/register', { name, password: 'geheim123', invite })).json()).token;
const pushSummary = (token, summary) => fetch(`${base}/api/sync`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())
  .then((doc) => fetch(`${base}/api/sync`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: doc.rev, data: { kv: {}, games: [], summary } }) }));

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'schach-family-'));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'start1234' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

let papa; let lena;
test('ältestes Konto ist Administrator, andere nicht', async () => {
  papa = await register('Papa');
  lena = await register('Lena');
  assert.equal((await (await get('/api/profile', papa)).json()).admin, true);
  assert.equal((await (await get('/api/profile', lena)).json()).admin, false);
  assert.equal((await get('/api/admin/users', lena)).status, 403);
  const users = await (await get('/api/admin/users', papa)).json();
  assert.deepEqual(users.map((u) => u.name).sort(), ['Lena', 'Papa']);
});

test('Einladungscode erneuern: alter Code ungültig, neuer gültig; Registrierung ausschaltbar', async () => {
  const { code } = await (await post('/api/admin/invite', {}, papa)).json();
  assert.match(code, /^[a-z0-9]{10}$/);
  assert.equal((await post('/api/register', { name: 'Opa', password: 'geheim123', invite: 'start1234' })).status, 403);
  assert.equal((await post('/api/register', { name: 'Opa', password: 'geheim123', invite: code })).status, 200);
  await post('/api/admin/invite', { disable: true }, papa);
  assert.equal((await (await fetch(`${base}/api/health`)).json()).registration, false);
  assert.equal((await post('/api/register', { name: 'Tante', password: 'geheim123', invite: code })).status, 403);
  await post('/api/admin/invite', {}, papa); // wieder einschalten
});

test('Rangliste: Zusammenfassung, verfallene Serie, Ausblenden, Anzeigename', async () => {
  await pushSummary(papa, { puzzleRating: 1200, puzzlesSolved: 40, streak: 5, lastActiveDay: '2026-12-10', week: '2026-12-07', weekPuzzles: 30, elo: 1100, eloGames: 4 });
  await pushSummary(lena, { puzzleRating: 1350, puzzlesSolved: 80, streak: 9, lastActiveDay: '2026-12-01', week: '2026-11-30', weekPuzzles: 50, elo: 0, eloGames: 0 });
  let rows = await (await get('/api/leaderboard?today=2026-12-10&week=2026-12-07', papa)).json();
  const l = rows.find((r) => r.displayName === 'Lena');
  assert.equal(l.puzzleRating, 1350);
  assert.equal(l.streak, 0, 'Serie verfallen (zuletzt vor gestern)');
  assert.equal(l.weekPuzzles, 0, 'Wochenwert aus einer alten Woche zählt nicht');
  assert.equal(l.elo, null, 'ohne gewertete Partie keine Elo');
  assert.equal(rows.find((r) => r.displayName === 'Papa').me, true);
  assert.equal((await post('/api/profile', { displayName: 'Lenchen', showInRanking: false }, lena)).status, 200);
  rows = await (await get('/api/leaderboard', papa)).json();
  assert.ok(!rows.some((r) => r.displayName === 'Lena' || r.displayName === 'Lenchen'), 'ausgeblendet');
  assert.equal((await post('/api/profile', { displayName: 'x' }, lena)).status, 400);
});

test('Konto löschen: abgemeldet, nicht mehr in der Liste; eigenes Konto nicht löschbar', async () => {
  const users = await (await get('/api/admin/users', papa)).json();
  const opa = users.find((u) => u.name === 'Opa');
  const me = users.find((u) => u.me);
  assert.equal((await fetch(`${base}/api/admin/users/${me.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${papa}` } })).status, 400);
  assert.equal((await fetch(`${base}/api/admin/users/${opa.id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${papa}` } })).status, 200);
  assert.ok(!(await (await get('/api/admin/users', papa)).json()).some((u) => u.name === 'Opa'));
});

test('eigener Einladungscode: gültig nach Festlegen, ungültige Form abgelehnt', async () => {
  assert.equal((await post('/api/admin/invite', { code: 'x' }, papa)).status, 400);
  const r = await (await post('/api/admin/invite', { code: 'Familie-Schach' }, papa)).json();
  assert.equal(r.code, 'Familie-Schach');
  assert.equal((await post('/api/register', { name: 'Cousine', password: 'geheim123', invite: 'Familie-Schach' })).status, 200);
});
