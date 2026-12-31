import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { maiaPolicy, setMaiaLoader, maiaLevel, encode, MAIA_LEVELS } from '../../js/maia.js';

const dir = fileURLToPath(new URL('../../engine/maia/', import.meta.url));
setMaiaLoader(async (p) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, dir);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('Stufe: nächstgelegenes Netz, darunter das kleinste', () => {
  assert.deepEqual(MAIA_LEVELS, [1100, 1300, 1500, 1700, 1900]);
  assert.equal(maiaLevel(400), 1100); assert.equal(maiaLevel(1450), 1500); assert.equal(maiaLevel(2400), 1900);
});

test('Kodierung: Sicht der Seite am Zug, Rochaderechte, leere Vorgeschichte ab Grundstellung', () => {
  const p = encode([START]);
  const at = (plane, sq) => p[plane * 64 + sq];
  assert.equal(at(0, 8), 1, 'eigener Bauer a2'); assert.equal(at(5, 4), 1, 'eigener König e1'); assert.equal(at(11, 60), 1, 'gegnerischer König e8');
  assert.equal(p.slice(13 * 64, 104 * 64).some((v) => v), false, 'keine erfundene Vorgeschichte');
  for (const k of [104, 105, 106, 107, 111]) assert.equal(at(k, 0), 1);
  assert.equal(at(108, 0), 0, 'Weiß am Zug');
  // Schwarz am Zug: Brett gespiegelt, eigene Figuren = schwarze
  const b = encode([START, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1']);
  assert.equal(b[5 * 64 + 4], 1, 'schwarzer König steht aus eigener Sicht auf e1');
  assert.equal(b[6 * 64 + 4 * 8 + 4], 1, 'weißer Bauer e4 erscheint gespiegelt auf e5');
  assert.equal(b[(13 + 6) * 64 + 6 * 8 + 4], 1, 'Vorstellung: weißer Bauer noch auf e2 (gespiegelt e7)');
  assert.equal(b[108 * 64], 1, 'Schwarz am Zug');
});

test('Grundstellung: wie Menschen um 1500 – e4 oder d4 vorn, Wahrscheinlichkeiten summieren sich zu 1', async () => {
  const r = await maiaPolicy(1500, START, []);
  assert.equal(r.length, 20);
  assert.ok(['e2e4', 'd2d4'].includes(r[0].uci), r[0].uci);
  assert.ok(Math.abs(r.reduce((s, m) => s + m.p, 0) - 1) < 1e-6);
});

test('Rochade und Umwandlung werden richtig zugeordnet', async () => {
  // Italienisch: kurze Rochade ist bei Menschen sehr beliebt
  const it = await maiaPolicy(1500, START, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6']);
  const castle = it.find((m) => m.uci === 'e1g1');
  assert.ok(castle && castle.p > 0.1, `O-O ${castle?.p}`);
  // Schwarz am Zug wandelt um: Dame klar vor Springer
  const pr = await maiaPolicy(1300, '8/8/8/8/8/2K5/p7/4k3 b - - 0 1', []);
  const q = pr.find((m) => m.uci === 'a2a1q'); const n = pr.find((m) => m.uci === 'a2a1n');
  assert.equal(pr[0].uci, 'a2a1q');
  assert.ok(q.p > 10 * n.p);
});
