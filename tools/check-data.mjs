// Prüft alle Eröffnungs-, Endspiel- und Puzzle-Daten auf Legalität.
import { Chess } from 'chess.js';
import { LINES, NAMES } from '../js/openings.js';
import { existsSync, readFileSync } from 'node:fs';
let bad = 0;
const play = (sans, label) => {
  const c = new Chess();
  for (const s of sans) { try { c.move(s); } catch { console.log('ILLEGAL', label, s, 'nach', c.history().join(' ')); bad++; return; } }
};
for (const l of LINES) play(l.moves.map((m) => m[0]), l.id);
for (const [s, n] of NAMES) play(s.split(' '), n);
if (existsSync('js/endgames.js')) {
  const { ENDGAMES } = await import('../js/endgames.js');
  for (const e of ENDGAMES) { try { new Chess(e.fen); } catch (err) { console.log('BAD FEN', e.id, err.message); bad++; } }
}
const ids = new Set();
for (const file of ['data/puzzles.json', 'data/puzzles-lichess.json'].filter(existsSync)) {
  for (const p of JSON.parse(readFileSync(file, 'utf8'))) {
    if (ids.has(p.id)) { console.log('DOPPELTE PUZZLE-ID', p.id, file); bad++; }
    ids.add(p.id);
    const c = new Chess(p.fen);
    for (const m of p.moves) { try { c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); } catch { console.log('BAD PUZZLE', p.id); bad++; break; } }
  }
}
console.log(bad ? `${bad} Fehler` : 'Alles OK');
process.exit(bad ? 1 : 0);
