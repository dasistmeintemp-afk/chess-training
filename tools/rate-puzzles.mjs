// Bewertet die Schwierigkeit aller Puzzles neu und verteilt die Wertungen auf 500–2000.
//
//   node tools/rate-puzzles.mjs            (liest/schreibt data/puzzles.json)
//
// Merkmale (je höher, desto schwerer):
//  - Rechenaufwand: wie viele Knoten Stockfish braucht, bis es die Lösung stabil findet
//  - Länge der Lösung, ruhiger erster Zug (kein Schlagen/Schach), Opfer, Mattlänge
//  - viele verlockende Alternativen (Schlag- und Schachzüge)
//  - leichter: Schlagen einer ungedeckten bzw. wertvolleren Figur
import { Chess } from 'chess.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createEngine } from './uci-node.mjs';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NODES = [16, 64, 256, 1024, 4096, 16384, 65536];
const mv = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

const eng = await createEngine();
const puzzles = JSON.parse(readFileSync('data/puzzles.json', 'utf8'));

/** Index der kleinsten Knotenzahl, ab der die Engine dauerhaft den Lösungszug spielt. */
async function nodesNeeded(fen, sol) {
  let idx = NODES.length;
  for (let i = NODES.length - 1; i >= 0; i--) {
    eng.send('ucinewgame');
    const r = await eng.analyse(fen, { nodes: NODES[i] });
    const c = new Chess(fen); const m = mv(c, r.bestmove);
    const ok = r.bestmove === sol || (c.isCheckmate() && m);
    if (!ok) break;
    idx = i;
  }
  return idx; // 0 = sofort gefunden … 7 = nie stabil
}

let n = 0;
for (const p of puzzles) {
  const c = new Chess(p.fen);
  mv(c, p.moves[0]);
  const sols = p.moves.filter((_, i) => i % 2 === 1);
  // Rechenaufwand: erster Zug zählt voll, spätere Züge halb
  let effort = 0;
  const walk = new Chess(c.fen());
  for (let i = 1; i < p.moves.length; i++) {
    if (i % 2 === 1) effort += (i === 1 ? 1 : 0.5) * (await nodesNeeded(walk.fen(), p.moves[i]));
    mv(walk, p.moves[i]);
  }
  const first = new Chess(c.fen());
  const legal = first.moves({ verbose: true });
  const m0 = mv(first, p.moves[1]);
  const quiet = !m0.captured && !m0.san.includes('+') && !m0.promotion;
  let easyCapture = false;
  if (m0.captured) {
    const defended = new Chess(c.fen()).attackers(m0.to, m0.color === 'w' ? 'b' : 'w').length > 0;
    easyCapture = !defended || VAL[m0.captured] > VAL[m0.piece] + 1;
  }
  const distractors = legal.filter((x) => (x.captured || x.san.includes('+')) && x.from + x.to + (x.promotion || '') !== p.moves[1]).length;
  const mateIn = +((p.themes.find((t) => t.startsWith('mateIn')) || '').slice(6)) || 0;
  let raw = effort * 1.0
    + (sols.length - 1) * 1.3
    + (quiet ? 1.6 : 0)
    + (p.themes.includes('sacrifice') ? 1.4 : 0)
    + (easyCapture ? -1.5 : 0)
    + (m0.san.includes('+') && !mateIn ? -0.4 : 0)
    + Math.min(distractors, 8) * 0.15
    + (mateIn === 1 ? -1.2 : mateIn >= 3 ? 1.0 : 0);
  p.raw = Math.round(raw * 100) / 100;
  if (++n % 25 === 0) console.log(`${n}/${puzzles.length} bewertet`);
}

// Nach Rang auf 500–2000 verteilen (leicht nach unten gewichtet: mehr leichte als sehr schwere)
const sorted = puzzles.slice().sort((a, b) => a.raw - b.raw);
sorted.forEach((p, i) => {
  const q = sorted.length > 1 ? i / (sorted.length - 1) : 0.5;
  p.rating = Math.round((500 + 1500 * Math.pow(q, 1.15)) / 10) * 10;
  delete p.raw;
});
puzzles.sort((a, b) => a.rating - b.rating).forEach((p, i) => { p.id = i + 1; });
writeFileSync('data/puzzles.json', JSON.stringify(puzzles));
const hist = {};
for (const p of puzzles) { const b = Math.floor(p.rating / 250) * 250; hist[b] = (hist[b] || 0) + 1; }
console.log('Verteilung:', JSON.stringify(hist));
eng.quit();
process.exit(0);
