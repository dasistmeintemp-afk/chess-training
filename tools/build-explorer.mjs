// Baut den Eröffnungs-Explorer aus Turnierpartien starker Spieler (Lichess-Broadcast-PGN, CC0).
//   node tools/build-explorer.mjs <datei.pgn> [weitere.pgn …]
//   MIN_ELO=2200 (beide Spieler), MAX_PLY=24, MIN_GAMES=6 (Stellungen mit weniger Partien entfallen)
// Ergebnis: data/explorer.json (Stellung -> Züge mit Statistik und Beispielpartien)
//           data/master-games.json (die Beispielpartien)
import { Chess } from 'chess.js';
import { createReadStream, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const files = process.argv.slice(2);
if (!files.length) { console.log('Aufruf: node tools/build-explorer.mjs <datei.pgn> …'); process.exit(1); }
const MIN_ELO = +(process.env.MIN_ELO || 2200);
const MAX_PLY = +(process.env.MAX_PLY || 24);
const MIN_GAMES = +(process.env.MIN_GAMES || 6);
const EX_PER_POS = 3;
const EX_MAX_PLY = 16;   // Beispielpartien nur für die ersten Halbzüge
const EX_MIN_GAMES = 25; // … und nur für Stellungen mit genug Partien

// Stellungs-Schlüssel ohne En-passant-Feld und Zugzähler (gleich wie in js/explorer.js)
export const posKey = (fen) => fen.split(' ').slice(0, 3).join(' ');

const pos = new Map(); // key -> Map(san -> [w, d, b, eloSum, n])
const ex = new Map();  // key -> [{ g, elo }]
const games = [];      // gespeicherte Partien (nur Kandidaten für Beispiele)
const seen = new Set();
let used = 0;

function addGame(h, movetext) {
  if ((h.Variant || 'Standard') !== 'Standard' || h.FEN) return;
  const we = +h.WhiteElo || 0, be = +h.BlackElo || 0;
  if (Math.min(we, be) < MIN_ELO) return;
  // Engine-Turniere (TCEC, CCC …) gehören nicht zu Partien von Menschen
  if (Math.max(we, be) > 2900 || /TCEC|CCC|Computer|Engine|\bBot/i.test(h.Event || '')) return;
  const res = h.Result === '1-0' ? 0 : h.Result === '1/2-1/2' ? 1 : h.Result === '0-1' ? 2 : -1;
  if (res < 0) return;
  const sans = movetext.replace(/\{[^}]*\}/g, ' ').replace(/\$\d+/g, ' ').split(/\s+/)
    .filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/[?!]+$/, ''));
  if (sans.length < 10) return; // Kurzremisen / Abbrüche ignorieren
  // Doppelte Partien (gleiche Spieler und Züge) nur einmal zählen
  const sig = `${h.White}|${h.Black}|${sans.slice(0, 30).join(' ')}`;
  if (seen.has(sig)) return;
  seen.add(sig);
  const ch = new Chess();
  const avg = Math.round((we + be) / 2);
  let gi = -1;
  for (let i = 0; i < Math.min(MAX_PLY, sans.length); i++) {
    const key = posKey(ch.fen());
    let m;
    try { m = ch.move(sans[i]); } catch { break; }
    let node = pos.get(key);
    if (!node) { node = new Map(); pos.set(key, node); }
    const st = node.get(m.san) || [0, 0, 0, 0, 0];
    st[res]++; st[3] += avg; st[4]++;
    node.set(m.san, st);
    // Beispielpartien: die mit dem höchsten Elo-Schnitt je Stellung
    let list = ex.get(key);
    if (!list) { list = []; ex.set(key, list); }
    if (i < EX_MAX_PLY && (list.length < EX_PER_POS || avg > list[list.length - 1].elo)) {
      if (gi < 0) {
        gi = games.length;
        games.push([h.White, h.Black, we, be, (h.Event || '').replace(/\s+/g, ' ').trim(), +(h.Date || '').slice(0, 4) || 0, res, sans.join(' ')]);
      }
      if (!list.some((x) => x.g === gi)) {
        list.push({ g: gi, elo: avg });
        list.sort((a, b) => b.elo - a.elo);
        if (list.length > EX_PER_POS) list.pop();
      }
    }
  }
  used++;
}

for (const f of files) {
  let headers = {}, movetext = '', inMoves = false, n = 0;
  const rl = createInterface({ input: createReadStream(f) });
  for await (const line of rl) {
    if (line.startsWith('[')) {
      if (inMoves) { addGame(headers, movetext); headers = {}; movetext = ''; inMoves = false; if (++n % 20000 === 0) console.log(`${f}: ${n} Partien, ${used} verwendet`); }
      const m = /^\[(\w+) "(.*)"\]$/.exec(line);
      if (m) headers[m[1]] = m[2];
    } else if (line.trim()) { inMoves = true; movetext += ' ' + line; }
  }
  if (inMoves) addGame(headers, movetext);
}

// Ausdünnen: nur Stellungen mit genug Partien, Züge ab 2 Partien
const out = {};
const keepGames = new Map();
for (const [key, node] of pos) {
  const total = [...node.values()].reduce((s, x) => s + x[4], 0);
  if (total < MIN_GAMES) continue;
  const mv = [...node.entries()].filter(([, s]) => s[4] >= 2).sort((a, b) => b[1][4] - a[1][4])
    .map(([san, s]) => [san, s[0], s[1], s[2], Math.round(s[3] / s[4])]);
  if (!mv.length) continue;
  const exs = (total >= EX_MIN_GAMES ? ex.get(key) || [] : []).map((x) => { if (!keepGames.has(x.g)) keepGames.set(x.g, keepGames.size); return keepGames.get(x.g); });
  out[key] = exs.length ? [mv, exs] : [mv];
}
const gamesOut = [];
for (const [g, idx] of keepGames) gamesOut[idx] = games[g];
writeFileSync('data/explorer.json', JSON.stringify({ v: 1, games: used, minElo: MIN_ELO, pos: out }));
writeFileSync('data/master-games.json', JSON.stringify(gamesOut));
console.log(`Partien verwendet: ${used}, Stellungen: ${Object.keys(out).length}, Beispielpartien: ${gamesOut.length}`);
