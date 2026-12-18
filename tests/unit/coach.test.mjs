// Coach (js/coach.js) mit erfundenen Engine-Bewertungen: Tipps, Drohungen, Kandidaten, Zugbewertung, Lernpartie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import {
  winDiff, hangingWarning, bookHint, engineHint, nullMoveFen, findThreat, threatFrom, candidateGrade, gradeCandidates,
  bookFeedback, rateMove, botMoveNote, guideTip, guideSummary,
} from '../../js/coach.js';
import { clearEvalMemo } from '../../js/analysis.js';

const START = new Chess().fen();
const ev = (score, pv = [], more = []) => ({ score, best: pv[0] || null, lines: [{ score, pv, depth: 12 }, ...more], terminal: false });
/** Engine-Attrappe: feste Antworten je Stellung (nach FEN), sonst ausgeglichen */
const fakeEngine = (map) => async (fen) => map[fen] ?? ev({ cp: 0 }, []);
const after = (fen, ...ucis) => { const c = new Chess(fen); for (const u of ucis) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c.fen(); };

test('Gewinnchance-Unterschied und Warnung vor hängenden Figuren', () => {
  assert.equal(winDiff({ cp: 0 }, { cp: 0 }), 0);
  assert.equal(winDiff({ mate: 2 }, { mate: -2 }), 100);
  assert.ok(winDiff({ cp: 300 }, { cp: 0 }) > 20);
  assert.match(hangingWarning(new Chess('k7/8/8/3q4/8/8/8/3R3K b - - 0 1'), 'b'), /die Dame auf d5 ist bedroht/);
  assert.equal(hangingWarning(new Chess(), 'w'), '');
});

test('Tipps: Buchzug und bester Engine-Zug mit Plan und Pfeilen', () => {
  const b = bookHint(START, { uci: 'g1f3', san: 'Nf3', expl: 'Entwickelt.' });
  assert.match(b.html1, /den Springer von g1/);
  assert.match(b.html, /Buchzug: <span class="mv-ref" data-uci="g1f3">Sf3/);
  assert.deepEqual(b.arrows, [{ uci: 'g1f3', brush: 'blue' }]);

  const e = ev({ cp: 30 }, ['e2e4', 'e7e5', 'g1f3'], [{ score: { cp: 25 }, pv: ['d2d4'] }]);
  const t = engineHint(START, e);
  assert.equal(t.san, 'e4');
  assert.match(t.html, /Plan: 1\. e4 e5 2\. Sf3/);
  assert.match(t.html, /Ebenfalls gut: .*d4/);
  assert.deepEqual(t.arrows.map((a) => a.brush), ['green', 'paleGreen']);
  assert.equal(engineHint(START, { lines: [] }), null);
});

test('Drohungen: Nullzug, Schach, keine Drohung, Drohung mit Begründung', async () => {
  assert.equal(nullMoveFen(START).split(' ')[1], 'b');
  // Schwarz am Zug im Schach -> Nullzug ginge nicht
  const check = after(START, 'e2e4', 'f7f6', 'd1h5');
  assert.match((await findThreat(check, 'Bot', fakeEngine({}))).html, /im Schach/);

  const fen = START;
  const nfen = nullMoveFen(fen);
  const none = await findThreat(fen, 'Bot', fakeEngine({ [fen]: ev({ cp: 0 }, ['e2e4']), [nfen]: ev({ cp: -20 }, ['e7e5']) }));
  assert.equal(none.uci, null);
  assert.match(none.html, /Keine akute Drohung/);

  const f3 = after(START, 'f2f3', 'e7e5');
  const t = threatFrom(f3, nullMoveFen(f3), ev({ cp: 0 }), ev({ mate: -1 }, ['d8h4']), 'Bot');
  assert.equal(t.uci, 'd8h4');
  assert.match(t.html, /Bot will .*Dh4.* mit Matt!/);
});

test('Kandidatenzüge: Einstufung und Auswertung', async () => {
  assert.equal(candidateGrade(1), 'best');
  assert.equal(candidateGrade(5), 'good');
  assert.equal(candidateGrade(10), 'inaccurate');
  assert.equal(candidateGrade(40), 'bad');
  const engine = fakeEngine({
    [START]: ev({ cp: 30 }, ['e2e4']),
    [after(START, 'e2e4')]: ev({ cp: 30 }),
    [after(START, 'f2f3')]: ev({ cp: -300 }),
  });
  const r = await gradeCandidates(START, ['f2f3', 'e2e4'], engine);
  assert.equal(r.found, true);
  assert.match(r.html, /f3: <b[^>]*>schlecht/);
  assert.match(r.html, /e4: <b[^>]*>bester Zug/);
  const miss = await gradeCandidates(START, ['f2f3'], engine);
  assert.equal(miss.found, false);
  assert.match(miss.html, /Der beste Zug <b>e4<\/b> war nicht dabei/);
});

test('Rückmeldung zum eigenen Zug: Buch, Patzer mit Erklärung, bekannte Variante ohne neue Rechnung', async () => {
  const book = { uci: 'e2e4', san: 'e4', expl: 'Zentrum.' };
  assert.equal(bookFeedback(book, 'e2e4', 'e4').cls, 'book');
  assert.equal(bookFeedback(book, 'd2d4', 'd4').canUndo, true);
  assert.equal(bookFeedback(null, 'e2e4', 'e4'), null);

  clearEvalMemo();
  const fenA = after(START, 'a2a3');
  let calls = 0;
  const engine = async (fen) => { calls++; return fen === START ? ev({ cp: 0 }, ['e2e4', 'e7e5']) : fen === fenA ? ev({ cp: -900 }, ['e7e5']) : null; };
  const bad = await rateMove({ fenBefore: START, uci: 'a2a3', san: 'a3', sans: ['a3'], idx: 40, wasBook: null }, engine);
  assert.equal(bad.cls, 'blunder');
  assert.equal(bad.feedback.canUndo, true);
  assert.match(bad.feedback.html, /^<b>Patzer\.<\/b>/);
  assert.equal(calls, 2);

  calls = 0;
  const good = await rateMove({ fenBefore: START, uci: 'e2e4', san: 'e4', sans: ['e4'], idx: 0, wasBook: book }, engine);
  assert.equal(calls, 1, 'Bewertung danach stammt aus der Hauptvariante');
  assert.equal(good.feedback, null, 'Buchzug getroffen: Rückmeldung gab es schon');
  assert.equal(await rateMove({ fenBefore: START, uci: 'e2e4', san: 'e4', sans: ['e4'], idx: 0, wasBook: null }, async () => null), null);
});

test('Computerzug in Worten', () => {
  assert.equal(botMoveNote('Bot', START, 'e2e4', 'e4', { expl: 'Zentrum.' }), '🤖 Bot spielt den Buchzug <b>e4</b>: Zentrum.');
  assert.match(botMoveNote('Bot', START, 'g1f3', 'Nf3', null), /^🤖 Bot spielt <b>Sf3<\/b>: entwickelt eine Leichtfigur/);
});

test('Lernpartie: Tipps nach Grundprinzipien und Fazit', () => {
  assert.match(guideTip(new Chess(), 'w', 0), /Mittelbauern.*e4/);
  assert.match(guideTip(new Chess(after(START, 'e2e4', 'e7e5')), 'w', 2), /Springer.*Sf3/);
  assert.equal(guideTip(new Chess(), 'w', 30), null);
  const sum = guideSummary({ startFen: START, result: '1-0', sans: ['e4', 'e5', 'O-O'], cls: ['best', 'good', 'blunder'] }, 'w');
  assert.match(sum, /Gewonnen/);
  assert.match(sum, /rochiert/);
  assert.match(sum, /1 Fehler/);
});
