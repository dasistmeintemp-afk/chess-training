// Puzzles ohne Oberfläche: Themen und Laden in Häppchen.
// Die Puzzles liegen nach Wertung aufgeteilt in data/puzzles-rNNNN.json (je 200 Punkte), dazu ein kleines
// Verzeichnis data/puzzles-index.json mit Anzahl je Teil und je Thema. Geladen wird nur, was gebraucht wird –
// meist zwei, drei Teile rund um die eigene Wertung statt aller 21.000 Puzzles.
// Erzeugt werden die Teile mit: node tools/split-puzzles.mjs (aus data/puzzles.json und data/puzzles-lichess.json)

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

export const BUCKET = 200;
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
