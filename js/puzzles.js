// Puzzles ohne Oberfläche: Themen und Laden in Häppchen.
// Die Puzzles liegen nach Wertung aufgeteilt in data/puzzles-rNNNN.json (je 50 Punkte), dazu ein kleines
// Verzeichnis data/puzzles-index.json mit Anzahl je Teil und je Thema. Geladen wird nur, was gebraucht wird –
// meist zwei, drei Teile rund um die eigene Wertung statt aller 21.000 Puzzles.
// Erzeugt werden die Teile mit: node tools/split-puzzles.mjs (aus data/puzzles.json und data/puzzles-lichess.json)
import { readJSON, safeSetItem } from './storage.js';
import { puzzleApi, syncState } from './sync.js';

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

// ---------- Vorrat vom eigenen Server ----------
// Angemeldet und der Server hat einen Puzzle-Vorrat (Verwaltung → Puzzle-Vorrat): die App hält einen Stapel
// Server-Puzzles rund um die Wertung auf dem Gerät bereit (auch offline nutzbar) und meldet gespielte Puzzles
// zurück, damit der Server keine schickt, die man schon kennt. Ohne Server oder Verbindung: die Puzzles der App.
const POOL_KEY = 'sct.puzzlepool'; // nur dieses Gerät (wird nicht synchronisiert)
const POOL_TARGET = 60;   // so viele Server-Puzzles auf Vorrat
const POOL_LOW = 20;      // darunter wird nachgeladen
const CACHE_MAX = 1200;   // gezeigte Server-Puzzles merken (für Wiederholungen offline)
const STATUS_MS = 10 * 60000;

/** @returns {{ queue: any[], cache: Record<string, any>, outbox: number[], status: any, statusAt: number, uploaded: boolean }} */
export const loadPool = () => ({ queue: [], cache: {}, outbox: [], status: null, statusAt: 0, uploaded: false, ...readJSON(POOL_KEY, {}) });
const savePool = (p) => safeSetItem(POOL_KEY, JSON.stringify(p));
const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const loggedIn = () => !!syncState().token;

/** Hat der Server einen Vorrat? (zuletzt bekannter Stand; frischt höchstens alle 10 Minuten auf) */
export async function serverPoolStatus(force = false) {
  const pool = loadPool();
  if (!loggedIn()) return null;
  if (!force && pool.status && Date.now() - pool.statusAt < STATUS_MS) return pool.status;
  if (!online()) return pool.status;
  try { pool.status = await puzzleApi.status(); pool.statusAt = Date.now(); savePool(pool); } catch { /* Server älter oder offline */ }
  return pool.status;
}
const poolReady = (pool) => loggedIn() && !!pool.status?.enabled;

/** Gespielte Puzzles an den Server melden (auch die der App; nach Offline-Phasen nachgeholt) */
export async function flushPlayed() {
  const pool = loadPool();
  if (!poolReady(pool) || !online()) return;
  let ids = pool.outbox;
  // beim ersten Mal: alles, was auf diesem Konto schon gespielt wurde
  if (!pool.uploaded) ids = [...new Set([...ids, ...Object.keys(readJSON('sct.puzzles', {}).done || {}).map(Number), ...recentSeen()])];
  if (!ids.length) { if (!pool.uploaded) { pool.uploaded = true; savePool(pool); } return; }
  try {
    await puzzleApi.played(ids.slice(0, 50000));
    const now = loadPool();
    now.outbox = now.outbox.filter((x) => !ids.includes(x));
    now.uploaded = true;
    savePool(now);
  } catch { /* später erneut */ }
}

/**
 * Vorrat auffüllen, wenn für diese Wertung und dieses Thema zu wenig da ist.
 * @param {number} rating
 * @param {string} theme
 */
export async function refillPool(rating, theme) {
  if (theme === 'review') return;
  const status = await serverPoolStatus();
  if (!status?.enabled || !online()) return;
  await flushPlayed();
  const pool = loadPool();
  const fitting = pool.queue.filter((p) => hasTheme(p, theme) && Math.abs(p.rating - rating) <= 200);
  if (fitting.length >= POOL_LOW) return;
  let got;
  try { got = (await puzzleApi.next(rating, theme, POOL_TARGET - fitting.length)).puzzles || []; } catch { return; }
  const now = loadPool();
  const have = new Set(now.queue.map((p) => p.id));
  // passende vorn, alte, weit entfernte nach hinten (und irgendwann weg)
  now.queue = [...got.filter((p) => !have.has(p.id)), ...now.queue].slice(0, POOL_TARGET * 3);
  savePool(now);
}

/**
 * Nächstes Puzzle aus dem Server-Vorrat: passendes Thema, noch nie gespielt, nicht kürzlich gezeigt, nah an der Wertung.
 * @param {{ rating: number, theme: string, done: Record<string, number>, seen: number[] }} o
 * @returns {any|null}
 */
export function takeFromPool({ rating, theme, done, seen }) {
  const pool = loadPool();
  if (!poolReady(pool)) return null;
  const recent = new Set(seen);
  const ok = (p) => hasTheme(p, theme) && !(p.id in done) && !recent.has(p.id);
  for (const w of [60, 150, 300]) {
    const cand = pool.queue.filter((p) => ok(p) && Math.abs(p.rating - rating) <= w);
    if (!cand.length) continue;
    const pick = cand[Math.floor(Math.random() * cand.length)];
    pool.queue = pool.queue.filter((p) => p.id !== pick.id);
    savePool(pool);
    return pick;
  }
  return null;
}

/** Gezeigtes Puzzle: Server-Puzzles für Wiederholungen offline aufheben, an den Server melden */
export function rememberShown(p) {
  const pool = loadPool();
  if (!loggedIn() || !pool.status?.enabled) return;
  if (p.server) {
    pool.cache[p.id] = p;
    const keys = Object.keys(pool.cache);
    if (keys.length > CACHE_MAX) {
      const keep = new Set(Object.keys(readJSON('sct.puzzlereview', {}))); // fällige Wiederholungen nie verwerfen
      for (const k of keys.slice(0, keys.length - CACHE_MAX)) if (!keep.has(k)) delete pool.cache[k];
    }
  }
  pool.outbox = [...new Set([...pool.outbox, p.id])].slice(-5000);
  savePool(pool);
}

/** Puzzles zu IDs auch aus dem Server-Vorrat (für Wiederholungen von Server-Puzzles) */
export async function anyPuzzlesById(ids) {
  const local = await puzzlesById(ids);
  const found = new Set(local.map((p) => p.id));
  const pool = loadPool();
  const cached = ids.filter((id) => !found.has(id) && pool.cache[id]).map((id) => pool.cache[id]);
  for (const p of cached) found.add(p.id);
  let fetched = [];
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length && poolReady(pool) && online()) {
    try { fetched = (await puzzleApi.byId(missing.slice(0, 200))).puzzles || []; } catch { /* offline */ }
  }
  const all = new Map([...local, ...cached, ...fetched].map((p) => [p.id, p]));
  return ids.map((id) => all.get(id)).filter(Boolean);
}
