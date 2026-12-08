// Minimaler UCI-Wrapper für Stockfish (npm "stockfish") unter Node.js.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const loadEngine = require('stockfish');

export function createEngine(flavor = 'lite-single') {
  let listeners = [];
  // hält die Event-Loop am Leben, solange die Engine (asynchron) arbeitet
  const keepAlive = setInterval(() => {}, 1 << 30);
  const ready = new Promise((resolveInit) => {
    const sf = loadEngine(flavor, (line) => {
      for (const l of [...listeners]) l(line);
    });
    const api = {
      send: (c) => sf.processCommand(c),
      waitFor(pred) {
        return new Promise((res) => {
          const f = (l) => { if (pred(l)) { listeners = listeners.filter((x) => x !== f); res(l); } };
          listeners.push(f);
        });
      },
      // Achtung: Die Single-Thread-Engine antwortet synchron in processCommand,
      // daher immer zuerst lauschen, dann senden.
      async isready() { const w = api.waitFor((l) => l === 'readyok'); api.send('isready'); await w; },
      async analyse(fen, { depth = 14, multipv = 1, movetime, nodes } = {}) {
        const lines = [];
        const f = (l) => {
          if (!l.startsWith('info') || !l.includes(' pv ')) return;
          const m = parseInfo(l);
          if (m) lines[m.multipv - 1] = m;
        };
        listeners.push(f);
        api.send(`setoption name MultiPV value ${multipv}`);
        api.send(`position fen ${fen}`);
        const wbm = api.waitFor((l) => l.startsWith('bestmove'));
        api.send(nodes ? `go nodes ${nodes}` : movetime ? `go movetime ${movetime}` : `go depth ${depth}`);
        const bm = await wbm;
        listeners = listeners.filter((x) => x !== f);
        return { bestmove: bm.split(' ')[1], lines: lines.filter(Boolean) };
      },
      quit: () => { clearInterval(keepAlive); try { sf.terminate(); } catch { /* ignore */ } },
    };
    (async () => {
      const wu = api.waitFor((l) => l === 'uciok');
      api.send('uci');
      await wu;
      api.send('setoption name Hash value 32');
      await api.isready();
      resolveInit(api);
    })();
  });
  return ready;
}

export function parseInfo(line) {
  const t = line.split(' ');
  const r = { multipv: 1, depth: 0, score: null, pv: [] };
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') r.depth = +t[++i];
    else if (k === 'multipv') r.multipv = +t[++i];
    else if (k === 'score') {
      const type = t[++i]; const v = +t[++i];
      r.score = type === 'mate' ? { mate: v } : { cp: v };
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return null;
    } else if (k === 'pv') { r.pv = t.slice(i + 1); break; }
  }
  return r.score ? r : null;
}

// Gewinnwahrscheinlichkeit (Lichess-Formel), Sicht der Seite, zu der der Score gehört.
export function winPct(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, score.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
