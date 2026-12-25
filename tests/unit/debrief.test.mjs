import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { gameDebrief, debriefContext } from '../../js/debrief.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const mv = (ply, cls, extra = {}) => ({ ply, color: ply % 2 ? 'b' : 'w', cls, accuracy: ['mistake', 'blunder', 'miss'].includes(cls) ? 30 : 95, loss: 0, winBefore: 55, winAfter: 55, san: 'Nf3', fenBefore: START, ...extra });

test('Nachbesprechung: größter Fehler, Positives, Tipp passend zum Fehlermotiv', () => {
  const moves = [];
  for (let i = 0; i < 30; i++) moves.push(mv(i, 'good'));
  moves[10] = mv(10, 'mistake', { winBefore: 60, winAfter: 40, motif: 'missedFork', explanation: '<b>Besser</b> war Sd5.' });
  moves[20] = mv(20, 'blunder', { winBefore: 70, winAfter: 10, motif: 'hanging', san: 'Qh5', explanation: 'Die Dame hängt.' });
  moves[24] = mv(24, 'great', { san: 'Rxe7' });
  const A = { moves, accuracy: { w: 80, b: 70 }, rating: {} };
  const d = gameDebrief(A, 'w');
  assert.equal(d.errors, 2);
  assert.equal(d.points.length, 3);
  assert.equal(d.points[0].kind, 'bad');
  assert.equal(d.points[0].ply, 20); // der größere Einbruch (60 Punkte)
  assert.match(d.points[0].title, /11\. Dh5/); // deutsche Notation
  assert.match(d.points[0].text, /60 Prozentpunkte.*Die Dame hängt/);
  assert.equal(d.points[1].kind, 'good');
  assert.match(d.points[1].title, /13\. Txe7/);
  assert.equal(d.points[2].kind, 'tip');
  assert.ok(d.points[2].link?.href.startsWith('#/'));
  const ctx = debriefContext(A, { result: '0-1', reason: 'Matt' }, 'w');
  assert.match(ctx, /Weiß, Ergebnis: verloren \(Matt\)/);
  assert.match(ctx, /Figur hängen gelassen/);
  assert.doesNotMatch(ctx, /<b>/);
});

test('Nachbesprechung ohne Fehler: lobt und schlägt einen stärkeren Gegner vor', () => {
  const moves = []; for (let i = 0; i < 24; i++) moves.push(mv(i, 'good'));
  const d = gameDebrief({ moves, accuracy: { w: 92 }, rating: {} }, 'w');
  assert.equal(d.errors, 0);
  assert.equal(d.points[0].kind, 'good');
  assert.equal(d.points.at(-1).kind, 'tip');
  assert.equal(d.points.at(-1).link.href, '#/play');
});
