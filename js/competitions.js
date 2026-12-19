// Tagespuzzle und Puzzle-Duell ohne Oberfläche.
// Tagespuzzle: für alle dasselbe, aus der Datei-Sammlung der App nach dem Datum gewählt – geht also auch offline.
// Ergebnisse (der erste Versuch zählt) gehen an den eigenen Server für die Rangliste der Gruppe; offline
// gespielt wird später nachgemeldet. Puzzle-Duell: der Server wählt die Puzzles; das geöffnete Duell bleibt
// auf dem Gerät, damit man es auch ohne Netz spielen kann, und das Ergebnis wird nachgeschickt.
import { readJSON, safeSetItem } from './storage.js';
import { competitionApi, syncState } from './sync.js';
import { loadPuzzleRange } from './puzzles.js';

const DAILY_KEY = 'sct.daily';       // { [JJJJ-MM-TT]: { id, ok, ms, at, sent } } (synchronisiert)
const DUELS_KEY = 'sct.duelcache';   // { [id]: Duell } nur dieses Gerät
const OUT_KEY = 'sct.duelout';       // { [id]: { solved, errors, ms } } noch nicht gemeldet (nur dieses Gerät)
export const DAILY_MIN = 1000;
export const DAILY_MAX = 1449;       // nicht zu leicht, nicht zu schwer – für die ganze Familie machbar

const two = (n) => String(n).padStart(2, '0');
/** Heutiger Tag (Ortszeit) als JJJJ-MM-TT */
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

/** Kleiner, stabiler Hash (FNV-1a) */
export function hashStr(s) {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193); }
  return x >>> 0;
}

/**
 * Das Puzzle eines Tages: aus allen Puzzles im Bereich (nach ID sortiert) per Hash des Datums gewählt.
 * @param {string} day
 * @param {(min: number, max: number) => Promise<any[]>} [load]
 */
export async function dailyPuzzle(day, load = loadPuzzleRange) {
  const list = (await load(DAILY_MIN, DAILY_MAX)).filter((p) => p.rating >= DAILY_MIN && p.rating <= DAILY_MAX && p.moves.length <= 8);
  if (!list.length) return null;
  list.sort((a, b) => a.id - b.id);
  return list[hashStr(`coachess-${day}`) % list.length];
}

/** @returns {Record<string, { id: number, ok: boolean, ms: number, at: number, sent?: boolean }>} */
export const dailyResults = () => readJSON(DAILY_KEY, {});
export const dailyResult = (day) => dailyResults()[day] || null;

/** Serie: wie viele Tage in Folge (bis heute oder gestern) das Tagespuzzle gelöst wurde */
export function dailyStreak(today = new Date()) {
  const res = dailyResults();
  const d = new Date(today);
  if (!res[dayKey(d)]?.ok) d.setDate(d.getDate() - 1);
  let n = 0;
  while (res[dayKey(d)]?.ok) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/**
 * Ergebnis des Tages merken (nur der erste Versuch) und an den Server schicken.
 * @param {string} day
 * @param {{ id: number, ok: boolean, ms: number }} r
 */
export async function saveDailyResult(day, r) {
  const all = dailyResults();
  if (all[day]) return all[day];
  all[day] = { id: r.id, ok: !!r.ok, ms: Math.round(r.ms), at: Date.now() };
  // nur die letzten 120 Tage aufheben
  for (const k of Object.keys(all).sort().slice(0, -120)) delete all[k];
  safeSetItem(DAILY_KEY, JSON.stringify(all));
  await flushCompetitions();
  return all[day];
}

const loggedIn = () => !!syncState().token;
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** Offene Ergebnisse (Tagespuzzle und Duelle) an den Server melden; offline später erneut */
export async function flushCompetitions() {
  if (!loggedIn() || !online()) return;
  const all = dailyResults();
  const today = Date.now();
  for (const [day, r] of Object.entries(all)) {
    if (r.sent) continue;
    if (Math.abs(Date.parse(`${day}T12:00:00Z`) - today) > 2 * 86400000) continue; // zu alt für die Rangliste
    try { await competitionApi.dailyResult({ day, id: r.id, ok: r.ok, ms: r.ms }); } catch { return; }
    const now = dailyResults(); if (now[day]) { now[day].sent = true; safeSetItem(DAILY_KEY, JSON.stringify(now)); }
  }
  const out = readJSON(OUT_KEY, {});
  for (const [id, r] of Object.entries(out)) {
    let duel;
    try { duel = await competitionApi.duelResult(id, r); } catch (e) {
      if (e?.status !== 404 && e?.status !== 409) return; // offline oder Serverfehler: später
    }
    const now = readJSON(OUT_KEY, {}); delete now[id]; safeSetItem(OUT_KEY, JSON.stringify(now));
    if (duel) cacheDuel(duel);
  }
}

// ---------- Duelle ----------
/** @returns {Record<string, any>} */
const duelCache = () => readJSON(DUELS_KEY, {});
export function cacheDuel(d) {
  const all = duelCache();
  all[d.id] = { ...(all[d.id] || {}), ...d };
  const keep = Object.values(all).sort((a, b) => b.created - a.created).slice(0, 15);
  safeSetItem(DUELS_KEY, JSON.stringify(Object.fromEntries(keep.map((x) => [x.id, x]))));
}
export const cachedDuel = (id) => duelCache()[id] || null;
export const pendingDuelResult = (id) => readJSON(OUT_KEY, {})[id] || null;

/** Duell laden: vom Server, sonst das auf dem Gerät gemerkte */
export async function loadDuel(id) {
  if (loggedIn() && online()) {
    try { const d = await competitionApi.duel(id); cacheDuel(d); return d; } catch (e) { if (e?.status === 404) return null; }
  }
  return cachedDuel(id);
}

/**
 * Eigenes Duell-Ergebnis: sofort melden, offline in die Warteschlange.
 * @param {string} id
 * @param {{ solved: number, errors: number, ms: number }} r
 */
export async function submitDuelResult(id, r) {
  const out = readJSON(OUT_KEY, {});
  out[id] = r; safeSetItem(OUT_KEY, JSON.stringify(out));
  const d = cachedDuel(id);
  if (d) cacheDuel({ ...d, played: true, results: d.results.some((x) => x.me) ? d.results : [...d.results, { name: 'Du', me: true, ...r }] });
  await flushCompetitions();
  return cachedDuel(id);
}

/** Ergebnisse sortieren wie der Server: mehr gelöst, weniger Fehler, schneller */
export const rankResults = (list) => list.slice().sort((a, b) => b.solved - a.solved || a.errors - b.errors || a.ms - b.ms);
