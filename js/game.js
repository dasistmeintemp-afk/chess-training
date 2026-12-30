// Spielmodell ohne Oberfläche: Regeln, Uhr, Partieende, Zurücknehmen, Eröffnungsbuch.
// Kein DOM, kein Speicher, keine Engine – die Ansichten (Partie gegen den Computer, zu zweit) zeichnen nur
// und rufen diese Funktionen auf. Dadurch lässt sich alles hier mit Unit-Tests prüfen.
import { Chess } from './vendor/chess.js';
import { strip } from './openings.js';

export const START_FEN = new Chess().fen();
/** Partie gegen den Computer, die gerade angezeigt wird (Synchronisierung lädt sie nur bei Änderungen neu) */
export const shownGame = { id: null, n: 0 };
/** @typedef {'w'|'b'} Color */
/** @typedef {{ result: '1-0'|'0-1'|'1/2-1/2', reason: string }} Ending */

export const other = (/** @type {Color} */ c) => (c === 'w' ? 'b' : 'w');
/** 'e7e8q' -> { from, to, promotion } */
export const toMove = (uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
/** chess.js-Zug -> 'e7e8q' */
export const uciOf = (m) => m.from + m.to + (m.promotion || '');

/**
 * Stellung nach den Zügen (optional nur bis Halbzug n, −1 = Startstellung).
 * @param {string} startFen
 * @param {string[]} ucis
 * @param {number} [n]
 */
export function replay(startFen, ucis, n = ucis.length - 1) {
  const c = new Chess(startFen);
  for (const u of ucis.slice(0, n + 1)) c.move(toMove(u));
  return c;
}

/** Hat `color` noch genug Material, um theoretisch mattzusetzen? */
export function canMate(chess, color) {
  let minors = 0;
  for (const row of chess.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === 'k') continue;
    if (p.type === 'p' || p.type === 'r' || p.type === 'q') return true;
    minors++;
  }
  return minors >= 2;
}

/** Ergebnis, wenn color gewinnt */
export const winFor = (/** @type {Color} */ color) => (color === 'w' ? '1-0' : '0-1');

/**
 * Ist die Partie nach den Regeln beendet? (Matt, Patt, Wiederholung, Material, 50 Züge)
 * @returns {Ending|null}
 */
export function gameEnd(chess) {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) return { result: winFor(other(chess.turn())), reason: 'Schachmatt' };
  if (chess.isStalemate()) return { result: '1/2-1/2', reason: 'Patt' };
  if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'dreifache Stellungswiederholung' };
  if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'ungenügendes Material' };
  return { result: '1/2-1/2', reason: '50-Züge-Regel' };
}

/**
 * Zeit abgelaufen für `flagged`: verloren – oder remis, wenn der Gegner gar nicht mehr mattsetzen kann.
 * @returns {Ending}
 */
export function timeoutEnd(chess, flagged) {
  const winner = other(flagged);
  if (!canMate(chess, winner)) return { result: '1/2-1/2', reason: 'Zeit abgelaufen, aber kein Mattmaterial' };
  return { result: winFor(winner), reason: 'Zeit abgelaufen' };
}

/** 1 gewonnen, 0.5 remis, 0 verloren – aus Sicht von color */
export function scoreFor(result, color) {
  if (result === '1/2-1/2') return 0.5;
  return result === winFor(color) ? 1 : 0;
}

/**
 * Wie viele Halbzüge nimmt „Zurück“ weg? Bis vor den letzten eigenen Zug (eigener Zug + Antwort).
 * @param {Color} turn  wer gerade am Zug ist
 * @param {Color} me
 * @param {number} plies  gespielte Halbzüge
 */
export function takebackPlies(turn, me, plies) {
  if (turn === me) return plies >= 2 ? 2 : 0;
  return plies >= 1 ? 1 : 0;
}

/** Folgt die Partie noch der Eröffnungslinie (und hat sie noch Züge übrig)? */
export function inLine(line, sans) {
  if (!line || sans.length >= line.moves.length) return false;
  for (let i = 0; i < sans.length; i++) if (strip(sans[i]) !== strip(line.moves[i][0])) return false;
  return true;
}

/**
 * Nächster Buchzug der Eröffnungslinie, solange die Partie ihr folgt (sonst null).
 * @param {{ moves: [string, string][] }|null} line  Linie mit [SAN, Erklärung]-Paaren
 * @param {string} startFen
 * @param {string[]} sans  bisher gespielte Züge (SAN)
 * @returns {{ uci: string, san: string, expl: string }|null}
 */
export function lineMove(line, startFen, sans) {
  if (!line || !inLine(line, sans)) return null;
  const [san, expl] = line.moves[sans.length];
  const c = new Chess(startFen);
  try {
    for (const s of sans) c.move(s);
    const m = c.move(san);
    return { uci: uciOf(m), san: m.san, expl };
  } catch { return null; }
}

/**
 * Nimmt der Computer ein Remis an? Erst ab Zug 10 und nur, wenn er nicht klar besser steht.
 * @param {{ cp?: number, mate?: number }} score  Bewertung aus Sicht von Weiß
 * @param {Color} botColor
 * @param {number} plies
 * @returns {'early'|'yes'|'no'}
 */
export function botDrawAnswer(score, botColor, plies) {
  if (plies < 20) return 'early';
  const sign = botColor === 'w' ? 1 : -1;
  const cp = score.mate !== undefined ? (score.mate * sign > 0 ? 9999 : -9999) : (score.cp ?? 0) * sign;
  return cp <= 30 ? 'yes' : 'no';
}

/**
 * Partie gegen den Computer: hält den Spielstand (das gespeicherte Partie-Objekt) und ändert ihn nach den Regeln.
 * Uhrzeiten in Millisekunden; `now` wird übergeben, damit Tests die Zeit steuern können.
 */
export class BotGame {
  /**
   * @param {any} game  gespeichertes Partie-Objekt { startFen, moves, sans, times?, cls?, userColor, time?, clocks?, takebacks, result? }
   * @param {number} [now]
   */
  constructor(game, now = Date.now()) {
    this.game = game;
    /** @type {Color} */ this.me = game.userColor;
    /** @type {Color} */ this.bot = other(game.userColor);
    this.turnStart = now;
    this.lastTick = now;
  }
  get plies() { return this.game.moves.length; }
  get over() { return !!this.game.result; }
  /** aktuelle Stellung */
  chess() { return replay(this.game.startFen, this.game.moves); }
  /** Stellung nach Halbzug n (−1 = Start) */
  chessAt(n) { return replay(this.game.startFen, this.game.moves, n); }
  turn() { return this.chess().turn(); }
  /** Ist der Zug legal? Dann der chess.js-Zug, sonst null (ändert nichts). */
  tryMove(mv) { try { return this.chess().move(mv); } catch { return null; } }

  /**
   * Zug ausführen: Zugliste, Bedenkzeit, Zeitzuschlag.
   * @returns {{ c: any, m: any }}
   */
  play(uci, now = Date.now()) {
    const g = this.game;
    const c = this.chess();
    const m = c.move(toMove(uci));
    g.moves.push(uci);
    g.sans.push(m.san);
    g.times = g.times || [];
    g.times[g.moves.length - 1] = Math.min(600000, now - this.turnStart);
    this.turnStart = now;
    if (g.time) g.clocks[m.color] += g.time.inc;
    return { c, m };
  }

  /** Nach dem Zug: Partie regulär beendet? */
  end() { return gameEnd(this.chess()); }

  /**
   * Uhr weiterlaufen lassen (die Uhr startet mit dem ersten Zug von Weiß).
   * @returns {Ending|null} Ende durch Zeitüberschreitung
   */
  tick(now = Date.now()) {
    const g = this.game;
    if (!g.time || g.result) { this.lastTick = now; return null; }
    const c = this.chess();
    const turn = c.turn();
    if (g.moves.length >= 1 || turn !== 'w') g.clocks[turn] -= now - this.lastTick;
    this.lastTick = now;
    if (g.clocks[turn] > 0) return null;
    g.clocks[turn] = 0;
    return timeoutEnd(c, turn);
  }

  /**
   * Bis vor den letzten eigenen Zug zurück.
   * @returns {number} zurückgenommene Halbzüge (0 = nichts zu tun)
   */
  takeback(now = Date.now()) {
    const g = this.game;
    if (g.result) return 0;
    const n = g.self ? (g.moves.length ? 1 : 0) : takebackPlies(this.turn(), this.me, g.moves.length); // gegen sich selbst: genau ein Halbzug
    if (!n) return 0;
    g.moves.splice(-n); g.sans.splice(-n);
    if (g.times) g.times.length = Math.min(g.times.length, g.moves.length);
    if (g.cls) g.cls.length = Math.min(g.cls.length, g.moves.length);
    g.takebacks = (g.takebacks || 0) + 1;
    this.turnStart = now;
    return n;
  }

  /** Ergebnis festhalten (einmalig); gibt false zurück, wenn die Partie schon beendet war. */
  finish(result, reason, now = Date.now()) {
    const g = this.game;
    if (g.result) return false;
    g.result = result; g.reason = reason; g.endedAt = now;
    return true;
  }
  /** 1 / 0.5 / 0 aus Sicht des Spielers */
  score() { return scoreFor(this.game.result, this.me); }
}
