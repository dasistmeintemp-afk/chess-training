// Erklärungen in Worten: Was macht ein Zug? Warum ist er gut oder schlecht?
import { Chess } from './vendor/chess.js';
import { PIECE_NAME, PIECE_ACC, PIECE_VAL, sanDe } from './notation.js';

const opp = (c) => (c === 'w' ? 'b' : 'w');
// Relativpronomen und Nominativ passend zum Geschlecht (die Dame, der Turm …)
const REL = (t) => (t === 'q' ? 'die' : 'der');
export const NOM = { p: 'der Bauer', n: 'der Springer', b: 'der Läufer', r: 'der Turm', q: 'die Dame', k: 'der König' };
const START_MINOR = { w: ['b1', 'g1', 'c1', 'f1'], b: ['b8', 'g8', 'c8', 'f8'] };
const CENTER = ['d4', 'e4', 'd5', 'e5'];

export function uciToMove(uci) { return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }; }

/** Wandelt eine UCI-Variante in SAN um (mit Zugnummern), max. n Halbzüge. */
export function pvToSan(fen, pv, n = 8, numbered = true) {
  const c = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, n)) {
    let m;
    try { m = c.move(uciToMove(u)); } catch { break; }
    out.push({ san: m.san, color: m.color, num: Math.ceil(c.history().length / 1) });
  }
  if (!numbered) return out.map((x) => sanDe(x.san)).join(' ');
  const start = new Chess(fen);
  let moveNo = +fen.split(' ')[5] || 1;
  let color = start.turn();
  const parts = [];
  out.forEach((x, i) => {
    if (color === 'w') parts.push(`${moveNo}.`);
    else if (i === 0) parts.push(`${moveNo}…`);
    parts.push(sanDe(x.san));
    if (color === 'b') moveNo++;
    color = opp(color);
  });
  return parts.join(' ');
}

export function uciToSan(fen, uci) {
  try { return new Chess(fen).move(uciToMove(uci)).san; } catch { return uci; }
}

/** Ist die Figur auf sq (vereinfacht) hängend? */
export function isHanging(ch, sq) {
  const p = ch.get(sq);
  if (!p || p.type === 'k') return false;
  const attackers = ch.attackers(sq, opp(p.color));
  if (!attackers.length) return false;
  const defenders = ch.attackers(sq, p.color);
  if (!defenders.length) return true;
  const minAtt = Math.min(...attackers.map((s) => PIECE_VAL[ch.get(s).type]));
  return minAtt < PIECE_VAL[p.type];
}

function hangingPieces(ch, color) {
  const out = [];
  for (const row of ch.board()) for (const p of row) {
    if (p && p.color === color && p.type !== 'p' && isHanging(ch, p.square)) out.push(p);
  }
  return out;
}

/** Figuren der Gegenseite, die von der Figur auf sq lohnend angegriffen werden. */
function targetsFrom(ch, sq, color) {
  const mover = ch.get(sq);
  const out = [];
  for (const row of ch.board()) for (const p of row) {
    if (!p || p.color === color || p.type === 'p') continue;
    if (!ch.attackers(p.square, color).includes(sq)) continue;
    const defended = ch.attackers(p.square, p.color).length > 0;
    if (p.type === 'k' || PIECE_VAL[p.type] > PIECE_VAL[mover.type] || !defended) out.push(p);
  }
  return out;
}

function fileOpen(ch, file) {
  for (let r = 1; r <= 8; r++) { const p = ch.get(file + r); if (p && p.type === 'p') return false; }
  return true;
}

/**
 * Beschreibt einen Zug in Worten.
 * @returns {string[]} Liste von Gründen (vollständige Satzteile)
 */
export function describeMove(fen, uci) {
  const ch = new Chess(fen);
  const me = ch.turn();
  const wasCheck = ch.inCheck();
  const hangBefore = hangingPieces(ch, me).map((p) => p.square);
  let m;
  try { m = ch.move(uciToMove(uci)); } catch { return []; }
  const r = [];
  if (ch.isCheckmate()) return ['setzt Schachmatt'];
  if (ch.isStalemate()) r.push('führt zum Patt (Remis)');
  if (wasCheck) r.push('pariert das Schach');
  if (m.flags.includes('k') || m.flags.includes('q')) r.push('bringt den König mit der Rochade in Sicherheit und aktiviert den Turm');
  if (m.captured) {
    const capVal = PIECE_VAL[m.captured];
    // War die geschlagene Figur ungedeckt bzw. mehr wert?
    const before = new Chess(fen);
    const defended = before.attackers(m.to, opp(me)).length > 0;
    if (!defended) r.push(`schlägt ${PIECE_ACC[m.captured]} auf ${m.to}, ${REL(m.captured)} ungedeckt war – Materialgewinn`);
    else if (capVal > PIECE_VAL[m.piece]) r.push(`schlägt ${PIECE_ACC[m.captured]} auf ${m.to} mit einer leichteren Figur – Materialgewinn`);
    else if (capVal === PIECE_VAL[m.piece]) r.push(`tauscht auf ${m.to} ab`);
    else r.push(`schlägt ${PIECE_ACC[m.captured]} auf ${m.to}`);
  }
  if (m.promotion) r.push(`verwandelt den Bauern in ${m.promotion === 'q' ? 'eine Dame' : 'eine(n) ' + PIECE_NAME[m.promotion]}`);
  if (ch.inCheck()) r.push('gibt Schach und zwingt den Gegner zu reagieren');
  const targets = targetsFrom(ch, m.to, me).filter((p) => p.type !== 'k');
  if (targets.length >= 2 || (targets.length === 1 && ch.inCheck())) {
    const names = targets.map((p) => `${PIECE_ACC[p.type]} auf ${p.square}`);
    if (ch.inCheck()) names.unshift('den König');
    r.push(`Gabel: greift gleichzeitig ${names.join(' und ')} an`);
  } else if (targets.length === 1) {
    const p = targets[0];
    r.push(`greift ${PIECE_ACC[p.type]} auf ${p.square} an${ch.attackers(p.square, p.color).length ? '' : `, ${REL(p.type)} ungedeckt ist`}`);
  }
  // Abzugsangriff: andere eigene Figuren greifen jetzt etwas Wertvolles an
  for (const row of ch.board()) for (const p of row) {
    if (!p || p.color !== me || p.square === m.to || p.type === 'p' || p.type === 'k' || p.type === 'n') continue;
    const now = targetsFrom(ch, p.square, me).filter((t) => t.type !== 'k' && PIECE_VAL[t.type] >= 5);
    if (!now.length) continue;
    const before = new Chess(fen);
    const was = before.get(now[0].square) && before.attackers(now[0].square, me).includes(p.square);
    if (!was) { r.push(`öffnet die Linie: ${PIECE_NAME[p.type]} ${p.square} greift jetzt ${PIECE_ACC[now[0].type]} an (Abzugsangriff)`); break; }
  }
  if (hangBefore.includes(m.from) && !isHanging(ch, m.to)) r.push(`bringt ${PIECE_ACC[m.piece]} aus der Gefahrenzone`);
  for (const sq of hangBefore) {
    if (sq === m.from) continue;
    const p = ch.get(sq);
    if (p && p.color === me && !isHanging(ch, sq)) r.push(`deckt ${PIECE_ACC[p.type]} auf ${sq}, ${REL(p.type)} vorher bedroht war`);
  }
  // Verteidigung: eigener Stein war mehrfach angegriffen als gedeckt -> jetzt ausreichend gedeckt
  {
    const before = new Chess(fen);
    for (const row of ch.board()) for (const p of row) {
      if (!p || p.color !== me || p.square === m.to || p.type === 'k') continue;
      const attB = before.attackers(p.square, opp(me)).length;
      const defB = before.attackers(p.square, me).length;
      const att = ch.attackers(p.square, opp(me)).length;
      const def = ch.attackers(p.square, me).length;
      if (attB > defB && def > defB && def >= att && !hangBefore.includes(p.square)) {
        r.push(`verstärkt die Verteidigung ${p.type === 'p' ? 'des Bauern' : 'von ' + PIECE_ACC[p.type]} auf ${p.square}, ${REL(p.type)} angegriffen war`);
        break;
      }
    }
  }
  const moveNo = +fen.split(' ')[5] || 1;
  if (moveNo <= 15 && START_MINOR[me].includes(m.from) && (m.piece === 'n' || m.piece === 'b')) r.push('entwickelt eine Leichtfigur');
  if (m.piece === 'p' && CENTER.includes(m.to) && moveNo <= 15) r.push('besetzt das Zentrum');
  else if ((m.piece === 'n') && ['c3', 'f3', 'c6', 'f6', 'd2', 'd7', 'e2', 'e7'].includes(m.to) && moveNo <= 12) r.push('kontrolliert wichtige Zentrumsfelder');
  if (m.piece === 'r' && fileOpen(ch, m.to[0]) && m.from[0] !== m.to[0]) r.push(`besetzt die offene ${m.to[0]}-Linie`);
  if (m.piece === 'p' && ((me === 'w' && +m.to[1] >= 6) || (me === 'b' && +m.to[1] <= 3))) r.push('treibt einen weit vorgerückten Bauern Richtung Umwandlung');
  if (m.piece === 'k' && !m.flags.includes('k') && !m.flags.includes('q')) {
    const pieces = ch.board().flat().filter((p) => p && p.type !== 'p' && p.type !== 'k').length;
    if (pieces <= 4) r.push('aktiviert den König – im Endspiel ist er eine starke Figur');
  }
  return r;
}

/** Was hängt nach dem Zug neu ein? (für Fehlererklärungen) */
export function newlyHanging(fenBefore, uci) {
  const ch = new Chess(fenBefore);
  const me = ch.turn();
  const before = new Set(hangingPieces(ch, me).map((p) => p.square));
  try { ch.move(uciToMove(uci)); } catch { return []; }
  return hangingPieces(ch, me).filter((p) => !before.has(p.square) || p.square === uci.slice(2, 4));
}

export function sentence(reasons, max = 3) {
  const r = reasons.slice(0, max);
  if (!r.length) return '';
  const s = r.length === 1 ? r[0] : r.slice(0, -1).join(', ') + ' und ' + r[r.length - 1];
  return s.charAt(0).toUpperCase() + s.slice(1) + '.';
}

// ---------- Puzzle-Erklärungen ----------

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function mat(ch, color) {
  let s = 0;
  for (const row of ch.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VALUE[p.type];
  return s;
}
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const MAT_NAMES = [[9, 'eine Dame'], [5, 'einen Turm'], [3, 'eine Leichtfigur'], [1, 'einen Bauern']];
function gainText(d) {
  if (d <= 0) return null;
  const hit = MAT_NAMES.find(([v]) => d >= v);
  return `Du gewinnst Material (+${d}${hit ? `, etwa ${hit[1]}` : ''}).`;
}

/**
 * Erklärt eine Puzzle-Lösung.
 * fen: Stellung VOR dem Fehler des Gegners, moves: [Fehler, Lösung1, Antwort1, Lösung2, …] (UCI)
 * @returns {string} HTML
 */
export function explainSolution(fen, moves) {
  const ch = new Chess(fen);
  const parts = [];
  // 1. Der Fehler des Gegners
  const fenBefore = ch.fen();
  const blunder = ch.move(uciToMove(moves[0]));
  const me = ch.turn();
  const hang = newlyHanging(fenBefore, moves[0]);
  let b = `<p><b>Der Fehler des Gegners:</b> ${sanDe(blunder.san)}`;
  if (hang.length) b += ` – damit stand ${NOM[hang[0].type]} auf ${hang[0].square} ungeschützt`;
  parts.push(b + '.</p>');
  // 2. Die Lösung Zug für Zug
  const startMat = mat(ch, me);
  const items = [];
  let moveNo = +ch.fen().split(' ')[5];
  for (let i = 1; i < moves.length; i++) {
    const f = ch.fen();
    const turn = ch.turn();
    const reasons = turn === me ? describeMove(f, moves[i]) : [];
    const m = ch.move(uciToMove(moves[i]));
    const label = `${moveNo}${turn === 'w' ? '.' : '…'} ${sanDe(m.san)}`;
    if (turn === me) items.push(`<li><b>${label}</b>${reasons.length ? ' – ' + lc(sentence(reasons, 3)) : ''}</li>`);
    else items.push(`<li class="muted">${label} – ${ch.inCheck() ? 'erzwungen' : 'die beste Verteidigung'}</li>`);
    if (turn === 'b') moveNo++;
  }
  parts.push(`<ol class="sol-steps">${items.join('')}</ol>`);
  // 3. Ergebnis
  if (ch.isCheckmate()) parts.push('<p><b>Ergebnis:</b> Schachmatt!</p>');
  else {
    const g = gainText(mat(ch, me) - startMat);
    parts.push(`<p><b>Ergebnis:</b> ${g || 'Du erreichst eine klar gewonnene Stellung.'}</p>`);
  }
  return parts.join('');
}

/**
 * Erklärt, warum ein falscher Zug nicht funktioniert (mit Engine).
 * fen: Stellung, in der gezogen wurde; wrongUci: der falsche Zug; bestUci: der Lösungszug
 * engineEval(fen) => Promise<{score, lines}> (Score aus Sicht von Weiß)
 */
export async function explainWrongMove(fen, wrongUci, bestUci, engineEval, formatScore) {
  const ch = new Chess(fen);
  const me = ch.turn();
  const m = ch.move(uciToMove(wrongUci));
  if (ch.isStalemate()) return `<p><b>${sanDe(m.san)}</b> führt zum Patt – damit verschenkst du den Sieg.</p>`;
  const after = await engineEval(ch.fen());
  if (!after) return '';
  const parts = [];
  const reply = after.lines[0]?.pv?.[0];
  const sc = after.score;
  const mateAgainst = sc.mate !== undefined && ((me === 'w' && sc.mate < 0) || (me === 'b' && sc.mate > 0));
  let t = `<p><b>Warum nicht ${sanDe(m.san)}?</b> `;
  if (mateAgainst) t += `Danach setzt dich der Gegner matt: ${pvToSan(ch.fen(), after.lines[0].pv, 6)}.`;
  else if (reply) {
    const r = describeMove(ch.fen(), reply);
    t += `Der Gegner antwortet mit <b>${sanDe(uciToSan(ch.fen(), reply))}</b>${r.length ? ' – ' + lc(sentence(r, 2)).replace(/\.$/, '') : ''}. Bewertung danach aus deiner Sicht: ${formatScore(me === 'w' ? sc : sc.mate !== undefined ? { mate: -sc.mate } : { cp: -sc.cp })}.`;
  }
  parts.push(t + '</p>');
  if (bestUci) {
    const bestReasons = describeMove(fen, bestUci);
    parts.push(`<p class="muted">${bestReasons.length ? `Tipp: Der stärkere Zug ${lc(bestReasons[0])}.` : 'Es gibt einen deutlich stärkeren Zug.'}</p>`);
  }
  return parts.join('');
}
