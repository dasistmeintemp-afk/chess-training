// Winzige UCI-Engine für Tests der Endspiel-Datenbank-Abfrage: antwortet wie Stockfish mit Syzygy an der Wurzel.
// Stellung „4k3/8/4K3/4P3/…“ (Opposition): Kd6/Kf6 gewinnen, Kf5/Kd5 nur Remis. Sonst: kein Datenbank-Treffer.
import { createInterface } from 'node:readline';
let fen = ''; let tbPath = '';
const out = (s) => process.stdout.write(s + '\n');
createInterface({ input: process.stdin }).on('line', (l) => {
  if (l === 'uci') { out('id name FakeTB'); out('uciok'); }
  else if (l === 'isready') out('readyok');
  else if (l.startsWith('setoption name SyzygyPath value ')) tbPath = l.slice(32);
  else if (l.startsWith('position fen ')) fen = l.slice(13).split(' moves ')[0];
  else if (l.startsWith('go')) {
    if (tbPath && tbPath !== '<empty>' && fen.startsWith('4k3/8/4K3/4P3/8/8/8/8 w')) {
      [['e6f5', 0], ['e6d6', 20000], ['e6d5', 0], ['e6f6', 20000]].forEach(([m, cp], i) => out(`info depth 1 seldepth 1 multipv ${i + 1} score cp ${cp} nodes 4 tbhits 4 time 1 pv ${m}`));
      out('bestmove e6f5');
    } else { out('info depth 1 seldepth 1 multipv 1 score cp 35 nodes 20 tbhits 0 time 1 pv e2e4'); out('bestmove e2e4'); }
  } else if (l === 'quit') process.exit(0);
});
