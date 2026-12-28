import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { pastWeeks, shiftWeek, weekKey, dayKey, weekReport } from '../../js/program.js';

test('Wochen verschieben und abgeschlossene Wochen mit Aktivität auflisten (neueste zuerst, nur mit Training)', () => {
  assert.equal(shiftWeek('2026-12-21', -1), '2026-12-14');
  assert.equal(shiftWeek('2026-12-28', 1), '2027-01-04');
  const last = shiftWeek(weekKey(), -1); const older = shiftWeek(weekKey(), -3);
  const day = (key, plus) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + plus)); };
  localStorage.setItem('sct.activity', JSON.stringify({ [day(last, 2)]: { puzzle: 5, lesson: 1 }, [day(older, 0)]: { puzzle: 2 }, [dayKey()]: { puzzle: 9 } }));
  localStorage.setItem('sct.program', JSON.stringify({ goal: 1400, history: [{ key: last, items: [{ id: 'puzzle', target: 5 }, { id: 'lesson', target: 2 }] }] }));
  const w = pastWeeks();
  assert.deepEqual(w.map((x) => x.key), [last, older]); // laufende Woche und leere Wochen nicht
  assert.equal(w[0].total, 6);
  assert.equal(w[0].planned, 2);
  assert.equal(w[0].done, 1); // Puzzles 5/5 erreicht, Lektionen 1/2 nicht
  assert.equal(w[1].planned, null);
  assert.match(weekReport(older).lines[0], /2 Übungseinheiten/);
});
