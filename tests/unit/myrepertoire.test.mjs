// Repertoire aus den eigenen Partien (js/myrepertoire.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseRepertoire, ownGames, slotOf, followed, linesFor } from '../../js/myrepertoire.js';
import { getLine } from '../../js/openings.js';

const g = (userColor, sans, result = '1-0', extra = {}) => ({ id: Math.random(), userColor, sans: sans.split(' '), result, ...extra });

test('Welche Partien zählen und wohin', () => {
  const games = [g('w', 'e4 e5 Nf3 Nc6'), g('b', 'd4 Nf6 c4 g6'), g('b', 'c4 e5 Nc3 Nf6'), g('w', 'e4 e5 Nf3 Nc6', '1-0', { local: true }), g('w', 'e4 e5'), g('w', 'e4 e5 Nf3 Nc6', '1-0', { startFen: '8/8/8/8/8/8/8/K6k w - - 0 1' })];
  assert.equal(ownGames(games).length, 3, 'ohne Zu-zweit, zu kurze und eigene Stellungen');
  assert.equal(slotOf(games[0]), 'white');
  assert.equal(slotOf(games[1]), 'vsD4');
  assert.equal(slotOf(games[2]), null, 'Schwarz gegen 1.c4: kein Platz');
  assert.equal(followed(getLine('italian'), ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']), 4);
  assert.ok(linesFor('vsE4').every((l) => l.moves[0][0] === 'e4'));
});

test('Vorschlag: meistgespielte Linie mit Ergebnis, Abweichung und Fehlern in der Eröffnung', () => {
  const games = [
    g('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6', '1-0'),
    g('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6', '0-1', { analysis: { moves: [{ cls: 'best' }, { cls: 'best' }, { cls: 'best' }, { cls: 'best' }, { cls: 'best' }, { cls: 'best' }, { cls: 'blunder' }] } }),
    g('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6', '1/2-1/2'),
    g('w', 'e4 e5 Nf3 Nc6 Bb5 a6', '1-0'),
    g('b', 'e4 c5 Nf3 d6 d4 cxd4', '0-1'),
    g('b', 'd4 d5 c4 e6', '1/2-1/2'),
  ];
  const r = analyseRepertoire(games);
  assert.equal(r.games, 6);
  const w = r.slots.white;
  assert.equal(w.games, 4);
  assert.deepEqual(w.firstMoves, [{ san: 'e4', n: 4 }]);
  assert.equal(w.suggestion.id, 'italian');
  assert.equal(w.suggestion.games, 3);
  assert.equal(w.suggestion.score, 50, '1 + 0 + ½ von 3');
  assert.deepEqual(w.suggestion.leave, { ply: 6, moveNo: 4, played: 'd3', book: 'c3', count: 2 }, 'Zug 4 meist d3 statt c3');
  assert.equal(w.suggestion.errors, 1);
  assert.equal(w.suggestion.analysed, 1);
  assert.deepEqual(w.lines.map((l) => l.id), ['italian', 'ruy']);
  assert.equal(r.slots.vsE4.suggestion, null, 'nur eine Partie: kein Vorschlag');
  assert.equal(r.slots.vsE4.lines[0].games, 1);
  assert.equal(r.slots.vsD4.lines[0].id, 'qgd');
});

test('Keine passenden Partien: leere Auswertung ohne Vorschläge', () => {
  const r = analyseRepertoire([]);
  assert.equal(r.games, 0);
  for (const s of Object.values(r.slots)) { assert.equal(s.suggestion, null); assert.deepEqual(s.lines, []); }
});
