// Holt Puzzles aus der Lichess-Puzzle-Datenbank (CC0, https://database.lichess.org/#puzzles) und schreibt
// data/puzzles-lichess.json: gut bewertete, oft gespielte Aufgaben, gleichmäßig über die Wertungen verteilt.
//
//   node tools/import-lichess-puzzles.mjs [anzahl=60000]
//
// Vorhandene Puzzles bleiben immer erhalten (ihre IDs stecken in Woodpecker-Sätzen, Wiederholungen und im
// Fortschritt); neue werden nur ergänzt, bis je Wertungsfach die Zielmenge erreicht ist.
//
// Format wie data/puzzles.json: { id, fen, moves, rating, themes, src: { lichess } }.
// fen = Stellung VOR dem Gegnerzug, moves[0] = Gegnerzug, danach die Lösung (gleiche Konvention wie bisher).
// IDs ab 100000 (aus der Lichess-Kennung abgeleitet, damit sie bei einem neuen Lauf stabil bleiben).
import { createZstdDecompress } from 'node:zlib';
import { Readable } from 'node:stream';
import { createInterface } from 'node:readline';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';

const TARGET = +(process.argv[2] || 60000);
const OUT = 'data/puzzles-lichess.json';
const existing = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const have = new Set(existing.map((p) => p.id));
const URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
const MIN_R = 400; const MAX_R = 2900; const BIN = 100;
const KNOWN = new Set(['mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'mate', 'backRank', 'fork', 'pin', 'skewer', 'discoveredAttack',
  'hangingPiece', 'sacrifice', 'advantage', 'crushing', 'endgame', 'middlegame', 'opening', 'promotion', 'short', 'long', 'oneMove',
  'deflection', 'attraction', 'clearance', 'interference', 'xRayAttack', 'zugzwang', 'quietMove', 'defensiveMove', 'trappedPiece',
  'doubleCheck', 'smotheredMate', 'kingsideAttack', 'queensideAttack', 'exposedKing', 'intermezzo', 'capturingDefender']);
// Lichess-Themen auf die Namen der App abbilden (THEMES in js/views/puzzles.js)
const MAP = { discoveredAttack: 'discovered', hangingPiece: 'hanging', advantage: 'material', crushing: 'material' };

// 64-Bit-freie, stabile Zahl aus der Lichess-Kennung (5 Zeichen Base62)
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const idOf = (pid) => 100000 + [...pid].reduce((n, c) => (n * 62 + Math.max(0, B62.indexOf(c))) % 2147000000, 0);

const res = await fetch(URL);
if (!res.ok) throw new Error(`Download: ${res.status}`);
// Die Datei ist „seekable zstd“: zwischen den Datenrahmen liegen überspringbare Rahmen (Magic 0x184D2A5?),
// die Nodes Entpacker nicht kennt. Wir gehen die Rahmen anhand ihrer Kopfdaten durch und reichen nur
// die echten zstd-Rahmen weiter (Blockgrößen stehen in den Blockköpfen, entpackt wird dafür nichts).
async function* zstdFramesOnly(stream) {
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
const lines = createInterface({ input: Readable.from(zstdFramesOnly(Readable.fromWeb(res.body))).pipe(createZstdDecompress()) });
const bins = new Map(); // Wertungs-Fach -> Kandidaten
let n = 0; let header = null;
for await (const line of lines) {
  if (!header) { header = line.split(','); continue; }
  const [pid, fen, moves, rating, rd, pop, plays, themes, url] = line.split(',');
  n++;
  if (n % 1000000 === 0) console.log(`${n} gelesen …`);
  const r = +rating;
  if (+rd > 90 || +pop < 85 || +plays < 500 || r < MIN_R || r > MAX_R) continue;
  const mv = moves.split(' ');
  if (mv.length < 2 || mv.length > 8) continue;
  const b = Math.floor(r / BIN);
  if (!bins.has(b)) bins.set(b, []);
  const list = bins.get(b);
  // Reservoir: je Fach höchstens 6000 Kandidaten merken (Speicher)
  const item = { pid, fen, moves: mv, rating: r, themes: themes.split(' '), url, plays: +plays };
  if (list.length < 6000) list.push(item); else if (Math.random() < 6000 / (list.seen = (list.seen || 6000) + 1)) list[Math.floor(Math.random() * 6000)] = item;
}
console.log(`${n} Puzzles gelesen, ${[...bins.values()].reduce((s, l) => s + l.length, 0)} Kandidaten`);

const perBin = Math.ceil(TARGET / ((MAX_R - MIN_R) / BIN + 1));
const out = [];
for (const [, list] of [...bins.entries()].sort((a, b) => a[0] - b[0])) {
  // die meistgespielten zuerst, Themen möglichst gemischt (höchstens 1/4 eines Fachs mit demselben Hauptthema)
  list.sort((a, b) => b.plays - a.plays);
  const perTheme = new Map();
  let taken = existing.filter((p) => Math.floor(p.rating / BIN) === Math.floor(list[0].rating / BIN)).length; // vorhandene zählen mit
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
    perTheme.set(main, (perTheme.get(main) || 0) + 1); taken++;
    const themes = [...new Set(p.themes.filter((t) => KNOWN.has(t)).map((t) => MAP[t] || t))];
    if (themes.some((t) => /^mateIn/.test(t)) && !themes.includes('mate')) themes.push('mate');
    if (new Chess(p.fen).moves({ verbose: true }).length && p.moves.length) {
      // „check“ wie in den eigenen Puzzles: Lösungszug gibt Schach
      const c = new Chess(p.fen); c.move({ from: p.moves[0].slice(0, 2), to: p.moves[0].slice(2, 4), promotion: p.moves[0][4] });
      const m = c.move({ from: p.moves[1].slice(0, 2), to: p.moves[1].slice(2, 4), promotion: p.moves[1][4] });
      if (m.san.includes('+') || m.san.includes('#')) themes.push('check');
    }
    out.push({ id: idOf(p.pid), fen: p.fen, moves: p.moves, rating: p.rating, themes: [...new Set(themes)], src: { lichess: p.url } });
  }
}
const seenIds = new Set();
const uniq = [...existing, ...out].filter((p) => !seenIds.has(p.id) && seenIds.add(p.id));
uniq.sort((a, b) => a.rating - b.rating);
writeFileSync(OUT, JSON.stringify(uniq));
console.log(`${OUT}: ${uniq.length} Puzzles (${uniq.length - existing.length} neu)`);
