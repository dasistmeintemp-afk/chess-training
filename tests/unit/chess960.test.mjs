import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { backRank960, fen960 } from '../../js/chess960.js';

test('Chess960: Nr. 518 ist die Grundstellung, alle 960 Stellungen gültig und verschieden', () => {
  assert.equal(backRank960(518), 'RNBQKBNR');
  assert.equal(backRank960(0), 'BBQNNRKR');
  const seen = new Set();
  for (let n = 0; n < 960; n++) {
    const r = backRank960(n);
    seen.add(r);
    const b = [...r].map((c, i) => [c, i]).filter(([c]) => c === 'B').map(([, i]) => i % 2);
    assert.notEqual(b[0], b[1], `Läufer verschiedenfarbig (${r})`);
    const k = r.indexOf('K'); assert.ok(r.indexOf('R') < k && r.lastIndexOf('R') > k, `König zwischen den Türmen (${r})`);
    assert.equal([...r].sort().join(''), 'BBKNNQRR');
  }
  assert.equal(seen.size, 960);
  const c = new Chess(fen960(123));
  assert.ok(c.moves().length >= 16 && c.turn() === 'w'); // gültige Stellung, Weiß am Zug
  assert.equal(c.fen().split(' ')[2], '-');
});
