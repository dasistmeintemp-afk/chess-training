import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { nullMoveFen, threatFrom, offlineAnswer, positionContext, evalWords } from '../../js/positioncoach.js';

// 1.e4 e5 2.Lc4 Sc6 3.Dh5 – Schwarz am Zug, Weiß droht Dxf7 matt
const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3';

test('Drohung: Null-Zug-Stellung, Matt-Drohung erkannt, harmlose Züge nicht', () => {
  assert.equal(nullMoveFen(FEN).split(' ')[1], 'w');
  assert.equal(nullMoveFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'), null); // im Schach: kein Null-Zug
  const t = threatFrom(FEN, { score: { cp: 20 } }, { pv: ['h5f7'], score: { mate: 1 } });
  assert.equal(t.uci, 'h5f7');
  assert.match(t.text, /^Weiß droht Dxf7#/);
  assert.equal(threatFrom(FEN, { score: { cp: 20 } }, { pv: ['a2a3'], score: { cp: 40 } }), null);
});

test('Antworten ohne KI und Kontext für die KI', () => {
  const lines = [{ pv: ['g7g6', 'h5f3', 'g8f6'], score: { cp: 30 } }, { pv: ['d8e7'], score: { cp: 40 } }, { pv: ['d8f6'], score: { cp: 45 } }];
  const threat = { uci: 'h5f7', san: 'Dxf7#', text: 'Weiß droht Dxf7# – setzt matt.' };
  const d = { fen: FEN, lines, threat, played: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5'] };
  assert.match(offlineAnswer('threat', d).join(' '), /droht Dxf7#.*g6/);
  const def = offlineAnswer('defend', d).join(' ');
  assert.match(def, /Am stärksten ist g6/); assert.match(def, /Ebenfalls spielbar: De7, Df6/);
  assert.match(offlineAnswer('eval', d).join(' '), /ausgeglichen|etwas besser/);
  assert.ok(offlineAnswer('plan', d).length >= 2);
  assert.match(offlineAnswer('threat', { ...d, threat: null }).join(' '), /nichts Unmittelbares/);
  const ctx = positionContext(d);
  assert.match(ctx, /Am Zug: Schwarz/); assert.match(ctx, /Gespielte Züge: e4 e5 Lc4 Sc6 Dh5/); assert.match(ctx, /Drohung der Gegenseite: Weiß droht/);
  assert.equal(evalWords({ mate: -2 }), 'Schwarz setzt in 2 Zügen matt');
  assert.equal(evalWords({ cp: 250 }), 'Weiß steht auf Gewinn');
});
