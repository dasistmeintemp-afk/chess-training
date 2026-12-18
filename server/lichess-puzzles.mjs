// Lichess-Puzzle-Datenbank (CC0, https://database.lichess.org/#puzzles) lesen – für den Server-Vorrat
// (server/puzzles.mjs) und das Werkzeug tools/import-lichess-puzzles.mjs (Puzzles in der App).
// Gleiche IDs und Themen an beiden Stellen: so passen Fortschritt und Wiederholungen überall zusammen.
import { createZstdDecompress } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';

export const LICHESS_PUZZLE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const KNOWN = new Set(['mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'mate', 'backRank', 'backRankMate', 'fork', 'pin', 'skewer', 'discoveredAttack',
  'hangingPiece', 'sacrifice', 'advantage', 'crushing', 'endgame', 'middlegame', 'opening', 'promotion', 'short', 'long', 'oneMove',
  'deflection', 'attraction', 'clearance', 'interference', 'xRayAttack', 'zugzwang', 'quietMove', 'defensiveMove', 'trappedPiece',
  'doubleCheck', 'smotheredMate', 'kingsideAttack', 'queensideAttack', 'exposedKing', 'intermezzo', 'capturingDefender']);
// Lichess-Themen auf die Namen der App abbilden (THEMES in js/views/puzzles.js)
const MAP = { discoveredAttack: 'discovered', hangingPiece: 'hanging', advantage: 'material', crushing: 'material', backRankMate: 'backRank' };


// 64-Bit-freie, stabile Zahl aus der Lichess-Kennung (5 Zeichen Base62)
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const idOf = (pid) => 100000 + [...pid].reduce((n, c) => (n * 62 + Math.max(0, B62.indexOf(c))) % 2147000000, 0);

/** Lichess-Themen -> Themen der App (ohne „check“, das braucht die Stellung: withCheck) */
export function appThemes(themes) {
  const out = [...new Set(themes.filter((t) => KNOWN.has(t)).map((t) => MAP[t] || t))];
  if (out.some((t) => /^mateIn/.test(t)) && !out.includes('mate')) out.push('mate');
  return out;
}
/** „check“ wie in den eigenen Puzzles: der erste Lösungszug gibt Schach. Chess = Klasse aus chess.js */
export function withCheck(themes, fen, moves, Chess) {
  try {
    const c = new Chess(fen);
    c.move({ from: moves[0].slice(0, 2), to: moves[0].slice(2, 4), promotion: moves[0][4] });
    const m = c.move({ from: moves[1].slice(0, 2), to: moves[1].slice(2, 4), promotion: moves[1][4] });
    return m.san.includes('+') || m.san.includes('#') ? [...new Set([...themes, 'check'])] : themes;
  } catch { return null; } // ungültig
}

// Die Datei ist „seekable zstd“: zwischen den Datenrahmen liegen überspringbare Rahmen (Magic 0x184D2A5?),
// die Nodes Entpacker nicht kennt. Wir gehen die Rahmen anhand ihrer Kopfdaten durch und reichen nur
// die echten zstd-Rahmen weiter (Blockgrößen stehen in den Blockköpfen, entpackt wird dafür nichts).
export async function* zstdFramesOnly(stream) {
  let buf = Buffer.alloc(0);
  const it = stream[Symbol.asyncIterator]();
  let ended = false;
  const fill = async (n) => { while (buf.length < n && !ended) { const r = await it.next(); if (r.done) ended = true; else buf = Buffer.concat([buf, r.value]); } return buf.length >= n; };
  while (await fill(4)) {
    const magic = buf.readUInt32LE(0);
    if ((magic & 0xfffffff0) === 0x184d2a50) { // überspringbarer Rahmen
      if (!(await fill(8))) break;
      const size = buf.readUInt32LE(4);
      if (!(await fill(8 + size))) break;
      buf = buf.subarray(8 + size);
      continue;
    }
    if (magic !== 0xfd2fb528) throw new Error(`unbekannter Rahmen ${magic.toString(16)}`);
    if (!(await fill(6))) break;
    const fhd = buf[4];
    const single = (fhd >> 5) & 1; const fcsFlag = fhd >> 6; const checksum = (fhd >> 2) & 1; const didFlag = fhd & 3;
    let pos = 5 + (single ? 0 : 1) + [0, 1, 2, 4][didFlag] + [single ? 1 : 0, 2, 4, 8][fcsFlag];
    for (;;) {
      if (!(await fill(pos + 3))) throw new Error('Rahmen abgeschnitten');
      const bh = buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16);
      const last = bh & 1; const type = (bh >> 1) & 3; const size = bh >> 3;
      pos += 3 + (type === 1 ? 1 : size);
      if (last) break;
    }
    pos += checksum ? 4 : 0;
    if (!(await fill(pos))) throw new Error('Rahmen abgeschnitten');
    yield buf.subarray(0, pos);
    buf = buf.subarray(pos);
  }
}

/**
 * Zeilen der Puzzle-Datenbank als Objekte.
 * @param {ReadableStream|import('node:stream').Readable} body  Antwortkörper des Downloads (Web-Stream) oder Node-Stream
 */
export async function* lichessRows(body) {
  const input = typeof (/** @type {any} */ (body)).getReader === 'function' ? Readable.fromWeb(/** @type {any} */ (body)) : /** @type {any} */ (body);
  const lines = createInterface({ input: Readable.from(zstdFramesOnly(input)).pipe(createZstdDecompress()) });
  let header = true;
  for await (const line of lines) {
    if (header) { header = false; continue; }
    const [pid, fen, moves, rating, rd, pop, plays, themes, url] = line.split(',');
    yield { pid, fen, moves: moves.split(' '), rating: +rating, rd: +rd, pop: +pop, plays: +plays, themes: themes ? themes.split(' ') : [], url };
  }
}
