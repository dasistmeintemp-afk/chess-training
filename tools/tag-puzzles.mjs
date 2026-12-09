// Erkennt taktische Motive in den Puzzle-Lösungen und ergänzt die Themen.
//   node tools/tag-puzzles.mjs        (liest/schreibt data/puzzles.json)
// Motive: fork, pin, skewer, discovered, backRank, hanging, sacrifice, mateInN, promotion, check, material
import { Chess } from 'chess.js';
import { readFileSync, writeFileSync } from 'node:fs';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
const sq = (f, r) => 'abcdefgh'[f] + (r + 1);
const fr = (s) => [s.charCodeAt(0) - 97, +s[1] - 1];
const mv = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const opp = (c) => (c === 'w' ? 'b' : 'w');

/** Strahl von einem Feld: die ersten zwei Figuren in einer Richtung. */
function ray(ch, from, [df, dr]) {
  const hits = [];
  let [f, r] = fr(from);
  for (;;) {
    f += df; r += dr;
    if (f < 0 || f > 7 || r < 0 || r > 7) break;
    const p = ch.get(sq(f, r));
    if (p) { hits.push({ ...p, square: sq(f, r) }); if (hits.length === 2) break; }
  }
  return hits;
}

/** Linienmotive einer Langschrittler-Figur auf `from` (Farbe me): Fesselungen und Spieße. */
function lineMotives(ch, from, me) {
  const p = ch.get(from);
  const out = { pin: false, skewer: false };
  if (!p || !DIRS[p.type]) return out;
  for (const d of DIRS[p.type]) {
    const [a, b] = ray(ch, from, d);
    if (!a || !b || a.color === me || b.color === me) continue;
    if (VAL[b.type] > VAL[a.type] && (b.type === 'k' || VAL[b.type] >= 5)) out.pin = true; // vordere Figur gefesselt
    if (VAL[a.type] > VAL[b.type] && (a.type === 'k' || VAL[a.type] >= 5) && VAL[b.type] >= 3) out.skewer = true; // wertvolle vorne, dahinter etwas
  }
  return out;
}

function material(ch, color) {
  let s = 0;
  for (const row of ch.board()) for (const p of row) if (p && p.type !== 'k') s += (p.color === color ? 1 : -1) * VAL[p.type];
  return s;
}

export function tagPuzzle(pz) {
  const tags = new Set(pz.themes.filter((t) => /^(mateIn|endgame|middlegame|opening)/.test(t)));
  const start = new Chess(pz.fen);
  mv(start, pz.moves[0]);
  const me = start.turn();
  const before = new Chess(start.fen());
  const after = new Chess(start.fen());
  const m0 = mv(after, pz.moves[1]);
  if (after.inCheck()) tags.add('check');
  if (m0.promotion) tags.add('promotion');
  // hängende Figur: erster Zug schlägt eine ungedeckte Figur (mind. Leichtfigur)
  if (m0.captured && VAL[m0.captured] >= 3 && before.attackers(m0.to, opp(me)).length === 0) tags.add('hanging');
  // Gabel: gezogene Figur greift >= 2 wertvolle/ungedeckte Figuren an (inkl. König)
  let targets = 0;
  for (const row of after.board()) for (const p of row) {
    if (!p || p.color === me || p.type === 'p') continue;
    if (!after.attackers(p.square, me).includes(m0.to)) continue;
    const defended = after.attackers(p.square, p.color).length > 0;
    if (p.type === 'k' || VAL[p.type] > VAL[m0.piece] || !defended) targets++;
  }
  if (targets >= 2 && m0.piece !== 'k') tags.add('fork');
  // Fesselung / Spieß durch die gezogene Figur
  const lm = lineMotives(after, m0.to, me);
  if (lm.pin) tags.add('pin');
  if (lm.skewer && !after.isCheckmate()) tags.add('skewer');
  // Fesselung ausnutzen: Lösung schlägt die gefesselte Figur oder greift sie an
  const pinned = new Set();
  for (const row of before.board()) for (const p of row) {
    if (!p || p.color !== me || !DIRS[p.type]) continue;
    for (const d of DIRS[p.type]) {
      const [a, b] = ray(before, p.square, d);
      if (a && b && a.color !== me && b.color !== me && VAL[b.type] > VAL[a.type] && (b.type === 'k' || VAL[b.type] >= 5)) pinned.add(a.square);
    }
  }
  if (pinned.has(m0.to) || [...pinned].some((q) => after.attackers(q, me).includes(m0.to) && !before.attackers(q, me).includes(m0.from))) tags.add('pin');
  // Abzug: eine andere eigene Langschrittler-Figur greift nach dem Zug neu etwas Wertvolles an
  for (const row of after.board()) for (const p of row) {
    if (!p || p.color !== me || p.square === m0.to || !DIRS[p.type]) continue;
    for (const d of DIRS[p.type]) {
      const [a] = ray(after, p.square, d);
      const [b] = ray(before, p.square, d);
      if (a && a.color !== me && (a.type === 'k' || VAL[a.type] >= 5) && (!b || b.square !== a.square)) tags.add('discovered');
    }
  }
  // Ergebnis der ganzen Lösung
  const end = new Chess(start.fen());
  for (const u of pz.moves.slice(1)) mv(end, u);
  if (end.isCheckmate()) {
    // Grundreihenmatt: König auf der Grundreihe, Matt durch Turm/Dame auf derselben Reihe
    let king = null;
    for (const row of end.board()) for (const p of row) if (p && p.type === 'k' && p.color !== me) king = p.square;
    const last = end.history({ verbose: true }).at(-1);
    const backRank = opp(me) === 'w' ? '1' : '8';
    if (king && king[1] === backRank && last && (last.piece === 'r' || last.piece === 'q') && last.to[1] === backRank) tags.add('backRank');
  } else if (material(end, me) - material(before, me) >= 2) tags.add('material');
  // Opfer: Material nach zwei Halbzügen schlechter als vorher, Lösung gewinnt trotzdem
  if (pz.moves.length >= 3) {
    const c2 = new Chess(start.fen()); mv(c2, pz.moves[1]); mv(c2, pz.moves[2]);
    if (material(c2, me) <= material(before, me) - 2) tags.add('sacrifice');
  }
  return [...tags];
}

if (process.argv[1] && process.argv[1].endsWith('tag-puzzles.mjs')) {
  const puzzles = JSON.parse(readFileSync('data/puzzles.json', 'utf8'));
  const count = {};
  for (const pz of puzzles) { pz.themes = tagPuzzle(pz); for (const t of pz.themes) count[t] = (count[t] || 0) + 1; }
  writeFileSync('data/puzzles.json', JSON.stringify(puzzles));
  console.log(puzzles.length, 'Puzzles; Themen:', JSON.stringify(count));
}
