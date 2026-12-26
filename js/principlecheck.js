// Prinzipien-Check: erkennt in eigenen Partien typische Verstöße gegen die Eröffnungsprinzipien
// (frühe Dame, die gejagt wird; späte Rochade; dieselbe Figur mehrfach; Rand- und Flügelbauernzüge;
// Leichtfiguren zu Hause). Ohne Engine, nur aus den Zügen – sofort und offline.
import { Chess } from './vendor/chess.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const toMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const HOME = { w: { n: ['b1', 'g1'], b: ['c1', 'f1'] }, b: { n: ['b8', 'g8'], b: ['c8', 'f8'] } };
const NAME = { n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' };
const moveNo = (ply) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;

/** @typedef {{ id: string, ply: number, text: string }} Violation  id = Prinzip aus principles.js */

/**
 * @param {{ moves: string[], startFen?: string }} game
 * @param {'w'|'b'} color eigene Farbe
 * @returns {Violation[]} höchstens eine Meldung je Prinzip, nach Zug sortiert
 */
export function principleViolations(game, color) {
  if (!game?.moves?.length || (game.startFen && game.startFen !== START)) return []; // nur normale Partien
  const ch = new Chess();
  const own = []; // { ply, m, homeMinors (vor dem Zug) }
  const minorsHome = () => ['n', 'b'].reduce((n, t) => n + HOME[color][t].filter((sq) => { const p = ch.get(sq); return p && p.type === t && p.color === color; }).length, 0);
  for (let i = 0; i < game.moves.length && i < 60; i++) {
    const turn = ch.turn();
    const before = turn === color ? minorsHome() : 0;
    let m; try { m = ch.move(toMove(game.moves[i])); } catch { break; }
    if (turn === color) own.push({ ply: i, m, homeMinors: before, queensOn: ch.board().flat().filter((x) => x?.type === 'q').length });
  }
  const out = [];
  const opening = own.slice(0, 12);
  // 1. Dame früh draußen und mehrfach gezogen (gejagt)
  const qMoves = opening.filter((x) => x.m.piece === 'q');
  if (qMoves.length >= 3 && qMoves[0] && own.indexOf(qMoves[0]) < 5 && !qMoves.slice(0, 3).every((x) => x.m.captured)) {
    out.push({ id: 'queen-early', ply: qMoves[0].ply, text: `Die Dame kam schon mit ${moveNo(qMoves[0].ply)} heraus und zog in den ersten 12 Zügen ${qMoves.length}-mal – Zeit, die deinen anderen Figuren fehlte.` });
  }
  // 2. Keine Rochade bis Zug 12, König noch in der Mitte, Damen noch auf dem Brett
  if (own.length >= 14) {
    const castled = own.slice(0, 12).some((x) => x.m.flags.includes('k') || x.m.flags.includes('q'));
    const kingMoved = own.slice(0, 12).some((x) => x.m.piece === 'k');
    if (!castled && !kingMoved && own[11].queensOn === 2) out.push({ id: 'castle', ply: own[11].ply, text: `Nach 12 Zügen stand dein König noch ohne Rochade in der Mitte – dort öffnen sich schnell Linien.` });
  }
  // 3. dieselbe Figur in den ersten 10 Zügen dreimal (ohne Schlagzug) und dabei Leichtfiguren noch zu Hause
  const bySquare = new Map(); // Figur verfolgen über ihr aktuelles Feld
  /** @type {Record<string, number>} */
  const cnt = {};
  for (const x of own.slice(0, 10)) {
    if (x.m.piece === 'p' || x.m.piece === 'k' || x.m.piece === 'q') continue;
    const id = bySquare.get(x.m.from) || `${x.m.piece}@${x.m.from}`;
    bySquare.delete(x.m.from); bySquare.set(x.m.to, id);
    cnt[id] = (cnt[id] || 0) + (x.m.captured ? 0 : 1);
    if (cnt[id] === 3 && x.homeMinors >= 2 && !out.some((v) => v.id === 'same-piece')) out.push({ id: 'same-piece', ply: x.ply, text: `${moveNo(x.ply)}: Der ${NAME[x.m.piece]} zog schon zum dritten Mal, während ${x.homeMinors} Leichtfiguren noch zu Hause standen.` });
  }
  // 4. Rand- und Flügelbauernzüge in den ersten 8 Zügen (keine Schlagzüge)
  const flank = own.slice(0, 8).filter((x) => x.m.piece === 'p' && !x.m.captured && 'afgh'.includes(x.m.from[0]));
  if (flank.length >= 2) out.push({ id: 'pawn-moves', ply: flank[1].ply, text: `In den ersten 8 Zügen ${flank.length} Züge mit Rand- oder Flügelbauern (${flank.map((x) => x.m.san).join(', ')}) – keiner davon entwickelt eine Figur, und f-/g-Bauernzüge schwächen den König.` });
  // 5. nach 10 Zügen noch mindestens zwei Leichtfiguren zu Hause
  if (own.length > 10 && own[10].homeMinors >= 2 && own[10].queensOn === 2) out.push({ id: 'develop', ply: own[10].ply, text: `Nach 10 Zügen standen noch ${own[10].homeMinors} Leichtfiguren auf der Grundreihe.` });
  return out.sort((a, b) => a.ply - b.ply);
}

/**
 * Häufigste Verstöße über viele Partien (für die Prinzipien-Seite und den KI-Coach).
 * @param {any[]} games eigene Partien (mit userColor)
 * @returns {{ games: number, counts: Record<string, number> }}
 */
export function principleStats(games) {
  /** @type {Record<string, number>} */
  const counts = {}; let n = 0;
  for (const g of games) {
    if (!g?.moves || g.moves.length < 16 || (g.startFen && g.startFen !== START)) continue;
    n++;
    for (const v of principleViolations(g, g.userColor || 'w')) counts[v.id] = (counts[v.id] || 0) + 1;
  }
  return { games: n, counts };
}
