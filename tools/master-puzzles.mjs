// Erzeugt Puzzles aus echten Turnierpartien starker Spieler.
// Quelle: Lichess-Broadcast-Datenbank (CC0, https://database.lichess.org/#broadcasts),
// die Partien enthalten bereits Engine-Bewertungen und markierte Fehler ("Blunder."/"Mistake.").
// Genommen wird die Stellung nach einem echten Fehler; Stockfish prüft, dass die Lösung eindeutig ist.
//
//   node tools/master-puzzles.mjs <datei.pgn> [Worker-Nr] [Worker-Anzahl]
//   MIN_ELO=2200 (beide Spieler), DEPTH=16
//   danach: node tools/generate-puzzles.mjs merge && node tools/tag-puzzles.mjs && node tools/rate-puzzles.mjs
import { Chess } from 'chess.js';
import { createReadStream, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createEngine, winPct } from './uci-node.mjs';
import { puzzleTools } from './puzzle-core.mjs';

const FILE = process.argv[2];
const WID = +(process.argv[3] || 0);
const WN = +(process.argv[4] || 1);
const MIN_ELO = +(process.env.MIN_ELO || 2200);
// START=N: die ersten N Partien überspringen (abgebrochenen Lauf fortsetzen)
const START = +(process.env.START || 0);
// MATE_ONLY=1: nur Stellungen, in denen ein Zug ein Matt zuließ (eigene Ausgabedatei)
const MATE_ONLY = process.env.MATE_ONLY === '1';
const MARK = MATE_ONLY ? /Checkmate is now unavoidable/ : /Blunder\.|Mistake\.|Checkmate is now unavoidable/;
const OUT = `data/puzzles-${MATE_ONLY ? 'mm' : 'm'}${WID}.part.json`;
if (!FILE) { console.log('Aufruf: node tools/master-puzzles.mjs <datei.pgn> [Worker-Nr] [Worker-Anzahl]'); process.exit(1); }

const out = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const done = new Set(out.map((p) => p.src?.url));
const eng = await createEngine();
const { tryPuzzle, lastReject } = puzzleTools(eng, { depth: +(process.env.DEPTH || 16) });

// Bewertung "[%eval 1.84]" / "[%eval #-3]" (aus Sicht von Weiß) -> Gewinnchance Weiß in %
function evalWin(c) {
  const m = /\[%eval (#?)(-?[\d.]+)\]/.exec(c);
  if (!m) return null;
  return m[1] ? winPct({ mate: +m[2] }) : winPct({ cp: Math.round(+m[2] * 100) });
}
const surname = (n) => (n || '?').split(',')[0].trim();

function parseGame(headers, movetext) {
  const tokens = movetext.match(/\{[^}]*\}|[^\s{}]+/g) || [];
  const ch = new Chess();
  const moves = []; // { fen, uci, win (Weiß, nach dem Zug), mark }
  for (const t of tokens) {
    if (t.startsWith('{')) {
      const last = moves[moves.length - 1];
      if (!last) continue;
      const w = evalWin(t);
      if (w !== null) last.win = w;
      if (MARK.test(t)) last.mark = true;
      continue;
    }
    if (/^\d+\.+$/.test(t) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(t) || t.startsWith('$')) continue;
    const fen = ch.fen();
    let m;
    try { m = ch.move(t.replace(/[?!]+$/, '')); } catch { return moves; }
    moves.push({ fen, uci: m.from + m.to + (m.promotion || ''), color: m.color, win: null, mark: false });
  }
  return moves;
}

async function handle(h, movetext, idx) {
  if (idx % WN !== WID || idx < START) return;
  if ((h.Variant || 'Standard') !== 'Standard' || h.FEN) return;
  const we = +h.WhiteElo || 0, be = +h.BlackElo || 0;
  if (Math.min(we, be) < MIN_ELO) return;
  // Engine-Turniere (TCEC, CCC …) gehören nicht zu Partien von Menschen
  if (Math.max(we, be) > 2900 || /TCEC|CCC|Computer|Engine|\bBot/i.test(h.Event || '')) return;
  if (!MARK.test(movetext)) return;
  const moves = parseGame(h, movetext);
  for (let i = 10; i < moves.length; i++) {
    const mv = moves[i];
    if (!mv.mark || mv.win === null) continue;
    const prevW = moves[i - 1].win;
    if (prevW === null) continue;
    // Gewinnchance des Fehler-Machers vor dem Fehler (Kriterium: Stellung war nicht schon verloren/gewonnen)
    const before = mv.color === 'w' ? prevW : 100 - prevW;
    const oppAfter = mv.color === 'w' ? 100 - mv.win : mv.win;
    if (before < 30 || oppAfter < 75) continue;
    const url = (h.GameURL || h.Site) + '#' + i;
    if (done.has(url)) continue;
    const p = await tryPuzzle(mv.fen, mv.uci, before);
    if (process.env.DEBUG) console.log(surname(h.White), '-', surname(h.Black), i, p ? 'PUZZLE' : `abgelehnt (${lastReject()})`);
    if (!p) continue;
    p.src = {
      w: surname(h.White), b: surname(h.Black), we, be,
      ev: (h.Event || '').replace(/\s+/g, ' ').trim(), y: +(h.Date || '').slice(0, 4) || undefined, url,
    };
    out.push(p); done.add(url);
    writeFileSync(OUT, JSON.stringify(out));
    break; // höchstens ein Puzzle pro Partie (mehr Abwechslung)
  }
}

let headers = {}, movetext = '', idx = 0, inMoves = false;
const rl = createInterface({ input: createReadStream(FILE) });
for await (const line of rl) {
  if (line.startsWith('[')) {
    if (inMoves) {
      await handle(headers, movetext, idx++);
      if (idx % 5000 === 0) console.log(`[m${WID}] ${idx} Partien, ${out.length} Puzzles`);
      headers = {}; movetext = ''; inMoves = false;
    }
    const m = /^\[(\w+) "(.*)"\]$/.exec(line);
    if (m) headers[m[1]] = m[2];
  } else if (line.trim()) { inMoves = true; movetext += ' ' + line; }
}
if (inMoves) await handle(headers, movetext, idx++);
console.log(`[m${WID}] fertig: ${idx} Partien, ${out.length} Puzzles`);
eng.quit();
process.exit(0);
