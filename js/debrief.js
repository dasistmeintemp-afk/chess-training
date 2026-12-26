// Nachbesprechung einer Partie in drei Punkten: der größte Fehler, was gut war, ein Tipp für die nächste Partie.
// Aus der Analyse (Stockfish); offline und sofort. Optional formuliert der KI-Coach eine eigene Nachbesprechung.
import { gameInsights, MOTIFS, PHASE_NAME } from './analysis.js';
import { sanDe } from './notation.js';
import { principleViolations } from './principlecheck.js';

const BAD = ['mistake', 'blunder', 'miss'];
const CLS_NAME = { blunder: 'Patzer', mistake: 'Fehler', miss: 'verpasste Chance', brilliant: 'brillant', great: 'großartig' };
const no = (ply) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/**
 * @param {{ moves: any[] }} A entpackte Analyse
 * @param {'w'|'b'} color eigene Farbe
 * @returns {{ points: { kind: 'bad'|'good'|'tip', title: string, text: string, ply?: number, link?: { href: string, label: string } }[], errors: number }}
 */
export function gameDebrief(A, color) {
  const mine = A.moves.map((m, i) => ({ ...m, ply: m.ply ?? i })).filter((m) => m.color === color);
  const errs = mine.filter((m) => BAD.includes(m.cls));
  /** @type {{ kind: 'bad'|'good'|'tip', title: string, text: string, ply?: number, link?: { href: string, label: string } }[]} */
  const points = [];
  // 1. der größte Fehler (größter Verlust an Gewinnchance)
  const worst = errs.slice().sort((a, b) => ((b.winBefore ?? 0) - (b.winAfter ?? 0)) - ((a.winBefore ?? 0) - (a.winAfter ?? 0)))[0];
  if (worst) {
    const drop = Math.round((worst.winBefore ?? 0) - (worst.winAfter ?? 0));
    const best = worst.before?.best && worst.fenBefore ? worst.before.best : null;
    points.push({ kind: 'bad', ply: worst.ply, title: `Größter Fehler: ${no(worst.ply)} ${sanDe(worst.san || '')}`,
      text: `${CLS_NAME[worst.cls] ? `${CLS_NAME[worst.cls][0].toUpperCase()}${CLS_NAME[worst.cls].slice(1)}` : 'Fehler'}${drop > 0 ? `, deine Gewinnchance fiel um etwa ${drop} Prozentpunkte` : ''}. ${strip(worst.explanation) || (best ? 'In der Analyse siehst du den besseren Zug.' : '')}`.trim() });
  } else points.push({ kind: 'good', title: 'Kein echter Fehler', text: 'In dieser Partie hast du keinen Fehler, Patzer oder verpasste Chance gemacht – sehr sauber!' });
  // 2. was gut war
  const star = mine.filter((m) => ['brilliant', 'great'].includes(m.cls)).sort((a, b) => (a.cls === 'brilliant' ? -1 : 1) - (b.cls === 'brilliant' ? -1 : 1))[0];
  const ins = gameInsights(A, color);
  const phases = Object.entries(ins.phases).filter(([, p]) => p.n >= 4).sort((a, b) => b[1].acc - a[1].acc);
  let run = 0; let longest = 0; for (const m of mine) { if (BAD.includes(m.cls)) run = 0; else { run++; longest = Math.max(longest, run); } }
  if (star) points.push({ kind: 'good', ply: star.ply, title: `Stark: ${no(star.ply)} ${sanDe(star.san || '')}`, text: `Ein ${CLS_NAME[star.cls]}er Zug – genau so etwas übersehen viele.` });
  else if (phases[0] && phases[0][1].acc >= 80) points.push({ kind: 'good', title: `Gut: ${PHASE_NAME[phases[0][0]]}`, text: `${PHASE_NAME[phases[0][0]] === 'Eröffnung' ? 'Deine Eröffnung' : PHASE_NAME[phases[0][0]] === 'Endspiel' ? 'Dein Endspiel' : 'Dein Mittelspiel'} war sehr genau (${Math.round(phases[0][1].acc)} % Genauigkeit).` });
  else if (longest >= 8) points.push({ kind: 'good', title: `${longest} Züge am Stück ohne Fehler`, text: 'Diese Sorgfalt über die ganze Partie halten – dann gewinnst du solche Partien.' });
  // 3. Tipp für die nächste Partie: das häufigste Fehlermotiv dieser Partie
  const cnt = {};
  for (const m of errs) if (m.motif) cnt[m.motif] = (cnt[m.motif] || 0) + 1;
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  if (top && MOTIFS[top[0]]) points.push({ kind: 'tip', title: `Für die nächste Partie: ${MOTIFS[top[0]].label}`, text: MOTIFS[top[0]].tip, link: { href: MOTIFS[top[0]].action[0], label: MOTIFS[top[0]].action[1] } });
  else if (errs.length) points.push({ kind: 'tip', title: 'Für die nächste Partie', text: 'Vor jedem Zug prüfen: Was hat der Gegner verändert, was hängt nach meinem Zug, welche Schachs und Schlagzüge hat er dann?', link: { href: '#/sicherheitscheck', label: 'Sicherheits-Check' } });
  else points.push({ kind: 'tip', title: 'Für die nächste Partie', text: 'Probier einen etwas stärkeren Gegner – so wirst du weiter gefordert.', link: { href: '#/play', label: 'Neue Partie' } });
  return { points, errors: errs.length };
}

/** Diese Partie als kompakter Text für den KI-Coach (nur Schachdaten) */
export function debriefContext(A, game, color) {
  const d = gameDebrief(A, color);
  const res = !game.result ? 'offen' : game.result === '1/2-1/2' ? 'remis' : (game.result === '1-0') === (color === 'w') ? 'gewonnen' : 'verloren';
  const errs = A.moves.map((m, i) => ({ ...m, ply: m.ply ?? i })).filter((m) => m.color === color && BAD.includes(m.cls));
  const L = [`Partie als ${color === 'w' ? 'Weiß' : 'Schwarz'}, Ergebnis: ${res}${game.reason ? ` (${game.reason})` : ''}${game.opening ? `, Eröffnung: ${game.opening}` : ''}.`,
    `Genauigkeit: ${A.accuracy?.[color] != null ? `${Math.round(A.accuracy[color])} %` : '–'}; Fehler/Patzer/verpasste Chancen: ${errs.length}.`];
  for (const m of errs.slice(0, 5)) L.push(`- ${no(m.ply)} ${sanDe(m.san || '')} (${CLS_NAME[m.cls] || m.cls}${m.motif && MOTIFS[m.motif] ? `, ${MOTIFS[m.motif].label}` : ''}): ${strip(m.explanation)}`);
  L.push(...d.points.filter((p) => p.kind === 'good').map((p) => `Positiv: ${p.title} – ${p.text}`));
  for (const v of principleViolations(game, color)) L.push(`Verstoß gegen ein Eröffnungsprinzip: ${v.text}`);
  return L.join('\n');
}
