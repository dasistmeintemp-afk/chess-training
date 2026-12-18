// Spielmodell (js/game.js): Regeln, Uhr, Partieende, Zurücknehmen, Eröffnungsbuch, Remisangebot – ohne Oberfläche.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { BotGame, START_FEN, replay, canMate, gameEnd, timeoutEnd, scoreFor, takebackPlies, inLine, lineMove, botDrawAnswer, uciOf, toMove } from '../../js/game.js';

const newGame = (extra = {}) => ({ startFen: START_FEN, moves: [], sans: [], userColor: 'w', takebacks: 0, result: null, ...extra });

test('Züge umrechnen und nachspielen', () => {
  assert.deepEqual(toMove('e7e8q'), { from: 'e7', to: 'e8', promotion: 'q' });
  assert.equal(uciOf({ from: 'g1', to: 'f3' }), 'g1f3');
  assert.equal(replay(START_FEN, ['e2e4', 'e7e5']).fen(), 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
  assert.equal(replay(START_FEN, ['e2e4', 'e7e5'], -1).fen(), START_FEN);
  assert.equal(replay(START_FEN, ['e2e4', 'e7e5'], 0).turn(), 'b');
});

test('Partieende: Matt, Patt, ungenügendes Material, laufende Partie', () => {
  const mate = replay(START_FEN, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.deepEqual(gameEnd(mate), { result: '0-1', reason: 'Schachmatt' });
  assert.deepEqual(gameEnd(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), { result: '1/2-1/2', reason: 'Patt' });
  assert.deepEqual(gameEnd(new Chess('8/8/4k3/8/8/3K4/8/8 w - - 0 1')), { result: '1/2-1/2', reason: 'ungenügendes Material' });
  assert.equal(gameEnd(new Chess()), null);
});

test('Mattmaterial und Zeitüberschreitung', () => {
  assert.equal(canMate(new Chess('8/8/4k3/8/8/3K4/8/7N w - - 0 1'), 'w'), false, 'nur ein Springer');
  assert.equal(canMate(new Chess('8/8/4k3/8/8/3K4/8/6BN w - - 0 1'), 'w'), true, 'zwei Leichtfiguren');
  assert.equal(canMate(new Chess('8/8/4k3/8/8/3K4/P7/8 w - - 0 1'), 'w'), true, 'Bauer');
  // Weiß hat keine Zeit mehr, Schwarz nur König -> remis
  assert.deepEqual(timeoutEnd(new Chess('8/8/4k3/8/8/3K4/P7/8 w - - 0 1'), 'w'), { result: '1/2-1/2', reason: 'Zeit abgelaufen, aber kein Mattmaterial' });
  assert.deepEqual(timeoutEnd(new Chess(), 'w'), { result: '0-1', reason: 'Zeit abgelaufen' });
});

test('Punkte aus Sicht einer Farbe', () => {
  assert.equal(scoreFor('1-0', 'w'), 1);
  assert.equal(scoreFor('1-0', 'b'), 0);
  assert.equal(scoreFor('1/2-1/2', 'b'), 0.5);
});

test('Zurücknehmen: eigener Zug + Antwort, sonst nur der eigene', () => {
  assert.equal(takebackPlies('w', 'w', 0), 0);
  assert.equal(takebackPlies('w', 'w', 2), 2);
  assert.equal(takebackPlies('b', 'w', 1), 1, 'Computer hat noch nicht geantwortet');
  assert.equal(takebackPlies('b', 'b', 1), 0, 'als Schwarz vor dem ersten eigenen Zug');
});

test('Eröffnungsbuch: Linie folgen, verlassen, abgeschlossen', () => {
  const line = { moves: [['e4', 'Zentrum'], ['e5', 'Antwort'], ['Nf3', 'Angriff auf e5']] };
  assert.equal(inLine(line, []), true);
  assert.deepEqual(lineMove(line, START_FEN, ['e4', 'e5']), { uci: 'g1f3', san: 'Nf3', expl: 'Angriff auf e5' });
  assert.equal(lineMove(line, START_FEN, ['e4', 'c5']), null, 'verlassen');
  assert.equal(inLine(line, ['e4', 'e5', 'Nf3']), false, 'abgeschlossen');
  assert.equal(lineMove(null, START_FEN, []), null);
});

test('Remisangebot an den Computer', () => {
  assert.equal(botDrawAnswer({ cp: 0 }, 'b', 10), 'early');
  assert.equal(botDrawAnswer({ cp: 10 }, 'w', 30), 'yes');
  assert.equal(botDrawAnswer({ cp: 200 }, 'w', 30), 'no', 'Computer (Weiß) steht besser');
  assert.equal(botDrawAnswer({ cp: 200 }, 'b', 30), 'yes', 'Computer (Schwarz) steht schlechter');
  assert.equal(botDrawAnswer({ mate: -3 }, 'b', 30), 'no', 'Schwarz setzt matt');
});

test('BotGame: Züge, Bedenkzeit, Zuschlag, Ende, Zurücknehmen, Ergebnis', () => {
  const game = newGame({ time: { base: 60000, inc: 2000 }, clocks: { w: 60000, b: 60000 } });
  const m = new BotGame(game, 0);
  assert.equal(m.bot, 'b');
  assert.equal(m.tryMove({ from: 'e2', to: 'e5' }), null, 'illegal');
  m.play('f2f3', 1000);
  m.play('e7e5', 3000);
  assert.deepEqual(game.sans, ['f3', 'e5']);
  assert.deepEqual(game.times, [1000, 2000]);
  assert.equal(game.clocks.w, 62000, 'Zuschlag für Weiß');
  assert.equal(m.end(), null);

  game.cls = ['good', 'best'];
  assert.equal(m.takeback(5000), 2);
  assert.equal(game.moves.length, 0);
  assert.equal(game.cls.length, 0);
  assert.equal(game.takebacks, 1);

  for (const [u, t] of [['f2f3', 1], ['e7e5', 2], ['g2g4', 3], ['d8h4', 4]]) m.play(u, 5000 + t);
  const end = m.end();
  assert.deepEqual(end, { result: '0-1', reason: 'Schachmatt' });
  assert.equal(m.finish(end.result, end.reason, 9000), true);
  assert.equal(m.finish('1-0', 'egal'), false, 'nur einmal');
  assert.equal(game.endedAt, 9000);
  assert.equal(m.score(), 0);
  assert.equal(m.takeback(), 0, 'nach Partieende nicht mehr');
});

test('BotGame: Uhr läuft erst mit dem ersten Zug und endet bei 0', () => {
  const game = newGame({ time: { base: 1000, inc: 0 }, clocks: { w: 1000, b: 1000 } });
  const m = new BotGame(game, 0);
  assert.equal(m.tick(500), null);
  assert.equal(game.clocks.w, 1000, 'vor dem ersten Zug steht die Uhr');
  m.play('e2e4', 600);
  m.lastTick = 600;
  assert.equal(m.tick(1100), null);
  assert.equal(game.clocks.b, 500);
  const end = m.tick(2000);
  assert.equal(game.clocks.b, 0);
  assert.deepEqual(end, { result: '1-0', reason: 'Zeit abgelaufen' });
  // ohne Uhr: nie Zeitüberschreitung
  assert.equal(new BotGame(newGame(), 0).tick(1e9), null);
});
