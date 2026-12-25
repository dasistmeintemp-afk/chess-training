// Lektionen festigen: Übungsrunden mit echten Puzzles zum Thema der Lektion (data/lesson-practice.json, erzeugt mit
// tools/build-lesson-practice.mjs) und Wiederholung der Aufgaben und Quizfragen abgeschlossener Lektionen
// nach 1, 3, 7, 16 und 35 Tagen – so bleibt hängen, was gelernt wurde. Alles offline.
import { readJSON, safeSetItem } from './storage.js';
import { getLesson } from './lessons.js';

/** Lektionen mit Übungsrunde (muss zu data/lesson-practice.json passen; geprüft in tests/unit/lessonpractice.test.mjs) */
export const PRACTICE_LESSONS = ['values', 'opening-principles', 'king-safety', 'checklist', 'basic-mates', 'fork', 'mate-backrank', 'pin', 'skewer',
  'discovered', 'double-attack', 'mate-smothered', 'mate-h7', 'mate-rooks', 'opposition', 'square-rule', 'remove-defender', 'overload', 'zwischenzug',
  'calculation', 'king-center', 'rook-endings', 'greek-gift', 'mating-net', 'pawn-storm', 'defense', 'majority', 'bishop-knight', 'prophylaxis',
  'king-activity', 'zugzwang', 'rook-endgames2',
  // seit 2.42: Eröffnungen kontern (Lichess), Patt und falscher Läufer (erzeugt, mit der Endspiel-Datenbank geprüft)
  // und die Strategie-Lektionen (Stellungen aus Meisterpartien, mit Stockfish geprüft: der Meisterzug ist klar der beste)
  'counter-principles', 'stalemate', 'wrong-bishop', 'open-files', 'outposts', 'bishops', 'pawn-structure', 'plans', 'minority',
  'weak-squares', 'iqp', 'exchanges', 'piece-activity'];
export const hasPractice = (id) => PRACTICE_LESSONS.includes(id);
export const ROUND = 6;   // Puzzles je Übungsrunde
export const PASS = 5;    // so viele richtig = gefestigt

const PRACTICE_KEY = 'sct.lessonpractice'; // { [lessonId]: { best, passed, rounds, seen: [ids], at } }
const REVIEW_KEY = 'sct.lessonreview';     // { [lessonId:schritt]: { box, due } }
const DAYS = [1, 3, 7, 16, 35];
const DAY = 86400000;

let dataP = null;
/** Alle Übungs-Puzzles (einmal geladen; der Service Worker hält die Datei offline bereit) */
export function practiceData() {
  dataP = dataP || fetch('data/lesson-practice.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return dataP;
}

/** @returns {Record<string, { best: number, passed: boolean, rounds: number, seen: number[], at: number }>} */
export const practiceProgress = () => readJSON(PRACTICE_KEY, {});
export const practicePassed = (id) => !!practiceProgress()[id]?.passed;

/**
 * Puzzles für eine Runde: zuerst noch nie gezeigte, leicht -> schwer.
 * @param {any[]} all Puzzles der Lektion
 * @param {number[]} seen schon gezeigte IDs
 * @param {() => number} [rnd]
 */
export function pickRound(all, seen = [], rnd = Math.random) {
  const s = new Set(seen);
  const shuffle = (a) => a.map((p) => [rnd(), p]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const fresh = shuffle(all.filter((p) => !s.has(p.id)));
  const old = shuffle(all.filter((p) => s.has(p.id)));
  return [...fresh, ...old].slice(0, ROUND).sort((a, b) => a.rating - b.rating);
}

/** Ergebnis einer Übungsrunde speichern */
export function savePracticeRound(id, score, shownIds) {
  const all = practiceProgress();
  const x = all[id] || { best: 0, passed: false, rounds: 0, seen: [] };
  all[id] = { best: Math.max(x.best, score), passed: x.passed || score >= PASS, rounds: x.rounds + 1, seen: [...new Set([...x.seen, ...shownIds])].slice(-60), at: Date.now() };
  safeSetItem(PRACTICE_KEY, JSON.stringify(all));
  return all[id];
}

// ---------- Wiederholung ----------
/** @returns {Record<string, { box: number, due: number }>} */
export const reviewState = () => readJSON(REVIEW_KEY, {});
const saveReview = (s) => safeSetItem(REVIEW_KEY, JSON.stringify(s));
/** Aufgaben und Quizfragen einer Lektion (Schritt-Nummern) – die freien Sterne-Aufgaben und Spiele nicht */
export const reviewableSteps = (lesson) => (lesson?.steps || []).map((s, i) => (s.task || s.quiz ? i : -1)).filter((i) => i >= 0);

/** Lektion abgeschlossen: ihre Aufgaben kommen ab morgen zur Wiederholung (schon geplante bleiben, wie sie sind) */
export function scheduleLesson(lesson, now = Date.now()) {
  const s = reviewState();
  for (const i of reviewableSteps(lesson)) {
    const k = `${lesson.id}:${i}`;
    if (!s[k]) s[k] = { box: 0, due: now + DAYS[0] * DAY };
  }
  saveReview(s);
}

/** Fällige Wiederholungen (älteste zuerst), höchstens max */
export function dueReviews(now = Date.now(), max = Infinity) {
  return Object.entries(reviewState()).filter(([k, v]) => v.due <= now && getLesson(k.split(':')[0])).sort((a, b) => a[1].due - b[1].due).slice(0, max).map(([k]) => k);
}

/**
 * Ergebnis einer Wiederholung: auf Anhieb richtig -> nächstes Fach (nach dem letzten: gemeistert), sonst zurück auf morgen.
 * @returns {'next'|'mastered'|'again'}
 */
export function reviewAnswer(key, ok, now = Date.now()) {
  const s = reviewState();
  const x = s[key] || { box: 0, due: now };
  if (!ok) { s[key] = { box: 0, due: now + DAYS[0] * DAY }; saveReview(s); return 'again'; }
  const box = x.box + 1;
  if (box >= DAYS.length) { s[key] = { box, due: Number.MAX_SAFE_INTEGER }; saveReview(s); return 'mastered'; }
  s[key] = { box, due: now + DAYS[box] * DAY };
  saveReview(s);
  return 'next';
}

/** Wiederholungs-„Lektion“ aus den fälligen Aufgaben (für die Lektionsansicht) */
export function reviewLesson(now = Date.now(), max = 10) {
  const steps = [];
  for (const k of dueReviews(now, max)) {
    const [id, i] = k.split(':');
    const l = getLesson(id); const st = l?.steps[+i];
    if (st) steps.push({ ...st, _key: k, _from: l.title });
  }
  return { id: 'wiederholung', cat: 'review', title: 'Wiederholung', steps };
}
