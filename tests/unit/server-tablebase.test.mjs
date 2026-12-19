// Endspiel-Datenbank (server/tablebase.mjs): Liste lesen, Dateien laden, abgebrochene fortsetzen, erst vollständig nutzen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTablebase, parseListing } from '../../server/tablebase.mjs';

const FILES = { 'KQvK.rtbw': 'a'.repeat(1000), 'KQvK.rtbz': 'b'.repeat(500), 'KRPvKR.rtbw': 'c'.repeat(3000), 'KRPvKR.rtbz': 'd'.repeat(10) };
const listing = (ext) => `<html><body><h1>Index of /tables/standard/3-4-5-${ext}/</h1><pre><a href="../">../</a>
${Object.keys(FILES).filter((f) => f.endsWith(ext === 'wdl' ? 'w' : 'z')).map((f) => `<a href="${f}">${f}</a>   01-Jan-2020 00:00   ${FILES[f].length}`).join('\n')}
<a href="README.txt">README.txt</a></pre></body></html>`;
const LISTING = listing('wdl') + listing('dtz');

test('Verzeichnisliste: nur Syzygy-Dateien', () => {
  assert.deepEqual(parseListing(LISTING), Object.keys(FILES).sort());
  assert.deepEqual(parseListing('<a href="/x/KBNvK.rtbw?x=1">x</a><a href="evil;rm.rtbw">y</a>'), []);
  assert.deepEqual(parseListing('<a href="sub/KBNvK.rtbw">x</a>'), ['KBNvK.rtbw']);
});

test('Download: alle Dateien, fortsetzen, erst vollständig für die Engine, Admin-Rechte, löschen', async () => {
  let gets = 0; let failOnce = 'KRPvKR.rtbw';
  const srv = createServer((req, res) => {
    const name = decodeURIComponent(req.url.split('/').pop());
    if (req.url.endsWith('/')) { res.end(listing(req.url.includes('wdl') ? 'wdl' : 'dtz')); return; }
    if (req.url.includes('wdl') !== name.endsWith('w')) { res.statusCode = 404; res.end(); return; } // richtiger Ordner
    gets++;
    if (name === failOnce) { failOnce = ''; res.statusCode = 500; res.end(); return; }
    if (!FILES[name]) { res.statusCode = 404; res.end(); return; }
    res.end(FILES[name]);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const host = `http://127.0.0.1:${srv.address().port}/tables`;
  const url = `${host}/3-4-5-wdl/, ${host}/3-4-5-dtz`;
  const dataDir = mkdtempSync(join(tmpdir(), 'schach-tb-'));
  const sent = [];
  const send = (res, status, body) => { sent.push({ status, body }); };
  const tb = createTablebase({ dataDir, send, isAdmin: (u) => u?.name === 'admin', url, log: () => {} });
  try {
    assert.equal(tb.path(), null);
    await tb.download();
    assert.match(tb.status().error, /KRPvKR\.rtbw: 500/, 'Fehler wird gemeldet');
    assert.equal(tb.path(), null, 'unvollständig: Engine nutzt sie noch nicht');
    const before = gets;
    await tb.download();
    assert.equal(gets - before, 1, 'nur die fehlende Datei erneut geladen');
    const st = tb.status();
    assert.deepEqual([st.files, st.expected, st.complete, st.error, st.bytes], [4, 4, true, '', 4510]);
    assert.equal(tb.path(), join(dataDir, 'syzygy'));
    assert.equal(readFileSync(join(dataDir, 'syzygy', 'KRPvKR.rtbw'), 'utf8'), FILES['KRPvKR.rtbw']);
    // Rechte
    const req = (method) => ({ method });
    await tb.handle(req('GET'), {}, '/api/admin/tablebase', { name: 'kind' });
    assert.equal(sent.at(-1).status, 403);
    await tb.handle(req('GET'), {}, '/api/admin/tablebase', { name: 'admin' });
    assert.equal(sent.at(-1).body.complete, true);
    await tb.handle(req('DELETE'), {}, '/api/admin/tablebase', { name: 'admin' });
    assert.equal(sent.at(-1).body.files, 0);
    assert.equal(existsSync(join(dataDir, 'syzygy')), false);
    assert.equal(tb.path(), null);
  } finally { srv.close(); rmSync(dataDir, { recursive: true, force: true }); }
});

test('eigenes Verzeichnis (SYZYGY_PATH): sofort nutzbar, kein Download, nicht löschbar', async () => {
  const own = mkdtempSync(join(tmpdir(), 'schach-tbown-'));
  mkdirSync(own, { recursive: true });
  writeFileSync(join(own, 'KQvK.rtbw'), 'x');
  const sent = [];
  const tb = createTablebase({ dataDir: '/nirgends', send: (res, status, body) => sent.push({ status, body }), isAdmin: () => true, ownPath: own });
  try {
    assert.equal(tb.path(), own);
    await tb.handle({ method: 'POST' }, {}, '/api/admin/tablebase/download', {});
    assert.equal(sent.at(-1).status, 409);
    assert.equal(tb.remove(), false);
    assert.equal(tb.status().own, true);
  } finally { rmSync(own, { recursive: true, force: true }); }
});

test('App: Ergebnis laut Endspiel-Datenbank nur mit Server-Treffern und höchstens 5 Steinen', async () => {
  await import('./_browser.mjs');
  const { tablebaseVerdict, formatScore } = await import('../../js/engine.js');
  const KRPvKR = '8/8/4k3/8/4PK2/8/r7/7R w - - 0 1';
  const res = (score, tb = true) => ({ tb, lines: [{ score }] });
  assert.equal(tablebaseVerdict(KRPvKR, res({ cp: 19980 })), 'Weiß gewinnt');
  assert.equal(tablebaseVerdict(KRPvKR, res({ cp: -19975 })), 'Schwarz gewinnt');
  assert.equal(tablebaseVerdict(KRPvKR, res({ cp: 0 })), 'Remis');
  assert.equal(tablebaseVerdict(KRPvKR, res({ mate: 12 })), 'Weiß gewinnt');
  assert.equal(tablebaseVerdict(KRPvKR, res({ cp: 150 })), null, 'unklar: nichts behaupten');
  assert.equal(tablebaseVerdict(KRPvKR, res({ cp: 0 }, false)), null, 'ohne Datenbank-Treffer');
  assert.equal(tablebaseVerdict('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', res({ cp: 0 })), null);
  assert.equal(formatScore({ cp: 19980 }), '+TB');
  assert.equal(formatScore({ cp: 35 }), '+0.35');
});

test('Server: Züge laut Datenbank (Gewinn zuerst), nur mit Datenbank und höchstens 5 Steinen', async () => {
  const { spawn } = await import('node:child_process');
  const { createServer: netServer } = await import('node:net');
  const port = await new Promise((ok) => { const s = netServer(); s.listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
  const dir = mkdtempSync(join(tmpdir(), 'schach-tbsrv-'));
  const own = join(dir, 'syzygy-own'); mkdirSync(own); writeFileSync(join(own, 'KPvK.rtbw'), 'x');
  const base = `http://127.0.0.1:${port}`;
  const start = (extra) => spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'start1234', STOCKFISH_PATH: process.execPath, STOCKFISH_ARGS: 'tests/fixtures/fake-uci-tb.mjs', ENGINE_THREADS: '1', ...extra }, stdio: 'ignore' });
  const up = async () => { for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/api/health`)).ok) return; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); } };
  const tb = (fen, token) => fetch(`${base}/api/engine/tb`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ fen }) });
  let proc = start({ SYZYGY_PATH: '' });
  try {
    await up();
    const token = (await (await fetch(`${base}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Endspiel', password: 'geheim123', invite: 'start1234' }) })).json()).token;
    const OPP = '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1';
    assert.equal((await tb(OPP, token)).status, 503, 'ohne Datenbank');
    proc.kill(); await new Promise((r) => setTimeout(r, 300));
    proc = start({ SYZYGY_PATH: own });
    await up();
    assert.equal((await (await fetch(`${base}/api/engine`, { headers: { Authorization: `Bearer ${token}` } })).json()).tablebase, true);
    const r = await (await tb(OPP, token)).json();
    assert.equal(r.result, 'win');
    assert.deepEqual(r.moves.map((m) => `${m.uci}:${m.result}`), ['e6d6:win', 'e6f6:win', 'e6f5:draw', 'e6d5:draw']);
    assert.equal((await tb('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', token)).status, 409, 'zu viele Steine');
    assert.equal((await tb('4k3/8/4K3/8/4P3/8/8/8 w - - 0 1', token)).status, 409, 'nicht in der Datenbank');
    assert.equal((await tb('kaputt', token)).status, 400);
  } finally { proc.kill(); rmSync(dir, { recursive: true, force: true }); }
});

test('App: Zug laut Datenbank beurteilen', async () => {
  const { judgeTablebaseMove } = await import('../../js/endgames.js');
  const win = { result: 'win', moves: [{ uci: 'e6d6', result: 'win' }, { uci: 'e6f6', result: 'win' }, { uci: 'e6f5', result: 'draw' }] };
  assert.deepEqual(judgeTablebaseMove(win, 'e6f5'), { kind: 'lostWin', now: 'draw', better: ['e6d6', 'e6f6'] });
  assert.equal(judgeTablebaseMove(win, 'e6d6').kind, 'ok');
  const draw = { result: 'draw', moves: [{ uci: 'e5f4', result: 'draw' }, { uci: 'e5d5', result: 'loss' }] };
  assert.equal(judgeTablebaseMove(draw, 'e5d5').kind, 'lostDraw');
  assert.equal(judgeTablebaseMove(draw, 'e5f4').kind, 'ok');
  assert.equal(judgeTablebaseMove(null, 'e5f4'), null);
  assert.equal(judgeTablebaseMove(draw, 'a1a2'), null, 'unbekannter Zug: nichts behaupten');
});
