import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { maia3Policy, setMaia3Loader } from '../../js/maia3.js';

const dir = fileURLToPath(new URL('../../engine/maia3/', import.meta.url));
setMaia3Loader(async (p) => { const b = readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, dir);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('Grundstellung: e4 oder d4 vorn, Wahrscheinlichkeiten summieren sich zu 1', async () => {
  const r = await maia3Policy(1500, 1500, START, []);
  assert.equal(r.length, 20);
  assert.ok(['e2e4', 'd2d4'].includes(r[0].uci), r[0].uci);
  assert.ok(Math.abs(r.reduce((s, m) => s + m.p, 0) - 1) < 1e-6);
});

test('Wie das PyTorch-Original (Referenzwerte aus tools/maia3-export.py-Umgebung)', async () => {
  // Italienisch nach 5…d6, Schwarz und Weiß je mit eigener Wertung: Rochade ist der typische Zug
  const it = await maia3Policy(1500, 1500, START, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'c2c3', 'g8f6', 'd2d3', 'd7d6']);
  assert.ok(it.find((m) => m.uci === 'e1g1').p > 0.1, 'kurze Rochade beliebt');
  // Schwarz am Zug wandelt um: Dame vor Springer (Brett wird für Schwarz gespiegelt)
  const pr = await maia3Policy(1300, 1300, '8/8/8/8/8/2K5/p7/4k3 b - - 0 1', []);
  assert.equal(pr[0].uci, 'a2a1q');
  assert.ok(pr.find((m) => m.uci === 'a2a1q').p > 10 * pr.find((m) => m.uci === 'a2a1n').p);
});

test('Die Wertung wirkt: Ein Starker schlägt die hängende Dame sicherer als ein Anfänger', async () => {
  // 1.e4 e5 2.Dh5 Sc6 3.Lc4 Sf6?? – nein: hier hängt die weiße Dame auf h5 nach 3...g6? Einfacher: Dame auf d5 ungedeckt
  const fen = 'rnb1kbnr/pppp1ppp/8/3qp3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3';
  const weak = await maia3Policy(500, 500, fen, []); const strong = await maia3Policy(1900, 1900, fen, []);
  const p = (r) => r.find((m) => m.uci === 'e4d5').p;
  assert.ok(p(strong) > 0.8, `stark ${p(strong)}`);
  assert.ok(p(strong) > p(weak), `stark ${p(strong)} > schwach ${p(weak)}`);
});
