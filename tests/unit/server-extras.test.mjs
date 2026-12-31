// Server: Analysen im Hintergrund, Mini-Turniere, Backups und Verwaltungs-Übersicht.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { roundRobin } from '../../server/tournaments.mjs';

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start(env, dir = mkdtempSync(join(tmpdir(), 'schach-extra-'))) {
  const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'start1234', ADMIN_NAMES: 'chefin', ...env }, stdio: 'pipe' });
  let log = ''; proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await sleep(100); }
  return { dir, base, proc, log: () => log, exited: new Promise((r) => proc.on('exit', r)), stop: () => proc.kill() };
}
const ENGINE = { STOCKFISH_PATH: process.execPath, STOCKFISH_ARGS: 'tools/sf-wasm-uci.mjs', ENGINE_THREADS: '2', ANALYSIS_DEPTH: '8', ANALYSIS_MS: '300' };
let S;
before(async () => { S = await start(ENGINE); });
after(() => { S?.stop(); rmSync(S.dir, { recursive: true, force: true }); });
const req = (B, method, path, body, token) => fetch(B.base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
const json = async (r) => { const j = await r.json(); if (!r.ok) throw new Error(`${r.status} ${j.error}`); return j; };
const register = async (B, name) => (await json(await req(B, 'POST', '/api/register', { name, password: 'geheim123', invite: 'start1234' }))).token;
const until = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('Zeitüberschreitung'); await sleep(200); } };

test('Rundenplan: jeder spielt gegen jeden, Farben ausgeglichen', () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const games = roundRobin(ids).flat();
    assert.equal(games.length, (n * (n - 1)) / 2);
    const pairs = new Set(games.map(([a, b]) => [a, b].sort().join('-')));
    assert.equal(pairs.size, games.length);
    const w = {}; for (const [a] of games) w[a] = (w[a] || 0) + 1;
    for (const id of ids) assert.ok(Math.abs((w[id] || 0) - (n - 1) / 2) <= 1, `${n} Spieler: Farben ${JSON.stringify(w)}`);
    assert.equal(roundRobin(ids, true).flat().length, n * (n - 1));
  }
});

test('Analyse im Hintergrund: eigene Partie, Fortschritt, nur für den Besitzer', async () => {
  const a = await register(S, 'analysa'); const b = await register(S, 'fremdi');
  const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
  const r = await json(await req(S, 'POST', '/api/analysis', { id: 'spiel-1', moves }, a));
  assert.ok(['queued', 'running', 'done'].includes(r.status));
  const done = await until(async () => { const x = await json(await req(S, 'GET', '/api/analysis/spiel-1', null, a)); return x.status === 'done' && x; });
  assert.equal(done.evals.length, moves.length + 1);
  assert.deepEqual(done.moves, moves);
  assert.ok(done.evals[0].best && done.evals[0].lines[0].scoreStm && done.evals[0].lines.length === 2);
  assert.equal((await req(S, 'GET', '/api/analysis/spiel-1', null, b)).status, 404); // fremde Analyse unsichtbar
  const list = await json(await req(S, 'GET', '/api/analysis', null, a));
  assert.ok(list.some((x) => x.id === 'spiel-1' && x.status === 'done'));
  assert.equal((await req(S, 'POST', '/api/analysis', { id: 'x', moves: ['e2e4; quit'] }, a)).status, 400);
  assert.equal((await req(S, 'POST', '/api/analysis', { id: '../böse', moves }, a)).status, 400);
});

test('Turnier: anlegen, beitreten, starten, Partien spielen, Tabelle, Analyse für beide', async () => {
  const t1 = await register(S, 'turnier-a'); const t2 = await register(S, 'turnier-b'); const t3 = await register(S, 'turnier-c');
  const group = (await json(await req(S, 'GET', '/api/groups', null, t1)))[0].id;
  let t = await json(await req(S, 'POST', '/api/tournaments', { group, name: 'Weihnachtsturnier', days: 3 }, t1));
  assert.equal(t.status, 'open'); assert.equal(t.players.length, 1);
  assert.equal((await req(S, 'POST', `/api/tournaments/${t.id}/start`, {}, t1)).status, 409); // allein geht nicht
  await json(await req(S, 'POST', `/api/tournaments/${t.id}/join`, {}, t2));
  assert.equal((await req(S, 'POST', `/api/tournaments/${t.id}/start`, {}, t2)).status, 403); // nur Ersteller/Admin
  await json(await req(S, 'POST', `/api/tournaments/${t.id}/join`, {}, t3));
  t = await json(await req(S, 'POST', `/api/tournaments/${t.id}/start`, {}, t1));
  assert.equal(t.status, 'running'); assert.equal(t.games.length, 3);
  assert.equal((await req(S, 'POST', `/api/tournaments/${t.id}/join`, {}, await register(S, 'zu-spaet'))).status, 409);
  // Partien stehen in der Online-Liste, mit Turnierhinweis
  const tok = { [t.players.find((p) => p.name === 'turnier-a').id]: t1, [t.players.find((p) => p.name === 'turnier-b').id]: t2, [t.players.find((p) => p.name === 'turnier-c').id]: t3 };
  const g0 = t.games[0];
  const og = await json(await req(S, 'GET', `/api/online/game/${g0.id}`, null, tok[g0.white.id]));
  assert.equal(og.status, 'active'); assert.equal(og.tournament.name, 'Weihnachtsturnier');
  // Schäfermatt in Partie 1, Aufgabe in den anderen
  const mate = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
  for (const [i, u] of mate.entries()) await json(await req(S, 'POST', `/api/online/game/${g0.id}/move`, { uci: u, ply: i }, tok[i % 2 ? g0.black.id : g0.white.id]));
  for (const g of t.games.slice(1)) {
    await json(await req(S, 'POST', `/api/online/game/${g.id}/move`, { uci: 'd2d4', ply: 0 }, tok[g.white.id]));
    await json(await req(S, 'POST', `/api/online/game/${g.id}/move`, { uci: 'd7d5', ply: 1 }, tok[g.black.id]));
    await json(await req(S, 'POST', `/api/online/game/${g.id}/resign`, {}, tok[g.black.id]));
  }
  t = await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, t2));
  assert.equal(t.status, 'finished'); assert.equal(t.done, 3);
  assert.equal(t.table.reduce((a, r) => a + r.points, 0), 3);
  assert.ok(t.table[0].points >= t.table[1].points);
  // Online-Partie wird für beide Spieler analysiert
  const aid = `online-${g0.id}`;
  const an = await until(async () => { const x = await json(await req(S, 'GET', `/api/analysis/${aid}`, null, tok[g0.black.id])); return x.status === 'done' && x; });
  assert.equal(an.evals.length, mate.length + 1);
  assert.equal((await json(await req(S, 'GET', `/api/analysis/${aid}`, null, tok[g0.white.id]))).status, 'done');
});

test('Verwaltung: Übersicht und Backups nur für den Administrator; Backup wiederherstellen', async () => {
  const chef = await register(S, 'chefin'); const other = await register(S, 'normalo');
  assert.equal((await req(S, 'GET', '/api/admin/stats', null, other)).status, 403);
  const st = await json(await req(S, 'GET', '/api/admin/stats', null, chef));
  assert.ok(st.users.total >= 2 && st.engine.available === true && st.engine.threads === 2);
  assert.ok(st.data.total > 0 && typeof st.system.cpus === 'number' && st.version);
  assert.ok(st.backups.list.length >= 1, 'beim Start wird ein Backup angelegt');
  // Backup jetzt, dann ein Konto anlegen, wiederherstellen -> Konto ist wieder weg
  const b = await json(await req(S, 'POST', '/api/admin/backups', {}, chef));
  assert.match(b.name, /^schachtrainer-.*\.json\.gz$/);
  const dl = await req(S, 'GET', `/api/admin/backups/${b.name}`, null, chef);
  assert.equal(dl.status, 200); assert.ok((await dl.arrayBuffer()).byteLength > 100);
  assert.equal((await req(S, 'GET', `/api/admin/backups/${b.name}`, null, other)).status, 403);
  assert.equal((await req(S, 'GET', '/api/admin/backups/..%2Faccounts.json', null, chef)).status, 404);
  await register(S, 'nach-backup');
  const r = await json(await req(S, 'POST', `/api/admin/backups/${b.name}/restore`, {}, chef));
  assert.equal(r.restart, true); assert.ok(r.safety.includes('vor-wiederherstellung'));
  await S.exited; // Server beendet sich für den Neustart
  S = await start(ENGINE, S.dir);
  assert.equal((await req(S, 'POST', '/api/login', { name: 'nach-backup', password: 'geheim123' })).status, 401);
  assert.equal((await req(S, 'POST', '/api/login', { name: 'chefin', password: 'geheim123' })).status, 200);
});

test('Arena: Wertung mit Siegesserie, automatische Paarung anwesender Spieler, Pause, Live-Bedenkzeit', async () => {
  const { arenaScore } = await import('../../server/tournaments.mjs');
  assert.deepEqual(arenaScore([1, 1, 1, 0.5, 1]), { points: 2 + 2 + 4 + 2 + 2, sheet: [2, 2, 4, 2, 2], fire: false });
  assert.equal(arenaScore([0, 1, 1, 1, 1]).points, 0 + 2 + 2 + 4 + 4);
  const a1 = await register(S, 'arena-a'); const a2 = await register(S, 'arena-b');
  const group = (await json(await req(S, 'GET', '/api/groups', null, a1)))[0].id;
  let t = await json(await req(S, 'POST', '/api/tournaments', { group, name: 'Blitz-Arena', kind: 'arena', tc: '3+2', minutes: 15 }, a1));
  assert.equal(t.kind, 'arena'); assert.equal(t.minutes, 15); assert.equal(t.tcLabel, '3+2');
  await json(await req(S, 'POST', `/api/tournaments/${t.id}/join`, {}, a2));
  await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a1)); await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a2)); // beide anwesend
  t = await json(await req(S, 'POST', `/api/tournaments/${t.id}/start`, {}, a1));
  assert.equal(t.status, 'running'); assert.ok(t.endsAt - t.serverNow > 14 * 60000);
  assert.ok(t.myGame, 'sofort gepaart');
  const g = await json(await req(S, 'GET', `/api/online/game/${t.myGame}`, null, a1));
  assert.equal(g.tc.mode, 'live'); assert.equal(g.tc.base, 180000); assert.equal(g.tournament.arena, true);
  // Partie: Weiß gibt nach dem ersten Zugpaar auf
  const white = g.white.name === 'arena-a' ? a1 : a2; const black = white === a1 ? a2 : a1;
  await json(await req(S, 'POST', `/api/online/game/${g.id}/move`, { uci: 'e2e4', ply: 0 }, white));
  await json(await req(S, 'POST', `/api/online/game/${g.id}/move`, { uci: 'e7e5', ply: 1 }, black));
  await json(await req(S, 'POST', `/api/online/game/${g.id}/resign`, {}, white));
  t = await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a1));
  assert.equal(t.table[0].points, 2); assert.equal(t.table[1].points, 0); assert.equal(t.myGame, null);
  // Pause: wer pausiert, wird nicht gepaart
  t = await json(await req(S, 'POST', `/api/tournaments/${t.id}/pause`, {}, a1));
  assert.equal(t.paused, true);
  await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a2));
  await sleep(3500);
  t = await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a1));
  assert.equal(t.myGame, null, 'pausiert: keine neue Partie');
  t = await json(await req(S, 'POST', `/api/tournaments/${t.id}/pause`, {}, a1));
  await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a2));
  await sleep(3500);
  t = await json(await req(S, 'GET', `/api/tournaments/${t.id}`, null, a1));
  assert.ok(t.myGame, 'weiter: neue Partie');
  await json(await req(S, 'POST', `/api/tournaments/${t.id}/cancel`, {}, a1));
});
