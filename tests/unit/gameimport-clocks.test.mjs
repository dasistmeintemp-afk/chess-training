// Uhrzeiten importierter Partien (Lichess `clocks`, chess.com `[%clk]`) und Zeitnot-Auswertung mit ihnen.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { timesFromClocks, pgnClocks, buildGame, saveImported } from '../../js/gameimport.js';
import { timePressureStats } from '../../js/statinsights.js';
import { store } from '../../js/storage.js';

beforeEach(() => localStorage.clear());
const PL = { white: { name: 'ich' }, black: { name: 'du' }, me: 'ich', result: '1-0', site: 'lichess', extId: 'x1' };
const SANS = ['e4', 'e5', 'Nf3', 'Nc6'];

test('Bedenkzeit aus Restzeiten (mit Inkrement); unpassende Angaben verwerfen', () => {
  const time = { base: 180000, inc: 2000 };
  assert.deepEqual(timesFromClocks([181000, 179500, 170000, 160000], time, 4), [1000, 2500, 13000, 21500]);
  assert.equal(timesFromClocks([181000], time, 4), null, 'falsche Länge');
  assert.equal(timesFromClocks([1, 2, 3, NaN], time, 4), null);
  assert.equal(timesFromClocks([1, 2, 3, 4], { base: 0, inc: 0 }, 4), null, 'ohne Uhr');
});

test('chess.com-PGN: Zeitkontrolle und [%clk]; Fernschach ohne Uhr', () => {
  const pgn = '[TimeControl "600"]\n\n1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57.5]} 2. Nf3 {[%clk 1:00:00]} *';
  assert.deepEqual(pgnClocks(pgn), { time: { base: 600000, inc: 0 }, clk: [598000, 597500, 3600000] });
  assert.equal(pgnClocks('[TimeControl "1/86400"]\n\n1. e4 *'), null);
  assert.equal(pgnClocks('1. e4 *'), null);
});

test('Import: Partie bekommt Uhr und Zugzeiten; früher ohne Uhr importierte werden ergänzt', () => {
  const time = { base: 60000, inc: 0 };
  const g = buildGame({ ...PL, sans: SANS, time, clk: [59000, 58000, 50000, 40000] });
  assert.deepEqual([g.time, g.times], [time, [1000, 2000, 9000, 18000]]);
  const noClock = buildGame({ ...PL, sans: SANS });
  assert.equal(noClock.times, undefined);
  assert.equal(saveImported([noClock]), 1);
  assert.equal(saveImported([g]), 0, 'nicht doppelt');
  const saved = store.games().find((x) => x.extId === 'x1');
  assert.deepEqual(saved.times, [1000, 2000, 9000, 18000], 'Zugzeiten nachgetragen');
  assert.equal(saved.id, noClock.id, 'dieselbe Partie');
});

test('Zeitnot: Online-Partien – die Uhr läuft erst ab dem dritten Halbzug', () => {
  const am = (n) => Array.from({ length: n }, (_, i) => ({ color: i % 2 ? 'b' : 'w', cls: 'good', accuracy: 90 }));
  // Weiß wartet 70 s vor dem ersten Zug (zählt online nicht), danach 5 s je Zug: nie in Zeitnot (Grundzeit 60 s)
  const g = { online: true, userColor: 'w', result: '1-0', time: { base: 60000, inc: 0 }, times: [70000, 1000, 5000, 1000, 5000, 1000], analysis: { moves: am(6) } };
  assert.deepEqual([timePressureStats([g]).low.n, timePressureStats([g]).rest.n], [0, 3]);
  // dieselben Zeiten gegen den Computer: der erste Zug kostet Zeit -> danach Zeitnot
  assert.equal(timePressureStats([{ ...g, online: false }]).low.n, 2);
});
