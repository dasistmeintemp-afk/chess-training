// Sicherheits-Check: die wichtigste Gewohnheit gegen Patzer. Gezeigt wird eine Stellung und ein geplanter Zug –
// sicher oder Fehler? Bei einem Fehler soll man die Widerlegung des Gegners selbst finden.
// Beispiele: Lichess-Puzzles (der erste Zug ist der Fehler, den der Gegner gemacht hat; der Lösungszug ist
// nachweislich gut) und – wenn vorhanden – Fehler und gute Züge aus den eigenen analysierten Partien.
import { Chess } from './vendor/chess.js';
import { readJSON, safeSetItem } from './storage.js';
import { unpackAnalysis } from './analysis.js';

const KEY = 'sct.safetycheck'; // { n, correct, refuted, recent: '1010…' }
const toMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
/** @typedef {{ fen: string, move: string, safe: boolean, line: string[], source: string, key: string }} Item */

/**
 * Beispiele aus Puzzles: der erste Zug als Fehler (Widerlegung = Lösung), der Lösungszug als sicherer Zug.
 * @param {any[]} puzzles
 * @returns {Item[]}
 */
export function puzzleItems(puzzles) {
  const out = [];
  for (const p of puzzles) {
    if (!p?.moves?.length || p.moves.length < 2) continue;
    out.push({ fen: p.fen, move: p.moves[0], safe: false, line: p.moves.slice(1, 5), source: 'puzzle', key: `p${p.id}x` });
    try {
      const c = new Chess(p.fen); c.move(toMove(p.moves[0]));
      out.push({ fen: c.fen(), move: p.moves[1], safe: true, line: p.moves.slice(1, 5), source: 'puzzle', key: `p${p.id}ok` });
    } catch { /* ungültig */ }
  }
  return out;
}

/**
 * Beispiele aus eigenen Partien: eigene Fehler/Patzer (Widerlegung = beste Antwort der Engine) und gute Züge
 * in offenen Stellungen.
 * @param {any[]} games eigene Partien mit Analyse
 * @returns {Item[]}
 */
export function gameItems(games) {
  const out = [];
  for (const g of games) {
    let A;
    try { A = unpackAnalysis(g.analysis, g.startFen, g.moves); } catch { continue; }
    if (!A?.moves) continue;
    for (const m of A.moves) {
      if (m.color !== g.userColor || !m.fenBefore) continue;
      if (['mistake', 'blunder'].includes(m.cls) && m.after?.lines?.[0]?.pv?.length) out.push({ fen: m.fenBefore, move: m.uci, safe: false, line: m.after.lines[0].pv.slice(0, 4), source: 'game', key: `g${g.id}:${m.ply}` });
      else if (['best', 'excellent', 'great'].includes(m.cls) && m.winBefore > 25 && m.winBefore < 75 && m.ply >= 10) out.push({ fen: m.fenBefore, move: m.uci, safe: true, line: m.before?.lines?.[0]?.pv?.slice(0, 4) || [m.uci], source: 'game', key: `g${g.id}:${m.ply}` });
    }
  }
  return out;
}

/**
 * Eine Runde: etwa zur Hälfte sichere Züge und Fehler, bis zu 30 % aus eigenen Partien, gemischt.
 * @param {Item[]} fromPuzzles @param {Item[]} fromGames @param {number} n @param {() => number} [rnd]
 */
export function buildRound(fromPuzzles, fromGames, n = 10, rnd = Math.random) {
  const shuffle = (a) => a.map((x) => [rnd(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  const own = shuffle(fromGames).slice(0, Math.round(n * 0.3));
  const rest = n - own.length;
  const bad = shuffle(fromPuzzles.filter((x) => !x.safe)); const good = shuffle(fromPuzzles.filter((x) => x.safe));
  const usedPuzzle = new Set();
  const pick = [];
  const pid = (x) => x.key.replace(/(x|ok)$/, '');
  // abwechselnd ein Fehler und ein sicherer Zug, nie beide Hälften desselben Puzzles
  const next = (list) => { while (list.length) { const x = list.shift(); if (!usedPuzzle.has(pid(x))) { usedPuzzle.add(pid(x)); return x; } } return null; };
  for (let k = 0; pick.length < rest && (bad.length || good.length); k++) {
    const x = k % 2 ? next(good) || next(bad) : next(bad) || next(good);
    if (x) pick.push(x);
  }
  return shuffle([...own, ...pick]);
}

/**
 * Ist der Zug des Spielers die Widerlegung? Der erwartete Zug oder ein Matt.
 * @param {string} fenAfter Stellung nach dem fehlerhaften Zug
 * @param {string} uci Zug des Spielers
 * @param {string} expected erwartete Widerlegung (UCI)
 */
export function isRefutation(fenAfter, uci, expected) {
  if (uci.slice(0, 4) === expected.slice(0, 4)) return true;
  try { const c = new Chess(fenAfter); c.move(toMove(uci)); return c.isCheckmate(); } catch { return false; }
}

/** @returns {{ n: number, correct: number, refuted: number, recent: string }} */
export const safetyStats = () => ({ n: 0, correct: 0, refuted: 0, recent: '', ...readJSON(KEY, {}) });
/** Ergebnis eines Beispiels merken (für Leitplan und Statistik) */
export function recordSafety(correct, refuted = false) {
  const s = safetyStats();
  safeSetItem(KEY, JSON.stringify({ n: s.n + 1, correct: s.correct + (correct ? 1 : 0), refuted: s.refuted + (refuted ? 1 : 0), recent: (s.recent + (correct ? '1' : '0')).slice(-50) }));
}
/** Trefferquote der letzten 50 */
export const safetyAccuracy = (s = safetyStats()) => (s.recent.length ? [...s.recent].filter((c) => c === '1').length / s.recent.length : null);
