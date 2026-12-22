// Partie-Analyse ohne Oberfläche: eigene Versuche bewerten, Besprechungs-Momente, Varianten, PGN, Namen.
import { Chess } from './vendor/chess.js';
import { winPctFor } from './engine.js';
import { gameInsights } from './analysis.js';
import { uciToMove } from './explain.js';
import { getBot } from './bots.js';
import { COLOR_NAME } from './notation.js';
import { uciOf } from './game.js';

export const ERROR_CLS = ['mistake', 'blunder', 'miss', 'inaccuracy'];
export const isError = (cls) => ERROR_CLS.includes(cls);

/** Nächster eigener Fehler nach Halbzug `from` (−1, wenn keiner mehr kommt) */
export function nextMistake(moves, from, color) {
  for (let i = from + 1; i < moves.length; i++) if (moves[i].color === color && isError(moves[i].cls)) return i;
  return -1;
}

/**
 * Ist ein eigener Versuch so gut wie der beste Zug? Bester Zug, Matt oder höchstens 4 % weniger Gewinnchance.
 * @param {any} mv  analysierter Zug der Partie (fenBefore, before, color)
 * @param {{ from: string, to: string, promotion?: string }} attempt
 * @param {(fen: string) => Promise<{ score: any }|null>} evaluate
 * @returns {Promise<{ ok: boolean, best: boolean, san: string, uci: string, move: any, score: any }|null>}
 *   null: illegaler Zug oder keine Bewertung
 */
export async function judgeAttempt(mv, attempt, evaluate) {
  const c = new Chess(mv.fenBefore);
  let m;
  try { m = c.move(attempt); } catch { return null; }
  const uci = uciOf(m);
  if (uci === mv.before.best) return { ok: true, best: true, san: m.san, uci, move: m, score: null };
  if (c.isCheckmate()) return { ok: true, best: false, san: m.san, uci, move: m, score: null };
  const e = await evaluate(c.fen());
  if (!e) return null;
  const ok = winPctFor(mv.before.score, mv.color) - winPctFor(e.score, mv.color) < 4;
  return { ok, best: false, san: m.san, uci, move: m, score: e.score };
}

/** Fragen für die geführte Besprechung: Schlüsselmomente, in denen ich am Zug war (bei Chancen: der Zug danach) */
export function guideMoments(A, userColor) {
  return gameInsights(A, userColor).moments
    .map((k) => ({ ...k, quizPly: k.kind === 'chance' ? k.ply + 1 : k.ply }))
    .filter((k) => A.moves[k.quizPly]?.color === userColor && A.moves[k.quizPly].before?.best);
}
/** Halbzüge einer Seite mit dieser Bewertung (für die Sprünge aus der Zusammenfassung) */
export const pliesOf = (moves, color, cls) => moves.map((m, i) => (m.color === color && m.cls === cls ? i : -1)).filter((i) => i >= 0);

/** „Fehler nochmal versuchen“: alle eigenen Fehler, Patzer und verpassten Chancen der Partie, der Reihe nach */
export function retryMoments(A, userColor) {
  return A.moves.map((m, i) => ({ m, i }))
    .filter(({ m }) => m.color === userColor && ['mistake', 'blunder', 'miss'].includes(m.cls) && m.before?.best)
    .map(({ i }) => ({ kind: 'bad', ply: i, quizPly: i }));
}

/**
 * Gespielte Stärke in Worten, verglichen mit der eigenen Wertung bzw. dem Gegner.
 * @param {number|null|undefined} rating geschätzte Stärke dieser Partie
 * @param {{ myElo?: number|null, oppElo?: number|null }} [ref]
 */
export function performanceText(rating, { myElo = null, oppElo = null } = {}) {
  if (!rating) return null;
  const cmp = (d, what) => (Math.abs(d) < 50 ? `etwa auf ${what}` : `${Math.abs(d)} ${d > 0 ? 'über' : 'unter'} ${what}`);
  const parts = [];
  if (myElo) parts.push(cmp(rating - myElo, 'deiner Wertung'));
  else if (oppElo) parts.push(cmp(rating - oppElo, 'der Stärke deines Gegners'));
  return { title: `Gespielt wie ≈ ${rating}`, sub: parts.join(' · '), up: myElo ? rating >= myElo : oppElo ? rating >= oppElo : null };
}

export const GUIDE_PROMPT = {
  bad: 'Hier ist dir in der Partie ein Fehler passiert. Welcher Zug ist besser?',
  chance: 'Dein Gegner hat gerade danebengegriffen. Wie nutzt du das am besten?',
  good: 'Hier hast du stark gespielt. Findest du den Zug wieder?',
};
/** Abschluss der Besprechung in Worten */
export function guideVerdict(got, n) {
  return got === n ? 'Stark – du hättest die Partie im Griff gehabt!'
    : got >= n / 2 ? 'Gut! Die übrigen Stellungen übst du im Fehler-Training wieder.'
      : 'Diese Stellungen kommen im Fehler-Training wieder, bis sie sitzen.';
}

/** Variante zum Durchblättern: Stellungen, SAN und UCI (bricht bei einem ungültigen Zug ab) */
export function variationOf(fen, pv, max = 12) {
  const c = new Chess(fen);
  const fens = [fen]; const sans = []; const ucis = [];
  for (const u of pv.slice(0, max)) {
    try { const m = c.move(uciToMove(u)); sans.push(m.san); ucis.push(u); fens.push(c.fen()); } catch { break; }
  }
  return { fens, sans, ucis, idx: 1, start: fen };
}

/** Name einer Seite: Zu-zweit-Partien mit beiden Namen, importierte mit Gegnernamen, sonst Computergegner. */
export function playerName(game, color, short = false) {
  if (game.players?.[color]) return game.players[color];
  if (color === game.userColor) return 'Du';
  if (game.opponent) return short ? game.opponent.replace(/ \(\d+\)$/, '') : game.opponent;
  if (game.imported) return COLOR_NAME[color];
  const bot = getBot(game.botId);
  return short ? bot.name : `${bot.name} (${bot.elo})`;
}

/** Partie als PGN (mit Ereignis, Datum, Spielern, Ergebnis) */
export function toPgn(game) {
  const c = new Chess(game.startFen);
  for (const u of game.moves) c.move(uciToMove(u));
  const d = new Date(game.startedAt || Date.now());
  const name = (col) => (game.players ? game.players[col] : col === game.userColor ? 'Ich' : playerName(game, col));
  c.header('Event', game.external ? (game.external === 'lichess' ? 'Lichess' : 'chess.com') : 'CoaChess', 'Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`,
    'White', name('w'), 'Black', name('b'), 'Result', game.result || '*');
  return c.pgn();
}

/**
 * Eigenen Zug an der aktuellen Stelle einer Variante anhängen (spätere Züge der Variante fallen weg).
 * @param {{ start: string, fens: string[], sans: string[], ucis: string[], idx: number, fromPly?: number }} v
 * @param {{ from: string, to: string, promotion?: string }|string} move
 * @returns {null | { start: string, fens: string[], sans: string[], ucis: string[], idx: number, fromPly?: number, explore: true, move: any }}
 */
export function extendVariation(v, move) {
  const c = new Chess(v.fens[v.idx]);
  let m;
  try { m = c.move(move); } catch { return null; }
  return {
    ...v, explore: true, move: m, idx: v.idx + 1,
    fens: [...v.fens.slice(0, v.idx + 1), c.fen()], sans: [...v.sans.slice(0, v.idx), m.san], ucis: [...v.ucis.slice(0, v.idx), uciOf(m)],
  };
}
/** Neue, leere Variante ab einer Stellung der Partie (fromPly: Halbzug der Partie, −1 = Startstellung) */
export const startVariation = (fen, fromPly) => ({ start: fen, fens: [fen], sans: [], ucis: [], idx: 0, fromPly });

/** Variante als Stand des Analysebretts (wie es ihn in sct.board speichert): Hauptlinie = die Variante */
export function variationBoardState(v) {
  /** @type {{ u: string|null, c: any[] }} */
  const root = { u: null, c: [] };
  let node = root;
  for (const u of v.ucis) { const n = { u, c: [] }; node.c.push(n); node = n; }
  return { fen: v.start, tree: root, path: v.ucis.slice(0, v.idx) };
}
