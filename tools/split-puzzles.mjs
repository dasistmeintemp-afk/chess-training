// Teilt die Puzzles nach Wertung auf (data/puzzles-rNNNN.json) und schreibt data/puzzles-index.json.
//   node tools/split-puzzles.mjs          schreibt die Teile
//   node tools/split-puzzles.mjs --check  prüft nur, ob die Teile zu den Quelldateien passen (CI)
// Quellen: data/puzzles.json (eigene) und data/puzzles-lichess.json (Lichess-Datenbank, CC0).
import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { splitPuzzles } from '../js/puzzles.js';

const check = process.argv.includes('--check');
const read = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : []);
const all = [...read('data/puzzles.json'), ...read('data/puzzles-lichess.json')];
const { index, files } = splitPuzzles(all);
const out = { 'data/puzzles-index.json': index, ...files };
const stale = readdirSync('data').map((f) => `data/${f}`).filter((f) => /^data\/puzzles-r\d{4}\.json$/.test(f) && !(f in out));

if (check) {
  const wrong = Object.entries(out).filter(([f, v]) => !existsSync(f) || readFileSync(f, 'utf8') !== JSON.stringify(v)).map(([f]) => f);
  if (wrong.length || stale.length) {
    console.log(`Puzzle-Teile veraltet: ${[...wrong, ...stale].join(', ')} – bitte „node tools/split-puzzles.mjs“ ausführen.`);
    process.exit(1);
  }
  console.log(`Puzzle-Teile aktuell (${index.buckets.length} Teile, ${index.total} Puzzles)`);
} else {
  for (const f of stale) unlinkSync(f);
  for (const [f, v] of Object.entries(out)) writeFileSync(f, JSON.stringify(v));
  console.log(`${index.buckets.length} Teile, ${index.total} Puzzles: ${index.buckets.map((b) => `${b.min}:${b.n}`).join(' ')}`);
}
