// Online-Partie im Browser ohne Oberfläche: Bedenkzeit-Texte, Uhren, Bilanz, eigener Zug (vorab angezeigt).
// Die Schachregeln kommen aus game.js – derselbe Code, mit dem auch der Server prüft.
import { replay, START_FEN, uciOf, other } from './game.js';

/** „Blitz · 5 | 3“, „Fernschach · 3 Tage pro Zug“ */
export function tcLabel(tc) {
  if (!tc) return '';
  if (tc.mode === 'free') return 'Ohne Uhr';
  if (tc.mode === 'corr') return `Fernschach · ${tc.days} ${tc.days === 1 ? 'Tag' : 'Tage'} pro Zug`;
  const min = tc.base / 60000; const inc = tc.inc / 1000;
  const kind = min < 3 ? 'Bullet' : min < 10 ? 'Blitz' : min < 30 ? 'Schnellschach' : 'Klassisch';
  return `${kind} · ${min >= 1 ? min : `${tc.base / 1000} s`}${inc ? ` | ${inc}` : ' Min'}`;
}
/** Restzeit bis zu einer Frist in Worten */
export function fmtLeft(ms) {
  if (ms <= 0) return 'abgelaufen';
  const hh = Math.floor(ms / 3600000);
  if (hh >= 24) { const d = Math.floor(hh / 24); const r = hh % 24; return `${d} ${d === 1 ? 'Tag' : 'Tage'}${r ? ` ${r} Std` : ''}`; }
  if (hh >= 1) return `${hh} Std ${Math.floor((ms % 3600000) / 60000)} Min`;
  return `${Math.max(1, Math.floor(ms / 60000))} Min`;
}
/** 'won' | 'draw' | 'lost' aus meiner Sicht */
export const resultFor = (g) => (g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === (g.you === 'w') ? 'won' : 'lost');
/** Bilanz gegen jemanden: „ · Bilanz 3 : 2“ (Remis zählen halb) */
export function recordText(r) {
  if (!r || !(r.w + r.d + r.l)) return '';
  const half = (n) => (n % 1 ? `${Math.floor(n) || ''}½` : `${n}`);
  return ` · Bilanz ${half(r.w + r.d / 2)} : ${half(r.l + r.d / 2)}`;
}
export const CAT_SHORT = { blitz: 'Blitz', rapid: 'Schnell', corr: 'Fern' };
/** „Blitz 1340 · Fern 1205“ (nur Klassen mit Partien; sonst die Gesamtwertung) */
export function ratingsText(p) {
  const parts = Object.entries(CAT_SHORT).filter(([k]) => p.ratings?.[k]?.n).map(([k, l]) => `${l} ${p.ratings[k].r}`);
  return parts.length ? parts.join(' · ') : `Wertung ${p.rating}`;
}

/** Läuft die Uhr von c? (erst ab dem ersten Zugpaar) */
export const clockRunning = (g, c) => g.status === 'active' && g.moves.length >= 2 && g.turn === c;
/**
 * Restzeit von c jetzt: Serverstand minus die seit dem Empfang vergangene Zeit (nur für die Seite am Zug).
 * @param {any} g  Partie vom Server
 * @param {'w'|'b'} c
 * @param {number} recvAt  wann der Stand ankam
 * @param {number} [now]
 */
export function clockAt(g, c, recvAt, now = Date.now()) {
  if (!g?.clock) return null;
  let t = g.clock[c];
  if (clockRunning(g, c)) t -= now - recvAt;
  return Math.max(0, t);
}

/** Stellung der Online-Partie */
export const positionOf = (g) => replay(START_FEN, g.moves);

/**
 * Eigenen Zug prüfen und sofort anzeigen (der Server bestätigt danach).
 * @returns {{ game: any, uci: string, ply: number, move: any }|null}  null: nicht am Zug oder illegal
 */
export function optimisticMove(g, mv, recvAt, now = Date.now()) {
  if (!g || g.status !== 'active' || g.turn !== g.you) return null;
  let m;
  try { m = positionOf(g).move(mv); } catch { return null; }
  const uci = uciOf(m);
  const game = { ...g, moves: [...g.moves, uci], sans: [...g.sans, m.san], turn: other(g.you), drawOffer: g.drawOffer === g.you ? g.drawOffer : null };
  if (g.clock && g.moves.length >= 2) game.clock = { ...g.clock, [g.you]: clockAt(g, g.you, recvAt, now) + g.tc.inc };
  return { game, uci, ply: g.moves.length, move: m };
}
