// Härtung und Datenschutz: Pfade, Sicherheits-Header, Proxy-Adressen, Kontenlimit, Datenexport, Konto löschen.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function start(env) {
  const dir = mkdtempSync(join(tmpdir(), 'schach-priv-'));
  const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'start1234', STORAGE: 'json', ...env }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
  return { dir, base, proc, stop: () => { proc.kill(); rmSync(dir, { recursive: true, force: true }); } };
}
let S;
before(async () => { S = await start({ MAX_ACCOUNTS: '3' }); });
after(() => S?.stop());
const post = (path, body, token, headers = {}) => fetch(S.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(body) });
const get = (path, token) => fetch(S.base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const register = async (name) => (await (await post('/api/register', { name, password: 'geheim123', invite: 'start1234' })).json()).token;

test('kein Ausbruch aus dem App-Ordner (auch mit kodierten Schrägstrichen)', async () => {
  for (const p of ['/js/..%2fserver/server.mjs', '/js/%2e%2e/server/server.mjs', '/js/..%2f..%2fpackage.json', '/css/..%5cserver%5cserver.mjs']) {
    const r = await fetch(S.base + p);
    const t = await r.text();
    assert.ok(!t.includes('createServer') && !t.includes('"devDependencies"'), `${p} liefert Quelltext`);
  }
  assert.ok((await (await fetch(`${S.base}/js/app.js`)).text()).includes('import'));
});

test('Klänge werden ausgeliefert (audio/mpeg)', async () => {
  const r = await fetch(`${S.base}/sounds/mix/move.mp3`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg');
  assert.ok((await r.arrayBuffer()).byteLength > 500);
});

test('Sicherheits-Header auf App und API', async () => {
  const r = await fetch(`${S.base}/`);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/); assert.match(csp, /frame-ancestors 'none'/); assert.match(csp, /wasm-unsafe-eval/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal((await fetch(`${S.base}/api/health`)).headers.get('x-content-type-options'), 'nosniff');
});

test('Kontenlimit (MAX_ACCOUNTS)', async () => {
  for (const n of ['Eins', 'Zwei', 'Drei']) assert.ok(await register(n));
  const r = await post('/api/register', { name: 'Vier', password: 'geheim123', invite: 'start1234' });
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /kein Platz/);
});

test('Datenexport enthält Konto, Fortschritt und Partien, aber keinen Passwort-Hash', async () => {
  const tok = (await (await post('/api/login', { name: 'Zwei', password: 'geheim123' })).json()).token;
  const doc = await (await get('/api/sync', tok)).json();
  await fetch(`${S.base}/api/sync`, { method: 'PUT', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: doc.rev, data: { kv: { 'sct.lessons': { fork: { done: true } } }, games: [] } }) });
  const r = await get('/api/me/export', tok);
  assert.match(r.headers.get('content-disposition'), /attachment/);
  const x = await r.json();
  assert.equal(x.account.name, 'Zwei');
  assert.equal(x.account.hash, undefined); assert.equal(x.account.salt, undefined);
  assert.deepEqual(x.progress.data.kv['sct.lessons'], { fork: { done: true } });
  assert.ok(Array.isArray(x.onlineGames));
});

test('Konto selbst löschen: Passwort nötig, danach weg samt Fortschritt; Partien anonymisiert', async () => {
  const eins = (await (await post('/api/login', { name: 'Eins', password: 'geheim123' })).json()).token;
  const zwei = (await (await post('/api/login', { name: 'Zwei', password: 'geheim123' })).json()).token;
  const players = await (await get('/api/online/players', eins)).json();
  const zweiId = players.find((p) => p.displayName === 'Zwei').id;
  const g = await (await post('/api/online/challenge', { opponent: zweiId, tc: { mode: 'corr', days: 3 } }, eins)).json();
  await post(`/api/online/game/${g.id}/accept`, {}, zwei);
  assert.equal((await post('/api/me/delete', { password: 'falsch123' }, zwei)).status, 403);
  assert.equal((await post('/api/me/delete', { password: 'geheim123' }, zwei)).status, 200);
  assert.equal((await get('/api/me', zwei)).status, 401, 'Anmeldung ungültig');
  assert.equal((await post('/api/login', { name: 'Zwei', password: 'geheim123' })).status, 401);
  assert.ok(!readdirSync(join(S.dir, 'users')).some((f) => f.startsWith(zweiId)), 'Fortschritt gelöscht');
  const game = await (await get(`/api/online/game/${g.id}`, eins)).json();
  assert.equal(game.status, 'aborted');
  assert.equal(game.black.name === 'Gelöschtes Konto' || game.white.name === 'Gelöschtes Konto', true);
  // Platz wieder frei
  assert.ok(await register('Vier'));
});

test('Betreiberangabe: nur der Administrator setzt sie, öffentlich sichtbar', async () => {
  const eins = (await (await post('/api/login', { name: 'Eins', password: 'geheim123' })).json()).token;
  const drei = (await (await post('/api/login', { name: 'Drei', password: 'geheim123' })).json()).token;
  assert.equal((await post('/api/admin/operator', { text: 'x' }, drei)).status, 403);
  assert.equal((await post('/api/admin/operator', { text: 'Familie M., schach@example.org' }, eins)).status, 200);
  assert.equal((await (await fetch(`${S.base}/api/health`)).json()).operator, 'Familie M., schach@example.org');
});

test('gefälschte CF-Connecting-IP hilft nicht, wenn Proxys nicht vertraut wird', async () => {
  const T = await start({ TRUST_PROXY: '0' });
  try {
    let last;
    for (let i = 0; i < 22; i++) last = await fetch(`${T.base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `203.0.113.${i}` }, body: JSON.stringify({ name: `x${i}`, password: 'falsch123' }) });
    assert.equal(last.status, 429, 'Sperre greift trotz wechselnder Header');
  } finally { T.stop(); }
});
