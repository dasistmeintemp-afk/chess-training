// Puzzle-Vorrat auf dem Server (server/puzzles.mjs): Import aus einer Lichess-Datei (zstd), Auswahl ohne Wiederholungen,
// gespielte melden, Puzzles nach ID, nur der Administrator startet den Import, Konto löschen vergisst alles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { idOf } from '../../server/lichess-puzzles.mjs';

// 60 echte Puzzles aus der App als Lichess-CSV (gleiches Format: FEN vor dem Gegnerzug, Züge in UCI)
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const src = JSON.parse(readFileSync('data/puzzles-lichess.json', 'utf8')).filter((p) => p.rating >= 1100 && p.rating < 1300).slice(0, 60);
const pids = src.map((_, i) => `t${B62[Math.floor(i / 62)]}${B62[i % 62]}xx`);
const LICHESS = { fork: 'fork', discovered: 'discoveredAttack', hanging: 'hangingPiece', material: 'advantage' };
const csv = ['PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags',
  ...src.map((p, i) => [pids[i], p.fen, p.moves.join(' '), p.rating, 75, i === 0 ? 10 : 95, 5000, p.themes.map((t) => LICHESS[t] || t).join(' '), `https://lichess.org/x${i}`, ''].join(','))].join('\n');

let port = 19140;
async function start(dir) {
  const file = join(dir, 'puzzles.csv.zst');
  writeFileSync(file, zstdCompressSync(Buffer.from(csv)));
  const p = port++;
  const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(p), DATA_DIR: dir, INVITE_CODE: 'code1234', ADMIN_NAMES: 'chef', PUZZLE_SOURCE_FILE: file, BACKUP_KEEP: '0' }, stdio: 'pipe' });
  const base = `http://127.0.0.1:${p}`;
  for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } }
  return { proc, base };
}
const call = async (base, method, path, body, token) => {
  const r = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};

test('Puzzle-Vorrat: Import, Auswahl ohne Wiederholungen, gemeldete Puzzles, nach ID, Rechte, Konto löschen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ct-pz-'));
  const { proc, base } = await start(dir);
  try {
    const reg = async (name) => (await call(base, 'POST', '/api/register', { name, password: 'geheim123', invite: 'code1234' })).body.token;
    const chef = await reg('Chef'); const kind = await reg('Kind');
    assert.equal((await call(base, 'GET', '/api/puzzles/status', null, kind)).body.enabled, false, 'erst leer');
    assert.equal((await call(base, 'POST', '/api/admin/puzzles/import', {}, kind)).status, 403, 'nur der Administrator');
    assert.equal((await call(base, 'POST', '/api/admin/puzzles/import', {}, chef)).status, 200);
    let st;
    for (let i = 0; i < 100; i++) { st = (await call(base, 'GET', '/api/puzzles/status', null, kind)).body; if (st.enabled && !st.importing) break; await new Promise((r) => setTimeout(r, 100)); }
    assert.equal(st.count, 59, 'unbeliebtes Puzzle (Beliebtheit 10) aussortiert');
    assert.equal(st.themes.all, 59);
    assert.ok(st.themes.fork > 0);

    // Auswahl: nah an der Wertung, nie doppelt
    const a = (await call(base, 'GET', '/api/puzzles/next?rating=1200&theme=all&n=20', null, kind)).body.puzzles;
    assert.equal(a.length, 20);
    assert.ok(a.every((p) => p.server && p.moves.length >= 2 && p.fen.includes(' ')));
    assert.ok(a.every((p) => Math.abs(p.rating - 1200) <= 100));
    assert.equal(a[0].id, idOf(pids[src.findIndex((x) => x.fen === a[0].fen)]), 'gleiche IDs wie in der App');
    // gemeldete (z. B. offline gespielte App-Puzzles) kommen nicht mehr
    const b = (await call(base, 'GET', '/api/puzzles/next?rating=1200&theme=all&n=5', null, kind)).body.puzzles;
    assert.equal((await call(base, 'POST', '/api/puzzles/played', { ids: b.map((p) => p.id) }, kind)).status, 200);
    const rest = (await call(base, 'GET', '/api/puzzles/next?rating=1200&theme=all&n=60', null, kind)).body.puzzles;
    const all = [...a, ...b, ...rest].map((p) => p.id);
    assert.equal(new Set(all).size, all.length, 'keine Wiederholung');
    assert.equal(all.length, 59, 'danach ist der Vorrat für dieses Konto erschöpft');
    // ein anderes Konto bekommt alle wieder
    assert.equal((await call(base, 'GET', '/api/puzzles/next?rating=1200&theme=all&n=60', null, chef)).body.puzzles.length, 59);
    // Thema
    const forks = (await call(base, 'GET', '/api/puzzles/next?rating=1200&theme=fork&n=60', null, (await reg('Gast')))).body.puzzles;
    assert.ok(forks.length > 0 && forks.every((p) => p.themes.includes('fork')));
    assert.equal((await call(base, 'GET', '/api/puzzles/next?theme=quatsch', null, kind)).status, 400);
    // nach ID (Wiederholungen)
    const byid = (await call(base, 'GET', `/api/puzzles/byid?ids=${a[0].id},${a[1].id},999`, null, kind)).body.puzzles;
    assert.deepEqual(byid.map((p) => p.id), [a[0].id, a[1].id]);
    // Datenexport und Konto löschen
    assert.equal((await call(base, 'GET', '/api/me/export', null, kind)).body.servedPuzzles, 59);
    assert.equal((await call(base, 'POST', '/api/me/delete', { password: 'geheim123' }, kind)).status, 200);
    const again = await reg('Kind');
    assert.equal((await call(base, 'GET', '/api/puzzles/next?rating=1200&theme=all&n=60', null, again)).body.puzzles.length, 59, 'neues Konto beginnt von vorn');
    // monatliche Ergänzung: nur der Administrator schaltet sie
    assert.equal((await call(base, 'POST', '/api/admin/puzzles/auto', { enabled: true }, again)).status, 403);
    assert.equal((await call(base, 'POST', '/api/admin/puzzles/auto', { enabled: true }, chef)).body.auto, true);
    assert.equal((await call(base, 'GET', '/api/puzzles/status', null, again)).body.auto, true);
    // Admin-Übersicht zeigt den Vorrat
    assert.equal((await call(base, 'GET', '/api/admin/stats', null, chef)).body.puzzles.count, 59);
  } finally {
    proc.kill();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Monatliche Ergänzung startet nur, wenn eingeschaltet und der letzte Import alt genug ist', async () => {
  const { loadSqlite } = await import('../../server/storage-sqlite.mjs');
  const { createPuzzleService } = await import('../../server/puzzles.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'ct-pza-'));
  const file = join(dir, 'p.csv.zst');
  writeFileSync(file, zstdCompressSync(Buffer.from(csv)));
  const sqlite = await loadSqlite();
  const svc = createPuzzleService({ dataDir: dir, publicDir: process.cwd(), sqlite, send() {}, readBody: async () => ({ enabled: true }), isAdmin: () => true, sourceFile: file });
  const later = Date.now() + 31 * 86400000;
  try {
    assert.equal(svc.checkAuto(later), false, 'noch kein Vorrat');
    const st = svc.runImport();
    for (let i = 0; i < 200 && !st.finished; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(svc.status().count, 59);
    assert.equal(svc.checkAuto(later), false, 'ausgeschaltet');
    await svc.handle({ method: 'POST', url: '/api/admin/puzzles/auto' }, { writeHead() {}, end() {} }, '/api/admin/puzzles/auto', { id: 'a' });
    assert.equal(svc.status().auto, true);
    assert.equal(svc.checkAuto(), false, 'letzter Import ist frisch');
    assert.equal(svc.checkAuto(later), true, 'nach 31 Tagen: ergänzen');
    assert.ok(svc.status().importing, 'läuft');
    for (let i = 0; i < 200 && svc.status().importing; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(svc.status().count, 59, 'nichts doppelt');
  } finally { svc.close(); rmSync(dir, { recursive: true, force: true }); }
});
