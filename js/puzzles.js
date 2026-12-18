// Puzzles ohne Oberfläche: Themen und Laden in Häppchen.
// Die Puzzles liegen nach Wertung aufgeteilt in data/puzzles-rNNNN.json (je 50 Punkte), dazu ein kleines
// Verzeichnis data/puzzles-index.json mit Anzahl je Teil und je Thema. Geladen wird nur, was gebraucht wird –
// meist zwei, drei Teile rund um die eigene Wertung statt aller 21.000 Puzzles.
// Erzeugt werden die Teile mit: node tools/split-puzzles.mjs (aus data/puzzles.json und data/puzzles-lichess.json)
import { readJSON, safeSetItem } from './storage.js';

export const THEMES = {
  all: 'Alle Themen', review: 'Wiederholen', mate: 'Matt', mateIn1: 'Matt in 1', mateIn2: 'Matt in 2', mateIn3: 'Matt in 3+', backRank: 'Grundreihe', fork: 'Gabel', pin: 'Fesselung', skewer: 'Spieß', discovered: 'Abzug', hanging: 'Hängende Figur schlagen',
  sacrifice: 'Opfer', material: 'Materialgewinn', check: 'Mit Schach', endgame: 'Endspiel', middlegame: 'Mittelspiel', opening: 'Frühe Partiephase', promotion: 'Umwandlung',
};

/** Gehört das Puzzle zum Thema? (Sammelthemen: alle Matts, Matt in 3 und mehr) */
export function hasTheme(p, t) {
  if (t === 'all') return true;
  if (t === 'mate') return p.themes.some((x) => x.startsWith('mateIn'));
  if (t === 'mateIn3') return p.themes.some((x) => /^mateIn[345]$/.test(x));
  return p.themes.includes(t);
}

export const BUCKET = 50;
export const MIN_BUCKET = 400;
/** Teil zu einer Wertung (Untergrenze, z. B. 1400 für 1400–1599) */
export const bucketOf = (rating) => Math.max(MIN_BUCKET, Math.floor(rating / BUCKET) * BUCKET);
export const bucketFile = (min) => `data/puzzles-r${String(min).padStart(4, '0')}.json`;

/**
 * Alle Puzzles in Teile aufteilen (für tools/split-puzzles.mjs). Reihenfolge bleibt erhalten.
 * @param {any[]} all
 * @returns {{ index: { total: number, buckets: { file: string, min: number, max: number, n: number }[], themes: Record<string, number> }, files: Record<string, any[]> }}
 */
export function splitPuzzles(all) {
  /** @type {Map<number, any[]>} */
  const by = new Map();
  for (const p of all) { const b = bucketOf(p.rating); if (!by.has(b)) by.set(b, []); by.get(b)?.push(p); }
  const mins = [...by.keys()].sort((a, b) => a - b);
  /** @type {Record<string, any[]>} */
  const files = {};
  const buckets = mins.map((min) => { const file = bucketFile(min); files[file] = by.get(min) || []; return { file, min, max: min + BUCKET - 1, n: files[file].length }; });
  const themes = Object.fromEntries(Object.keys(THEMES).filter((t) => t !== 'review').map((t) => [t, all.filter((p) => hasTheme(p, t)).length]));
  return { index: { total: all.length, buckets, themes }, files };
}

// ---------- Laden im Browser ----------
let indexP = null;
/** @type {Map<string, Promise<any[]>>} */
const parts = new Map();
const getJson = (u, fallback) => fetch(u).then((r) => (r.ok ? r.json() : fallback)).catch(() => fallback);

/** Verzeichnis der Teile (Anzahl je Teil und Thema) */
export function puzzleIndex() {
  indexP = indexP || getJson('data/puzzles-index.json', { total: 0, buckets: [], themes: {} });
  return indexP;
}
const loadPart = (file) => { if (!parts.has(file)) parts.set(file, getJson(file, [])); return /** @type {Promise<any[]>} */ (parts.get(file)); };

/** Puzzles mit Wertung von min bis max (lädt nur die betroffenen Teile) */
export async function loadPuzzleRange(min, max) {
  const idx = await puzzleIndex();
  const want = idx.buckets.filter((b) => b.max >= min && b.min <= max);
  return (await Promise.all(want.map((b) => loadPart(b.file)))).flat();
}
/** Alle Puzzles (für Modi, die über alle Wertungen wählen) */
export const loadPuzzles = () => loadPuzzleRange(-Infinity, Infinity);
/** Bisher geladene Puzzles (ohne Nachladen) */
export async function loadedPuzzles() {
  return (await Promise.all([...parts.values()])).flat();
}
/**
 * Puzzles zu IDs (Wiederholungen, Woodpecker-Sätze): erst in den geladenen Teilen suchen, sonst alles laden.
 * @param {number[]} ids
 */
export async function puzzlesById(ids) {
  const find = (all) => { const m = new Map(all.map((p) => [p.id, p])); return ids.map((id) => m.get(id)).filter(Boolean); };
  const have = find(await loadedPuzzles());
  return have.length === ids.length ? have : find(await loadPuzzles());
}

// ---------- Auswahl ohne Wiederholungen ----------
// Gemerkt werden die zuletzt gezeigten Puzzles aller Modi (auch übersprungene und im Lernmodus),
// damit nichts kurz hintereinander wiederkommt. Verpatzte kommen gezielt über die Wiederholung (1/3/7/16 Tage).
const SEEN_KEY = 'sct.puzzleseen';
const SEEN_MAX = 3000;
/** IDs der zuletzt gezeigten Puzzles (älteste zuerst) */
export const recentSeen = () => readJSON(SEEN_KEY, []).filter((x) => typeof x === 'number');
/** Puzzle als gezeigt merken */
export function markSeen(id) {
  const list = recentSeen().filter((x) => x !== id);
  list.push(id);
  safeSetItem(SEEN_KEY, JSON.stringify(list.slice(-SEEN_MAX)));
}

const WINDOWS = [40, 100, 200, 350, 500, Infinity];
/**
 * Nächstes Puzzle für den gewerteten Modus: zuerst nie gespielte, dann nicht kürzlich gezeigte (aber nie gelöste),
 * dann alle nicht kürzlich gezeigten, zuletzt irgendeins – jeweils so nah an der eigenen Wertung wie möglich.
 * @param {{ rating: number, theme: string, done: Record<string, number>, seen: number[], load?: (min: number, max: number) => Promise<any[]>, rnd?: () => number }} o
 * @returns {Promise<{ puzzle: any, tier: 'new'|'unsolved'|'unseen'|'any' }|null>}
 */
export async function pickRated({ rating, theme, done, seen, load = loadPuzzleRange, rnd = Math.random }) {
  const recent = new Set(seen);
  const tiers = /** @type {const} */ ([
    ['new', (p) => !(p.id in done) && !recent.has(p.id)],
    ['unsolved', (p) => done[p.id] !== 1 && !recent.has(p.id)],
    ['unseen', (p) => !recent.has(p.id)],
    ['any', () => true],
  ]);
  for (const [tier, ok] of tiers) {
    for (const w of WINDOWS) {
      const near = await load(rating - w, rating + w);
      const pool = near.filter((p) => hasTheme(p, theme) && Math.abs(p.rating - rating) <= w && ok(p));
      if (pool.length >= (w === Infinity ? 1 : 3)) return { puzzle: pool[Math.floor(rnd() * pool.length)], tier };
    }
  }
  return null;
}

/**
 * Teile rund um die eigene Wertung im Hintergrund holen, damit Puzzles auch offline gehen
 * (der Service Worker merkt sich jeden geladenen Teil). Nur abrufen, nicht auswerten.
 * @param {number} rating
 * @param {number} [spread]
 */
export async function prefetchPuzzles(rating, spread = 250) {
  const idx = await puzzleIndex();
  for (const b of idx.buckets.filter((x) => x.max >= rating - spread && x.min <= rating + spread)) {
    if (parts.has(b.file)) continue;
    try { await fetch(b.file, { priority: 'low' }); } catch { return; } // offline: später erneut
  }
}
