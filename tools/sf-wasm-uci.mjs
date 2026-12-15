// Stockfish (npm „stockfish“, WebAssembly) als UCI-Programm über stdin/stdout –
// für Tests der Server-Engine ohne natives Stockfish:  STOCKFISH_PATH=node STOCKFISH_ARGS=tools/sf-wasm-uci.mjs
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
const require = createRequire(import.meta.url);
const keepAlive = setInterval(() => {}, 1 << 30); // die Engine arbeitet asynchron
const sf = require('stockfish')('lite-single', (line) => process.stdout.write(line + '\n'));
const quit = () => { clearInterval(keepAlive); setTimeout(() => process.exit(0), 20); };
createInterface({ input: process.stdin }).on('line', (l) => {
  const c = l.trim();
  if (c === 'quit') quit(); else if (c) sf.processCommand(c);
}).on('close', quit);
