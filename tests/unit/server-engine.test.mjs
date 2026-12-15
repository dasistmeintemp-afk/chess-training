// Server-Engine: Stockfish-Prozesse auf dem Server (hier die WebAssembly-Engine über tools/sf-wasm-uci.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { validFen } from '../../server/engine.mjs';

const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function start(env) {
  const dir = mkdtempSync(join(tmpdir(), 'schach-engine-'));
  const port = await freePort(); const base = `http://127.0.0.1:${port}`;
  const proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'start1234', ...env }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
  return { dir, base, proc, stop: () => { proc.kill(); rmSync(dir, { recursive: true, force: true }); } };
}
let S; let N;
before(async () => {
  S = await start({ STOCKFISH_PATH: process.execPath, STOCKFISH_ARGS: 'tools/sf-wasm-uci.mjs', ENGINE_THREADS: '2', ENGINE_MAX_MS: '1500' });
  N = await start({ ENGINE_THREADS: '0' });
});
after(() => { S?.stop(); N?.stop(); });
const post = (B, path, body, token) => fetch(B.base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (B, path, token) => fetch(B.base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
const register = async (B, name) => (await (await post(B, '/api/register', { name, password: 'geheim123', invite: 'start1234' })).json()).token;
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('FEN-Prüfung lässt keine UCI-Befehle durch', () => {
  assert.ok(validFen(START));
  assert.ok(!validFen(START + '\nquit'));
  assert.ok(!validFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1 go'));
  assert.ok(!validFen('8/8/8/8/8/8/8/8 w - - 0 1'));
  assert.ok(!validFen('rnbqkbnr/pppppppp/9/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
  assert.ok(!validFen('Pnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
});

test('nur für angemeldete Nutzer', async () => {
  assert.equal((await get(S, '/api/engine')).status, 401);
  assert.equal((await post(S, '/api/engine/eval', { fen: START })).status, 401);
});

test('rechnet eine Stellung mit mehreren Varianten', async () => {
  const t = await register(S, 'rechner');
  let info;
  for (let i = 0; i < 50; i++) { info = await (await get(S, '/api/engine', t)).json(); if (info.available) break; await new Promise((r) => setTimeout(r, 200)); }
  assert.equal(info.available, true);
  assert.equal(info.threads, 2);
  const r = await post(S, '/api/engine/eval', { fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', depth: 10, multipv: 3 }, t);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.lines.length, 3);
  assert.ok(j.bestmove && /^[a-h][1-8][a-h][1-8]/.test(j.bestmove));
  assert.ok(j.lines[0].depth >= 1 && j.lines[0].pv.length >= 1 && j.lines[0].scoreStm);
  // Matt in 1 wird gefunden
  const m = await (await post(S, '/api/engine/eval', { fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', depth: 8 }, t)).json();
  assert.equal(m.bestmove, 'a1a8');
  assert.equal(m.lines[0].scoreStm.mate, 1);
  // ungültige Stellung
  assert.equal((await post(S, '/api/engine/eval', { fen: 'quit' }, t)).status, 400);
  // mehrere gleichzeitig
  const many = await Promise.all(Array.from({ length: 4 }, () => post(S, '/api/engine/eval', { fen: START, depth: 8 }, t)));
  assert.ok(many.every((x) => x.status === 200));
});

test('ohne Engine: Server sagt „nicht verfügbar“, die App rechnet selbst', async () => {
  const t = await register(N, 'ohne');
  const info = await (await get(N, '/api/engine', t)).json();
  assert.equal(info.available, false);
  assert.equal((await post(N, '/api/engine/eval', { fen: START }, t)).status, 503);
});
