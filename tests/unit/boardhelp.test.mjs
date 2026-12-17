// Bewegungsmuster (Rechtsklick-Pfeile) und hängende Figuren (Coach-Markierung).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { patternSquares, hangingSquares } from '../../js/boardhelp.js';

const sorted = (set) => [...set].sort();

test('Springer: nur L-Sprünge', () => {
  assert.deepEqual(sorted(patternSquares('g1', { type: 'n', color: 'w' })), ['e2', 'f3', 'h3']);
});

test('Läufer und Turm: Linien bis zum Rand, unabhängig von anderen Figuren', () => {
  const b = patternSquares('c1', { type: 'b', color: 'w' });
  assert.ok(b.has('h6') && b.has('a3') && !b.has('c2'));
  const r = patternSquares('a1', { type: 'r', color: 'w' });
  assert.equal(r.size, 14);
  assert.ok(r.has('a8') && r.has('h1') && !r.has('b2'));
});

test('König mit Rochadefeldern, Bauer mit Doppelschritt und Schlagfeldern', () => {
  assert.deepEqual(sorted(patternSquares('e1', { type: 'k', color: 'w' })), ['c1', 'd1', 'd2', 'e2', 'f1', 'f2', 'g1']);
  assert.deepEqual(sorted(patternSquares('e7', { type: 'p', color: 'b' })), ['d6', 'e5', 'e6', 'f6']);
  assert.deepEqual(sorted(patternSquares('a2', { type: 'p', color: 'w' })), ['a3', 'a4', 'b3']);
});

test('Hängende Figuren: angegriffen und ungedeckt', () => {
  // Weißer Springer e5 wird vom Bauern d6 angegriffen und ist ungedeckt; Läufer c4 ist durch nichts angegriffen
  const c = new Chess('4k3/8/3p4/4N3/2B5/8/8/4K3 w - - 0 1');
  assert.deepEqual(hangingSquares(c, 'w'), ['e5']);
  // Mit einem Bauern auf d4 ist der Springer gedeckt
  const d = new Chess('4k3/8/3p4/4N3/2BP4/8/8/4K3 w - - 0 1');
  assert.deepEqual(hangingSquares(d, 'w'), []);
  // Startstellung: nichts hängt
  assert.deepEqual(hangingSquares(new Chess(), 'w'), []);
});
