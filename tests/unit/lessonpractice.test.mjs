// Lektionen festigen (js/lessonpractice.js): Übungsrunden mit Puzzles zum Thema, Wiederholung nach 1/3/7/16/35 Tagen.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../../js/vendor/chess.js';
import { PRACTICE_LESSONS, ROUND, PASS, pickRound, savePracticeRound, practicePassed, scheduleLesson, dueReviews, reviewAnswer, reviewLesson, reviewableSteps } from '../../js/lessonpractice.js';
import { getLesson } from '../../js/lessons.js';
import { STAGES } from '../../js/path.js';

beforeEach(() => localStorage.clear());
const DAY = 86400000;

test('Übungsdaten: jede Lektion mit Übung hat genug gültige Puzzles im passenden Bereich', () => {
  const data = JSON.parse(readFileSync(new URL('../../data/lesson-practice.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(data).sort(), [...PRACTICE_LESSONS].sort());
  const ids = new Set();
  for (const id of PRACTICE_LESSONS) {
    assert.ok(getLesson(id), `Lektion ${id} gibt es`);
    assert.ok(data[id].length >= ROUND + 2, `${id}: ${data[id].length} Puzzles`);
    for (const p of data[id]) {
      assert.ok(!ids.has(p.id), `${id}: Puzzle ${p.id} doppelt`); ids.add(p.id);
      const c = new Chess(p.fen);
      for (const u of p.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); // wirft bei ungültigen Zügen
    }
  }
  // Stichproben: das Motiv passt
  assert.ok(data['mate-smothered'].every((p) => { const c = new Chess(p.fen); for (const u of p.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c.isCheckmate(); }), 'ersticktes Matt endet matt');
  assert.ok(data.fork.every((p) => p.themes.includes('fork')));
});

test('Pfad: nach jeder Lektion mit Übung folgt der Übungsschritt', () => {
  const steps = STAGES.flatMap((s) => s.steps);
  for (const id of PRACTICE_LESSONS) {
    const i = steps.findIndex((s) => s.lesson === id);
    assert.ok(i >= 0, `${id} im Pfad`);
    assert.deepEqual(steps[i + 1], { practice: id });
  }
});

test('Übungsrunde: neue Puzzles zuerst, leicht -> schwer; gefestigt ab 5 von 6', () => {
  const all = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, rating: 1000 + i * 10 }));
  const r1 = pickRound(all, [1, 2, 3, 4, 5, 6, 7, 8], () => 0.5);
  assert.equal(r1.length, ROUND);
  assert.ok([9, 10, 11, 12].every((id) => r1.some((p) => p.id === id)), 'alle neuen dabei');
  assert.deepEqual(r1.map((p) => p.rating), r1.map((p) => p.rating).slice().sort((a, b) => a - b));
  savePracticeRound('fork', PASS - 1, [1, 2]);
  assert.equal(practicePassed('fork'), false);
  const x = savePracticeRound('fork', PASS, [3]);
  assert.deepEqual([x.passed, x.best, x.rounds, x.seen], [true, PASS, 2, [1, 2, 3]]);
  savePracticeRound('fork', 1, []);
  assert.equal(practicePassed('fork'), true, 'bleibt gefestigt');
});

test('Wiederholung: nach Abschluss ab morgen fällig, richtig -> später, falsch -> morgen, nach 5x gemeistert', () => {
  const l = getLesson('fork');
  const now = Date.UTC(2026, 11, 21);
  scheduleLesson(l, now);
  const n = reviewableSteps(l).length;
  assert.ok(n >= 3);
  assert.equal(dueReviews(now).length, 0, 'heute noch nichts');
  const due = dueReviews(now + DAY);
  assert.equal(due.length, n);
  const lesson = reviewLesson(now + DAY, 2);
  assert.equal(lesson.steps.length, 2);
  assert.ok(lesson.steps.every((s) => (s.task || s.quiz) && s._key && s._from === l.title));
  const k = due[0];
  assert.equal(reviewAnswer(k, true, now + DAY), 'next');
  assert.ok(!dueReviews(now + 3 * DAY).includes(k), 'nach 3 Tagen erst ab Tag 4 wieder');
  assert.ok(dueReviews(now + 4 * DAY).includes(k));
  assert.equal(reviewAnswer(k, false, now + 4 * DAY), 'again');
  assert.ok(dueReviews(now + 5 * DAY).includes(k));
  let r; for (let i = 0; i < 5; i++) r = reviewAnswer(k, true, now);
  assert.equal(r, 'mastered');
  assert.ok(!dueReviews(now + 1000 * DAY).includes(k), 'gemeistert kommt nicht wieder');
  scheduleLesson(l, now); // erneut abgeschlossen: Plan bleibt
  assert.ok(!dueReviews(now + 1000 * DAY).includes(k));
});
