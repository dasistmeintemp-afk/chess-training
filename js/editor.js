// Stellungseditor ohne Oberfläche: Figurenstellung lesen/schreiben, Rochaderechte, Prüfung auf eine spielbare Stellung.
import { Chess, validateFen } from './vendor/chess.js';

export const EMPTY = '8/8/8/8/8/8/8/8';
export const START_PLACEMENT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const FILES = 'abcdefgh';

/** Figurenteil einer FEN -> Map Feld -> Buchstabe (K, q, …) */
export function parsePlacement(placement) {
  /** @type {Map<string, string>} */
  const m = new Map();
  placement.split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch;
      else { m.set(FILES[f] + (8 - i), ch); f++; }
    }
  });
  return m;
}
/** Map Feld -> Buchstabe -> Figurenteil einer FEN */
export function placementOf(map) {
  const rows = [];
  for (let r = 8; r >= 1; r--) {
    let row = ''; let empty = 0;
    for (const f of FILES) {
      const p = map.get(f + r);
      if (p) { if (empty) { row += empty; empty = 0; } row += p; } else empty++;
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}

/** Welche Rochaden sind nach der Figurenstellung überhaupt möglich (König und Turm auf den Ausgangsfeldern)? */
export function castlingPossible(placement) {
  const m = parsePlacement(placement);
  return {
    K: m.get('e1') === 'K' && m.get('h1') === 'R', Q: m.get('e1') === 'K' && m.get('a1') === 'R',
    k: m.get('e8') === 'k' && m.get('h8') === 'r', q: m.get('e8') === 'k' && m.get('a8') === 'r',
  };
}

/**
 * Vollständige FEN aus Figuren, Zugrecht und gewünschten Rochaden (unmögliche werden weggelassen).
 * @param {{ placement: string, turn: 'w'|'b', castling?: { K?: boolean, Q?: boolean, k?: boolean, q?: boolean } }} p
 */
export function buildFen({ placement, turn, castling = {} }) {
  const can = castlingPossible(placement);
  const c = /** @type {const} */ (['K', 'Q', 'k', 'q']).filter((k) => castling[k] && can[k]).join('') || '-';
  return `${placement} ${turn} ${c} - 0 1`;
}

/**
 * Probleme der Stellung in Worten (leer = spielbar).
 * @param {string} fen
 * @returns {string[]}
 */
export function positionProblems(fen) {
  const [placement, turn] = fen.split(' ');
  const m = parsePlacement(placement);
  const pieces = [...m.entries()];
  const count = (ch) => pieces.filter(([, p]) => p === ch).length;
  const out = [];
  for (const [ch, name] of [['K', 'Weiß'], ['k', 'Schwarz']]) {
    const n = count(ch);
    if (n === 0) out.push(`${name} braucht einen König.`);
    if (n > 1) out.push(`${name} hat mehr als einen König.`);
  }
  if (pieces.some(([sq, p]) => /p/i.test(p) && (sq[1] === '1' || sq[1] === '8'))) out.push('Bauern dürfen nicht auf der ersten oder letzten Reihe stehen.');
  if (count('P') > 8 || count('p') > 8) out.push('Höchstens acht Bauern pro Seite.');
  if (pieces.filter(([, p]) => p === p.toUpperCase()).length > 16 || pieces.filter(([, p]) => p === p.toLowerCase()).length > 16) out.push('Höchstens 16 Figuren pro Seite.');
  if (out.length) return out;
  // Die Seite, die nicht am Zug ist, darf nicht im Schach stehen (sonst könnte man den König schlagen)
  const other = turn === 'w' ? 'b' : 'w';
  try {
    const c = new Chess(`${placement} ${other} - - 0 1`, { skipValidation: true });
    if (c.inCheck()) out.push(`${other === 'w' ? 'Weiß' : 'Schwarz'} steht im Schach, ist aber nicht am Zug.`);
  } catch { /* unten geprüft */ }
  if (!out.length && !validateFen(fen).ok) out.push('Diese Stellung ist nicht gültig.');
  return out;
}

/** Spielbare Stellung? (dann lässt sie sich im Analysebrett laden) */
export const isPlayable = (fen) => positionProblems(fen).length === 0;
