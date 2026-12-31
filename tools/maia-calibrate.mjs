// Abstimmen der Maia-Bots: Testpartien Maia-Bot (Stärke E) gegen das bisherige Fehlermodell (Stärke E) im Browser.
// Ziel ~50 %, damit die angegebenen Spielstärken (und damit die Wertungen) vergleichbar bleiben.
// Aufruf (App muss auf http://localhost:8080 laufen): node tools/maia-calibrate.mjs <spec,spec,…> <partien>
// spec: „elo“ (aktuelle Einstellung aus maiaConfig) oder „elo/maia-wertung/temperatur/untergrenze“ zum Ausprobieren
import { chromium } from 'playwright';

const specs = (process.argv[2] || '800,1200,1600').split(',');
const games = +process.argv[3] || 20;
const PAR = 3;

const br = await chromium.launch();
async function runPairing(spec) {
  const [elo, self, temp, floor] = spec.split('/').map(Number);
  const override = self ? { self, temp, floor } : null;
  const p = await br.newPage();
  p.on('pageerror', (e) => console.error('Seitenfehler', e.message));
  await p.addInitScript(() => localStorage.setItem('sct.seenVersion', '99.0.0'));
  await p.goto('http://localhost:8080/#/'); await p.waitForTimeout(2000);
  const res = await p.evaluate(async ([elo, games, override]) => {
    const { botMove, maiaConfig } = await import('/js/bots.js');
    const { getEngine } = await import('/js/engine.js');
    const { Chess } = await import('/js/vendor/chess.js');
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const cfg = override || maiaConfig(elo);
    const maiaBot = { id: 'cal-maia', elo, maia: cfg };
    const oldBot = { id: 'cal-old', elo, noMaia: true, ...(elo >= 1700 ? { uciElo: elo, movetime: 600 } : {}) };
    let score = 0; const out = [];
    for (let g = 0; g < games; g++) {
      const maiaWhite = g % 2 === 0;
      const c = new Chess(); const ucis = [];
      while (!c.isGameOver() && ucis.length < 200) {
        const bot = (c.turn() === 'w') === maiaWhite ? maiaBot : oldBot;
        const u = await botMove(bot, START, ucis, 'balanced');
        if (!u) break;
        c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); ucis.push(u);
      }
      let r; // aus Sicht von Maia: 1 / 0.5 / 0
      if (c.isCheckmate()) r = (c.turn() === 'w') === maiaWhite ? 0 : 1;
      else if (c.isGameOver()) r = 0.5;
      else { // nach 200 Halbzügen: Stockfish entscheidet
        const a = await getEngine().analyse({ fen: START, moves: ucis, depth: 12, multipv: 1 });
        const sc = a.lines[0].scoreStm; const v = sc.mate !== undefined ? Math.sign(sc.mate) * 1000 : sc.cp;
        const maiaToMove = (c.turn() === 'w') === maiaWhite;
        r = Math.abs(v) < 200 ? 0.5 : (v > 0) === maiaToMove ? 1 : 0;
      }
      score += r; out.push(r);
    }
    return { elo, cfg, score, games, out: out.join('') };
  }, [elo, games, override]);
  await p.close();
  return res;
}
const queue = [...specs]; const results = [];
await Promise.all(Array.from({ length: Math.min(PAR, queue.length) }, async () => {
  while (queue.length) { const e = queue.shift(); const r = await runPairing(e); results.push(r); console.log(`${r.elo}: Maia ${r.score}/${r.games} (${(100 * r.score / r.games).toFixed(0)} %) Maia-Wertung ${r.cfg.self}, T=${r.cfg.temp}, Untergrenze ${r.cfg.floor}  ${r.out}`); }
}));
await br.close();
