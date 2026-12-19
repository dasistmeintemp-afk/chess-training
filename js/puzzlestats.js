// Stärken und Schwächen bei Puzzles: je Thema, wie oft der erste Versuch geklappt hat.
// Gezählt werden gewertete Puzzles (erster Versuch). Beim ersten Mal werden die bisher gespielten Puzzles
// nachgetragen (aus den Puzzle-Teilen rund um die bisherigen Wertungen und dem Server-Vorrat).
import { readJSON, safeSetItem } from './storage.js';
import { THEMES, hasTheme, loadPuzzleRange, loadPool } from './puzzles.js';

const KEY = 'sct.puzzlethemes';
/** Themen, die sich als Schwäche eignen (Sammel- und Phasen-Themen wie „Mittelspiel“ sagen wenig) */
export const WEAK_THEMES = ['mateIn1', 'mateIn2', 'mateIn3', 'backRank', 'fork', 'pin', 'skewer', 'discovered', 'hanging', 'sacrifice', 'promotion', 'endgame'];
export const MIN_N = 6; // erst ab so vielen Versuchen bewerten
const RECENT = 20;

/** @typedef {{ n: number, ok: number, recent: string }} ThemeStat */
/** @returns {{ themes: Record<string, ThemeStat>, backfilled?: boolean }} */
export function themeStats() {
  const s = readJSON(KEY, {});
  return { ...s, themes: s && typeof s.themes === 'object' && s.themes ? s.themes : {} };
}
const save = (s) => safeSetItem(KEY, JSON.stringify(s));

/** @param {Record<string, ThemeStat>} themes @param {{ themes: string[] }} p @param {boolean} ok */
function add(themes, p, ok) {
  for (const t of WEAK_THEMES) {
    if (!hasTheme(p, t)) continue;
    const x = themes[t] || { n: 0, ok: 0, recent: '' };
    themes[t] = { n: x.n + 1, ok: x.ok + (ok ? 1 : 0), recent: (x.recent + (ok ? '1' : '0')).slice(-RECENT) };
  }
}

/**
 * Ergebnis eines gewerteten Puzzles (erster Versuch) merken.
 * @param {{ themes: string[] }} p
 * @param {boolean} ok
 */
export function recordThemeResult(p, ok) {
  const s = themeStats();
  add(s.themes, p, ok);
  save(s);
}

/**
 * Einmalig: bisher gespielte Puzzles nachtragen. Lädt nur die Teile rund um die bisherigen Wertungen.
 * @param {{ done: Record<string, number>, history: { r: number }[], rating: number }} state
 * @param {(min: number, max: number) => Promise<any[]>} [load]
 */
export async function backfillThemeStats(state, load = loadPuzzleRange) {
  if (themeStats().backfilled) return false;
  const ids = Object.keys(state.done || {});
  const rs = [state.rating, ...(state.history || []).map((x) => x.r)].filter((x) => Number.isFinite(x));
  let found = [];
  if (ids.length) {
    const all = await load(Math.min(...rs) - 400, Math.max(...rs) + 400);
    const cache = loadPool().cache || {};
    const by = new Map([...all, ...Object.values(cache)].map((p) => [String(p.id), p]));
    found = ids.map((id) => [by.get(id), state.done[id] === 1]).filter(([p]) => p);
  }
  const s = themeStats();
  if (s.backfilled) return false;
  /** @type {Record<string, ThemeStat>} */
  const themes = {};
  for (const [p, ok] of found) add(themes, p, ok);
  // schon seit dem Start gezählte Ergebnisse obendrauf (die sind neuer)
  for (const [t, x] of Object.entries(s.themes)) {
    const b = themes[t] || { n: 0, ok: 0, recent: '' };
    themes[t] = { n: b.n + x.n, ok: b.ok + x.ok, recent: (b.recent + x.recent).slice(-RECENT) };
  }
  save({ themes, backfilled: true });
  return true;
}

/**
 * Themen mit Quote, schwächste zuerst. Die Quote wird zum eigenen Durchschnitt hin geglättet,
 * damit wenige Versuche nicht gleich als Schwäche gelten.
 * @param {Record<string, ThemeStat>} themes
 * @returns {{ theme: string, label: string, n: number, ok: number, rate: number, score: number, weak: boolean, strong: boolean }[]}
 */
export function rankThemes(themes) {
  const list = WEAK_THEMES.map((t) => ({ theme: t, ...(themes[t] || { n: 0, ok: 0 }) })).filter((x) => x.n >= MIN_N);
  const n = list.reduce((a, x) => a + x.n, 0); const ok = list.reduce((a, x) => a + x.ok, 0);
  const avg = n ? ok / n : 0.6;
  const K = 8;
  return list.map((x) => {
    const score = (x.ok + K * avg) / (x.n + K);
    return { theme: x.theme, label: THEMES[x.theme] || x.theme, n: x.n, ok: x.ok, rate: x.ok / x.n, score, weak: score < avg - 0.05, strong: score > avg + 0.05 };
  }).sort((a, b) => a.score - b.score);
}

/** Die (bis zu drei) schwächsten Themen */
export const weakThemes = (themes = themeStats().themes) => rankThemes(themes).filter((x) => x.weak).slice(0, 3);

/**
 * Thema für „Meine Schwächen“: zufällig unter den schwächsten, das schwächste am häufigsten; ohne genug Daten null.
 * @param {() => number} [rnd]
 */
export function pickWeakTheme(rnd = Math.random, themes = themeStats().themes) {
  const w = weakThemes(themes);
  if (!w.length) return null;
  const weights = w.map((_, i) => w.length - i);
  let r = rnd() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { r -= weights[i]; if (r < 0) return w[i].theme; }
  return w[0].theme;
}
