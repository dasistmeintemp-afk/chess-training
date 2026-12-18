// Stellungseditor (js/editor.js): Figurenstellung lesen/schreiben, Rochaderechte, Prüfung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePlacement, placementOf, castlingPossible, buildFen, positionProblems, isPlayable, START_PLACEMENT, EMPTY } from '../../js/editor.js';

test('Figurenstellung lesen und schreiben', () => {
  const m = parsePlacement(START_PLACEMENT);
  assert.equal(m.size, 32);
  assert.equal(m.get('e1'), 'K');
  assert.equal(m.get('d8'), 'q');
  assert.equal(placementOf(m), START_PLACEMENT);
  assert.equal(placementOf(new Map()), EMPTY);
  assert.equal(placementOf(new Map([['a1', 'R'], ['h8', 'k']])), '7k/8/8/8/8/8/8/R7');
});

test('Rochaderechte nur, wenn König und Turm auf den Ausgangsfeldern stehen', () => {
  assert.deepEqual(castlingPossible(START_PLACEMENT), { K: true, Q: true, k: true, q: true });
  assert.deepEqual(castlingPossible('r3k3/8/8/8/8/8/8/4K2R'), { K: true, Q: false, k: false, q: true });
  const all = { K: true, Q: true, k: true, q: true };
  assert.equal(buildFen({ placement: START_PLACEMENT, turn: 'w', castling: all }), `${START_PLACEMENT} w KQkq - 0 1`);
  assert.equal(buildFen({ placement: 'r3k3/8/8/8/8/8/8/4K2R', turn: 'b', castling: all }), 'r3k3/8/8/8/8/8/8/4K2R b Kq - 0 1');
  assert.equal(buildFen({ placement: '4k3/8/8/8/8/8/8/4K3', turn: 'w' }), '4k3/8/8/8/8/8/8/4K3 w - - 0 1');
});

test('Prüfung: Könige, Bauern auf der Grundreihe, Schach beim Gegner, zu viele Figuren', () => {
  assert.deepEqual(positionProblems('4k3/8/8/8/8/8/8/4K3 w - - 0 1'), []);
  assert.equal(isPlayable(`${START_PLACEMENT} w KQkq - 0 1`), true);
  assert.deepEqual(positionProblems(`${EMPTY} w - - 0 1`), ['Weiß braucht einen König.', 'Schwarz braucht einen König.']);
  assert.match(positionProblems('4k3/8/8/8/8/8/8/3KK3 w - - 0 1')[0], /mehr als einen König/);
  assert.match(positionProblems('4k3/8/8/8/8/8/8/P3K3 w - - 0 1')[0], /Bauern/);
  assert.deepEqual(positionProblems('4k3/4Q3/8/8/8/8/8/4K3 w - - 0 1'), ['Schwarz steht im Schach, ist aber nicht am Zug.']);
  assert.deepEqual(positionProblems('4k3/4Q3/8/8/8/8/8/4K3 b - - 0 1'), [], 'Schwarz am Zug im Schach ist erlaubt');
  assert.match(positionProblems('4k3/8/PPPPPPPP/P7/8/8/8/4K3 w - - 0 1').join(' '), /acht Bauern/);
});
