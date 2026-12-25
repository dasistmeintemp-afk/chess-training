// Übungsrunden zu den Lektionen: echte Puzzles genau zum Thema jeder Lektion (Gabel, Zwischenzug, ersticktes Matt,
// Turmendspiel …) aus der Lichess-Puzzle-Datenbank (CC0), im Wertungsbereich der Stufe, in der die Lektion steht.
// Ergebnis: data/lesson-practice.json { <lessonId>: [Puzzle …] } (gleiches Format wie die übrigen Puzzles).
//
//   node tools/build-lesson-practice.mjs                 lädt die Datenbank (~300 MB) von database.lichess.org
//   node tools/build-lesson-practice.mjs --file x.zst    liest eine schon heruntergeladene Datei
import { writeFileSync, createReadStream } from 'node:fs';
import { Chess } from '../js/vendor/chess.js';
import { LICHESS_PUZZLE_URL, idOf, appThemes, withCheck, lichessRows } from '../server/lichess-puzzles.mjs';

const PER_LESSON = 12;
const OUT = 'data/lesson-practice.json';

/** Nach dem ersten (gegnerischen) Zug: Stellung, Lösungszüge in SAN und die Schlussstellung */
function play(p) {
  const c = new Chess(p.fen); const sans = [];
  for (const u of p.moves) sans.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
  return { sans, end: c };
}
const pieceCount = (fen, re) => (fen.split(' ')[0].match(re) || []).length;
// Seite, die das Puzzle löst: die NICHT am Zug ist (der erste Zug gehört dem Gegner)
const solverIsWhite = (p) => p.fen.split(' ')[1] === 'b';

// Lektion -> Lichess-Themen (alle müssen passen), Wertungsbereich, optionaler Zusatztest
/** @type {Record<string, { all: string[], min: number, max: number, test?: (p: any) => boolean, maxMoves?: number }>} */
const SPEC = {
  values: { all: ['hangingPiece'], min: 450, max: 900, maxMoves: 2 },
  'opening-principles': { all: ['attackingF2F7', 'opening'], min: 500, max: 1100 },
  'king-safety': { all: ['exposedKing'], min: 700, max: 1150 },
  checklist: { all: ['hangingPiece', 'middlegame'], min: 550, max: 1000, maxMoves: 2 },
  'basic-mates': { all: ['mateIn1', 'endgame'], min: 400, max: 900, test: (p) => pieceCount(p.fen, /[nbpNBP]/g) <= 2 },
  fork: { all: ['fork'], min: 500, max: 1000 },
  'mate-backrank': { all: ['backRankMate'], min: 550, max: 1050 },
  pin: { all: ['pin'], min: 800, max: 1300 },
  skewer: { all: ['skewer'], min: 800, max: 1350 },
  discovered: { all: ['discoveredAttack'], min: 800, max: 1350 },
  'double-attack': { all: ['fork', 'middlegame'], min: 900, max: 1350 },
  'mate-smothered': { all: ['smotheredMate'], min: 850, max: 1500 },
  // Matt auf h7/h2 (bzw. a7…): Dame setzt matt, unterstützt vom Läufer
  'mate-h7': { all: ['mate'], min: 700, max: 1350, test: (p) => { const { sans } = play(p); const last = sans.at(-1); return /^Q[a-h]?x?[h][27]#$/.test(last); } },
  // Treppenmatt: am Ende setzt ein Turm matt, die Seite hat zwei Türme und keine Dame
  'mate-rooks': { all: ['mate', 'endgame'], min: 500, max: 1200, test: (p) => { const w = solverIsWhite(p); const { sans } = play(p); return /^R.*#$/.test(sans.at(-1)) && pieceCount(p.fen, w ? /R/g : /r/g) === 2 && pieceCount(p.fen, w ? /Q/g : /q/g) === 0; } },
  opposition: { all: ['pawnEndgame'], min: 900, max: 1400, test: (p) => pieceCount(p.fen, /[nbrqNBRQ]/g) === 0 },
  'square-rule': { all: ['pawnEndgame', 'advancedPawn'], min: 900, max: 1450 },
  'remove-defender': { all: ['capturingDefender'], min: 1200, max: 1650 },
  overload: { all: ['deflection'], min: 1200, max: 1650 },
  zwischenzug: { all: ['intermezzo'], min: 1250, max: 1700 },
  calculation: { all: ['long'], min: 1250, max: 1700, maxMoves: 8 },
  'king-center': { all: ['exposedKing', 'opening'], min: 1200, max: 1700 },
  'rook-endings': { all: ['rookEndgame'], min: 1200, max: 1650 },
  // Läuferopfer: der erste Lösungszug ist Lxh7+ (bzw. Lxh2+)
  'greek-gift': { all: ['sacrifice', 'kingsideAttack'], min: 1400, max: 2100, test: (p) => /^Bxh[27]\+$/.test(play(p).sans[1]) },
  'mating-net': { all: ['quietMove', 'mate'], min: 1500, max: 2100 },
  'pawn-storm': { all: ['kingsideAttack', 'advancedPawn'], min: 1500, max: 2100 },
  defense: { all: ['defensiveMove'], min: 1500, max: 2050 },
  majority: { all: ['advancedPawn', 'endgame'], min: 1500, max: 2050 },
  'bishop-knight': { all: ['bishopEndgame'], min: 1450, max: 2050 },
  prophylaxis: { all: ['quietMove', 'middlegame'], min: 1550, max: 2100 },
  'king-activity': { all: ['pawnEndgame'], min: 1500, max: 2050 },
  zugzwang: { all: ['zugzwang'], min: 1450, max: 2100 },
  'rook-endgames2': { all: ['rookEndgame'], min: 1650, max: 2150 },
  // Eröffnungen kontern: früh eine Drohung abwehren (am Ende, damit die Auswahl der übrigen gleich bleibt)
  'counter-principles': { all: ['opening', 'defensiveMove'], min: 650, max: 1250 },
};

const file = process.argv[process.argv.indexOf('--file') + 1];
const body = process.argv.includes('--file') ? createReadStream(file) : (await fetch(LICHESS_PUZZLE_URL)).body;
if (!body) throw new Error('Keine Daten');
const BINS = 4; // je Lektion den Wertungsbereich in 4 Fächer teilen (leicht -> schwer)
/** @type {Record<string, any[][]>} */
const cand = Object.fromEntries(Object.keys(SPEC).map((k) => [k, Array.from({ length: BINS }, () => [])]));
let n = 0;
for await (const p of lichessRows(body)) {
  if (++n % 1000000 === 0) console.log(`${n} gelesen …`);
  if (p.rd > 90 || p.pop < 85 || p.plays < 300 || p.moves.length < 2) continue;
  for (const [id, s] of Object.entries(SPEC)) {
    if (p.rating < s.min || p.rating >= s.max || p.moves.length > (s.maxMoves || 6) || !s.all.every((t) => p.themes.includes(t))) continue;
    const bin = cand[id][Math.min(BINS - 1, Math.floor(((p.rating - s.min) / (s.max - s.min)) * BINS))];
    if (bin.length >= 60 && bin.at(-1).plays >= p.plays) continue; // nur die meistgespielten behalten
    try { if (s.test && !s.test(p)) continue; } catch { continue; }
    bin.push(p); bin.sort((a, b) => b.plays - a.plays); if (bin.length > 60) bin.pop();
  }
}
console.log(`${n} gelesen`);
const used = new Set(); const out = {};
for (const [id, bins] of Object.entries(cand)) {
  const pick = [];
  for (let r = 0; pick.length < PER_LESSON && bins.some((b) => b.length); r++) {
    for (const b of bins) {
      const p = b.shift();
      if (!p || used.has(p.pid) || pick.length >= PER_LESSON) continue;
      const themes = withCheck(appThemes(p.themes), p.fen, p.moves, Chess);
      if (!themes) continue;
      used.add(p.pid);
      pick.push({ id: idOf(p.pid), fen: p.fen, moves: p.moves, rating: p.rating, themes, src: { lichess: p.url } });
    }
  }
  out[id] = pick.sort((a, b) => a.rating - b.rating);
  console.log(id.padEnd(20), pick.length, pick.length ? `${pick[0].rating}–${pick.at(-1).rating}` : '');
}
writeFileSync(OUT, JSON.stringify(out));
console.log(`geschrieben: ${OUT}`);
