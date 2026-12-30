// Stellungs-Coach fürs Analysebrett („Mit dir selbst spielen“): Was droht? Wie verteidige ich mich?
// Wer steht besser? Was ist der Plan? – aus der Engine (Stockfish) und den Zugbeschreibungen, offline.
// Mit KI-Coach wird daraus ein Kontext, damit die KI genau diese Stellung erklären kann.
import { Chess } from './vendor/chess.js';
import { pvToSan, uciToSan, describeMove, sentence } from './explain.js';
import { sanDe, sanLetters, COLOR_NAME } from './notation.js';
import { matchPrinciples } from './principles.js';

/** Stellung, in der die andere Seite am Zug wäre (für „Was droht?“); null, wenn die Seite am Zug im Schach steht */
export function nullMoveFen(fen) {
  const c = new Chess(fen);
  if (c.inCheck()) return null;
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  try { new Chess(p.join(' ')); } catch { return null; }
  return p.join(' ');
}

/** Bewertung (aus Sicht von Weiß) in Worten */
export function evalWords(score) {
  if (!score) return 'unklar';
  if (score.mate !== undefined) return score.mate > 0 ? `Weiß setzt in ${score.mate} ${score.mate === 1 ? 'Zug' : 'Zügen'} matt` : `Schwarz setzt in ${-score.mate} ${score.mate === -1 ? 'Zug' : 'Zügen'} matt`;
  const cp = score.cp ?? 0; const a = Math.abs(cp); const who = cp > 0 ? 'Weiß' : 'Schwarz';
  if (a < 35) return 'ausgeglichen';
  if (a < 90) return `${who} steht etwas besser`;
  if (a < 200) return `${who} steht deutlich besser`;
  if (a < 500) return `${who} steht auf Gewinn`;
  return `${who} gewinnt klar`;
}
const pawns = (score) => (score?.mate !== undefined ? null : ((score?.cp ?? 0) / 100).toFixed(1).replace('.', ','));

/**
 * Drohung der Gegenseite: bester Zug, wenn sie jetzt dran wäre – nur „echt“, wenn er klar mehr bringt als
 * die aktuelle Bewertung (sonst droht nichts Besonderes).
 * @param {string} fen @param {{ score: any }|null} now Bewertung der Stellung @param {{ pv: string[], score: any }|null} threatLine beste Linie in der Null-Zug-Stellung
 * @returns {{ uci: string, san: string, text: string }|null}
 */
export function threatFrom(fen, now, threatLine) {
  const nf = nullMoveFen(fen);
  if (!nf || !threatLine?.pv?.[0]) return null;
  const me = fen.split(' ')[1];
  const cpOf = (s, side) => { if (!s) return 0; const v = s.mate !== undefined ? (s.mate > 0 ? 10000 : -10000) : s.cp ?? 0; return side === 'w' ? v : -v; };
  // Bewertungen aus Sicht von Weiß: wie viel schlechter stünde „ich“, wenn der Gegner jetzt ziehen dürfte?
  const nowMine = cpOf(now?.score, 'w') * (me === 'w' ? 1 : -1);
  const afterMine = cpOf(threatLine.score, 'w') * (me === 'w' ? 1 : -1);
  if (nowMine - afterMine < 120 && !(threatLine.score?.mate !== undefined)) return null;
  const uci = threatLine.pv[0];
  const san = sanDe(uciToSan(nf, uci));
  const reasons = describeMove(nf, uci);
  return { uci, san, text: `${COLOR_NAME[me === 'w' ? 'b' : 'w']} droht ${san}${reasons.length ? ` – ${sentence(reasons, 2).replace(/^./, (x) => x.toLowerCase()).replace(/\.+$/, '')}` : ''}.` };
}

export const QUESTIONS = [
  ['threat', 'Was droht hier?'],
  ['defend', 'Wie verteidige ich mich?'],
  ['eval', 'Wer steht besser – und warum?'],
  ['plan', 'Was ist der Plan?'],
];

/**
 * Antwort ohne KI aus Engine-Daten.
 * @param {string} id Frage-Kennung aus QUESTIONS
 * @param {{ fen: string, lines: { pv: string[], score: any }[], threat: { san: string, text: string }|null }} d
 * @returns {string[]} Absätze
 */
export function offlineAnswer(id, d) {
  const c = new Chess(d.fen); const me = c.turn(); const side = COLOR_NAME[me];
  if (c.isGameOver()) return [c.isCheckmate() ? 'Schachmatt – die Partie ist vorbei.' : 'Die Partie ist remis.'];
  const best = d.lines[0];
  if (!best) return ['Die Engine rechnet noch – einen Moment.'];
  const bestSan = sanDe(uciToSan(d.fen, best.pv[0]));
  const why = describeMove(d.fen, best.pv[0]);
  const line = pvToSan(d.fen, best.pv, 6).replace(/<[^>]+>/g, '');
  const others = d.lines.slice(1, 3).map((l) => sanDe(uciToSan(d.fen, l.pv[0])));
  if (id === 'threat') {
    if (c.inCheck()) return [`${side} steht im Schach – zuerst muss das Schach abgewehrt werden. Am besten: ${bestSan}.`];
    return d.threat ? [d.threat.text, `Eine gute Antwort für ${side}: ${bestSan}${why.length ? ` (${sentence(why, 2).replace(/^./, (x) => x.toLowerCase())})` : ''}.`]
      : [`Im Moment droht ${COLOR_NAME[me === 'w' ? 'b' : 'w']} nichts Unmittelbares. ${side} kann in Ruhe die Stellung verbessern – Vorschlag: ${bestSan}.`];
  }
  if (id === 'defend') {
    return [d.threat ? `Die Gefahr: ${d.threat.text}` : 'Eine direkte Drohung gibt es nicht – trotzdem lohnt sich ein sicherer Zug.',
      `Am stärksten ist ${bestSan}${why.length ? `: ${sentence(why, 3).replace(/^./, (x) => x.toLowerCase())}` : '.'}`,
      others.length ? `Ebenfalls spielbar: ${others.join(', ')}.` : '', `Mögliche Fortsetzung: ${line}`].filter(Boolean);
  }
  if (id === 'eval') {
    const p = pawns(best.score);
    return [`Bewertung: ${evalWords(best.score)}${p ? ` (${p} Bauern aus Sicht von Weiß)` : ''}.`, materialText(c),
      `Bester Zug für ${side}: ${bestSan}. Die Engine sieht ${line}.`];
  }
  // Plan: bester Zug + passendes Prinzip
  const pr = matchPrinciples(why.join(' '), {});
  return [`${side} am Zug: ${bestSan}${why.length ? ` – ${sentence(why, 3).replace(/^./, (x) => x.toLowerCase())}` : ''}.`, `So könnte es weitergehen: ${line}`,
    pr[0] ? `Dahinter steckt das Prinzip „${pr[0].title}“: ${pr[0].rule}` : ''].filter(Boolean);
}

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function materialText(c) {
  let w = 0; let b = 0;
  for (const row of c.board()) for (const x of row) if (x) { if (x.color === 'w') w += VAL[x.type]; else b += VAL[x.type]; }
  if (w === b) return 'Material: ausgeglichen.';
  return `Material: ${w > b ? 'Weiß' : 'Schwarz'} hat ${Math.abs(w - b)} ${Math.abs(w - b) === 1 ? 'Bauern' : 'Bauerneinheiten'} mehr.`;
}

/**
 * Kontext für den KI-Coach: Stellung, bisherige Züge, Engine-Linien und Drohung (Buchstaben-Notation).
 * @param {{ fen: string, played: string[], lines: { pv: string[], score: any }[], threat: { text: string }|null }} d played = SAN-Züge bis hier
 */
export function positionContext(d) {
  const c = new Chess(d.fen);
  const L = ['Der Spieler spielt auf dem Analysebrett gegen sich selbst (beide Seiten) und fragt zur aktuellen Stellung.',
    `FEN: ${d.fen}`, `Am Zug: ${COLOR_NAME[c.turn()]}${c.inCheck() ? ' (steht im Schach)' : ''}.`];
  if (d.played?.length) L.push(`Gespielte Züge: ${d.played.slice(-16).map(sanLetters).join(' ')}`);
  if (d.lines?.[0]) {
    L.push(`Stockfish-Bewertung: ${evalWords(d.lines[0].score)}.`);
    d.lines.slice(0, 3).forEach((l, i) => L.push(`Engine-Linie ${i + 1}: ${pvToSan(d.fen, l.pv, 8).replace(/<[^>]+>/g, '')}${describeMove(d.fen, l.pv[0]).length ? ` (erster Zug: ${sentence(describeMove(d.fen, l.pv[0]), 3)})` : ''}`));
  }
  L.push(d.threat ? `Drohung der Gegenseite: ${d.threat.text}` : 'Keine unmittelbare Drohung der Gegenseite.');
  L.push(materialText(c));
  return L.join('\n');
}
