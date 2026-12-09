// Erzeugt Taktik-Puzzles durch Stockfish-Selbstpartien mit schwankender Spielstärke.
// Ein Puzzle entsteht, wenn eine Seite patzt und die Gegenseite genau EINE klar
// gewinnende Fortsetzung hat. Die Lösung wird so lange verlängert, wie sie eindeutig bleibt.
//
//   node tools/generate-puzzles.mjs [anzahlPartien] [workerId]
//   node tools/generate-puzzles.mjs merge      (fasst alle Teil-Dateien zu data/puzzles.json zusammen)
import { Chess } from 'chess.js';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createEngine, winPct } from './uci-node.mjs';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

if (process.argv[2] === 'merge') {
  const files = readdirSync('data').filter((f) => /^puzzles-.*\.part\.json$/.test(f));
  const seen = new Set();
  let all = existsSync('data/puzzles.json') ? JSON.parse(readFileSync('data/puzzles.json', 'utf8')) : [];
  all.forEach((p) => seen.add(p.fen + p.moves[0]));
  for (const f of files) {
    for (const p of JSON.parse(readFileSync('data/' + f, 'utf8'))) {
      const k = p.fen + p.moves[0];
      if (!seen.has(k)) { seen.add(k); all.push(p); }
    }
  }
  // IDs bestehender Puzzles bleiben stabil (der Lernfortschritt hängt daran), neue bekommen fortlaufende IDs.
  let next = Math.max(0, ...all.map((p) => p.id || 0)) + 1;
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
const toS = (score) => winPct(score); // Score ist bereits aus Sicht der Seite am Zug
const uciMove = (ch, uci) => ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

function material(ch, color) {
  let s = 0;
  for (const row of ch.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VAL[p.type];
  return s;
}

async function engineMove(ch, skill) {
  eng.send(`setoption name Skill Level value ${skill}`);
  const r = await eng.analyse(ch.fen(), { depth: rnd(2, 8) });
  eng.send('setoption name Skill Level value 20');
  return r.bestmove;
}

async function deep(fen, multipv = 1) {
  return eng.analyse(fen, { depth: 14, multipv });
}

function unique(res) {
  const [a, b] = res.lines;
  if (!a) return false;
  const w1 = toS(a.score);
  if (w1 < 78) return false;
  if (!b) return true;
  const w2 = toS(b.score);
  // Matt-Aufgaben: kurzes Matt ist das Ziel; eindeutig, wenn die Alternative kein
  // Matt ist oder deutlich länger dauert (die App akzeptiert jeden Mattzug am Ende).
  if (a.score.mate > 0 && a.score.mate <= 4) return !(b.score.mate > 0) || b.score.mate - a.score.mate >= 2;
  if (a.score.mate > 0 && b.score.mate > 0) return false; // lange Mattwege -> mehrdeutig
  return (w2 < 60 && w1 - w2 >= 20) || w1 - w2 >= 30;
}

async function difficulty(fen, move) {
  let found = 15;
  for (let d = 15; d >= 1; d -= 1) {
    const r = await eng.analyse(fen, { depth: d });
    if (r.bestmove !== move) break;
    found = d;
  }
  return found;
}

function tags(chBefore, sol, mateIn) {
  const t = [];
  if (mateIn) t.push(`mateIn${Math.min(mateIn, 5)}`);
  const pieces = chBefore.board().flat().filter((p) => p && p.type !== 'p' && p.type !== 'k').length;
  t.push(pieces <= 4 ? 'endgame' : pieces >= 10 ? 'opening' : 'middlegame');
  const ch = new Chess(chBefore.fen());
  const me = ch.turn();
  const m0 = uciMove(ch, sol[0]);
  if (m0.san.includes('+')) t.push('check');
  // Gabel: gezogene Figur greift >= 2 wertvollere / ungedeckte Figuren (inkl. König) an
  let targets = 0;
  for (const row of ch.board()) for (const p of row) {
    if (!p || p.color === me) continue;
    const att = ch.attackers(p.square, me);
    if (!att.includes(m0.to)) continue;
    const defended = ch.attackers(p.square, p.color === 'w' ? 'w' : 'b').length > 0;
    if (p.type === 'k' || VAL[p.type] > VAL[m0.piece] || !defended) targets++;
  }
  if (targets >= 2 && m0.piece !== 'k') t.push('fork');
  // Opfer: Material nach 2 Halbzügen schlechter als vorher, Lösung gewinnt trotzdem
  const before = material(chBefore, me);
  if (sol.length >= 2) {
    const c2 = new Chess(chBefore.fen()); uciMove(c2, sol[0]); uciMove(c2, sol[1]);
    if (material(c2, me) <= before - 2) t.push('sacrifice');
  }
  const cEnd = new Chess(chBefore.fen()); for (const m of sol) uciMove(cEnd, m);
  if (!mateIn && material(cEnd, me) - before >= 2) t.push('material');
  if (m0.promotion) t.push('promotion');
  return t;
}

let reject = '';
async function tryPuzzle(chPrevFen, blunderUci, prevWinForOpp) {
  reject = '';
  const start = new Chess(chPrevFen);
  const bl = uciMove(start, blunderUci);
  if (!bl || start.isGameOver()) return null;
  const sol = [];
  let ch = new Chess(start.fen());
  let first = null;
  for (let step = 0; step < 5; step++) {
    const res = await deep(ch.fen(), 2);
    if (!unique(res)) { reject = 'nicht eindeutig ' + res.lines.map((l) => JSON.stringify(l.score)).join(' '); break; }
    const best = res.lines[0];
    if (step === 0) first = best;
    const mv = best.pv[0];
    // trivialer Rückschlag auf dem Feld des eben geschlagenen Steins aussortieren
    if (step === 0 && bl.captured && mv.slice(2, 4) === bl.to && !best.score.mate) {
      const c = new Chess(ch.fen()); uciMove(c, mv);
      if (material(c, ch.turn()) <= material(new Chess(chPrevFen), ch.turn()) + 1) { reject = 'Rückschlag'; return null; }
    }
    sol.push(mv);
    uciMove(ch, mv);
    if (ch.isGameOver()) break;
    const reply = best.pv[1];
    if (!reply) break;
    // nur fortsetzen, wenn die nächste Stellung wieder eindeutig ist
    const probe = new Chess(ch.fen()); uciMove(probe, reply);
    if (probe.isGameOver()) break;
    const nextRes = await deep(probe.fen(), 2);
    if (!unique(nextRes)) break;
    sol.push(reply);
    ch = probe;
  }
  if (!sol.length || !first) return null;
  if (sol.length % 2 === 0) sol.pop();
  // Gegner-Sicht vorher <= 60% heisst: Stellung war vor dem Patzer nicht schon gewonnen
  if (100 - prevWinForOpp > 70) { reject = 'schon gewonnen'; return null; }
  let mateIn = 0;
  const fin = new Chess(start.fen()); for (const m of sol) uciMove(fin, m);
  if (fin.isCheckmate()) mateIn = Math.ceil(sol.length / 2);
  // Die Schwierigkeit bewertet tools/rate-puzzles.mjs nach dem Zusammenführen genauer.
  const d = process.env.FAST === '0' ? await difficulty(start.fen(), sol[0]) : 5;
  const rating = Math.round(500 + d * 95 + (sol.length - 1) * 60 + (mateIn ? 0 : 40));
  return { fen: chPrevFen, moves: [blunderUci, ...sol], rating, themes: tags(start, sol, mateIn) };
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
          if (process.env.DEBUG) console.log('Patzer', ply, mv, wBefore.toFixed(0), wAfterOpp.toFixed(0), p ? 'PUZZLE' : `abgelehnt (${reject})`);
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
