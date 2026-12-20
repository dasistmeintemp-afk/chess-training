// Auswertungen über viele Partien (js/statinsights.js) und Spielstärke/Fehler-Liste der Analyse (js/reviewlogic.js).
import './_browser.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointsOf, performanceSeries, openingFamily, openingStats, phaseStats, timePressureStats } from '../../js/statinsights.js';
import { retryMoments, performanceText } from '../../js/reviewlogic.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('Punkte und Eröffnungsfamilien', () => {
  assert.equal(pointsOf({ result: '1-0', userColor: 'w' }), 1);
  assert.equal(pointsOf({ result: '1-0', userColor: 'b' }), 0);
  assert.equal(pointsOf({ result: '1/2-1/2', userColor: 'b' }), 0.5);
  assert.equal(pointsOf({ result: null }), null);
  assert.equal(openingFamily('Sizilianisch: Najdorf, englischer Angriff'), 'Sizilianisch');
  assert.equal(openingFamily('Damengambit (abgelehnt)'), 'Damengambit');
});

test('Eröffnungen: je Farbe, ab 2 Partien, häufigste zuerst', () => {
  const g = (opening, userColor, result, acc) => ({ opening, userColor, result, analysis: acc ? { accuracy: { [userColor]: acc } } : null });
  const list = openingStats([g('Italienisch: A', 'w', '1-0', 80), g('Italienisch: B', 'w', '0-1', 60), g('Italienisch', 'w', '1/2-1/2'), g('Italienisch', 'b', '1-0'), g('Caro-Kann', 'b', '0-1'), g('Caro-Kann', 'b', '0-1'), g('Solo', 'w', '1-0')]);
  assert.deepEqual(list.map((x) => [x.name, x.color, x.n, Math.round(x.score), x.acc]), [['Italienisch', 'w', 3, 50, 70], ['Caro-Kann', 'b', 2, 100, null]]);
});

test('Gespielte Stärke: Verlauf und Schnitt der letzten 5', () => {
  const gs = [900, 1000, 1100, 1200, 1300, 1400].map((r, i) => ({ userColor: 'w', startedAt: i, analysis: { rating: { w: r } } }));
  gs.push({ userColor: 'w', analysis: { rating: { w: null } } });
  const s = performanceSeries(gs);
  assert.equal(s.points.length, 6);
  assert.equal(s.recentAvg, 1200);
  assert.equal(performanceSeries([]).recentAvg, null);
});

test('Partiephasen und Zeitnot', () => {
  const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
  const am = moves.map((_, i) => ({ color: i % 2 ? 'b' : 'w', cls: i === 2 ? 'blunder' : 'good', accuracy: i === 2 ? 20 : 100 }));
  const g = { startFen: START, moves, userColor: 'w', result: '0-1', reason: 'Zeit abgelaufen', time: { base: 300000, inc: 0 }, times: [280000, 1000, 1000, 1000], analysis: { moves: am } };
  const ph = phaseStats([g]);
  assert.deepEqual([ph.opening.n, ph.opening.acc, ph.opening.errors, ph.middlegame.n], [2, 60, 1, 0]);
  const tp = timePressureStats([g]);
  // Grundzeit 5 Min., Zeitnot unter 30 s: der 2. eigene Zug kommt nach 280 s Bedenkzeit -> Zeitnot
  assert.deepEqual([tp.games, tp.lostOnTime, tp.rest.n, tp.low.n, tp.low.bad], [1, 1, 1, 1, 1]);
  assert.equal(timePressureStats([{ ...g, time: null }]).games, 0, 'ohne Uhr nicht');
});

test('Analyse: alle eigenen Fehler der Reihe nach, Stärke in Worten', () => {
  const A = { moves: [
    { color: 'w', cls: 'blunder', before: { best: 'e2e4' } }, { color: 'b', cls: 'mistake', before: { best: 'e7e5' } },
    { color: 'w', cls: 'inaccuracy', before: { best: 'a2a3' } }, { color: 'w', cls: 'miss', before: { best: 'b2b3' } }, { color: 'w', cls: 'mistake', before: null },
  ] };
  assert.deepEqual(retryMoments(A, 'w').map((x) => x.quizPly), [0, 3]);
  assert.deepEqual(performanceText(1350, { myElo: 1200 }), { title: 'Gespielt wie ≈ 1350', sub: '150 über deiner Wertung', up: true });
  assert.equal(performanceText(1180, { myElo: 1200 }).sub, 'etwa auf deiner Wertung');
  assert.equal(performanceText(900, { oppElo: 1200 }).sub, '300 unter der Stärke deines Gegners');
  assert.equal(performanceText(null), null);
});

test('Eröffnungen: passendes Training je Partie und Gruppe', async () => {
  const { trainingForGame } = await import('../../js/statinsights.js');
  const it = { userColor: 'w', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'] };
  assert.deepEqual(trainingForGame(it), { href: '#/opening/italian', label: 'Linie üben' });
  assert.equal(trainingForGame({ ...it, userColor: 'b' })?.href === '#/opening/italian', false, 'nur Linien der eigenen Farbe');
  // Stafford-Gambit des Gegners: Konter-Training für Weiß
  const st = { userColor: 'w', sans: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6', 'Nxc6', 'dxc6'] };
  assert.deepEqual(trainingForGame(st), { href: '#/konter/k-stafford', label: 'Konter üben' });
  assert.equal(trainingForGame({ userColor: 'w', sans: ['a3', 'h6', 'h3', 'a6'] }), null);
  const rows = openingStats([{ ...it, opening: 'Italienisch – Giuoco Piano', result: '0-1' }, { ...it, opening: 'Italienisch – Zweispringer', result: '1-0' }]);
  assert.deepEqual([rows[0].name, rows[0].n, rows[0].training.href], ['Italienisch', 2, '#/opening/italian']);
});
