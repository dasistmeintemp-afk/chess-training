// Repertoire aus den eigenen Partien: Welche Eröffnungen spielst du wirklich, wo verlässt du die Linie,
// wie gut läuft es? Läuft nur auf Wunsch (Knopf auf der Repertoire-Seite) und ändert selbst nichts.
import { LINES, strip } from './openings.js';
import { START_FEN } from './game.js';

const SLOTS = /** @type {const} */ (['white', 'vsE4', 'vsD4']);
const MIN_PLIES = 4;   // so weit muss eine Partie der Linie folgen, um zu ihr zu zählen
const MIN_GAMES = 2;   // so viele Partien braucht ein Vorschlag
const OPENING_PLIES = 16;
const ERROR_CLS = ['mistake', 'blunder', 'miss'];

/** Eigene Partien aus der Normalstellung (ohne Zu-zweit-Partien, die nicht zu einer Seite gehören) */
export const ownGames = (games) => games.filter((g) => !g.local && (g.userColor === 'w' || g.userColor === 'b')
  && (!g.startFen || g.startFen === START_FEN) && Array.isArray(g.sans) && g.sans.length >= MIN_PLIES);

/** Platz im Repertoire, zu dem eine Partie gehört (oder null: Schwarz gegen andere erste Züge) */
export function slotOf(g) {
  if (g.userColor === 'w') return 'white';
  const first = strip(g.sans[0] || '');
  return first === 'e4' ? 'vsE4' : first === 'd4' ? 'vsD4' : null;
}
/** Linien, die zu einem Platz passen */
export const linesFor = (slot) => (slot === 'white' ? LINES : LINES.filter((l) => l.moves[0][0] === (slot === 'vsE4' ? 'e4' : 'd4')));

/** Wie viele Halbzüge folgt die Partie der Linie? */
export function followed(line, sans) {
  let n = 0;
  while (n < line.moves.length && n < sans.length && strip(line.moves[n][0]) === strip(sans[n])) n++;
  return n;
}
const scoreOf = (g) => (g.result === '1/2-1/2' ? 0.5 : !g.result ? null : (g.result === '1-0') === (g.userColor === 'w') ? 1 : 0);

/**
 * Auswertung der eigenen Partien je Platz (Weiß, gegen 1.e4, gegen 1.d4).
 * @param {any[]} games  gespeicherte Partien (store.games())
 * @returns {{ games: number, slots: Record<string, { games: number, firstMoves: { san: string, n: number }[], lines: any[], suggestion: any|null }> }}
 */
export function analyseRepertoire(games) {
  const own = ownGames(games);
  /** @type {Record<string, any>} */
  const slots = {};
  for (const slot of SLOTS) {
    const list = own.filter((g) => slotOf(g) === slot);
    // eigene Züge am Anfang: was spielst du (Weiß: 1. Zug, Schwarz: Antwort)?
    const myFirst = new Map();
    for (const g of list) { const san = strip(g.sans[slot === 'white' ? 0 : 1] || ''); if (san) myFirst.set(san, (myFirst.get(san) || 0) + 1); }
    const firstMoves = [...myFirst.entries()].map(([san, n]) => ({ san, n })).sort((a, b) => b.n - a.n);
    // Linien: Partien, die mindestens MIN_PLIES Halbzüge folgen; jede Partie zählt zur Linie, der sie am längsten folgt
    const byLine = new Map();
    for (const g of list) {
      let best = null; let bestN = MIN_PLIES - 1;
      for (const l of linesFor(slot)) { const n = followed(l, g.sans); if (n > bestN) { best = l; bestN = n; } }
      if (!best) continue;
      if (!byLine.has(best.id)) byLine.set(best.id, { line: best, games: [] });
      byLine.get(best.id).games.push({ g, n: bestN });
    }
    const lines = [...byLine.values()].map(({ line, games: gs }) => lineStats(line, gs, slot)).sort((a, b) => b.games - a.games || b.depth - a.depth);
    const suggestion = lines.find((l) => l.games >= MIN_GAMES) || null;
    slots[slot] = { games: list.length, firstMoves, lines, suggestion };
  }
  return { games: own.length, slots };
}

/** Kennzahlen einer Linie: Partien, Tiefe, Ergebnis, wo du sie verlässt, Fehler in der Eröffnung */
function lineStats(line, gs, slot) {
  const side = slot === 'white' ? 'w' : 'b';
  const scores = gs.map(({ g }) => scoreOf(g)).filter((s) => s !== null);
  // Wo verlässt du (nicht der Gegner) die Linie? Häufigste Stelle mit dem gespielten statt dem Buchzug
  const leaves = new Map();
  for (const { g, n } of gs) {
    if (n >= line.moves.length || n >= g.sans.length) continue;
    const mover = n % 2 === 0 ? 'w' : 'b';
    if (mover !== side) continue;
    const k = `${n}|${strip(g.sans[n])}`;
    leaves.set(k, (leaves.get(k) || 0) + 1);
  }
  const top = [...leaves.entries()].sort((a, b) => b[1] - a[1])[0];
  const leave = top ? (() => { const [ply, played] = top[0].split('|'); const i = +ply; return { ply: i, moveNo: Math.floor(i / 2) + 1, played, book: line.moves[i][0], count: top[1] }; })() : null;
  // eigene Fehler in den ersten Zügen (nur analysierte Partien)
  let errors = 0; let analysed = 0;
  for (const { g } of gs) {
    const mv = g.analysis?.moves;
    if (!Array.isArray(mv)) continue;
    analysed++;
    errors += mv.slice(0, OPENING_PLIES).filter((m, i) => (i % 2 === 0 ? 'w' : 'b') === side && ERROR_CLS.includes(m?.cls)).length;
  }
  return {
    id: line.id, name: line.name, games: gs.length,
    depth: Math.round((gs.reduce((s, x) => s + x.n, 0) / gs.length) * 10) / 10,
    score: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) : null,
    leave, errors, analysed,
  };
}
