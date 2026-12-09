// Prüft den Fallen-Kurs: legale Züge, die Stellung vor dem Fehler ist nicht schon verloren,
// der Fehler kostet deutlich, und am Ende steht die fallenstellende Seite klar besser.
//   node tools/check-traps.mjs
import { Chess } from 'chess.js';
import { createEngine, winPct } from './uci-node.mjs';
import { TRAPS } from '../js/traps.js';

const eng = await createEngine();
const win = async (fen) => { const r = await eng.analyse(fen, { depth: 16 }); return { w: r.lines[0] ? winPct(r.lines[0].score) : 50, best: r.bestmove, s: r.lines[0]?.score }; };
let errors = 0;
for (const t of TRAPS) {
  const ch = new Chess();
  const fens = [ch.fen()];
  const ms = t.moves.split(' ');
  try { for (const m of ms) { ch.move(m); fens.push(ch.fen()); } } catch (e) { console.log(`✗ ${t.id}: illegal ${e.message}`); errors++; continue; }
  const victim = t.side === 'w' ? 'b' : 'w';
  if ((t.bait % 2 === 0 ? 'w' : 'b') !== victim) { console.log(`✗ ${t.id}: bait-Index ${t.bait} ist kein Zug der anderen Seite`); errors++; continue; }
  // Gewinnchance der Opferseite vor und nach dem Fehler (Seite am Zug in fens[bait] = victim)
  const before = await win(fens[t.bait]);
  const after = await win(fens[t.bait + 1]); // Fallensteller am Zug
  const vBefore = before.w, vAfter = 100 - after.w;
  const end = new Chess(fens[fens.length - 1]);
  let endW;
  if (end.isCheckmate()) endW = 100;
  else { const e = await win(end.fen()); endW = end.turn() === t.side ? e.w : 100 - e.w; }
  const ok = vBefore >= 30 && vBefore - vAfter >= 20 && endW >= 80;
  if (!ok) errors++;
  console.log(`${ok ? '✓' : '✗'} ${t.id.padEnd(15)} Opfer vorher ${vBefore.toFixed(0)}% nachher ${vAfter.toFixed(0)}% · Ende Fallensteller ${endW.toFixed(0)}% · bester Zug statt Fehler: ${before.best}`);
}
console.log(errors ? `${errors} Probleme` : 'Alle Fallen OK');
eng.quit();
process.exit(errors ? 1 : 0);
