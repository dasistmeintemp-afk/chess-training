// Holt Puzzles aus der Lichess-Puzzle-Datenbank (CC0, https://database.lichess.org/#puzzles) und schreibt
// data/puzzles-lichess.json: gut bewertete, oft gespielte Aufgaben, gleichmäßig über die Wertungen verteilt.
// Das sind die Puzzles, die in der App stecken (auch offline). Den großen Vorrat lädt der Server selbst (server/puzzles.mjs).
//
//   node tools/import-lichess-puzzles.mjs [anzahl=60000]
//   node tools/import-lichess-puzzles.mjs --retag   nur die Themen der vorhandenen Puzzles aus der Quelle auffrischen
//
// Vorhandene Puzzles bleiben immer erhalten (ihre IDs stecken in Woodpecker-Sätzen, Wiederholungen und im
// Fortschritt); neue werden nur ergänzt, bis je Wertungsfach die Zielmenge erreicht ist.
//
// Format wie data/puzzles.json: { id, fen, moves, rating, themes, src: { lichess } }.
// fen = Stellung VOR dem Gegnerzug, moves[0] = Gegnerzug, danach die Lösung (gleiche Konvention wie bisher).
// IDs ab 100000 (aus der Lichess-Kennung abgeleitet, damit sie bei jedem Lauf und auf dem Server gleich sind).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { LICHESS_PUZZLE_URL, idOf, appThemes, withCheck, lichessRows } from '../server/lichess-puzzles.mjs';

const RETAG = process.argv.includes('--retag');
const TARGET = +(process.argv.find((a) => /^\d+$/.test(a)) || 60000);
const OUT = 'data/puzzles-lichess.json';
const existing = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const have = new Set(existing.map((p) => p.id));
const MIN_R = 400; const MAX_R = 2900; const BIN = 100;

const res = await fetch(LICHESS_PUZZLE_URL);
if (!res.ok || !res.body) throw new Error(`Download: ${res.status}`);
const bins = new Map(); // Wertungs-Fach -> Kandidaten
const byId = new Map(existing.map((p) => [p.id, p]));
let n = 0; let retagged = 0;
for await (const p of lichessRows(res.body)) {
  n++;
  if (n % 1000000 === 0) console.log(`${n} gelesen …`);
  if (RETAG) {
    // Themen vorhandener Puzzles neu bestimmen (z. B. nach einer verbesserten Zuordnung); IDs und Züge bleiben
    const own = byId.get(idOf(p.pid));
    if (!own) continue;
    const themes = withCheck(appThemes(p.themes), own.fen, own.moves, Chess);
    if (themes && themes.join(' ') !== own.themes.join(' ')) { own.themes = themes; retagged++; }
    continue;
  }
  if (p.rd > 90 || p.pop < 85 || p.plays < 500 || p.rating < MIN_R || p.rating > MAX_R) continue;
  if (p.moves.length < 2 || p.moves.length > 8) continue;
  const b = Math.floor(p.rating / BIN);
  if (!bins.has(b)) bins.set(b, []);
  const list = bins.get(b);
  // Reservoir: je Fach höchstens 6000 Kandidaten merken (Speicher)
  if (list.length < 6000) list.push(p); else if (Math.random() < 6000 / (list.seen = (list.seen || 6000) + 1)) list[Math.floor(Math.random() * 6000)] = p;
}
if (RETAG) {
  writeFileSync(OUT, JSON.stringify(existing));
  console.log(`${n} gelesen, bei ${retagged} von ${existing.length} Puzzles die Themen aufgefrischt`);
  process.exit(0);
}
console.log(`${n} Puzzles gelesen, ${[...bins.values()].reduce((s, l) => s + l.length, 0)} Kandidaten`);

const perBin = Math.ceil(TARGET / ((MAX_R - MIN_R) / BIN + 1));
const out = [];
for (const [bin, list] of [...bins.entries()].sort((a, b) => a[0] - b[0])) {
  // die meistgespielten zuerst, Themen möglichst gemischt (höchstens 1/4 eines Fachs mit demselben Hauptthema)
  list.sort((a, b) => b.plays - a.plays);
  const perTheme = new Map();
  let taken = existing.filter((p) => Math.floor(p.rating / BIN) === bin).length; // vorhandene zählen mit
  for (const p of list) {
    if (taken >= perBin) break;
    if (have.has(idOf(p.pid))) continue;
    const main = p.themes.find((t) => t.startsWith('mateIn') || ['fork', 'pin', 'skewer', 'discoveredAttack', 'hangingPiece', 'backRank', 'sacrifice', 'promotion'].includes(t)) || 'other';
    if ((perTheme.get(main) || 0) >= perBin / 4) continue;
    // Prüfen: alle Züge legal
    try {
      const c = new Chess(p.fen);
      for (const u of p.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch { continue; }
    const themes = withCheck(appThemes(p.themes), p.fen, p.moves, Chess);
    if (!themes) continue;
    perTheme.set(main, (perTheme.get(main) || 0) + 1); taken++;
    out.push({ id: idOf(p.pid), fen: p.fen, moves: p.moves, rating: p.rating, themes, src: { lichess: p.url } });
  }
}
const seenIds = new Set();
const uniq = [...existing, ...out].filter((p) => !seenIds.has(p.id) && seenIds.add(p.id));
uniq.sort((a, b) => a.rating - b.rating);
writeFileSync(OUT, JSON.stringify(uniq));
console.log(`${OUT}: ${uniq.length} Puzzles (${uniq.length - existing.length} neu)`);
