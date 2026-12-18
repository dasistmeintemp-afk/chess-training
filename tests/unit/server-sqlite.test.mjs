// SQLite-Speicher: Übernahme der bisherigen JSON-Dateien, Schutz bei beschädigten Konten, Daten über Neustarts,
// Backup und Wiederherstellung, Konto löschen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStorage, importJsonFiles, loadSqlite } from '../../server/storage-sqlite.mjs';

let nextPort = 18960;
async function start(dir) {
  const port = nextPort++;
  const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'code1234', STORAGE: 'sqlite', ADMIN_NAMES: 'chef', BACKUP_KEEP: '0' }, stdio: 'pipe' });
  let out = ''; proc.stdout.on('data', (d) => { out += d; }); proc.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (proc.exitCode !== null) return { proc, base, out: () => out, exitCode: proc.exitCode };
    await new Promise((r) => setTimeout(r, 100));
    try { if ((await fetch(`${base}/api/health`)).ok) return { proc, base, out: () => out }; } catch { /* startet noch */ }
  }
  throw new Error(`Server startet nicht: ${out}`);
}
const stop = (proc) => new Promise((r) => { proc.on('exit', r); proc.kill('SIGTERM'); });
const call = (base, method, path, body, token) => fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });

test('Übernahme: Adapter liest JSON-Dateien ein und archiviert sie; beschädigte Kontendatei bricht ab', async () => {
  const sqlite = await loadSqlite();
  const dir = mkdtempSync(join(tmpdir(), 'ct-sql-'));
  mkdirSync(join(dir, 'users')); mkdirSync(join(dir, 'online'));
  writeFileSync(join(dir, 'accounts.json'), JSON.stringify({ users: [{ id: 'a' }], tokens: [] }));
  writeFileSync(join(dir, 'users', 'aaaaaaaaaaaaaaaa.json'), JSON.stringify({ rev: 3 }));
  writeFileSync(join(dir, 'users', 'aaaaaaaaaaaaaaaa.json.bak'), JSON.stringify({ rev: 2 }));
  writeFileSync(join(dir, 'online', 'bbbbbbbbbbbbbbbb.json'), '{ kaputt');
  const db = createSqliteStorage(join(dir, 'coachess.sqlite'), sqlite);
  const r = importJsonFiles(dir, db);
  assert.equal(r.imported, 3);
  assert.deepEqual(r.skipped, ['online/bbbbbbbbbbbbbbbb.json'], 'beschädigte Partie übersprungen');
  assert.deepEqual(db.read('users/aaaaaaaaaaaaaaaa.json'), { rev: 3 });
  assert.deepEqual(db.read('users/aaaaaaaaaaaaaaaa.json.bak'), { rev: 2 });
  assert.ok(existsSync(join(dir, 'json-archiv', 'accounts.json')) && !existsSync(join(dir, 'accounts.json')), 'Original archiviert');
  assert.ok(existsSync(join(dir, 'online', 'bbbbbbbbbbbbbbbb.json')), 'beschädigte bleibt liegen');
  assert.equal(importJsonFiles(dir, db), null, 'nur einmal');
  db.close();

  const dir2 = mkdtempSync(join(tmpdir(), 'ct-sql-'));
  writeFileSync(join(dir2, 'accounts.json'), '{"users": [ kaputt');
  const db2 = createSqliteStorage(join(dir2, 'coachess.sqlite'), sqlite);
  assert.throws(() => importJsonFiles(dir2, db2), /accounts.json ist beschädigt/);
  assert.equal(db2.isEmpty(), true, 'nichts halb übernommen');
  assert.equal(readFileSync(join(dir2, 'accounts.json'), 'utf8'), '{"users": [ kaputt');
  db2.close();
  for (const d of [dir, dir2]) rmSync(d, { recursive: true, force: true });
});

test('Server mit SQLite: alte Daten übernommen, Daten bleiben über Neustart, Backup und Wiederherstellung', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ct-sql-'));
  // 1) wie bisher mit JSON-Dateien: Konto anlegen und Fortschritt hochladen
  {
    const port = nextPort++;
    const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'code1234', STORAGE: 'json', BACKUP_KEEP: '0' }, stdio: 'pipe' });
    const base = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } }
    const { token } = await (await call(base, 'POST', '/api/register', { name: 'Chef', password: 'geheim123', invite: 'code1234' })).json();
    assert.equal((await call(base, 'PUT', '/api/sync', { baseRev: 0, data: { kv: { 'sct.x': 1 }, games: [] } }, token)).status, 200);
    await stop(proc);
  }
  // 2) Start mit SQLite: übernimmt alles, Anmeldung und Fortschritt funktionieren weiter
  let s = await start(dir);
  assert.match(s.out(), /übernommen/);
  assert.ok(existsSync(join(dir, 'coachess.sqlite')));
  const login = async () => (await (await call(s.base, 'POST', '/api/login', { name: 'Chef', password: 'geheim123' })).json()).token;
  let token = await login();
  let doc = await (await call(s.base, 'GET', '/api/sync', null, token)).json();
  assert.deepEqual([doc.rev, doc.data.kv], [1, { 'sct.x': 1 }]);
  assert.equal((await call(s.base, 'PUT', '/api/sync', { baseRev: 1, data: { kv: { 'sct.x': 2 }, games: [] } }, token)).status, 200);
  const stats = await (await call(s.base, 'GET', '/api/admin/stats', null, token)).json();
  assert.equal(stats.data.storage, 'sqlite');
  assert.ok(stats.data.total > 0);
  // Backup, dann ändern, dann wiederherstellen
  const b = await (await call(s.base, 'POST', '/api/admin/backups', {}, token)).json();
  assert.match(b.name, /^schachtrainer-/);
  assert.equal((await call(s.base, 'PUT', '/api/sync', { baseRev: 2, data: { kv: { 'sct.x': 3 }, games: [] } }, token)).status, 200);
  const rr = await (await call(s.base, 'POST', `/api/admin/backups/${b.name}/restore`, {}, token)).json();
  assert.equal(rr.restart, true);
  await new Promise((r) => s.proc.on('exit', r)); // Server beendet sich nach der Wiederherstellung
  // 3) Neustart: Stand aus dem Backup
  s = await start(dir);
  token = await login();
  doc = await (await call(s.base, 'GET', '/api/sync', null, token)).json();
  assert.deepEqual([doc.rev, doc.data.kv], [2, { 'sct.x': 2 }]);
  // Konto löschen: Fortschritt ist danach weg
  assert.equal((await call(s.base, 'POST', '/api/me/delete', { password: 'geheim123' }, token)).status, 200);
  await stop(s.proc);
  const sqlite = await loadSqlite();
  const db = createSqliteStorage(join(dir, 'coachess.sqlite'), sqlite);
  assert.equal(db.list('users').filter((k) => k.endsWith('.json')).length, 0, 'kein Fortschritt mehr');
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

test('beschädigte Kontendatei beim Umstieg: Server startet nicht und verändert nichts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ct-sql-'));
  writeFileSync(join(dir, 'accounts.json'), '{"users": [ kaputt');
  const r = await start(dir);
  assert.equal(r.exitCode, 1);
  assert.match(r.out(), /startet nicht/);
  assert.equal(readFileSync(join(dir, 'accounts.json'), 'utf8'), '{"users": [ kaputt');
  rmSync(dir, { recursive: true, force: true });
});
