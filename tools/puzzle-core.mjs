// Gemeinsame Puzzle-Logik: Eindeutigkeit prüfen, Lösung berechnen, Grund-Themen setzen.
// Wird von generate-puzzles.mjs (Selbstpartien) und master-puzzles.mjs (Meisterpartien) genutzt.
import { Chess } from 'chess.js';
import { winPct } from './uci-node.mjs';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export function puzzleTools(eng, { depth = 14 } = {}) {
  const toS = (score) => winPct(score); // Score ist bereits aus Sicht der Seite am Zug
  const uciMove = (ch, uci) => ch.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

  function material(ch, color) {
    let s = 0;
    for (const row of ch.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * VAL[p.type];
    return s;
  }

  async function deep(fen, multipv = 1) {
    return eng.analyse(fen, { depth, multipv });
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

  return { tryPuzzle, deep, toS, uciMove, material, lastReject: () => reject };
}
