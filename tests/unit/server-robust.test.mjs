// Sync-Server: Verhalten bei beschädigten Dateien und ungültigen Daten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function start(dataDir) {
  const port = await freePort();
  const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, INVITE_CODE: 'code1234', STORAGE: 'json' }, stdio: 'pipe' });
  let stderr = ''; proc.stderr.on('data', (d) => { stderr += d; });
  const exited = new Promise((r) => proc.on('exit', (code) => r(code)));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    const early = await Promise.race([exited, new Promise((r) => setTimeout(() => r(undefined), 100))]);
    if (early !== undefined) return { proc, base, exitCode: early, stderr };
    try { if ((await fetch(`${base}/api/health`)).ok) return { proc, base, stderr }; } catch { /* startet noch */ }
  }
  throw new Error('Server startet nicht');
}

test('beschädigte Kontendatei: Server startet nicht und überschreibt nichts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'schach-robust-'));
  writeFileSync(join(dir, 'accounts.json'), '{"users": [ kaputt');
  const r = await start(dir);
  assert.equal(r.exitCode, 1);
  assert.equal(readFileSync(join(dir, 'accounts.json'), 'utf8'), '{"users": [ kaputt', 'Datei bleibt unverändert');
  rmSync(dir, { recursive: true, force: true });
});

test('beschädigter Fortschritt: Sicherung wird verwendet; ungültige Daten werden abgelehnt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'schach-robust-'));
  const { proc, base } = await start(dir);
  try {
    const j = (b) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    const { token } = await (await fetch(`${base}/api/register`, j({ name: 'Eva', password: 'geheim123', invite: 'code1234' }))).json();
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const put = (baseRev, data) => fetch(`${base}/api/sync`, { method: 'PUT', headers: auth, body: JSON.stringify({ baseRev, data }) });
    assert.equal((await put(0, { kv: { 'sct.a': 1 }, games: [] })).status, 200);
    assert.equal((await put(1, { kv: { 'sct.a': 2 }, games: [] })).status, 200);   // rev 2, Sicherung = rev 1
    assert.equal((await put(2, { kv: 'kaputt', games: [] })).status, 400);
    assert.equal((await put(2, [1, 2, 3])).status, 400);
    // aktuelle Datei beschädigen -> Server liefert die Sicherung (rev 1)
    const file = readdirSync(join(dir, 'users')).find((f) => f.endsWith('.json'));
    writeFileSync(join(dir, 'users', file), '{ kaputt');
    const doc = await (await fetch(`${base}/api/sync`, { headers: auth })).json();
    assert.equal(doc.rev, 1);
    assert.deepEqual(doc.data.kv, { 'sct.a': 1 });
  } finally { proc.kill(); rmSync(dir, { recursive: true, force: true }); }
});

test('Server beendet sich sauber bei SIGTERM', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'schach-robust-'));
  mkdirSync(join(dir, 'users'), { recursive: true });
  const { proc } = await start(dir);
  const t0 = Date.now();
  const code = await new Promise((r) => { proc.on('exit', (c) => r(c)); proc.kill('SIGTERM'); });
  assert.equal(code, 0);
  assert.ok(Date.now() - t0 < 3500, 'beendet sich zügig');
  rmSync(dir, { recursive: true, force: true });
});
