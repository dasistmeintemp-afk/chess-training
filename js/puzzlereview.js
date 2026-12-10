// Wiederholung verpatzter Puzzles (verteilte Wiederholung): nach 1, 3, 7 und 16 Tagen,
// nach vier sauberen Lösungen gilt ein Puzzle als gemeistert und fällt heraus.
import { readJSON, safeSetItem } from './storage.js';

const KEY = 'sct.puzzlereview';
const DAY = 86400000;
export const REVIEW_DAYS = [1, 3, 7, 16];

/** { [puzzleId]: { box, due, fails, last } } */
export const loadReview = () => readJSON(KEY, {});
const save = (r) => safeSetItem(KEY, JSON.stringify(r));

/** Puzzle verpatzt (oder nur mit Hilfe gelöst): von vorn in einem Tag. */
export function reviewFailed(id, now = Date.now()) {
  const r = loadReview();
  const c = r[id] || { fails: 0 };
  r[id] = { box: 0, due: now + REVIEW_DAYS[0] * DAY, fails: (c.fails || 0) + 1, last: now };
  save(r);
}

/** Ergebnis einer Wiederholung. Rückgabe: 'mastered' | 'next' | 'again' | null (keine Wiederholungskarte). */
export function reviewResult(id, ok, now = Date.now()) {
  const r = loadReview();
  const c = r[id];
  if (!c) return null;
  if (!ok) { r[id] = { ...c, box: 0, due: now + REVIEW_DAYS[0] * DAY, fails: (c.fails || 0) + 1, last: now }; save(r); return 'again'; }
  const box = (c.box || 0) + 1;
  if (box >= REVIEW_DAYS.length) { delete r[id]; save(r); return 'mastered'; }
  r[id] = { ...c, box, due: now + REVIEW_DAYS[box] * DAY, last: now };
  save(r);
  return 'next';
}

/** IDs der fälligen Wiederholungen, die am längsten fälligen zuerst. */
export function dueReviews(now = Date.now()) {
  const r = loadReview();
  return Object.entries(r).filter(([, c]) => c && typeof c.due === 'number' && c.due <= now).sort((a, b) => a[1].due - b[1].due).map(([id]) => +id);
}
export const reviewCount = () => Object.keys(loadReview()).length;
