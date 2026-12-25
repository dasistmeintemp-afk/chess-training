// Übungen zu den Strategie-Lektionen aus Meisterpartien (data/master-games.json, Spieler um 2700+):
// Gesucht werden Züge, die genau das Thema der Lektion zeigen (Vorposten, offene Linie, Minoritätsangriff …).
// Jeder Kandidat wird mit Stockfish geprüft: Er kommt nur in die Übung, wenn der Meisterzug klar der beste ist
// (Abstand zum zweitbesten Zug), damit die Lösung eindeutig ist. Dazu eine kurze Erklärung zum Thema.
// Außerdem: Patt-Fallen (Matt setzen ohne Patt) und „falscher Läufer“ werden gezielt erzeugt und geprüft.
//
//   node tools/build-strategy-practice.mjs [--engine /pfad/zu/stockfish] [--depth 16]
// Ergänzt data/lesson-practice.json um diese Lektionen (die übrigen bleiben unverändert).
import { readFileSync, writeFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import { Chess } from '../js/vendor/chess.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ENGINE = arg('--engine', '/usr/games/stockfish');
const DEPTH = +arg('--depth', 16);
const PER_LESSON = 12;
const OUT = 'data/lesson-practice.json';
const ONLY = arg('--only', ''); // 'endgames': nur Patt und falscher Läufer neu erzeugen

// ---------- Stockfish ----------
function engine() {
  const p = spawn(ENGINE, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = ''; const waiters = [];
  p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); for (const w of [...waiters]) w(l); } });
  const send = (c) => p.stdin.write(c + '\n');
  const until = (pred) => new Promise((ok) => { const w = (l) => { if (pred(l)) { waiters.splice(waiters.indexOf(w), 1); ok(l); } }; waiters.push(w); });
  return {
    async init() { send('uci'); await until((l) => l === 'uciok'); send('setoption name Threads value 4'); send('setoption name Hash value 256'); send('isready'); await until((l) => l === 'readyok'); },
    /** beste zwei Züge: [{ uci, cp (aus Sicht der Seite am Zug, Matt = ±100000) }] */
    async top2(fen, depth = DEPTH) {
      send('setoption name MultiPV value 2'); send(`position fen ${fen}`);
      const lines = [];
      const onInfo = (l) => {
        if (!l.startsWith('info ') || !l.includes(' pv ') || l.includes('bound')) return;
        const d = +(/ depth (\d+)/.exec(l)?.[1] || 0); const mpv = +(/ multipv (\d+)/.exec(l)?.[1] || 1);
        const m = / score (cp|mate) (-?\d+)/.exec(l); const pv = / pv (\S+)/.exec(l)?.[1];
        if (!m || !pv) return;
        lines[mpv - 1] = { d, uci: pv, cp: m[1] === 'mate' ? (+m[2] > 0 ? 100000 - +m[2] : -100000 - +m[2]) : +m[2] };
      };
      waiters.push(onInfo);
      send(`go depth ${depth}`);
      await until((l) => l.startsWith('bestmove'));
      waiters.splice(waiters.indexOf(onInfo), 1);
      return lines.filter(Boolean);
    },
    quit() { send('quit'); },
  };
}

// ---------- Endspiel-Datenbank (tablebase.lichess.ovh), höchstens 5 Steine ----------
let tbCalls = 0;
function tablebase(fen) {
  if (tbCalls++ > 1500) return null;
  try { execFileSync('sleep', ['0.15']); return JSON.parse(execFileSync('curl', ['-s', '--max-time', '20', `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`], { encoding: 'utf8' })); } catch { return null; }
}

// ---------- Hilfen ----------
const FILES = 'abcdefgh';
const fileOf = (sq) => FILES.indexOf(sq[0]); const rankOf = (sq) => +sq[1];
const rel = (rank, color) => (color === 'w' ? rank : 9 - rank); // Reihe aus Sicht der Farbe
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function pieces(ch, type, color) { const out = []; for (const row of ch.board()) for (const x of row) if (x && x.type === type && x.color === color) out.push(x.square); return out; }
function material(ch, color) { let s = 0; for (const row of ch.board()) for (const x of row) if (x && x.color === color) s += VAL[x.type]; return s; }
/** Kann ein gegnerischer Bauer dieses Feld jemals angreifen? (Bauern auf Nachbarlinien, die noch vor dem Feld stehen) */
function pawnCanAttack(ch, sq, byColor) {
  const f = fileOf(sq); const r = rankOf(sq);
  return pieces(ch, 'p', byColor).some((p) => Math.abs(fileOf(p) - f) === 1 && (byColor === 'b' ? rankOf(p) > r : rankOf(p) < r));
}
const protectedByPawn = (ch, sq, color) => pieces(ch, 'p', color).some((p) => Math.abs(fileOf(p) - fileOf(sq)) === 1 && rankOf(p) === rankOf(sq) + (color === 'w' ? -1 : 1));
function isPassed(ch, sq, color) {
  const f = fileOf(sq); const r = rankOf(sq); const opp = color === 'w' ? 'b' : 'w';
  return !pieces(ch, 'p', opp).some((p) => Math.abs(fileOf(p) - f) <= 1 && (color === 'w' ? rankOf(p) > r : rankOf(p) < r));
}
const passedSet = (ch, color) => new Set(pieces(ch, 'p', color).filter((p) => isPassed(ch, p, color)));
const fileHasPawn = (ch, f) => [...pieces(ch, 'p', 'w'), ...pieces(ch, 'p', 'b')].some((p) => fileOf(p) === f);
const squareColor = (sq) => (fileOf(sq) + rankOf(sq)) % 2; // 0 = dunkel
function mobility(ch, sq) { try { return ch.moves({ square: sq, verbose: true }).length; } catch { return 0; } }
const isolatedD = (ch, color) => { const d = pieces(ch, 'p', color).filter((p) => p[0] === 'd'); return d.length === 1 && !pieces(ch, 'p', color).some((p) => p[0] === 'c' || p[0] === 'e') ? d[0] : null; };
const NAME = { n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König', p: 'Bauer' };
const de = (san) => san.replace(/N/g, 'S').replace(/B/g, 'L').replace(/R/g, 'T').replace(/Q/g, 'D').replace(/K/g, 'K');

// ---------- Themen-Erkennung: (Stellung vorher, Zug, Stellung nachher) -> Erklärung oder null ----------
/** @type {Record<string, { quiet?: boolean, rating: number, test: (b: any, m: any, a: any) => string|null }>} */
const DETECT = {
  outposts: { quiet: true, rating: 1500, test: (b, m) => {
    if (m.piece !== 'n' || m.captured) return null;
    const r = rel(rankOf(m.to), m.color);
    if (r < 4 || r > 6 || !protectedByPawn(b, m.to, m.color) || pawnCanAttack(b, m.to, m.color === 'w' ? 'b' : 'w')) return null;
    return `Der Springer zieht auf ${m.to} – ein Vorposten: von einem eigenen Bauern gedeckt und von keinem gegnerischen Bauern mehr zu vertreiben.`;
  } },
  'open-files': { quiet: true, rating: 1450, test: (b, m) => {
    if (m.piece !== 'r' || m.captured || m.from[0] === m.to[0]) return null;
    if (fileHasPawn(b, fileOf(m.to)) || !fileHasPawn(b, fileOf(m.from))) return null;
    return `Der Turm geht auf die offene ${m.to[0]}-Linie – dort ist er am aktivsten und kann in die gegnerische Stellung eindringen.`;
  } },
  minority: { rating: 1800, test: (b, m) => {
    if (m.piece !== 'p' || m.from[0] !== 'b' || m.captured) return null;
    const qs = (c) => pieces(b, 'p', c).filter((p) => 'abc'.includes(p[0])).length;
    const opp = m.color === 'w' ? 'b' : 'w';
    if (qs(m.color) !== 2 || qs(opp) !== 3 || ![4, 5].includes(rel(rankOf(m.to), m.color))) return null;
    return `${de(m.san)}: der Minoritätsangriff – zwei Bauern greifen drei an, um beim Gegner einen schwachen Bauern (meist auf c6 bzw. c3) zu erzeugen.`;
  } },
  iqp: { rating: 1800, test: (b, m) => {
    const opp = m.color === 'w' ? 'b' : 'w';
    const own = isolatedD(b, m.color);
    if (own && m.piece === 'p' && m.from === own && !m.captured && rel(rankOf(m.to), m.color) === 5) return `${de(m.san)}: der typische Durchbruch mit dem isolierten Damenbauern – er öffnet die Stellung für die aktiven Figuren.`;
    const theirs = isolatedD(b, opp);
    if (theirs && ['n', 'b'].includes(m.piece) && !m.captured && m.to === `d${rankOf(theirs) + (opp === 'w' ? 1 : -1)}`) return `${de(m.san)}: Blockade vor dem isolierten Damenbauern – das Feld davor kann kein Bauer angreifen, die Figur steht dort ideal.`;
    return null;
  } },
  'weak-squares': { quiet: true, rating: 1800, test: (b, m) => {
    if (!['n', 'b', 'q'].includes(m.piece) || m.captured) return null;
    const opp = m.color === 'w' ? 'b' : 'w';
    const r = rel(rankOf(m.to), m.color); const k = pieces(b, 'k', opp)[0];
    if (r < 6 || pawnCanAttack(b, m.to, opp) || !k || Math.max(Math.abs(fileOf(k) - fileOf(m.to)), Math.abs(rankOf(k) - rankOf(m.to))) > 2) return null;
    return `${NAME[m.piece]} nach ${m.to}: ein Loch in der gegnerischen Stellung nahe am König – kein Bauer kann die Figur dort vertreiben.`;
  } },
  'pawn-structure': { rating: 1500, test: (b, m, a) => {
    if (m.piece !== 'p') return null;
    const before = passedSet(b, m.color); const after = passedSet(a, m.color);
    // neue Freibauern – der gezogene Bauer zählt nicht, wenn er schon vorher frei war
    const fresh = [...after].filter((p) => !before.has(p) && !(p === m.to && before.has(m.from)));
    if (!fresh.length) return null;
    return `${de(m.san)} schafft einen Freibauern – ein Bauer, den kein gegnerischer Bauer mehr aufhalten kann, ist im Endspiel oft Gold wert.`;
  } },
  bishops: { rating: 1500, test: (b, m) => {
    if (m.piece !== 'b' || m.captured !== 'b') return null;
    const opp = m.color === 'w' ? 'b' : 'w';
    const myColor = squareColor(m.from);
    const ownOnColor = pieces(b, 'p', m.color).filter((p) => squareColor(p) === myColor).length;
    const oppOnColor = pieces(b, 'p', opp).filter((p) => squareColor(p) === myColor).length;
    if (ownOnColor < 4 || oppOnColor > 3) return null;
    return `${de(m.san)}: Der eigene Läufer war „schlecht“ (${ownOnColor} eigene Bauern auf seiner Farbe) – also tauscht man ihn gegen den aktiven gegnerischen Läufer.`;
  } },
  exchanges: { rating: 1800, test: (b, m, a) => {
    if (!m.captured || m.piece === 'p' || m.piece === 'k' || VAL[m.captured] !== VAL[m.piece]) return null;
    const lead = material(b, m.color) - material(b, m.color === 'w' ? 'b' : 'w');
    if (lead < 2) return null;
    if (!a.moves({ verbose: true }).some((x) => x.to === m.to)) return null; // es ist ein Tausch (Rückschlag möglich)
    return `${de(m.san)}: Mit Materialvorteil tauscht man Figuren – je weniger Material auf dem Brett, desto leichter lässt sich der Vorteil verwerten.`;
  } },
  'piece-activity': { quiet: true, rating: 1800, test: (b, m, a) => {
    if (!['n', 'b', 'r', 'q'].includes(m.piece) || m.captured || m.san.includes('+')) return null;
    const mine = ['n', 'b', 'r', 'q'].flatMap((t) => pieces(b, t, m.color));
    const turn = new Chess(b.fen());
    const mob = mine.map((sq) => [sq, mobility(turn, sq)]);
    const worst = mob.sort((x, y) => x[1] - y[1])[0];
    if (!worst || worst[0] !== m.from) return null;
    const after = new Chess(a.fen().replace(/ [wb] /, ` ${m.color} `)); // eigene Zugmöglichkeiten danach
    let gain = 0; try { gain = after.moves({ square: m.to, verbose: true }).length - worst[1]; } catch { return null; }
    if (gain < 4) return null;
    return `${de(m.san)}: Die schlechteste Figur (nur ${worst[1]} Züge) wird verbessert – auf ${m.to} hat sie ${worst[1] + gain} Möglichkeiten.`;
  } },
  plans: { quiet: true, rating: 1500, test: (b, m) => {
    if (m.captured || m.san.includes('+')) return null;
    return `${de(m.san)}: kein Schach, kein Schlagzug – sondern ein ruhiger Zug mit Plan. Genau solche Züge unterscheiden starke Spieler.`;
  } },
};

// ---------- Meisterpartien durchsuchen ----------
const GAMES = JSON.parse(readFileSync('data/master-games.json', 'utf8'));
const sf = engine(); await sf.init();
const found = Object.fromEntries(Object.keys(DETECT).map((k) => [k, []]));
const usedGames = Object.fromEntries(Object.keys(DETECT).map((k) => [k, new Set()]));
const MAX_EVAL_PER_LESSON = 260;
const evaluated = Object.fromEntries(Object.keys(DETECT).map((k) => [k, 0]));
let gi = 0;
const order = GAMES.map((g, i) => [((i * 2654435761) >>> 0) % 1000003, g]).sort((x, y) => x[0] - y[0]).map((x) => x[1]); // feste Mischung
for (const g of ONLY === 'endgames' ? [] : order) {
  gi++;
  if (Object.keys(DETECT).every((k) => found[k].length >= PER_LESSON * 2 || evaluated[k] >= MAX_EVAL_PER_LESSON)) break;
  const [w, bl, we, be, ev, y, , mv] = g;
  const sans = String(mv || '').split(' ').filter(Boolean);
  const ch = new Chess();
  let prevUci = null; let prevFen = null;
  for (let i = 0; i < sans.length && i < 100; i++) {
    const before = new Chess(ch.fen());
    let m; try { m = ch.move(sans[i]); } catch { break; }
    const after = new Chess(ch.fen());
    if (i >= 16 && prevUci) {
      for (const [k, d] of Object.entries(DETECT)) {
        if (found[k].length >= PER_LESSON * 2 || evaluated[k] >= MAX_EVAL_PER_LESSON || usedGames[k].has(gi)) continue;
        if (d.quiet && (m.captured || m.san.includes('+'))) continue;
        if (k === 'plans' && Math.random() > 0.08) continue; // „Plan“-Kandidaten gibt es sehr viele: Stichprobe
        let note; try { note = d.test(before, m, after); } catch { note = null; }
        if (!note) continue;
        evaluated[k]++;
        const top = await sf.top2(before.fen());
        const uci = m.from + m.to + (m.promotion || '');
        if (top.length < 2 || top[0].uci !== uci) continue;
        const gap = top[0].cp - top[1].cp;
        if (gap < (k === 'exchanges' ? 60 : 70) || Math.abs(top[0].cp) > 450) continue; // eindeutig, aber noch nicht entschieden
        found[k].push({ fen: prevFen, moves: [prevUci, uci], gap, note, src: { w, b: bl, we, be, ev, y } });
        usedGames[k].add(gi);
        process.stdout.write(`${k}: ${found[k].length} (Partie ${gi}, Abstand ${gap})\n`);
      }
    }
    prevUci = m.from + m.to + (m.promotion || ''); prevFen = before.fen();
  }
}

// ---------- Patt-Fallen: Matt in 1 mit Dame, aber mehrere natürliche Züge sind Patt ----------
function randSq() { return FILES[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8)); }
const stalemate = [];
for (let t = 0; t < 200000 && stalemate.length < PER_LESSON * 2; t++) {
  const bk = FILES[Math.floor(Math.random() * 8)] + (Math.random() < 0.5 ? '8' : '1'); // schwarzer König am Rand
  const wk = randSq(); const wq = randSq();
  if (new Set([bk, wk, wq]).size < 3) continue;
  let c; try { c = new Chess(`${place({ [wk]: 'K', [wq]: 'Q', [bk]: 'k' })} w - - 0 1`); } catch { continue; }
  if (c.inCheck() || c.isGameOver()) continue;
  const moves = c.moves({ verbose: true });
  let mates = 0; let stales = 0; let mateMove = null;
  for (const x of moves) { const d = new Chess(c.fen()); d.move(x); if (d.isCheckmate()) { mates++; mateMove = x; } else if (d.isStalemate()) stales++; }
  if (mates !== 1 || stales < 2) continue;
  // Vorgänger: ein schwarzer Königszug, der zu dieser Stellung führt
  const pre = predecessor(c, bk, { [wk]: 'K', [wq]: 'Q' });
  if (!pre) continue;
  stalemate.push({ fen: pre.fen, moves: [pre.uci, mateMove.from + mateMove.to], note: `Nur ${de(mateMove.san)} setzt matt – ${stales} andere Damenzüge wären Patt, und die Partie wäre nur Remis. Immer prüfen: Hat der Gegner nach meinem Zug noch einen legalen Zug?`, src: null, gap: 0 });
}
function place(map) {
  let s = '';
  for (let r = 8; r >= 1; r--) { let e = 0; for (let f = 0; f < 8; f++) { const p = map[FILES[f] + r]; if (p) { if (e) { s += e; e = 0; } s += p; } else e++; } if (e) s += e; if (r > 1) s += '/'; }
  return s;
}
function predecessor(c, bk, white) {
  const f = fileOf(bk); const r = rankOf(bk);
  for (const df of [-1, 0, 1]) for (const dr of [-1, 0, 1]) {
    if (!df && !dr) continue;
    const from = (FILES[f + df] || '') + (r + dr);
    if (!/^[a-h][1-8]$/.test(from) || white[from]) continue;
    let p; try { p = new Chess(`${place({ ...white, [from]: 'k' })} b - - 0 1`); } catch { continue; }
    if (p.inCheck()) continue;
    try { p.move({ from, to: bk }); } catch { continue; }
    if (p.fen().split(' ')[0] !== c.fen().split(' ')[0]) continue;
    return { fen: `${place({ ...white, [from]: 'k' })} b - - 0 1`, uci: from + bk };
  }
  return null;
}

// ---------- Falscher Läufer: K + Läufer + Randbauer gegen K – nur ein Zug hält das Remis ----------
const wrongBishop = [];
for (let t = 0; t < 30000 && wrongBishop.length < PER_LESSON * 2; t++) {
  const fileA = Math.random() < 0.5; // a- oder h-Bauer (Weiß), Umwandlungsfeld a8 (hell) bzw. h8 (dunkel)
  const pf = fileA ? 'a' : 'h';
  const pr = 4 + Math.floor(Math.random() * 3); // Bauer auf der 4.–6. Reihe
  const bishopDark = fileA; // a8 ist hell -> falscher Läufer ist dunkelfeldrig; h8 dunkel -> hellfeldrig
  const pawn = pf + pr; const bk = randSq(); const wk = randSq(); const bsq = randSq();
  if (squareColor(bsq) !== (bishopDark ? 0 : 1)) continue;
  if (new Set([pawn, bk, wk, bsq]).size < 4 || rankOf(bk) < 5 || rankOf(wk) > 6) continue;
  if (Math.max(Math.abs(fileOf(bk) - fileOf(pf + '8')), 8 - rankOf(bk)) < 2 || Math.max(Math.abs(fileOf(bk) - fileOf(pf + '8')), 8 - rankOf(bk)) > 3) continue; // König 2–3 Felder vor der Ecke
  let c; try { c = new Chess(`${place({ [pawn]: 'P', [wk]: 'K', [bsq]: 'B', [bk]: 'k' })} b - - 0 1`); } catch { continue; }
  if (c.inCheck() || c.isGameOver() || !c.moves().length) continue;
  // Endspiel-Datenbank (Lichess, exakt): genau ein schwarzer Zug hält das Remis, alle anderen verlieren
  const tb = tablebase(c.fen());
  if (!tb || tb.category !== 'draw') continue;
  const res = tb.moves.map((x) => ({ x: c.moves({ verbose: true }).find((v) => v.from + v.to === x.uci.slice(0, 4)), cat: x.category }));
  if (!res.length) continue;
  const holds = res.filter((z) => z.cat === 'draw'); const loses = res.filter((z) => z.cat === 'win'); // Kategorie aus Sicht von Weiß nach dem Zug
  if (holds.length !== 1 || holds.length + loses.length !== res.length || holds[0].x?.captured) continue; // kein Schlagzug: der König soll in die Ecke laufen
  // Vorgänger: der letzte weiße Zug (ein Königszug), damit das Puzzle wie alle mit dem gegnerischen Zug beginnt
  let pre = null;
  for (const df of [-1, 0, 1]) for (const dr of [-1, 0, 1]) {
    if (pre || (!df && !dr)) continue;
    const from = (FILES[fileOf(wk) + df] || '') + (rankOf(wk) + dr);
    if (!/^[a-h][1-8]$/.test(from) || [pawn, bk, bsq].includes(from)) continue;
    const map = { [pawn]: 'P', [from]: 'K', [bsq]: 'B', [bk]: 'k' };
    let p; try { if (new Chess(`${place(map)} b - - 0 1`).inCheck()) continue; p = new Chess(`${place(map)} w - - 0 1`); p.move({ from, to: wk }); } catch { continue; }
    if (p.fen().split(' ')[0] === c.fen().split(' ')[0]) pre = { fen: `${place({ [pawn]: 'P', [from]: 'K', [bsq]: 'B', [bk]: 'k' })} w - - 0 1`, uci: from + wk };
  }
  if (!pre) continue;
  const h = holds[0].x;
  wrongBishop.push({ fen: pre.fen, moves: [pre.uci, h.from + h.to], note: `${de(h.san)}! Nur dieser Königszug hält das Remis. Das Ziel: den Bauern angreifen oder rechtzeitig die Ecke ${pf}8 erreichen – der Läufer hat die falsche Farbe und kann den König von dort nie vertreiben.`, src: null, gap: 0 });
  process.stdout.write(`wrong-bishop: ${wrongBishop.length}\n`);
}
sf.quit();

// ---------- Ergebnis ----------
let id = ONLY === 'endgames' ? 3100000000 : 3000000000; // eigene ID-Bereiche, damit nichts doppelt ist
const toPuzzle = (x, rating) => ({ id: id++, fen: x.fen, moves: x.moves, rating, themes: [], note: x.note, ...(x.src ? { src: x.src } : {}) });
const data = JSON.parse(readFileSync(OUT, 'utf8'));
for (const [k, d] of Object.entries(DETECT)) {
  const list = found[k].sort((a, b) => b.gap - a.gap).slice(0, PER_LESSON);
  if (list.length >= 8 && ONLY !== 'endgames') data[k] = list.map((x) => toPuzzle(x, d.rating));
  console.log(k, found[k].length, 'gefunden,', list.length, 'übernommen', list.length < 8 ? '(zu wenige – nicht übernommen)' : '');
}
if (stalemate.length >= 8) data.stalemate = stalemate.slice(0, PER_LESSON).map((x) => toPuzzle(x, 700));
if (wrongBishop.length >= 8) data['wrong-bishop'] = wrongBishop.slice(0, PER_LESSON).map((x) => toPuzzle(x, 1700));
console.log('stalemate', stalemate.length, 'wrong-bishop', wrongBishop.length);
writeFileSync(OUT, JSON.stringify(data));
console.log('geschrieben:', OUT);
