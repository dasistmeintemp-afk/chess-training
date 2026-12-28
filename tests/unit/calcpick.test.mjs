import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickFresh, calcSeen, markCalcSeen, SEEN_MAX } from '../../js/calcpick.js';

const mk = (n, rating = 1000, len = 4) => Array.from({ length: n }, (_, i) => ({ id: i + 1, rating: rating + (i % 50) - 25, moves: Array(len).fill('e2e4') }));

test('keine Wiederholung: 200 Aufgaben hintereinander sind alle verschieden', () => {
  const all = mk(2000);
  const ids = new Set();
  for (let i = 0; i < 200; i++) { const p = pickFresh(all, { rating: 1000, minMoves: 4, seen: calcSeen('calc') }); ids.add(p.id); markCalcSeen('calc', p.id); }
  assert.equal(ids.size, 200);
});

test('Mindestlänge, wachsender Bereich, alles gesehen = am längsten nicht gesehene', () => {
  const all = [...mk(5, 1000, 2), { id: 99, rating: 1500, moves: Array(6).fill('e2e4') }];
  assert.equal(pickFresh(all, { rating: 1000, minMoves: 4 }).id, 99); // nur dieses ist lang genug, Bereich wächst
  const small = mk(3);
  assert.equal(pickFresh(small, { rating: 1000, seen: [2, 3, 1] }).id, 2);
  for (let i = 0; i < SEEN_MAX + 20; i++) markCalcSeen('visual', 10000 + i);
  assert.equal(calcSeen('visual').length, SEEN_MAX);
  assert.equal(calcSeen('visual')[0], 10020);
});
