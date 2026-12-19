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
