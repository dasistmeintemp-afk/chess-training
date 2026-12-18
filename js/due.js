// Was steht an? Fällige Wiederholungen, nächste Lektion, offene Aufgaben – für Startseite und Navigation.
// Ohne Oberfläche, damit die App diese Zähler zeigen kann, ohne die zugehörigen Seiten zu laden.
import { store, readJSON } from './storage.js';
import { LINES } from './openings.js';
import { COUNTERS } from './counters.js';
import { LESSONS, RULE_LESSONS } from './lessons.js';
import { taskApi, syncState } from './sync.js';

export { dueMistakes } from './mistakes.js';

/** Eröffnungslinien, deren Wiederholung fällig ist. */
export function dueOpenings() {
  const prog = store.openingProgress();
  return [...LINES, ...COUNTERS].filter((l) => prog[l.id]?.due && prog[l.id].due <= Date.now());
}

/** Fortschritt in den Lektionen: id -> { done, score, step, … } */
export const lessonProgress = () => readJSON('sct.lessons', {});
/** Nächste unerledigte Lektion (für „Weiter lernen“). */
export function nextLesson() {
  const p = lessonProgress();
  return LESSONS.find((l) => !p[l.id]?.done) || null;
}
/** Nächste unerledigte Lektion im Regelkurs „Schach von null“. */
export function nextRuleLesson() {
  const p = lessonProgress();
  return RULE_LESSONS.find((l) => !p[l.id]?.done) || null;
}

/** Aufgaben der Familie: letzte Liste vom Server (auch für die Lösen-Ansicht) */
let taskCache = null;
export const taskList = () => taskCache;
/** Offene erhaltene Aufgaben */
export const openTaskCount = () => (taskCache?.received || []).filter((t) => !t.result?.solved).length;
/** Aufgaben neu laden (angemeldet; offline bleibt die letzte Liste) */
export async function refreshTasks() {
  if (!syncState().token) return null;
  try { taskCache = await taskApi.list(); } catch { /* offline */ }
  return taskCache;
}
