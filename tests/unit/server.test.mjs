// Sync-Server (server/server.mjs): Anmeldung, Synchronisierung, Sicherheit.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

let proc; let base; let dataDir;
const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });

before(async () => {
  dataDir = mkdtempSync(join(tmpdir(), 'schach-sync-'));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, INVITE_CODE: 'einladung1' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* startet noch */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Server startet nicht');
});
after(() => { proc?.kill(); rmSync(dataDir, { recursive: true, force: true }); });

let token;
test('Registrierung nur mit richtigem Einladungscode', async () => {
  const bad = await fetch(`${base}/api/register`, json({ name: 'Anna', password: 'geheim123', invite: 'falsch' }));
  assert.equal(bad.status, 403);
  const ok = await fetch(`${base}/api/register`, json({ name: 'Anna', password: 'geheim123', invite: 'einladung1' }));
  assert.equal(ok.status, 200);
  token = (await ok.json()).token;
  assert.match(token, /^[0-9a-f]{64}$/);
});

test('doppelte Namen (Groß/Klein egal) und zu kurze Passwörter werden abgelehnt', async () => {
  assert.equal((await fetch(`${base}/api/register`, json({ name: 'anna', password: 'geheim123', invite: 'einladung1' }))).status, 409);
  assert.equal((await fetch(`${base}/api/register`, json({ name: 'Ben', password: 'kurz', invite: 'einladung1' }))).status, 400);
});

test('Anmeldung: richtiges Passwort ja, falsches nein', async () => {
  assert.equal((await fetch(`${base}/api/login`, json({ name: 'ANNA', password: 'geheim123' }))).status, 200);
  assert.equal((await fetch(`${base}/api/login`, json({ name: 'Anna', password: 'falsch' }))).status, 401);
});

test('Synchronisierung: Versionsnummer, veraltete Daten (409) und unverändert (304)', async () => {
  const auth = { Authorization: `Bearer ${token}` };
  assert.equal((await fetch(`${base}/api/sync`)).status, 401);
  const empty = await (await fetch(`${base}/api/sync`, { headers: auth })).json();
  assert.equal(empty.rev, 0);
  const put = await fetch(`${base}/api/sync`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: 0, data: { kv: { 'sct.x': 1 }, games: [] } }) });
  assert.deepEqual(await put.json(), { rev: 1 });
  const stale = await fetch(`${base}/api/sync`, { method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRev: 0, data: { kv: {} } }) });
  assert.equal(stale.status, 409);
  assert.equal((await fetch(`${base}/api/sync`, { headers: { ...auth, 'If-None-Match': '"1"' } })).status, 304);
  const doc = await (await fetch(`${base}/api/sync`, { headers: auth })).json();
  assert.deepEqual(doc.data.kv, { 'sct.x': 1 });
});

test('CORS nur für die Android-App, nicht für fremde Seiten', async () => {
  const app = await fetch(`${base}/api/sync`, { method: 'OPTIONS', headers: { Origin: 'https://appassets.androidplatform.net' } });
  assert.equal(app.headers.get('access-control-allow-origin'), 'https://appassets.androidplatform.net');
  const evil = await fetch(`${base}/api/sync`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
});

test('Web-App: Isolations-Header, aber kein Zugriff auf Quelltext oder Arbeitsdateien', async () => {
  const page = await fetch(`${base}/`);
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-embedder-policy'), 'require-corp');
  const wasm = await fetch(`${base}/engine/stockfish-mt.wasm`);
  assert.equal(wasm.headers.get('content-type'), 'application/wasm');
  for (const path of ['/server/server.mjs', '/package.json', '/tools/check-data.mjs', '/.git/config']) {
    const res = await fetch(base + path);
    assert.match(res.headers.get('content-type'), /text\/html/, `${path} darf nicht ausgeliefert werden`);
  }
});

test('Passwort ändern meldet überall ab', async () => {
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${base}/api/password`, { method: 'POST', headers: auth, body: JSON.stringify({ old: 'geheim123', password: 'neuesPasswort1' }) });
  assert.equal(res.status, 200);
  const { token: fresh } = await res.json();
  assert.equal((await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })).status, 401);
  assert.equal((await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${fresh}` } })).status, 200);
});

test('Fehlversuche werden begrenzt', async () => {
  for (let i = 0; i < 8; i++) await fetch(`${base}/api/login`, json({ name: 'Anna', password: 'falsch' }));
  const res = await fetch(`${base}/api/login`, json({ name: 'Anna', password: 'neuesPasswort1' }));
  assert.equal(res.status, 429);
});
