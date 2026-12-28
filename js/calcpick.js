// Auswahl für „Rechnen & Visualisieren“: aus allen passenden Puzzles um die eigene Wertung, ohne Wiederholung
// der zuletzt gesehenen Stellungen (früher: nur die 15 nächstgelegenen – dadurch kamen Stellungen mehrfach).
import { readJSON, safeSetItem } from './storage.js';

const SEEN_KEY = 'sct.calcseen'; // { calc: [ids], visual: [ids] }
export const SEEN_MAX = 500;

/** @returns {number[]} */
export const calcSeen = (mode) => (readJSON(SEEN_KEY, {})[mode] || []).filter((x) => typeof x === 'number');
export function markCalcSeen(mode, id) {
  const all = readJSON(SEEN_KEY, {});
  all[mode] = [...(all[mode] || []).filter((x) => x !== id), id].slice(-SEEN_MAX);
  safeSetItem(SEEN_KEY, JSON.stringify(all));
}

/**
 * Zufälliges, noch nicht gesehenes Puzzle nahe der Wertung; der Bereich wächst, falls zu wenige übrig sind.
 * @param {any[]} all geladene Puzzles @param {{ rating: number, minMoves?: number, seen?: number[], rnd?: () => number }} o
 */
export function pickFresh(all, { rating, minMoves = 1, seen = [], rnd = Math.random }) {
  const seenSet = new Set(seen);
  const fit = all.filter((p) => p?.moves?.length >= minMoves);
  const base = fit.length ? fit : all;
  for (const spread of [150, 250, 400, Infinity]) {
    const pool = base.filter((p) => Math.abs(p.rating - rating) <= spread && !seenSet.has(p.id));
    if (pool.length >= 20 || (spread === Infinity && pool.length)) return pool[Math.floor(rnd() * pool.length)];
  }
  // alles gesehen: die am längsten nicht gesehene Stellung
  const order = new Map(seen.map((id, i) => [id, i]));
  return base.slice().sort((a, b) => (order.get(a.id) ?? -1) - (order.get(b.id) ?? -1))[0] || null;
}
