// Erzeugt Taktik-Puzzles durch Stockfish-Selbstpartien mit schwankender Spielstärke.
// Ein Puzzle entsteht, wenn eine Seite patzt und die Gegenseite genau EINE klar
// gewinnende Fortsetzung hat. Die Lösung wird so lange verlängert, wie sie eindeutig bleibt.
//
//   node tools/generate-puzzles.mjs [anzahlPartien] [workerId]
//   node tools/generate-puzzles.mjs merge      (fasst alle Teil-Dateien zu data/puzzles.json zusammen)
import { Chess } from 'chess.js';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createEngine } from './uci-node.mjs';
import { puzzleTools } from './puzzle-core.mjs';

if (process.argv[2] === 'merge') {
  const files = readdirSync('data').filter((f) => /^puzzles-.*\.part\.json$/.test(f));
  const seen = new Set();
  let all = existsSync('data/puzzles.json') ? JSON.parse(readFileSync('data/puzzles.json', 'utf8')) : [];
  // MASTERS_ONLY=1: nur Puzzles aus echten Partien behalten (Feld "src"); neue IDs ab 1001,
  // damit alter Fortschritt (an IDs gebunden) nicht auf andere Puzzles übertragen wird.
  const mastersOnly = process.env.MASTERS_ONLY === '1';
  if (mastersOnly) all = all.filter((p) => p.src);
  all.forEach((p) => seen.add(p.fen + p.moves[0]));
  for (const f of files) {
    for (const p of JSON.parse(readFileSync('data/' + f, 'utf8'))) {
      if (mastersOnly && !p.src) continue;
      const k = p.fen + p.moves[0];
      if (!seen.has(k)) { seen.add(k); all.push(p); }
    }
  }
  // IDs bestehender Puzzles bleiben stabil (der Lernfortschritt hängt daran), neue bekommen fortlaufende IDs.
  let next = Math.max(mastersOnly ? 1000 : 0, ...all.map((p) => p.id || 0)) + 1;
  all = all.map((p) => (p.id ? p : { ...p, id: next++ }));
  all.sort((a, b) => a.rating - b.rating);
  writeFileSync('data/puzzles.json', JSON.stringify(all));
  console.log('Puzzles gesamt:', all.length);
  process.exit(0);
}

const GAMES = +(process.argv[2] || 10);
const WID = process.argv[3] || '0';
const OUT = `data/puzzles-${WID}.part.json`;
const out = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];

const eng = await createEngine();
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const { tryPuzzle, deep, toS, uciMove, lastReject } = puzzleTools(eng);

async function engineMove(ch, skill) {
  eng.send(`setoption name Skill Level value ${skill}`);
  const r = await eng.analyse(ch.fen(), { depth: rnd(2, 8) });
  eng.send('setoption name Skill Level value 20');
  return r.bestmove;
}

for (let g = 0; g < GAMES; g++) {
  const ch = new Chess();
  // Beide Seiten spielen ordentlich, aber mit einer gewissen Wahrscheinlichkeit
  // einen schwächeren Kandidatenzug (realistische Patzer in ausgeglichenen Stellungen).
  const errRate = 0.15 + Math.random() * 0.2; // mehr Fehler = mehr Puzzle-Kandidaten
  let found = 0;
  while (!ch.isGameOver() && ch.history().length < 160) {
    const fen = ch.fen();
    const ply = ch.history().length;
    const r = await eng.analyse(fen, { depth: rnd(6, 10), multipv: 5 });
    let mv = r.bestmove;
    let risky = false;
    if (ply < 6) mv = pick(r.lines.slice(0, 3)).pv[0];
    else if (r.lines.length > 1 && Math.random() < errRate) {
      // halb: schlechtester der 5 Kandidaten, halb: beliebiger legaler Zug (z.B. hängende Figur)
      if (Math.random() < 0.5) mv = r.lines[r.lines.length - 1].pv[0];
      else { const m = pick(ch.moves({ verbose: true })); mv = m.from + m.to + (m.promotion || ''); }
      risky = true;
    }
    if (risky && ply >= 8) {
      const res = await deep(fen, 1);
      const wBefore = res.lines[0] ? toS(res.lines[0].score) : 50;
      const probe = new Chess(fen); uciMove(probe, mv);
      if (!probe.isGameOver()) {
        const after = await deep(probe.fen(), 1);
        const wAfterOpp = after.lines[0] ? toS(after.lines[0].score) : 50;
        if (process.env.DEBUG2) console.log('risky', ply, wBefore.toFixed(0), wAfterOpp.toFixed(0));
        if (wBefore - (100 - wAfterOpp) >= 25 && wAfterOpp >= 78) {
          const p = await tryPuzzle(fen, mv, wBefore);
          if (process.env.DEBUG) console.log('Patzer', ply, mv, wBefore.toFixed(0), wAfterOpp.toFixed(0), p ? 'PUZZLE' : `abgelehnt (${lastReject()})`);
          if (p) { out.push(p); found++; writeFileSync(OUT, JSON.stringify(out)); }
        }
      }
    }
    uciMove(ch, mv);
  }
  console.log(`[w${WID}] Partie ${g + 1}/${GAMES} (${ch.history().length} Halbzüge): ${found} Puzzles (gesamt ${out.length})`);
}
eng.quit();
process.exit(0);
