// Leitplan (js/leitplan.js) und Sicherheits-Check (js/safetycheck.js).
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { weekGameStatus, errorRate, errorsOf, todaySession, recommendations, weekReview, currentGoal, nextPathStep, ownAnalysed, saveLeitplanSettings, leitplanSettings } from '../../js/leitplan.js';
import { puzzleItems, buildRound, isRefutation, recordSafety, safetyStats, safetyAccuracy } from '../../js/safetycheck.js';
import { store, localDay } from '../../js/storage.js';
import { weekKey } from '../../js/program.js';

beforeEach(() => localStorage.clear());
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const game = (k, errors, extra = {}) => ({
  id: `g${k}`, startFen: START, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'], userColor: 'w', result: '1-0', startedAt: 1000 + k,
  analysis: { moves: Array.from({ length: 6 }, (_, i) => ({ color: i % 2 ? 'b' : 'w', cls: i % 2 === 0 && i / 2 < errors ? (i === 0 ? 'blunder' : 'mistake') : 'good', accuracy: 80, motif: 'hanging' })) }, ...extra,
});

test('Fehlerquote: je Partie, Schnitt der letzten 10, Vergleich mit den 10 davor', () => {
  const gs = [...Array.from({ length: 10 }, (_, k) => game(k, 3)), ...Array.from({ length: 10 }, (_, k) => game(10 + k, 1))];
  assert.equal(errorsOf(gs[0]), 3);
  const r = errorRate(gs);
  assert.deepEqual([r.n, r.recent, r.previous, r.blunders], [20, 1, 3, 1]);
  assert.equal(errorRate([]).recent, null);
  // eigene Partien: auch importierte von Lichess/chess.com, aber keine fremden Importe und keine Zu-zweit-Partien
  const own = ownAnalysed([game(1, 1, { imported: true }), game(2, 1, { imported: true, external: 'lichess' }), game(3, 1, { local: true }), game(0, 1)]);
  assert.deepEqual(own.map((g) => g.id), ['g0', 'g2']);
});

test('Heute: feste Reihenfolge, Umfang nach Minuten, erledigt nach Aktivität', () => {
  saveLeitplanSettings({ minutes: 20 });
  assert.equal(leitplanSettings().minutes, 20);
  const s20 = todaySession();
  assert.deepEqual(s20.map((b) => b.id), ['path', 'safety', 'puzzles', 'game']);
  assert.equal(s20.find((b) => b.id === 'safety').need, 5);
  const s60 = todaySession({ minutes: 60 });
  assert.equal(s60.find((b) => b.id === 'puzzles').need, 15);
  // Aktivität von heute zählt
  const a = { [localDay()]: { safety: 5, puzzle: 2 } };
  localStorage.setItem('sct.activity', JSON.stringify(a));
  const s = todaySession({ minutes: 20 });
  assert.equal(s.find((b) => b.id === 'safety').done, true);
  assert.equal(s.find((b) => b.id === 'puzzles').done, false);
  // fällige Wiederholung kommt zuerst
  localStorage.setItem('sct.lessonreview', JSON.stringify({ 'fork:2': { box: 0, due: 0 } }));
  assert.equal(todaySession({ minutes: 20 })[0].id, 'review');
  assert.ok(currentGoal().stage.id);
  assert.ok(nextPathStep()?.href);
});

test('Empfehlungen: häufigste Fehlerursache, zu wenige Partien', () => {
  const recs = recommendations(Array.from({ length: 3 }, (_, k) => game(k, 2)));
  assert.match(recs[0].text, /Häufigste Fehlerursache/);
  assert.equal(recs[0].href, '#/sicherheitscheck', 'hängende Figuren -> Sicherheits-Check');
  assert.ok(recs.some((r) => /analysierte Partien/.test(r.text)));
  assert.equal(recommendations(Array.from({ length: 6 }, (_, k) => game(k, 0))).length, 0);
});

test('Wochenrückblick: Fehlerquote dieser Woche gegen die Vorwoche', () => {
  const [y, m, d] = weekKey().split('-').map(Number);
  const mon = new Date(y, m - 1, d).getTime();
  const gs = [game(1, 2, { startedAt: mon + 3600000 }), game(2, 3, { startedAt: mon + 7200000 }), game(3, 1, { startedAt: mon - 86400000 })];
  const r = weekReview(weekKey(), gs);
  assert.deepEqual([r.games, r.rate, r.prevRate], [2, 2.5, 1]);
  store.logActivity('safety');
  assert.equal(weekReview(weekKey(), gs).act.safety, 1);
});

test('Sicherheits-Check: Beispiele aus Puzzles, gemischte Runde, Widerlegung, Trefferquote', () => {
  const P = (id) => ({ id, fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1', moves: ['g8h8', 'a1a8'], rating: 900 });
  const items = puzzleItems([P(1), P(2), P(3), P(4)]);
  assert.equal(items.length, 8);
  const bad = items.find((x) => !x.safe); const good = items.find((x) => x.safe);
  assert.deepEqual([bad.move, bad.line[0]], ['g8h8', 'a1a8'], 'der erste Zug ist der Fehler, die Lösung widerlegt ihn');
  assert.equal(good.move, 'a1a8');
  assert.equal(new Chess(good.fen).turn(), 'w', 'sicherer Zug in der Stellung nach dem Fehler');
  const round = buildRound(items, [], 4, () => 0.5);
  assert.equal(round.length, 4);
  const pids = round.map((x) => x.key.replace(/(x|ok)$/, ''));
  assert.equal(new Set(pids).size, 4, 'nie beide Hälften eines Puzzles');
  assert.equal(round.filter((x) => x.safe).length, 2, 'halb sicher, halb Fehler');
  const after = '7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 1 2';
  assert.equal(isRefutation(after, 'a1a8', 'a1a8'), true);
  assert.equal(isRefutation(after, 'a1a7', 'a1a8'), false);
  recordSafety(true, true); recordSafety(false);
  assert.deepEqual([safetyStats().n, safetyStats().refuted, safetyAccuracy()], [2, 1, 0.5]);
});

test('Wochenpartie: gespielt (auch online/importiert) und ausgewertet – auch ohne richtig gelösten Zug', () => {
  const [y, m, d] = weekKey().split('-').map(Number);
  const mon = new Date(y, m - 1, d).getTime();
  const ten = Array.from({ length: 12 }, () => 'e2e4');
  const g = (id, extra) => ({ id, result: '1-0', moves: ten, startedAt: mon + 3600000, endedAt: mon + 7200000, ...extra });
  assert.deepEqual(weekGameStatus([]), { played: false, reviewed: false, latest: null });
  // Zu-zweit, fremde Importe, zu kurze und alte Partien zählen nicht
  assert.equal(weekGameStatus([g('a', { local: true }), g('b', { imported: true }), g('c', { moves: ['e2e4'] }), g('d', { endedAt: mon - 1000, startedAt: mon - 2000 })]).played, false);
  const st = weekGameStatus([g('cc', { imported: true, external: 'chesscom' }), g('bot', { endedAt: mon + 9000000 })]);
  assert.deepEqual([st.played, st.latest], [true, 'bot'], 'neueste Partie der Woche');
  // Auswertung: abgeschlossene Besprechung zählt (auch wenn nichts richtig gefunden wurde)
  store.logActivity('gamereview');
  assert.equal(weekGameStatus([g('x')]).reviewed, true);
  assert.match(todaySession({ minutes: 20 }).find((b) => b.id === 'game').sub, /○ Eine ernste Partie spielen.*✓ ausgewertet/);
  store.saveGame(g('x'));
  const block = todaySession({ minutes: 20 }).find((b) => b.id === 'game');
  assert.equal(block, undefined, 'mit gespielter und ausgewerteter Partie ist die Wochenpartie erledigt');
});
