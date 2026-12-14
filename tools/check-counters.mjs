// Prüft das Konter-Training: legale Züge, jeder Konter-Zug ist (fast) so gut wie der beste
// Engine-Zug, und am Ende steht die konternde Seite nicht schlechter.
//   node tools/check-counters.mjs [id …]      DEPTH=14 (Standard)
//   WRITE=1 node tools/check-counters.mjs      schreibt die Bewertungen nach js/counter-evals.js (Einstufung in der App)
import { Chess } from 'chess.js';
import { writeFileSync } from 'node:fs';
import { createEngine, winPct } from './uci-node.mjs';
import { COUNTERS, counterVariants } from '../js/counters.js';

const DEPTH = +(process.env.DEPTH || 14);
const MAX_LOSS = 7;   // Gewinnchance (Prozentpunkte), die ein Konter-Zug höchstens kosten darf
const MIN_END = { w: 45, b: 42 }; // Gewinnchance der konternden Seite am Ende (Schwarz: Weiß hat den Anzugsvorteil)
const only = process.argv.slice(2);
const eng = await createEngine();
const cache = new Map();
/** Gewinnchance der Seite am Zug + bester Zug */
async function evalFen(fen) {
  if (cache.has(fen)) return cache.get(fen);
  const c = new Chess(fen);
  let r;
  if (c.isCheckmate()) r = { w: 0, best: null };
  else if (c.isDraw()) r = { w: 50, best: null };
  else { const a = await eng.analyse(fen, { depth: DEPTH }); r = { w: a.lines[0] ? winPct(a.lines[0].score) : 50, best: a.bestmove }; }
  cache.set(fen, r);
  return r;
}
let problems = 0;
const evals = {};
for (const k of COUNTERS) {
  if (only.length && !only.includes(k.id)) continue;
  evals[k.id] = [];
  for (const v of counterVariants(k)) {
    const ch = new Chess();
    const notes = [];
    let ok = true;
    if (v.variant) {
      const b = k.branches[v.variant - 1];
      const deviator = b.at % 2 === 0 ? 'w' : 'b';
      if (deviator === k.side) { notes.push(`Abzweigung bei Halbzug ${b.at + 1} beginnt mit einem eigenen Zug`); ok = false; }
      if (k.moves[b.at] && k.moves[b.at][0] === b.moves[0][0]) { notes.push('Abzweigung weicht nicht ab'); ok = false; }
    }
    for (let i = 0; ok && i < v.moves.length; i++) {
      const [san] = v.moves[i];
      const mover = ch.turn();
      const before = ch.fen();
      try { ch.move(san); } catch { notes.push(`Zug ${i + 1} ${san} ist nicht legal`); ok = false; break; }
      if (mover !== k.side) continue;
      const b = await evalFen(before);
      const a = await evalFen(ch.fen());
      const loss = b.w - (100 - a.w);
      if (loss > MAX_LOSS) {
        const bestSan = b.best ? new Chess(before).move({ from: b.best.slice(0, 2), to: b.best.slice(2, 4), promotion: b.best[4] })?.san : '?';
        notes.push(`Halbzug ${i + 1} ${san}: −${loss.toFixed(0)} % (besser ${bestSan})`);
        ok = false;
      }
    }
    if (ok) {
      const e = await evalFen(ch.fen());
      const end = ch.turn() === k.side ? e.w : 100 - e.w;
      evals[k.id].push(Math.round(end));
      if (end < MIN_END[k.side]) { notes.push(`Ende: konternde Seite nur ${end.toFixed(0)} %`); ok = false; } else notes.push(`Ende ${end.toFixed(0)} %`);
    }
    if (!ok) problems++;
    console.log(`${ok ? '✓' : '✗'} ${(k.id + (v.variant ? `~${v.variant}` : '')).padEnd(19)} ${notes.join(' · ')}`);
  }
}
if (process.env.WRITE === '1' && !problems && !only.length) {
  writeFileSync(new URL('../js/counter-evals.js', import.meta.url),
    '// Von tools/check-counters.mjs erzeugt (WRITE=1): Gewinnchance der konternden Seite am Ende jeder Variante (Stockfish).\n'
    + `export const COUNTER_EVALS = ${JSON.stringify(evals)};\n`);
  console.log('js/counter-evals.js geschrieben');
}
console.log(problems ? `${problems} Linien mit Problemen` : 'Alle Konter-Linien OK');
eng.quit();
process.exit(problems ? 1 : 0);
