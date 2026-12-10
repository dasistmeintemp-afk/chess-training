// Kopiert die benötigten Bibliotheken aus node_modules in die statische App.
import { copyFileSync, mkdirSync } from 'node:fs';
const c = (a, b) => { copyFileSync(a, b); console.log(a, '->', b); };
mkdirSync('js/vendor', { recursive: true });
mkdirSync('engine', { recursive: true });
c('node_modules/chess.js/dist/esm/chess.js', 'js/vendor/chess.js');
c('node_modules/chessground/dist/chessground.min.js', 'js/vendor/chessground.min.js');
c('node_modules/chessground/assets/chessground.base.css', 'css/chessground.base.css');
c('node_modules/chessground/assets/chessground.cburnett.css', 'css/chessground.cburnett.css');
c('node_modules/stockfish/bin/stockfish-19-lite-single.js', 'engine/stockfish.js');
c('node_modules/stockfish/bin/stockfish-19-lite-single.wasm', 'engine/stockfish.wasm');
c('node_modules/stockfish/Copying.txt', 'engine/COPYING.txt');
c('node_modules/qrcode-generator/dist/qrcode.mjs', 'js/vendor/qrcode.js');
