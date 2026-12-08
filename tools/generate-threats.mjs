// Erzeugt Übungen „Was droht?“: Stellungen, in denen der Gegner eine starke Drohung hat
// und es eine Verteidigung gibt. Quelle: Stellungen aus den Puzzles (vor dem Fehler).
//   node tools/generate-threats.mjs
import { Chess } from 'chess.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createEngine, winPct } from './uci-node.mjs';

const eng = await createEngine();
const puzzles = JSON.parse(readFileSync('data/puzzles.json', 'utf8'));
const mv = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const out = [];
const seen = new Set();

function nullMove(fen) {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

// Kandidaten: Stellung vor dem Patzer und Stellungen innerhalb der Lösung
const cands = [];
for (const pz of puzzles) {
  cands.push(pz.fen);
  const c = new Chess(pz.fen);
  for (const u of pz.moves.slice(0, 2)) { mv(c, u); cands.push(c.fen()); }
}

let n = 0;
for (const fen of cands) {
  n++;
  const key = fen.split(' ').slice(0, 2).join(' ');
  if (seen.has(key)) continue; seen.add(key);
  const c = new Chess(fen);
  if (c.inCheck() || c.isGameOver()) continue;
  const me = c.turn();
  const cur = await eng.analyse(fen, { depth: 12, multipv: 4 });
  if (!cur.lines[0]) continue;
  const myWin = winPct(cur.lines[0].score);
  if (myWin < 35 || myWin > 75) continue; // ausgeglichen-ish: es gibt etwas zu verteidigen, aber Stellung hält
  let nm;
  try { nm = new Chess(nullMove(fen)); } catch { continue; }
  if (nm.inCheck()) continue;
  const thr = await eng.analyse(nm.fen(), { depth: 12, multipv: 3 });
  if (!thr.lines[0]) continue;
  const oppWinIfFree = winPct(thr.lines[0].score);
  const gain = oppWinIfFree - (100 - myWin);
  if (gain < 30) continue;
  // Drohung muss eindeutig sein (zweitbeste Drohung deutlich schwächer)
  const second = thr.lines[1] ? winPct(thr.lines[1].score) : 0;
  const threats = thr.lines.filter((l) => oppWinIfFree - winPct(l.score) < 8).map((l) => l.pv[0]);
  if (threats.length > 2) continue;
  // Verteidigungen: Züge, die das Gleichgewicht halten
  const defenses = cur.lines.filter((l) => myWin - winPct(l.score) < 8).map((l) => l.pv[0]);
  const t = thr.lines[0].pv[0];
  const tm = new Chess(nm.fen()).move({ from: t.slice(0, 2), to: t.slice(2, 4), promotion: t[4] });
  out.push({ fen, threats, threatLine: thr.lines[0].pv.slice(0, 6), defenses, gain: Math.round(gain), mate: thr.lines[0].score.mate !== undefined, capture: !!tm.captured, me });
  if (out.length % 10 === 0) console.log(`${out.length} Übungen (${n}/${cands.length} geprüft)`);
}
out.sort((a, b) => a.gain - b.gain);
writeFileSync('data/threats.json', JSON.stringify(out.map((x, i) => ({ id: i + 1, ...x }))));
console.log('Fertig:', out.length, 'Übungen');
eng.quit();
process.exit(0);
