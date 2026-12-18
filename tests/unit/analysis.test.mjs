// Partieanalyse und Erklärungen ohne Engine: Zugbewertung, Genauigkeit, Speicherform, Phasen, Fehlerursachen, Texte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import {
  moveAccuracy, classifyMove, explainMove, gameAccuracy, estimateRating, packAnalysis, unpackAnalysis,
  phaseOf, motifOf, gameInsights, countClasses,
} from '../../js/analysis.js';
import { describeMove, isHanging, newlyHanging, sentence, pvToSan, uciToSan, explainSolution } from '../../js/explain.js';

const START = new Chess().fen();
/** Bewertung im Format von evalPosition */
const ev = (score, pv = [], more = []) => ({ score, best: pv[0] || null, lines: [{ score, pv }, ...more], terminal: false });
const fenAfter = (fen, uci) => { const c = new Chess(fen); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); return c.fen(); };

test('Genauigkeit pro Zug fällt mit dem Verlust', () => {
  assert.ok(moveAccuracy(0) > 99.9);
  assert.ok(moveAccuracy(10) < moveAccuracy(5));
  assert.equal(moveAccuracy(1000), 0);
  assert.equal(moveAccuracy(-5), moveAccuracy(0), 'negativer Verlust zählt als 0');
});

test('Zugbewertung: Buch, bester, großartig, Patzer, verpasste Chance, brillant', () => {
  const book = classifyMove({ fenBefore: START, uci: 'e2e4', before: ev({ cp: 30 }, ['e2e4']), after: ev({ cp: 30 }, ['e7e5']), sans: ['e4'], index: 0 });
  assert.equal(book.cls, 'book');
  assert.equal(book.color, 'w');

  const best = classifyMove({ fenBefore: START, uci: 'a2a3', before: ev({ cp: 0 }, ['a2a3']), after: ev({ cp: 0 }, ['e7e5']), sans: ['a3'], index: 40 });
  assert.equal(best.cls, 'best');
  assert.equal(best.isBest, true);

  const great = classifyMove({ fenBefore: START, uci: 'a2a3', before: ev({ cp: 0 }, ['a2a3'], [{ score: { cp: -600 }, pv: ['h2h3'] }]), after: ev({ cp: 0 }, ['e7e5']), sans: ['a3'], index: 40 });
  assert.equal(great.cls, 'great', 'einziger guter Zug');

  const blunder = classifyMove({ fenBefore: START, uci: 'a2a3', before: ev({ cp: 0 }, ['e2e4']), after: ev({ cp: -900 }, ['e7e5']), sans: ['a3'], index: 40 });
  assert.equal(blunder.cls, 'blunder');
  assert.ok(blunder.loss > 20);

  const miss = classifyMove({ fenBefore: START, uci: 'a2a3', before: ev({ cp: 400 }, ['e2e4']), after: ev({ cp: 0 }, ['e7e5']), sans: ['a3'], index: 40, prevOppLoss: 25 });
  assert.equal(miss.cls, 'miss');

  // Springeropfer: Sxe5, dxe5 – Material bleibt weg, Stellung trotzdem gut -> brillant
  const fen = 'rnbqkbnr/ppp2ppp/3p4/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3';
  const brill = classifyMove({ fenBefore: fen, uci: 'f3e5', before: ev({ cp: 0 }, ['f3e5']), after: ev({ cp: 0 }, ['d6e5', 'b1c3']), sans: [], index: 40 });
  assert.equal(brill.cls, 'brilliant');
});

test('Erklärung eines Fehlers nennt den besseren Zug und die Fortsetzung', () => {
  const before = ev({ cp: 0 }, ['e2e4', 'e7e5']);
  const after = ev({ cp: -900 }, ['e7e5']);
  const cl = classifyMove({ fenBefore: START, uci: 'a2a3', before, after, sans: ['a3'], index: 40 });
  const text = explainMove({ ...cl, fenBefore: START, fenAfter: fenAfter(START, 'a2a3'), uci: 'a2a3', san: 'a3', before, after });
  assert.match(text, /grober Fehler/);
  assert.match(text, /Besser war <b>e4<\/b>/);
  assert.match(text, /Beste Fortsetzung: 1\. e4 e5/);
});

test('Genauigkeit der Partie und geschätzte Spielstärke', () => {
  const acc = gameAccuracy([{ color: 'w', accuracy: 100 }, { color: 'w', accuracy: 50 }, { color: 'b', accuracy: 10 }], 'w');
  assert.ok(Math.abs(acc - 70.83) < 0.01);
  assert.equal(gameAccuracy([], 'w'), null);
  assert.equal(estimateRating(70), 1100);
  assert.equal(estimateRating(100), 3100);
  assert.equal(estimateRating(null), null);
  assert.deepEqual(countClasses([{ color: 'w', cls: 'best' }, { color: 'w', cls: 'best' }, { color: 'b', cls: 'blunder' }], 'w'), { best: 2 });
});

test('Analyse kompakt speichern und wieder auspacken', () => {
  const ucis = ['e2e4', 'e7e5'];
  const e0 = ev({ cp: 30 }, ['e2e4', 'e7e5']); const e1 = ev({ cp: 25 }, ['e7e5', 'g1f3']); const e2 = ev({ cp: 35 }, ['g1f3']);
  const full = {
    depth: 12, startEval: e0, accuracy: { w: 99, b: 98 }, rating: { w: 2900, b: 2800 },
    moves: [
      { cls: 'book', color: 'w', accuracy: 99.04, loss: 0.04, winBefore: 52.66, winAfter: 52.2, isBest: true, after: e1 },
      { cls: 'book', color: 'b', accuracy: 98.04, loss: 0.5, winBefore: 47.8, winAfter: 47.3, isBest: true, after: e2 },
    ],
  };
  const packed = packAnalysis(full);
  assert.equal(packed.v, 2);
  assert.equal(packed.evals.length, 3);
  assert.equal(packed.moves[0].accuracy, 99);
  assert.equal(packAnalysis(packed), packed, 'schon kompakt');
  const back = unpackAnalysis(JSON.parse(JSON.stringify(packed)), START, ucis);
  assert.deepEqual(back.moves.map((m) => m.san), ['e4', 'e5']);
  assert.equal(back.moves[1].fenBefore, fenAfter(START, 'e2e4'));
  assert.match(back.moves[0].explanation, /Eröffnungszug/);
  assert.deepEqual(back.moves[1].after.score, { cp: 35 });
});

test('Partiephasen', () => {
  assert.equal(phaseOf(START, 0), 'opening');
  assert.equal(phaseOf(START, 30), 'middlegame');
  assert.equal(phaseOf('k7/8/8/8/8/8/8/K6R w - - 0 1', 60), 'endgame');
});

test('Fehlerursachen: Matt zugelassen, Matt übersehen, Eröffnung, kein Fehler', () => {
  const base = { color: 'w', fenBefore: START, fenAfter: fenAfter(START, 'a2a3'), uci: 'a2a3', ply: 2, cls: 'mistake' };
  assert.equal(motifOf({ ...base, before: ev({ cp: 0 }, ['a2a3']), after: ev({ mate: -2 }, ['e7e5']) }), 'allowedMate');
  assert.equal(motifOf({ ...base, before: ev({ mate: 3 }, ['b2b3']), after: ev({ cp: 0 }, ['e7e5']) }), 'missedMate');
  assert.equal(motifOf({ ...base, before: ev({ cp: 50 }, ['b2b3']), after: ev({ cp: -50 }, ['e7e5']) }), 'opening');
  assert.equal(motifOf({ ...base, cls: 'best', before: ev({ cp: 0 }), after: ev({ cp: 0 }) }), null);
});

test('Auswertung aus Sicht des Spielers: Fazit, Schlüsselmomente, Phasen', () => {
  const mv = (ply, color, cls, loss, winBefore, winAfter) => ({ ply, color, cls, loss, winBefore, winAfter, accuracy: moveAccuracy(loss), san: 'e4', fenBefore: START });
  const A = {
    accuracy: { w: 62, b: 80 }, rating: { w: 800, b: 1500 },
    moves: [mv(0, 'w', 'best', 0, 50, 50), mv(1, 'b', 'blunder', 30, 50, 80), mv(2, 'w', 'best', 0, 80, 80), mv(3, 'b', 'best', 0, 20, 20), mv(4, 'w', 'blunder', 40, 80, 40)],
  };
  const r = gameInsights(A, 'w');
  assert.match(r.summary[0], /Durchwachsene Partie: 62\.0 %/);
  assert.ok(r.summary.some((s) => /1 Patzer/.test(s)));
  assert.ok(r.summary.some((s) => /du hast jede Chance genutzt/.test(s)));
  assert.ok(r.summary.some((s) => /Wendepunkt/.test(s)));
  assert.deepEqual(r.keyMoments.map((k) => k.kind), ['chance', 'bad']);
  assert.equal(r.phases.opening.n, 3);
  assert.equal(r.phases.opening.errors, 1);
});

test('Zugbeschreibung: Gabel, Matt, hängende Figuren', () => {
  const fork = describeMove('r3k3/8/8/1N6/8/8/8/6K1 w - - 0 1', 'b5c7');
  assert.ok(fork.some((s) => /Gabel/.test(s)), fork.join(' | '));
  const mate = new Chess(); for (const m of ['f3', 'e5', 'g4']) mate.move(m);
  assert.deepEqual(describeMove(mate.fen(), 'd8h4'), ['setzt Schachmatt']);
  assert.deepEqual(describeMove(START, 'e2e5'), [], 'illegaler Zug');

  const c = new Chess('k7/8/8/3q4/8/8/8/3R3K w - - 0 1');
  assert.equal(isHanging(c, 'd5'), true);
  assert.equal(isHanging(c, 'h1'), false, 'König zählt nicht');
  assert.deepEqual(newlyHanging('k7/8/8/q7/8/8/8/3R3K b - - 0 1', 'a5d5').map((p) => p.square), ['d5']);
});

test('Texte: Sätze, Varianten, SAN', () => {
  assert.equal(sentence(['a', 'b', 'c']), 'A, b und c.');
  assert.equal(sentence(['nur eins']), 'Nur eins.');
  assert.equal(sentence([]), '');
  assert.equal(pvToSan(START, ['e2e4', 'e7e5', 'g1f3']), '1. e4 e5 2. Sf3');
  assert.equal(pvToSan(fenAfter(START, 'e2e4'), ['e7e5', 'g1f3']), '1… e5 2. Sf3');
  assert.equal(pvToSan(START, ['e2e4', 'e7e5'], 8, false), 'e4 e5');
  assert.equal(uciToSan(START, 'g1f3'), 'Nf3');
  assert.equal(uciToSan(START, 'zzzz'), 'zzzz');
});

test('Puzzle-Erklärung: Fehler des Gegners, Lösung, Ergebnis', () => {
  const c = new Chess(); c.move('f3'); c.move('e5');
  const html = explainSolution(c.fen(), ['g2g4', 'd8h4']);
  assert.match(html, /Der Fehler des Gegners:<\/b> g4/);
  assert.match(html, /Schachmatt!/);
});
