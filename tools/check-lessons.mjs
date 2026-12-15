// Prüft alle Lektionen: legale Stellungen, spielbare Lösungen, Stockfish-Bestätigung.
//   node tools/check-lessons.mjs
import { Chess } from 'chess.js';
import { LESSONS, CATEGORIES } from '../js/lessons.js';
import { createEngine, winPct } from './uci-node.mjs';

const eng = await createEngine();
let errors = 0; let warnings = 0;
const err = (l, i, m) => { errors++; console.log(`FEHLER  ${l.id} #${i + 1}: ${m}`); };
const warn = (l, i, m) => { warnings++; console.log(`WARNUNG ${l.id} #${i + 1}: ${m}`); };
const SQ = /^[a-h][1-8]$/;

function legalFen(fen) {
  const c = new Chess(fen); // wirft bei ungültiger FEN
  const parts = fen.split(' ');
  parts[1] = parts[1] === 'w' ? 'b' : 'w';
  parts[3] = '-';
  let other;
  try { other = new Chess(parts.join(' ')); } catch { return c; }
  if (other.inCheck()) throw new Error('die Seite, die NICHT am Zug ist, steht im Schach');
  return c;
}

// Gewinnwahrscheinlichkeit aus Sicht der Seite am Zug in fen
async function evalFen(fen, depth = 18) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return 0;
  if (c.isDraw() || c.isStalemate()) return 50;
  const r = await eng.analyse(fen, { depth });
  return winPct(r.lines[0].score);
}

const ids = new Set();
for (const l of LESSONS.filter((x) => !process.argv[2] || x.id === process.argv[2])) {
  if (ids.has(l.id)) err(l, 0, 'doppelte Id'); ids.add(l.id);
  if (!CATEGORIES.some((c) => c.id === l.cat)) err(l, 0, 'unbekannte Kategorie ' + l.cat);
  for (const [i, st] of l.steps.entries()) {
    let c = null;
    if (st.fen) { try { c = legalFen(st.fen); } catch (e) { err(l, i, 'FEN: ' + e.message); continue; } }
    for (const a of st.arrows || []) if (!SQ.test(a.slice(0, 2)) || !SQ.test(a.slice(2, 4))) err(l, i, 'Pfeil ' + a);
    for (const m of st.marks || []) if (!SQ.test(m)) err(l, i, 'Markierung ' + m);
    if (st.quiz && !(st.answer >= 0 && st.answer < st.options.length)) err(l, i, 'Quiz-Antwort außerhalb');
    if (!st.task) continue;
    if (!c) { err(l, i, 'Aufgabe ohne FEN'); continue; }
    // Lösung spielen und eigene Züge bewerten
    const play = new Chess(st.fen);
    for (const [k, san] of st.solution.entries()) {
      const before = play.fen();
      let m;
      try { m = play.move(san); } catch { err(l, i, `Lösungszug ${san} illegal`); break; }
      if (k % 2 === 1) continue; // Antwort des Gegners
      const best = await evalFen(before);
      const after = 100 - (await evalFen(play.fen()));
      const loss = best - after;
      // in klar gewonnenen Stellungen zählt nur, dass die Lösung klar gewinnt
      if (loss > 5 && !(best >= 97 && after >= 95)) warn(l, i, `${san}: nicht der beste Zug (Verlust ${loss.toFixed(1)} %, bester Wert ${best.toFixed(0)} %)`);
      if (k === 0) {
        // Gibt es weitere gleichwertige erste Züge, die nicht als Alternative eingetragen sind?
        const r = await eng.analyse(before, { depth: 16, multipv: 3 });
        const alts = new Set([san, ...(st.alts || [])].map((x) => x.replace(/[+#]/g, '')));
        for (const line of r.lines.slice(0, 3)) {
          const cc = new Chess(before); const mm = cc.move({ from: line.pv[0].slice(0, 2), to: line.pv[0].slice(2, 4), promotion: line.pv[0][4] });
          const key = (sc) => (sc.mate !== undefined ? (sc.mate > 0 ? 100000 - sc.mate * 100 : -100000 - sc.mate * 100) : sc.cp);
          const bestKey = key(r.lines[0].score);
          // nur echte Gleichwertigkeit melden (kürzeres Matt / gleiche Bewertung), keine längeren Matts
          if (!alts.has(mm.san.replace(/[+#]/g, '')) && Math.abs(bestKey - key(line.score)) < 25 && Math.abs(bestKey) < 90000) warn(l, i, `gleichwertige Alternative nicht eingetragen: ${mm.san} (${JSON.stringify(line.score)})`);
        }
        for (const a of st.alts || []) {
          const cc = new Chess(before);
          try { cc.move(a); } catch { err(l, i, `Alternative ${a} illegal`); continue; }
          const av = 100 - (await evalFen(cc.fen()));
          if (best - av > 6) warn(l, i, `Alternative ${a} ist deutlich schlechter (${(best - av).toFixed(1)} %)`);
        }
      }
    }
    if (st.explain && /\bmatt\b|#/i.test(st.task + ' ' + (st.solution.at(-1) || '')) && st.solution.at(-1).includes('#') && !play.isCheckmate()) err(l, i, 'Lösung endet nicht im Matt');
  }
}
console.log(`\n${LESSONS.length} Lektionen, ${LESSONS.reduce((a, l) => a + l.steps.length, 0)} Schritte: ${errors} Fehler, ${warnings} Warnungen`);
eng.quit();
process.exit(errors ? 1 : 0);
