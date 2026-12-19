// Partie-Analyse ohne Oberfläche: eigene Versuche, Fehler finden, Besprechung, Varianten, PGN, Namen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { isError, nextMistake, judgeAttempt, guideMoments, guideVerdict, variationOf, playerName, toPgn } from '../../js/reviewlogic.js';

const START = new Chess().fen();
const mv = (extra) => ({ fenBefore: START, color: 'w', before: { best: 'e2e4', score: { cp: 30 }, lines: [] }, ...extra });

test('Fehler erkennen und den nächsten eigenen finden', () => {
  assert.equal(isError('blunder'), true);
  assert.equal(isError('best'), false);
  const moves = [{ color: 'w', cls: 'best' }, { color: 'b', cls: 'blunder' }, { color: 'w', cls: 'mistake' }, { color: 'w', cls: 'inaccuracy' }];
  assert.equal(nextMistake(moves, -1, 'w'), 2);
  assert.equal(nextMistake(moves, 2, 'w'), 3);
  assert.equal(nextMistake(moves, 3, 'w'), -1);
});

test('Eigener Versuch: bester Zug, fast so gut, schlechter, illegal, ohne Bewertung', async () => {
  let asked = 0;
  const engine = (score) => async () => { asked++; return { score }; };
  const best = await judgeAttempt(mv(), { from: 'e2', to: 'e4' }, engine({ cp: 0 }));
  assert.deepEqual([best.ok, best.best, best.san, asked], [true, true, 'e4', 0], 'bester Zug ohne Engine');
  const close = await judgeAttempt(mv(), { from: 'd2', to: 'd4' }, engine({ cp: 25 }));
  assert.deepEqual([close.ok, close.best], [true, false]);
  const worse = await judgeAttempt(mv(), { from: 'f2', to: 'f3' }, engine({ cp: -300 }));
  assert.equal(worse.ok, false);
  assert.deepEqual(worse.score, { cp: -300 });
  assert.equal(await judgeAttempt(mv(), { from: 'e2', to: 'e5' }, engine({ cp: 0 })), null, 'illegal');
  assert.equal(await judgeAttempt(mv(), { from: 'd2', to: 'd4' }, async () => null), null, 'Engine abgebrochen');
  // Matt zählt immer
  const c = new Chess(); for (const m of ['f3', 'e5', 'g4']) c.move(m);
  const mate = await judgeAttempt(mv({ fenBefore: c.fen(), color: 'b', before: { best: 'a7a6', score: { cp: 0 }, lines: [] } }), { from: 'd8', to: 'h4' }, async () => { throw new Error('nicht nötig'); });
  assert.equal(mate.ok, true);
});

test('Besprechung: Momente, in denen ich am Zug war, und Abschluss in Worten', () => {
  const m = (ply, color, cls, loss) => ({ ply, color, cls, loss, winBefore: 50, winAfter: 50 - loss, accuracy: 50, san: 'e4', fenBefore: START, before: { best: 'e2e4' } });
  const A = { accuracy: { w: 60, b: 60 }, rating: { w: null, b: null }, moves: [m(0, 'w', 'blunder', 30), m(1, 'b', 'blunder', 30), m(2, 'w', 'best', 0)] };
  const k = guideMoments(A, 'w');
  assert.deepEqual(k.map((x) => [x.kind, x.quizPly]), [['bad', 0], ['chance', 2]]);
  assert.match(guideVerdict(3, 3), /Stark/);
  assert.match(guideVerdict(2, 3), /Gut!/);
  assert.match(guideVerdict(0, 3), /bis sie sitzen/);
});

test('Variante zum Durchblättern bricht bei ungültigem Zug ab', () => {
  const v = variationOf(START, ['e2e4', 'e7e5', 'e1e5', 'g1f3']);
  assert.deepEqual(v.sans, ['e4', 'e5']);
  assert.equal(v.fens.length, 3);
  assert.equal(v.start, START);
});

test('Namen und PGN', () => {
  const g = { startFen: START, moves: ['e2e4', 'e7e5'], userColor: 'w', botId: 'b1', result: '1-0', startedAt: Date.UTC(2026, 0, 5, 12) };
  assert.equal(playerName(g, 'w'), 'Du');
  assert.match(playerName(g, 'b'), /\(\d+\)$/, 'Computer mit Elo');
  assert.equal(playerName({ ...g, opponent: 'Ben (1500)' }, 'b', true), 'Ben');
  assert.equal(playerName({ ...g, players: { w: 'Anna', b: 'Ben' } }, 'w'), 'Anna');
  const pgn = toPgn(g);
  assert.match(pgn, /\[Event "CoaChess"\]/);
  assert.match(pgn, /\[Date "2026\.01\.05"\]/);
  assert.match(pgn, /\[White "Ich"\]/);
  assert.match(pgn, /1\. e4 e5 1-0/);
  assert.match(toPgn({ ...g, external: 'lichess' }), /\[Event "Lichess"\]/);
});

test('Eigene Variante: anhängen, mitten drin abzweigen, ungültige Züge, Übergabe ans Analysebrett', async () => {
  const { extendVariation, startVariation, variationBoardState } = await import('../../js/reviewlogic.js');
  let v = startVariation(START, -1);
  v = extendVariation(v, { from: 'e2', to: 'e4' });
  v = extendVariation(v, 'e5');
  v = extendVariation(v, 'Nf3');
  assert.deepEqual(v.sans, ['e4', 'e5', 'Nf3']);
  assert.equal(v.idx, 3);
  assert.equal(v.explore, true);
  assert.equal(extendVariation(v, { from: 'e1', to: 'e3' }), null, 'ungültig');
  // zwei Halbzüge zurück und anders weiter: der Rest der Variante fällt weg
  v = extendVariation({ ...v, idx: 1 }, 'c5');
  assert.deepEqual(v.ucis, ['e2e4', 'c7c5']);
  assert.equal(v.fens.length, 3);
  const st = variationBoardState({ ...v, idx: 1 });
  assert.equal(st.fen, START);
  assert.deepEqual(st.tree, { u: null, c: [{ u: 'e2e4', c: [{ u: 'c7c5', c: [] }] }] });
  assert.deepEqual(st.path, ['e2e4']);
});
