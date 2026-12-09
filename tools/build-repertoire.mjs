// Erzeugt Nebenvarianten zu allen Eröffnungslinien: An jeder Stelle, an der der Gegner zieht,
// werden plausible Alternativen (Stockfish) und die beste Antwort des Repertoire-Spielers gespeichert.
//   node tools/build-repertoire.mjs   ->  data/repertoire.json
import { Chess } from 'chess.js';
import { writeFileSync } from 'node:fs';
import { LINES } from '../js/openings.js';
import { createEngine } from './uci-node.mjs';

const eng = await createEngine();
const out = {};
const sanOf = (fen, uci) => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
const key = (sc) => (sc.mate !== undefined ? (sc.mate > 0 ? 10000 - sc.mate : -10000 - sc.mate) : sc.cp);

for (const line of LINES) {
  for (const side of ['w', 'b']) {
    const devs = [];
    const c = new Chess();
    const sans = line.moves.map((m) => m[0]);
    // nur die ersten 8 gegnerischen Züge betrachten (danach sind Abweichungen selten relevant)
    let oppSeen = 0;
    for (let i = 0; i < sans.length; i++) {
      const fen = c.fen();
      if (c.turn() !== side && oppSeen < 8) {
        oppSeen++;
        const r = await eng.analyse(fen, { depth: 14, multipv: 4 });
        const main = c.moves({ verbose: true }).find((m) => m.san === sans[i]);
        const mainUci = main.from + main.to + (main.promotion || '');
        const best = key(r.lines[0].scoreStm || r.lines[0].score);
        const alts = r.lines.filter((l) => l.pv[0] !== mainUci && best - key(l.score) <= 60).slice(0, 2);
        for (const a of alts) {
          const after = new Chess(fen); after.move({ from: a.pv[0].slice(0, 2), to: a.pv[0].slice(2, 4), promotion: a.pv[0][4] });
          if (after.isGameOver()) continue;
          const rr = await eng.analyse(after.fen(), { depth: 16, multipv: 1 });
          const reply = rr.lines[0];
          if (!reply) continue;
          devs.push({
            ply: i, san: sanOf(fen, a.pv[0]), uci: a.pv[0],
            reply: sanOf(after.fen(), reply.pv[0]), replyUci: reply.pv[0],
            score: reply.score, pv: reply.pv.slice(0, 6),
          });
        }
      }
      c.move(sans[i]);
    }
    out[`${line.id}:${side}`] = devs;
    console.log(line.id, side, devs.length, 'Abweichungen');
  }
}
writeFileSync('data/repertoire.json', JSON.stringify(out));
eng.quit();
process.exit(0);
