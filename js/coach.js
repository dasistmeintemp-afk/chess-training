// Coach ohne Oberfläche: Tipps, Drohungen, Kandidatenzüge, Bewertung des eigenen Zugs, Lernpartie.
// Die Engine wird hereingereicht (evaluate), Ergebnisse sind HTML-Texte und Pfeile als { uci, brush }.
// So lässt sich der Coach in Node mit erfundenen Bewertungen testen; die Partie-Ansicht zeigt nur an.
import { Chess } from './vendor/chess.js';
import { winPctFor, formatScore } from './engine.js';
import { classifyMove, explainMove, rememberEval } from './analysis.js';
import { describeMove, sentence, pvToSan, uciToSan, isHanging } from './explain.js';
import { sanDe, PIECE_ACC, CLS } from './notation.js';
import { toMove, other } from './game.js';

/**
 * @typedef {{ score: { cp?: number, mate?: number }, best?: string|null, lines: { score: any, pv: string[], depth?: number }[], terminal?: boolean }} Eval
 * @typedef {(fen: string, depth?: number, multipv?: number, movetime?: number) => Promise<Eval|null>} Evaluate
 * @typedef {{ uci: string, brush: string }} Arrow
 */

export const BAD = ['inaccuracy', 'mistake', 'blunder', 'miss'];
/** Zug im Coach-Text, der beim Darüberfahren als Pfeil aufs Brett kommt */
export const ref = (uci, label) => `<span class="mv-ref" data-uci="${uci}">${label}</span>`;
const lower = (s) => s.replace(/^./, (x) => x.toLowerCase());
const fenAfter = (fen, uci) => { const c = new Chess(fen); c.move(toMove(uci)); return c.fen(); };

/** Gewinnchance-Unterschied zweier Bewertungen (Weiß-Sicht, 0–100) */
export function winDiff(a, b) {
  const f = (s) => (s.mate !== undefined ? (s.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1));
  return f(a) - f(b);
}

/** Warnung vor eigenen hängenden Figuren (leer, wenn nichts hängt) */
export function hangingWarning(c, me) {
  const hang = [];
  for (const row of c.board()) for (const p of row) if (p && p.color === me && p.type !== 'p' && isHanging(c, p.square)) hang.push(p);
  if (!hang.length) return '';
  return `<br>⚠️ Achtung: ${hang.map((p) => `${PIECE_ACC[p.type]} auf ${p.square}`).join(', ')} ${hang.length > 1 ? 'sind' : 'ist'} bedroht!`;
}

// ---------- Tipps ----------

/** Tipp für einen Buchzug (Stufe 1: welche Figur, Stufe 2: der Zug mit Erklärung) */
export function bookHint(fen, bm) {
  const c = new Chess(fen);
  return {
    fen,
    html1: `Buchzug der Eröffnung: Ziehe mit ${PIECE_ACC[c.get(/** @type {any} */ (bm.uci.slice(0, 2)))?.type ?? 'p']} von ${bm.uci.slice(0, 2)}.`,
    html: `<div class="msg-head">📖 Buchzug: ${ref(bm.uci, sanDe(bm.san))}</div>${bm.expl}`,
    arrows: [{ uci: bm.uci, brush: 'blue' }],
    san: sanDe(bm.san),
  };
}

/** Tipp aus der Engine-Bewertung: bester Zug, Begründung, Plan, gleichwertige Alternativen */
export function engineHint(fen, e) {
  const best = e?.lines?.[0];
  if (!best?.pv?.length) return null;
  const c = new Chess(fen);
  const me = c.turn();
  const san = sanDe(uciToSan(fen, best.pv[0]));
  const reasons = describeMove(fen, best.pv[0]);
  const alt = e.lines.slice(1).filter((l) => Math.abs(winDiff(l.score, best.score)) < 8).map((l) => ref(l.pv[0], sanDe(uciToSan(fen, l.pv[0]))));
  const piece = c.get(best.pv[0].slice(0, 2));
  const warn = hangingWarning(c, me);
  return {
    fen, san,
    html1: `Tipp: Schau dir ${PIECE_ACC[piece?.type ?? 'p']} auf ${best.pv[0].slice(0, 2)} an.${warn}`,
    html: `<div class="msg-head">★ Bester Zug: ${ref(best.pv[0], san)} <span class="muted small">${formatScore(best.score)}</span></div>${reasons.length ? 'Warum? ' + sentence(reasons) : 'Verbessert die Stellung laut Engine am meisten.'}`
      + `<br><span class="muted">Plan: ${pvToSan(fen, best.pv, 6)}</span>`
      + (alt.length ? `<br><span class="muted">Ebenfalls gut: ${alt.join(', ')}</span>` : '')
      + warn,
    arrows: [{ uci: best.pv[0], brush: 'green' }, ...e.lines.slice(1, 2).map((l) => ({ uci: l.pv[0], brush: 'paleGreen' }))],
  };
}

// ---------- Drohungen ----------

/** Stellung mit Nullzug: der Gegner dürfte noch einmal ziehen (null, wenn das nicht geht) */
export function nullMoveFen(fen) {
  const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-';
  const nfen = p.join(' ');
  try { return new Chess(nfen).inCheck() ? null : nfen; } catch { return null; }
}

/**
 * Was droht der Gegner? Vergleicht die Stellung mit der nach einem Nullzug.
 * @param {string} fen  Stellung, in der ich am Zug bin
 * @param {string} oppName
 * @param {Evaluate} evaluate
 * @returns {Promise<{ fen: string, uci: string|null, html: string }|null>}  null: nicht bestimmbar
 */
export async function findThreat(fen, oppName, evaluate) {
  if (new Chess(fen).inCheck()) return { fen, uci: null, html: '⚠️ <b>Du stehst im Schach!</b> Zuerst das Schach abwehren.' };
  const nfen = nullMoveFen(fen);
  if (!nfen) return null;
  const [cur, nul] = await Promise.all([evaluate(fen), evaluate(nfen, 11, 1)]);
  if (!cur || !nul || !nul.best) return null;
  return threatFrom(fen, nfen, cur, nul, oppName);
}
/** Drohung aus beiden Bewertungen (reine Funktion) */
export function threatFrom(fen, nfen, cur, nul, oppName) {
  const opp = other(/** @type {'w'|'b'} */ (fen.split(' ')[1]));
  const gain = winPctFor(nul.score, opp) - winPctFor(cur.score, opp);
  if (gain < 15) return { fen, uci: null, html: '✓ Keine akute Drohung – du kannst deinen eigenen Plan verfolgen.' };
  const reasons = describeMove(nfen, nul.best);
  const mate = nul.score.mate !== undefined && ((opp === 'w' && nul.score.mate > 0) || (opp === 'b' && nul.score.mate < 0));
  return { fen, uci: nul.best, html: `⚠️ <b>Drohung:</b> ${oppName} will <b>${ref(nul.best, sanDe(uciToSan(nfen, nul.best)))}</b> spielen${mate ? ' – mit Matt!' : reasons.length ? ' – ' + lower(sentence(reasons, 2)) : '.'}` };
}

// ---------- Kandidatenzüge ----------

/** Einstufung eines Kandidaten nach Verlust an Gewinnchance */
export const candidateGrade = (loss) => (loss < 2 ? 'best' : loss < 6 ? 'good' : loss < 15 ? 'inaccurate' : 'bad');
const GRADE_HTML = {
  best: '<b style="color:var(--accent)">bester Zug</b>', good: '<b style="color:var(--accent)">gut</b>',
  inaccurate: '<b style="color:var(--gold)">ungenau</b>', bad: '<b style="color:var(--danger)">schlecht</b>',
};

/**
 * Kandidaten mit dem besten Engine-Zug vergleichen.
 * @param {string} fen
 * @param {string[]} list  Kandidaten (UCI)
 * @param {Evaluate} evaluate
 * @returns {Promise<{ html: string, grades: { u: string, loss: number }[], found: boolean }|null>}
 */
export async function gradeCandidates(fen, list, evaluate) {
  const e = await evaluate(fen);
  if (!e?.lines?.length) return null;
  const me = /** @type {'w'|'b'} */ (fen.split(' ')[1]);
  const bestWin = winPctFor(e.lines[0].score, me);
  const grades = await Promise.all(list.map(async (u) => {
    const r = await evaluate(fenAfter(fen, u), 11, 1);
    return { u, loss: r ? bestWin - winPctFor(r.score, me) : 99 };
  }));
  const best = e.lines[0].pv[0];
  const found = grades.some((g) => g.u === best || g.loss < 2);
  const reasons = describeMove(fen, best);
  const html = `<div class="msg-head">Auswertung deiner Kandidaten</div><ul class="cand-list">${grades.map((g) => `<li>${sanDe(uciToSan(fen, g.u))}: ${GRADE_HTML[candidateGrade(g.loss)]}</li>`).join('')}</ul>`
    + (found ? '<p>Du hattest den besten Zug unter deinen Kandidaten – genau so denken starke Spieler.</p>'
      : `<p>Der beste Zug <b>${sanDe(uciToSan(fen, best))}</b> war nicht dabei${reasons.length ? ': ' + lower(sentence(reasons, 2)) : '.'} Frage dich beim nächsten Mal zuerst nach Schachs, Schlagzügen und Drohungen.</p>`)
    + '<p class="muted small">Jetzt spiele deinen Zug.</p>';
  return { html, grades, found };
}

// ---------- Rückmeldung zum eigenen Zug ----------

/** Sofortige Rückmeldung bei Eröffnungslinie (Buchzug getroffen oder verlassen), sonst null */
export function bookFeedback(wasBook, uci, san) {
  if (!wasBook) return null;
  if (wasBook.uci === uci) return { cls: 'book', html: `Richtig, <b>${sanDe(san)}</b> ist der Buchzug. ${wasBook.expl}` };
  return { cls: null, html: `Du hast die Eröffnungslinie verlassen. Buchzug wäre <b>${sanDe(wasBook.san)}</b> gewesen: ${wasBook.expl}`, canUndo: true };
}

/**
 * Eigenen Zug bewerten: Klasse und Erklärung.
 * @param {{ fenBefore: string, uci: string, san: string, sans: string[], idx: number, wasBook: any }} mv
 * @param {Evaluate} evaluate
 * @returns {Promise<{ cls: string, after: Eval, feedback: { cls: string, html: string, canUndo: boolean }|null }|null>}
 *   feedback null: Buchzug getroffen (die Rückmeldung dazu gab es schon)
 */
export async function rateMove({ fenBefore, uci, san, sans, idx, wasBook }, evaluate) {
  const before = await evaluate(fenBefore);
  const fenA = fenAfter(fenBefore, uci);
  // Steht dein Zug unter den besten Varianten, ist die Bewertung danach schon bekannt – keine neue Rechnung nötig.
  const line = before?.lines?.find((l) => l.pv[0] === uci && l.pv.length > 1);
  const after = line ? { score: line.score, best: line.pv[1], lines: [{ score: line.score, pv: line.pv.slice(1) }], terminal: false }
    : before ? await evaluate(fenA, 12, 1, 1500) : null;
  if (line?.depth && line.depth > 1) rememberEval(fenA, line.depth - 1, 1, after); // für die Partieanalyse danach
  if (!before || !after) return null;
  const cl = classifyMove({ fenBefore, uci, before, after, sans: sans.slice(0, idx + 1), index: idx });
  if (wasBook && wasBook.uci === uci) return { cls: cl.cls, after, feedback: null };
  const bad = BAD.includes(cl.cls);
  const prefix = wasBook && !bad ? `Du hast die Eröffnungslinie verlassen (Buchzug: <b>${sanDe(wasBook.san)}</b>). Dein Zug ist aber in Ordnung. `
    : wasBook ? `Buchzug wäre <b>${sanDe(wasBook.san)}</b> gewesen. ` : '';
  const html = `<b>${CLS[cl.cls].label}.</b> ` + prefix + explainMove({ ...cl, fenBefore, fenAfter: fenA, uci, san, before, after });
  return { cls: cl.cls, after, feedback: { cls: cl.cls, html, canUndo: bad } };
}

/** Was der Computer gerade gespielt hat, in Worten */
export function botMoveNote(botName, fenBefore, uci, san, book) {
  if (book) return `🤖 ${botName} spielt den Buchzug <b>${sanDe(san)}</b>: ${book.expl}`;
  const r = describeMove(fenBefore, uci);
  return `🤖 ${botName} spielt <b>${sanDe(san)}</b>${r.length ? ': ' + lower(sentence(r, 2)) : '.'}`;
}

// ---------- Lernpartie ----------

/** Ein konkreter Tipp für die Eröffnung nach den Grundprinzipien (Zentrum, Figuren raus, Rochade). */
export function guideTip(c, me, plies) {
  if (plies > 24) return null;
  const r1 = me === 'w' ? '1' : '8'; const r2 = me === 'w' ? '2' : '7';
  const legal = c.moves({ verbose: true });
  const can = (from, tos) => legal.find((m) => m.from === from && tos.includes(m.to) && !m.captured);
  const at = (sq, t) => { const p = c.get(sq); return p && p.color === me && p.type === t; };
  // 1. Zentrum
  if (at(`e${r2}`, 'p') && at(`d${r2}`, 'p')) {
    const m = can(`e${r2}`, [me === 'w' ? 'e4' : 'e5']) || can(`d${r2}`, [me === 'w' ? 'd4' : 'd5']);
    if (m) return `Ziehe einen <b>Mittelbauern</b> zwei Felder vor, z. B. <b>${sanDe(m.san)}</b>. Er besetzt das Zentrum und macht Platz für Dame und Läufer.`;
  }
  // 2. Springer
  for (const [from, tos] of [[`g${r1}`, [me === 'w' ? 'f3' : 'f6']], [`b${r1}`, [me === 'w' ? 'c3' : 'c6']]]) {
    const m = at(from, 'n') && can(from, tos);
    if (m) return `Bring einen <b>Springer</b> heraus: <b>${sanDe(m.san)}</b>. Springer gehören Richtung Mitte – „Springer am Rand bringt Kummer und Schand“.`;
  }
  // 3. Läufer
  for (const from of [`f${r1}`, `c${r1}`]) {
    if (!at(from, 'b')) continue;
    const m = legal.filter((x) => x.from === from && !x.captured).sort((a, b) => Math.abs(3.5 - (a.to.charCodeAt(0) - 97)) - Math.abs(3.5 - (b.to.charCodeAt(0) - 97)))[0];
    if (m) return `Entwickle einen <b>Läufer</b>, z. B. <b>${sanDe(m.san)}</b>. Prüfe vorher: Kann er dort geschlagen werden?`;
  }
  // 4. Rochade
  const castle = legal.find((m) => m.san === 'O-O') || legal.find((m) => m.san === 'O-O-O');
  if (castle) return `Jetzt <b>rochieren</b> (${castle.san === 'O-O' ? 'kurz' : 'lang'}): Ziehe den König zwei Felder zur Seite – dann steht er sicher und dein Turm kommt ins Spiel.`;
  if (plies < 20) return 'Deine Figuren sind draußen. Jetzt: <b>Was greift der Gegner an?</b> Und: Gibt es eine gegnerische Figur, die <b>ungedeckt</b> ist?';
  return null;
}

/** Kurze Rückmeldung nach der Lernpartie */
export function guideSummary(game, me) {
  const first = (game.startFen || '').split(' ')[1] === 'b' ? 'b' : 'w';
  const isMine = (_, i) => ((i % 2 === 0) ? first : first === 'w' ? 'b' : 'w') === me;
  const castled = (game.sans || []).filter(isMine).some((x) => x.startsWith('O-O'));
  const cls = (game.cls || []).filter(isMine);
  const bad = cls.filter((x) => x === 'blunder' || x === 'mistake').length;
  const good = cls.filter((x) => ['best', 'excellent', 'great', 'brilliant', 'book'].includes(x)).length;
  const won = game.result !== '1/2-1/2' && (game.result === '1-0') === (me === 'w');
  const points = [
    won ? '🎉 <b>Gewonnen!</b>' : game.result === '1/2-1/2' ? 'Remis – gar nicht schlecht!' : 'Diesmal verloren – das gehört dazu, jede Partie macht dich besser.',
    good ? `${good} richtig starke Züge.` : null,
    castled ? '✓ Du hast rochiert – dein König stand sicher.' : 'Tipp fürs nächste Mal: früh rochieren.',
    bad ? `${bad} Fehler – schau sie dir mit „Partie besprechen“ an.` : '✓ Keine groben Fehler!',
  ].filter(Boolean);
  return `<div class="msg-head">🧭 Deine Lernpartie</div>${points.join('<br>')}`;
}
