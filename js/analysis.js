// Partie-Analyse: Bewertung jeder Stellung, Zugklassifizierung, Genauigkeit, Erklärungen.
import { Chess } from './vendor/chess.js';
import { getEngine, winPctFor, formatScore } from './engine.js';
import { isBook } from './openings.js';
import { describeMove, pvToSan, uciToSan, newlyHanging, sentence, uciToMove, NOM } from './explain.js';
import { sanDe, PIECE_VAL } from './notation.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function material(ch, color) {
  let s = 0;
  for (const row of ch.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VAL[p.type];
  return s;
}

/** Ergebnis-Score für Endstellungen (ohne Engine). */
function terminalScore(ch) {
  if (ch.isCheckmate()) return { cp: ch.turn() === 'w' ? -10000 : 10000, final: true };
  if (ch.isDraw() || ch.isStalemate()) return { cp: 0, final: true };
  return null;
}

/** Analysiert eine Stellung (Weiß-Sicht-Scores). */
// Gedächtnis für Bewertungen dieser Sitzung (FEN -> tiefste bekannte Bewertung). So muss die Partieanalyse
// Stellungen, die der Coach während der Partie schon bewertet hat, nicht noch einmal rechnen.
const MEMO = new Map();
const MEMO_MAX = 4000;
function memoGet(fen, depth, multipv) {
  const m = MEMO.get(fen);
  return m && m.depth >= depth && m.multipv >= multipv ? m.e : null;
}
function memoSet(fen, depth, multipv, e) {
  const m = MEMO.get(fen);
  if (m && m.depth >= depth && m.multipv >= multipv) return;
  MEMO.delete(fen);
  MEMO.set(fen, { depth, multipv, e });
  if (MEMO.size > MEMO_MAX) MEMO.delete(MEMO.keys().next().value);
}
/** Bewertung merken, die anderswo gewonnen wurde (z. B. aus einer Variante des Coaches). */
export const rememberEval = (fen, depth, multipv, e) => memoSet(fen, depth, multipv, e);
/** nur für Tests */
export const clearEvalMemo = () => MEMO.clear();

/**
 * Bewertet eine Stellung. movetime begrenzt die Rechenzeit (ms) zusätzlich zur Tiefe.
 * minMultipv: so viele Varianten reichen aus dem Gedächtnis (Standard: multipv).
 */
/**
 * Stellung bewerten (mit Zwischenspeicher).
 * @param {string} fen
 * @param {{ depth?: number, multipv?: number, onInfo?: Function, engine?: any, movetime?: number, minMultipv?: number }} [opts]
 */
export async function evalPosition(fen, { depth = 15, multipv = 2, onInfo, engine, movetime, minMultipv } = {}) {
  const ch = new Chess(fen);
  const t = terminalScore(ch);
  if (t) return { score: t, lines: [], best: null, terminal: true };
  if (!onInfo) { const m = memoGet(fen, depth, minMultipv ?? multipv); if (m) return m; }
  const r = await (engine || getEngine()).analyse({ fen, depth, multipv, onInfo, movetime });
  if (!r) return null;
  const e = { score: r.lines[0]?.score || { cp: 0 }, lines: r.lines, best: r.bestmove, terminal: false };
  if (r.lines[0]) memoSet(fen, Math.min(depth, r.lines[0].depth || 0), r.lines.length, e);
  return e;
}

export function moveAccuracy(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * Math.max(0, loss)) - 3.1669));
}

/**
 * Klassifiziert einen gespielten Zug.
 * before/after: Ergebnisse von evalPosition für die Stellung vor bzw. nach dem Zug.
 */
export function classifyMove({ fenBefore, uci, before, after, sans, index, prevOppLoss = 0 }) {
  const ch = new Chess(fenBefore);
  const color = ch.turn();
  const legal = ch.moves().length;
  const winBefore = winPctFor(before.score, color);
  const winAfter = winPctFor(after.score, color);
  const isBest = before.best === uci;
  const loss = isBest ? 0 : Math.max(0, winBefore - winAfter);
  // Matt verpasst / in Matt gelaufen sauber behandeln
  const accuracy = moveAccuracy(loss);
  let cls;
  if (legal === 1) cls = 'forced';
  else if (loss < 2 && isBook(sans, index + 1) && index < 30) cls = 'book';
  else if (isBest || loss < 0.5) cls = 'best';
  else if (loss < 2) cls = 'excellent';
  else if (loss < 5) cls = 'good';
  else if (loss < 10) cls = 'inaccuracy';
  else if (loss < 20) cls = 'mistake';
  else cls = 'blunder';

  if ((cls === 'mistake' || cls === 'blunder' || cls === 'inaccuracy') && prevOppLoss >= 10 && loss >= 8 && winAfter < 75 && winBefore > 60) cls = 'miss';

  // Großartig: einziger guter Zug
  if (cls === 'best' && before.lines.length >= 2 && legal > 1) {
    const second = winPctFor(before.lines[1].score, color);
    if (winBefore - second >= 15 && winAfter >= 35 && winAfter <= 97) cls = 'great';
  }
  // Brillant: gutes Figurenopfer
  if ((cls === 'best' || cls === 'great' || cls === 'excellent') && winAfter >= 45 && winBefore <= 96) {
    const pv = after.lines[0]?.pv || [];
    const matBefore = material(ch, color);
    const c = new Chess(fenBefore);
    c.move(uciToMove(uci));
    let worst = material(c, color);
    let ok = true;
    for (const u of pv.slice(0, 4)) {
      try { c.move(uciToMove(u)); } catch { ok = false; break; }
      worst = Math.min(worst, material(c, color));
    }
    const endMat = ok ? material(c, color) : matBefore;
    if (ok && worst <= matBefore - 2 && endMat <= matBefore - 2) cls = 'brilliant';
  }
  return { color, winBefore, winAfter, loss, accuracy, cls, isBest };
}

/** Erzeugt eine verständliche Erklärung zum Zug. */
export function explainMove(mv) {
  const { fenBefore, fenAfter, uci, cls, before, after, color } = mv;
  const playedSan = sanDe(mv.san);
  const parts = [];
  const bestSan = before.best ? sanDe(uciToSan(fenBefore, before.best)) : null;
  const played = describeMove(fenBefore, uci);
  const good = ['brilliant', 'great', 'best', 'excellent', 'book', 'good', 'forced'].includes(cls);

  if (cls === 'brilliant') parts.push(`<b>${playedSan}!!</b> ist ein brillantes Opfer: Du gibst Material, aber die Stellung wird dadurch stärker.`);
  else if (cls === 'great') parts.push(`<b>${playedSan}!</b> war der einzige Zug, der die Stellung hält bzw. den Vorteil wahrt – alle Alternativen waren deutlich schlechter.`);
  else if (cls === 'book') parts.push(`<b>${playedSan}</b> ist ein bekannter Eröffnungszug (Theorie).`);
  else if (cls === 'forced') parts.push(`<b>${playedSan}</b> war der einzige legale Zug.`);
  else if (cls === 'best') parts.push(mv.isBest ? `<b>${playedSan}</b> ist der beste Zug laut Engine.` : `<b>${playedSan}</b> ist praktisch gleichwertig mit dem besten Zug.`);
  else if (cls === 'excellent') parts.push(`<b>${playedSan}</b> ist ein exzellenter Zug, fast so gut wie der beste.`);
  else if (cls === 'good') parts.push(`<b>${playedSan}</b> ist ein solider Zug.`);

  if (good && played.length) parts.push(sentence(played));

  if (!good) {
    const label = { inaccuracy: 'eine Ungenauigkeit', mistake: 'ein Fehler', blunder: 'ein grober Fehler (Patzer)', miss: 'eine verpasste Chance' }[cls];
    parts.push(`<b>${playedSan}</b> ist ${label}.`);
    // Warum schlecht?
    const oppBest = after.lines[0];
    if (oppBest && oppBest.score.mate !== undefined && ((color === 'w' && oppBest.score.mate < 0) || (color === 'b' && oppBest.score.mate > 0))) {
      parts.push(`Danach hat der Gegner <b>Matt in ${Math.abs(oppBest.score.mate)}</b>: ${pvToSan(fenAfter, oppBest.pv, Math.abs(oppBest.score.mate) * 2)}.`);
    } else if (oppBest && oppBest.pv.length) {
      const reply = oppBest.pv[0];
      const replyReasons = describeMove(fenAfter, reply);
      const hang = newlyHanging(fenBefore, uci);
      if (hang.length) parts.push(`Dadurch steht ${NOM[hang[0].type]} auf ${hang[0].square} ungeschützt.`);
      if (replyReasons.length) parts.push(`Der Gegner antwortet stark mit <b>${sanDe(uciToSan(fenAfter, reply))}</b>: ${sentence(replyReasons, 2)}`);
      else parts.push(`Die beste Antwort des Gegners ist <b>${pvToSan(fenAfter, oppBest.pv, 4)}</b>.`);
    }
    if (cls === 'miss') parts.push('Der Gegner hatte gerade einen Fehler gemacht – diese Chance hast du nicht genutzt.');
    // Was wäre besser gewesen?
    if (bestSan && before.lines[0]) {
      const bestReasons = describeMove(fenBefore, before.best);
      const bestMate = before.lines[0].score.mate;
      let s = `Besser war <b>${bestSan}</b> (${formatScore(before.lines[0].score)} statt ${formatScore(after.score)})`;
      if (bestMate !== undefined && ((color === 'w' && bestMate > 0) || (color === 'b' && bestMate < 0))) s += ` – damit hättest du <b>Matt in ${Math.abs(bestMate)}</b> gehabt`;
      parts.push(s + '.');
      if (bestReasons.length) parts.push(`${bestSan}: ${sentence(bestReasons)}`);
      parts.push(`Beste Fortsetzung: ${pvToSan(fenBefore, before.lines[0].pv, 8)}`);
    }
  } else if (before.best && before.best !== uci && cls !== 'book' && cls !== 'forced' && before.lines[0]) {
    parts.push(`Die Engine bevorzugt <b>${bestSan}</b>: ${pvToSan(fenBefore, before.lines[0].pv, 6)}`);
  }
  return parts.filter(Boolean).join(' ');
}

/** Genauigkeit einer Seite (Mischung aus arithmetischem und harmonischem Mittel). */
export function gameAccuracy(moves, color) {
  const acc = moves.filter((m) => m.color === color).map((m) => m.accuracy);
  if (!acc.length) return null;
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length;
  const harm = acc.length / acc.reduce((a, b) => a + 1 / Math.max(b, 5), 0);
  return (mean + harm) / 2;
}

/** Grobe Schätzung der Spielstärke aus der Genauigkeit. */
export function estimateRating(acc) {
  if (acc == null) return null;
  const pts = [[0, 100], [40, 300], [50, 500], [60, 800], [70, 1100], [77, 1400], [83, 1700], [88, 2000], [92, 2300], [95, 2600], [98, 2900], [100, 3100]];
  for (let i = 1; i < pts.length; i++) {
    if (acc <= pts[i][0]) {
      const [a0, r0] = pts[i - 1]; const [a1, r1] = pts[i];
      return Math.round((r0 + (r1 - r0) * (acc - a0) / (a1 - a0)) / 50) * 50;
    }
  }
  return 3100;
}

/**
 * Analysiert eine ganze Partie.
 * @param {string} startFen
 * @param {string[]} ucis gespielte Züge
 * @param {object} opts { depth, onProgress(i, n) }
 */
/**
 * Analysiert eine ganze Partie. engines: mehrere Engines rechnen parallel (je ein Web Worker);
 * quick: Bewertungen mit nur einer Variante aus dem Gedächtnis reichen (schnelle Übersicht).
 */
/**
 * Ganze Partie analysieren.
 * @param {string} startFen
 * @param {string[]} ucis
 * @param {{ depth?: number, onProgress?: (done: number, total: number) => void, engine?: any, engines?: any[], quick?: boolean }} [opts]
 */
export async function analyseGame(startFen, ucis, { depth = 15, onProgress, engine, engines, quick = false } = {}) {
  const ch = new Chess(startFen);
  const fens = [ch.fen()];
  const sans = [];
  for (const u of ucis) { const m = ch.move(uciToMove(u)); sans.push(m.san); fens.push(ch.fen()); }
  const evals = new Array(fens.length);
  const pool = engines?.length ? engines : [engine || getEngine()];
  let next = 0; let done = 0; let failed = false;
  if (onProgress) onProgress(0, fens.length);
  const worker = async (eng) => {
    while (!failed && next < fens.length) {
      const i = next++;
      const e = await evalPosition(fens[i], { depth, multipv: 2, engine: eng, minMultipv: quick ? 1 : 2 });
      if (!e) { failed = true; return; } // abgebrochen
      evals[i] = e;
      done++;
      if (onProgress) onProgress(done, fens.length);
    }
  };
  await Promise.all(pool.map(worker));
  if (failed) return null;
  if (onProgress) onProgress(fens.length, fens.length);
  return buildAnalysis(fens, sans, ucis, evals, depth);
}

/**
 * Analyse aus den Bewertungen des Servers (server/analysis.mjs): pro Stellung { best, lines: [{ scoreStm, pv }] },
 * Wertung aus Sicht der Seite am Zug. Ergebnis wie analyseGame – oder null, wenn die Daten nicht passen.
 */
export function analysisFromServer(startFen, ucis, server) {
  if (!server?.evals || server.evals.length !== ucis.length + 1 || server.moves?.join() !== ucis.join()) return null;
  const ch = new Chess(startFen);
  const fens = [ch.fen()]; const sans = [];
  try { for (const u of ucis) { const m = ch.move(uciToMove(u)); sans.push(m.san); fens.push(ch.fen()); } } catch { return null; }
  const toWhite = (s, turn) => (turn === 'w' ? { ...s } : s.mate !== undefined ? { mate: -s.mate } : { cp: -s.cp });
  const evals = fens.map((fen, i) => {
    const c = new Chess(fen);
    const t = terminalScore(c);
    if (t) return { score: t, lines: [], best: null, terminal: true };
    const e = server.evals[i] || {};
    const lines = (e.lines || []).filter((l) => l?.scoreStm && Array.isArray(l.pv) && l.pv.length).map((l) => ({ score: toWhite(l.scoreStm, c.turn()), pv: l.pv, depth: l.depth }));
    return { score: lines[0]?.score || { cp: 0 }, lines, best: e.best || lines[0]?.pv[0] || null, terminal: false };
  });
  const res = buildAnalysis(fens, sans, ucis, evals, server.depth || 20);
  res.server = true;
  return res;
}

function buildAnalysis(fens, sans, ucis, evals, depth) {
  const moves = [];
  let prevLoss = 0;
  for (let i = 0; i < ucis.length; i++) {
    const c = classifyMove({ fenBefore: fens[i], uci: ucis[i], before: evals[i], after: evals[i + 1], sans, index: i, prevOppLoss: prevLoss });
    /** @type {any} */
    const mv = {
      ply: i, san: sans[i], uci: ucis[i], fenBefore: fens[i], fenAfter: fens[i + 1],
      before: compact(evals[i]), after: compact(evals[i + 1]), ...c,
    };
    mv.explanation = explainMove(mv);
    mv.motif = motifOf(mv);
    moves.push(mv);
    prevLoss = c.loss;
  }
  const result = {
    depth,
    startEval: compact(evals[0]),
    moves,
    accuracy: { w: gameAccuracy(moves, 'w'), b: gameAccuracy(moves, 'b') },
  };
  // Schätzung nur bei genügend Zügen sinnvoll
  const enough = (c) => moves.filter((m) => m.color === c && m.cls !== 'book').length >= 8;
  result.rating = { w: enough('w') ? estimateRating(result.accuracy.w) : null, b: enough('b') ? estimateRating(result.accuracy.b) : null };
  return result;
}

function compact(e) {
  return { score: e.score, best: e.best, lines: (e.lines || []).slice(0, 2).map((l) => ({ score: l.score, pv: l.pv.slice(0, 12) })) };
}

export function countClasses(moves, color) {
  const c = {};
  for (const m of moves) if (m.color === color) c[m.cls] = (c[m.cls] || 0) + 1;
  return c;
}

export { PIECE_VAL };

// ---------- Kompakte Speicherung ----------
// Gespeichert wird jede Stellungsbewertung nur einmal (evals[i] = Stellung vor Zug i),
// dazu pro Zug nur die Kennzahlen. FENs, SAN und Erklärungen werden beim Laden neu erzeugt.

const r1 = (x) => Math.round(x * 10) / 10;
const packEval = (e) => ({ s: e.score, b: e.best || null, l: (e.lines || []).slice(0, 2).map((l) => ({ s: l.score, p: l.pv.slice(0, 10) })) });
const unpackEval = (e) => ({ score: e.s, best: e.b, lines: e.l.map((l) => ({ score: l.s, pv: l.p })) });

/** Volle Analyse -> kompakte Form (idempotent). */
export function packAnalysis(a) {
  if (!a || a.v === 2) return a;
  const evals = [packEval(a.startEval), ...a.moves.map((m) => packEval(m.after))];
  return {
    v: 2, depth: a.depth, evals, accuracy: a.accuracy, rating: a.rating,
    moves: a.moves.map((m) => ({ cls: m.cls, color: m.color, accuracy: r1(m.accuracy), loss: r1(m.loss), winBefore: r1(m.winBefore), winAfter: r1(m.winAfter), isBest: m.isBest, ...(m.motif ? { motif: m.motif } : {}) })),
  };
}

/** Kompakte Form -> volle Analyse mit FENs, SAN und Erklärungen. */
export function unpackAnalysis(a, startFen, ucis) {
  if (!a || a.v !== 2) return a;
  const ch = new Chess(startFen);
  const evals = a.evals.map(unpackEval);
  const moves = a.moves.map((m, i) => {
    const fenBefore = ch.fen();
    const mv = ch.move(uciToMove(ucis[i]));
    const full = { ...m, ply: i, san: mv.san, uci: ucis[i], fenBefore, fenAfter: ch.fen(), before: evals[i], after: evals[i + 1] };
    full.explanation = explainMove(full);
    if (full.motif === undefined) full.motif = motifOf(full);
    return full;
  });
  return { depth: a.depth, startEval: evals[0], moves, accuracy: a.accuracy, rating: a.rating };
}

// ---------- Zusammenfassung: Phasen, Schlüsselmomente, Fazit ----------

/** Anzahl Leichtfiguren + Schwerfiguren (ohne Könige/Bauern) aus einer FEN. */
function pieceCount(fen) {
  return (fen.split(' ')[0].match(/[nbrqNBRQ]/g) || []).length;
}

/** Partiephase vor dem Zug: 'opening' | 'middlegame' | 'endgame'. */
export function phaseOf(fen, ply) {
  const n = pieceCount(fen);
  if (n <= 6) return 'endgame';
  if (ply < 20 && n > 10) return 'opening';
  return 'middlegame';
}

export const PHASE_NAME = { opening: 'Eröffnung', middlegame: 'Mittelspiel', endgame: 'Endspiel' };
const PHASE_IN = { opening: 'in der Eröffnung', middlegame: 'im Mittelspiel', endgame: 'im Endspiel' };

const moveLabel = (m) => `${Math.floor(m.ply / 2) + 1}${m.color === 'w' ? '.' : '…'} ${sanDe(m.san)}`;

/**
 * Wertet eine (entpackte) Analyse aus Sicht des Spielers aus.
 * @returns {{ phases: any, keyMoments: any[], moments: any[], summary: string[] }}
 */
export function gameInsights(A, userColor) {
  const mine = A.moves.filter((m) => m.color === userColor);
  const phases = {};
  for (const m of mine) {
    const ph = phaseOf(m.fenBefore, m.ply);
    (phases[ph] = phases[ph] || { sum: 0, n: 0, errors: 0 });
    phases[ph].sum += m.accuracy; phases[ph].n++;
    if (['mistake', 'blunder', 'miss'].includes(m.cls)) phases[ph].errors++;
  }
  for (const p of Object.values(phases)) p.acc = p.sum / p.n;

  // Schlüsselmomente: größte Einbrüche (eigene Fehler, verpasste Chancen) und Glanzpunkte
  const key = [];
  for (const m of A.moves) {
    const myWinBefore = m.color === userColor ? m.winBefore : 100 - m.winBefore;
    const myWinAfter = m.color === userColor ? m.winAfter : 100 - m.winAfter;
    if (m.color === userColor && ['blunder', 'mistake', 'miss'].includes(m.cls)) {
      key.push({ ply: m.ply, weight: m.loss, kind: 'bad', text: `${moveLabel(m)} – ${CLS_LABEL[m.cls]}: Gewinnchance ${Math.round(myWinBefore)} % → ${Math.round(myWinAfter)} %` });
    } else if (m.color === userColor && ['brilliant', 'great'].includes(m.cls)) {
      key.push({ ply: m.ply, weight: 15, kind: 'good', text: `${moveLabel(m)} – ${CLS_LABEL[m.cls]}! Der einzige starke Zug` });
    } else if (m.color !== userColor && ['blunder', 'mistake'].includes(m.cls) && m.loss >= 15) {
      key.push({ ply: m.ply, weight: m.loss * 0.6, kind: 'chance', text: `${moveLabel(m)} – Fehler des Gegners: deine Chance (${Math.round(myWinAfter)} %)` });
    }
  }
  key.sort((a, b) => b.weight - a.weight);
  const keyMoments = key.slice(0, 4).sort((a, b) => a.ply - b.ply);
  const moments = key.slice(0, 6).sort((a, b) => a.ply - b.ply); // für die geführte Besprechung

  // Fazit in Worten
  const summary = [];
  const acc = A.accuracy[userColor];
  const counts = countClasses(A.moves, userColor);
  if (acc != null) {
    const verdict = acc >= 90 ? 'Hervorragend gespielt' : acc >= 80 ? 'Starke Partie' : acc >= 70 ? 'Solide Partie' : acc >= 55 ? 'Durchwachsene Partie' : 'Schwierige Partie';
    summary.push(`${verdict}: ${acc.toFixed(1)} % Genauigkeit${A.rating[userColor] ? ` (entspricht etwa ${A.rating[userColor]} Elo)` : ''}.`);
  }
  const ph = Object.entries(phases).filter(([, p]) => p.n >= 3);
  if (ph.length >= 2) {
    ph.sort((a, b) => b[1].acc - a[1].acc);
    const [best, worst] = [ph[0], ph[ph.length - 1]];
    if (best[1].acc - worst[1].acc >= 6) summary.push(`Am stärksten warst du ${PHASE_IN[best[0]]} (${best[1].acc.toFixed(0)} %), am schwächsten ${PHASE_IN[worst[0]]} (${worst[1].acc.toFixed(0)} %).`);
    else summary.push('Deine Leistung war über alle Partiephasen gleichmäßig.');
  }
  // Wendepunkt: größter eigener Einbruch
  const worstMove = mine.filter((m) => m.loss >= 10).sort((a, b) => b.loss - a.loss)[0];
  if (worstMove) summary.push(`Wendepunkt war ${moveLabel(worstMove)}: Danach sank deine Gewinnchance von ${Math.round(worstMove.winBefore)} % auf ${Math.round(worstMove.winAfter)} %.`);
  const bl = counts.blunder || 0; const mi = (counts.mistake || 0); const ms = counts.miss || 0; const ina = counts.inaccuracy || 0;
  if (!bl && !mi && !ms) summary.push(ina ? `Keine groben Fehler, nur ${ina} Ungenauigkeit${ina > 1 ? 'en' : ''} – sehr sauber!` : 'Keine Fehler – makellos!');
  else summary.push([bl && `${bl} Patzer`, mi && `${mi} Fehler`, ms && `${ms} verpasste Chance${ms > 1 ? 'n' : ''}`, ina && `${ina} Ungenauigkeit${ina > 1 ? 'en' : ''}`].filter(Boolean).join(', ') + '.');
  const chances = A.moves.filter((m) => m.color !== userColor && ['blunder', 'mistake'].includes(m.cls) && m.loss >= 15);
  const used = chances.filter((c) => { const next = A.moves[c.ply + 1]; return next && !['mistake', 'blunder', 'miss', 'inaccuracy'].includes(next.cls); }).length;
  if (chances.length) summary.push(`Der Gegner hat ${chances.length}× deutlich danebengegriffen – ${used === chances.length ? 'du hast jede Chance genutzt' : `du hast ${used} davon genutzt`}.`);
  return { phases, keyMoments, moments, summary };
}

const CLS_LABEL = { brilliant: 'Brillant', great: 'Großartig', mistake: 'Fehler', blunder: 'Patzer', miss: 'Verpasst' };

// ---------- Fehlerursachen (Motive) ----------

export const MOTIFS = {
  hanging: { label: 'Figur hängen gelassen', tip: 'Prüfe vor jedem Zug: Welche Figuren greift der Gegner nach meinem Zug an – und sind sie gedeckt?', action: ['#/threats', '„Was droht?“ üben'], puzzle: 'hanging' },
  allowedMate: { label: 'Matt zugelassen', tip: 'Achte auf die Sicherheit deines Königs: Schachs, Schlagzüge und Drohungen des Gegners zuerst prüfen.', action: ['#/puzzles/mate', 'Matt-Puzzles'], puzzle: 'mate' },
  missedMate: { label: 'Matt übersehen', tip: 'Suche in jeder Stellung zuerst nach Schachs – dort verstecken sich die Mattkombinationen.', action: ['#/puzzles/mate', 'Matt-Puzzles'], puzzle: 'mate' },
  missedFork: { label: 'Gabel/Doppelangriff übersehen', tip: 'Springer und Dame lieben Doppelangriffe. Schau, welche Felder zwei gegnerische Figuren gleichzeitig angreifen.', action: ['#/puzzles/fork', 'Gabel-Puzzles'], puzzle: 'fork' },
  missedWin: { label: 'Geschenk nicht genommen', tip: 'Wenn der Gegner zieht: Frag dich immer, was der Zug angreift und was er ungedeckt lässt.', action: ['#/puzzles/hanging', 'Puzzles: hängende Figuren'], puzzle: 'hanging' },
  opening: { label: 'Fehler in der Eröffnung', tip: 'Entwickle Figuren, besetze das Zentrum, rochiere früh – und ziehe dieselbe Figur nicht doppelt ohne Grund.', action: ['#/openings', 'Eröffnungen üben'] },
  endgame: { label: 'Fehler im Endspiel', tip: 'Im Endspiel zählen aktiver König und Freibauern. Rechne Bauernrennen genau.', action: ['#/endgames', 'Endspiele üben'] },
  positional: { label: 'Stellungsfehler', tip: 'Kein taktischer Fehler – eher ein schwacher Plan. Vergleiche in der Analyse deinen Zug mit dem Engine-Plan.', action: ['#/mistakes', 'Fehler-Training'] },
};

/** Ordnet einen Fehler (voll entpackter Zug) einer Ursache zu. Nur für Ungenauigkeiten und schlechter. */
export function motifOf(mv) {
  if (!['inaccuracy', 'mistake', 'blunder', 'miss'].includes(mv.cls)) return null;
  const me = mv.color;
  const good = (score) => score && score.mate !== undefined && (me === 'w' ? score.mate > 0 : score.mate < 0);
  const bad = (score) => score && score.mate !== undefined && (me === 'w' ? score.mate < 0 : score.mate > 0);
  const bestLine = mv.before.lines[0];
  if (bad(mv.after.lines[0]?.score || mv.after.score)) return 'allowedMate';
  if (bestLine && good(bestLine.score) && !good(mv.after.score)) return 'missedMate';
  const reply = mv.after.lines[0]?.pv?.[0];
  if (reply) {
    const ch = new Chess(mv.fenAfter);
    let r;
    try { r = ch.move(uciToMove(reply)); } catch { r = null; }
    const hang = newlyHanging(mv.fenBefore, mv.uci);
    if (r && r.captured && hang.some((p) => p.square === r.to)) return 'hanging';
  }
  if (mv.before.best) {
    const reasons = describeMove(mv.fenBefore, mv.before.best).join(' ');
    if (/Gabel/.test(reasons)) return 'missedFork';
    if (/Materialgewinn/.test(reasons)) return 'missedWin';
  }
  const ph = phaseOf(mv.fenBefore, mv.ply);
  if (ph === 'opening') return 'opening';
  if (ph === 'endgame') return 'endgame';
  return 'positional';
}
