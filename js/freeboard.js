// Freies Brett für den Kurs „Schach von null“: einzelne Figuren ohne Könige (Sterne sammeln, Figuren schlagen)
// und das Bauernspiel. Stellungen sind Objekte { e4: 'R', d5: 'p' } (Großbuchstaben Weiß, Kleinbuchstaben Schwarz).
// Schwarze Figuren ziehen bei den Sterne-Aufgaben nicht, sie sind Ziele oder Hindernisse.

const FILES = 'abcdefgh';
/** Feldname zu Linie/Reihe (0–7), außerhalb des Bretts leer */
const sq = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? FILES[f] + (r + 1) : '');
const fr = (s) => [FILES.indexOf(s[0]), Number(s[1]) - 1];
const isWhite = (p) => p === p.toUpperCase();

const DIRS = {
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  n: [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]],
};
DIRS.q = [...DIRS.r, ...DIRS.b];
DIRS.k = DIRS.q;

/** Felder, die die Figur auf s angreift (für Schwarz: wohin sie schlagen könnte). */
export function attacksFrom(pieces, s) {
  const p = pieces[s]; if (!p) return [];
  const t = p.toLowerCase(); const [f, r] = fr(s); const out = [];
  if (t === 'p') {
    const d = isWhite(p) ? 1 : -1;
    for (const df of [-1, 1]) { const x = sq(f + df, r + d); if (x) out.push(x); }
    return out;
  }
  const slide = t === 'r' || t === 'b' || t === 'q';
  for (const [df, dr] of DIRS[t]) {
    let x = f + df; let y = r + dr;
    while (sq(x, y)) {
      out.push(sq(x, y));
      if (!slide || pieces[sq(x, y)]) break;
      x += df; y += dr;
    }
  }
  return out;
}

/** Alle von Schwarz angegriffenen Felder. */
export function attackedByBlack(pieces) {
  const set = new Set();
  for (const s of Object.keys(pieces)) if (!isWhite(pieces[s])) for (const a of attacksFrom(pieces, s)) set.add(a);
  return set;
}

/** Zielfelder einer weißen Figur (Sterne-Aufgaben): eigene Figuren blockieren, schwarze dürfen geschlagen werden. */
export function destsFrom(pieces, s, { safe = false } = {}) {
  const p = pieces[s]; if (!p || !isWhite(p)) return [];
  const t = p.toLowerCase(); const [f, r] = fr(s);
  let out = [];
  if (t === 'p') {
    const one = sq(f, r + 1);
    if (one && !pieces[one]) {
      out.push(one);
      const two = sq(f, r + 2);
      if (r === 1 && two && !pieces[two]) out.push(two);
    }
    for (const df of [-1, 1]) { const x = sq(f + df, r + 1); if (x && pieces[x] && !isWhite(pieces[x])) out.push(x); }
  } else {
    out = attacksFrom(pieces, s).filter((x) => !pieces[x] || !isWhite(pieces[x]));
  }
  if (safe) {
    // kein angegriffenes Feld betreten (auch nicht, indem man eine gedeckte Figur schlägt)
    out = out.filter((x) => { const next = { ...pieces }; delete next[s]; next[x] = p; return !attackedByBlack(next).has(x); });
  }
  return out;
}

/** Map Feld -> Zielfelder für chessground. only: erlaubte Figurenarten (z. B. 'R'). */
/** @param {Record<string, string>} pieces @param {{ only?: string, safe?: boolean }} [opts] */
export function freeDests(pieces, { only, safe } = {}) {
  const m = new Map();
  for (const s of Object.keys(pieces)) {
    const p = pieces[s];
    if (!isWhite(p) || (only && !only.includes(p))) continue;
    const d = destsFrom(pieces, s, { safe });
    if (d.length) m.set(s, d);
  }
  return m;
}

/** Zug ausführen; ein weißer Bauer auf der 8. Reihe wird automatisch zur Dame. */
export function applyFree(pieces, from, to) {
  const next = { ...pieces };
  let p = next[from]; delete next[from];
  const captured = next[to] || null;
  let promoted = false;
  if (p === 'P' && to[1] === '8') { p = 'Q'; promoted = true; }
  next[to] = p;
  return { pieces: next, captured, promoted };
}

/** FEN-Brettteil für chessground. */
export function boardFen(pieces) {
  const rows = [];
  for (let r = 7; r >= 0; r--) {
    let row = ''; let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pieces[sq(f, r)];
      if (p) { if (empty) { row += empty; empty = 0; } row += p; } else empty++;
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}

/** Ist die Sterne-Aufgabe erledigt? (alle Sterne eingesammelt und – bei capture – alle schwarzen Figuren geschlagen) */
export function starsDone(pieces, stars, capture) {
  return !stars.length && (!capture || !Object.values(pieces).some((p) => !isWhite(p)));
}

/** Kürzeste Zahl an Zügen für eine Sterne-Aufgabe (Breitensuche), null wenn unlösbar/zu groß. */
export function minMoves(step, limit = 60000) {
  const start = { pieces: step.pieces, stars: [...(step.targets || [])].sort() };
  const key = (st) => JSON.stringify([Object.entries(st.pieces).sort(), st.stars]);
  const seen = new Set([key(start)]);
  let frontier = [start]; let depth = 0;
  if (starsDone(start.pieces, start.stars, step.capture)) return 0;
  while (frontier.length && seen.size < limit) {
    depth++;
    const next = [];
    for (const st of frontier) {
      for (const [from, ds] of freeDests(st.pieces, step)) {
        for (const to of ds) {
          const { pieces } = applyFree(st.pieces, from, to);
          const n = { pieces, stars: st.stars.filter((x) => x !== to) };
          if (starsDone(n.pieces, n.stars, step.capture)) return depth;
          const k = key(n);
          if (!seen.has(k)) { seen.add(k); next.push(n); }
        }
      }
    }
    frontier = next;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Bauernspiel: nur Bauern. Wer zuerst die gegnerische Grundreihe erreicht, gewinnt.
// Wer nicht mehr ziehen kann, verliert. (Ohne „en passant“, das kommt später im Kurs.)

export function pawnStart() {
  const p = {};
  for (let f = 0; f < 8; f++) { p[sq(f, 1)] = 'P'; p[sq(f, 6)] = 'p'; }
  return p;
}

export function pawnMoves(pieces, color) {
  const out = [];
  const d = color === 'w' ? 1 : -1; const home = color === 'w' ? 1 : 6;
  for (const s of Object.keys(pieces)) {
    const p = pieces[s];
    if (isWhite(p) !== (color === 'w')) continue;
    const [f, r] = fr(s);
    const one = sq(f, r + d);
    if (one && !pieces[one]) {
      out.push([s, one]);
      const two = sq(f, r + 2 * d);
      if (r === home && two && !pieces[two]) out.push([s, two]);
    }
    for (const df of [-1, 1]) {
      const x = sq(f + df, r + d);
      if (x && pieces[x] && isWhite(pieces[x]) !== (color === 'w')) out.push([s, x]);
    }
  }
  return out;
}

/** @param {Record<string, string>} pieces  @param {string[]} move [von, nach] */
export function pawnApply(pieces, [from, to]) {
  const next = { ...pieces }; next[to] = next[from]; delete next[from]; return next;
}

/** Ergebnis nach einem Zug von `mover`: 'w' / 'b' (Sieger) oder null. */
export function pawnWinner(pieces, mover) {
  const last = mover === 'w' ? '8' : '1';
  if (Object.keys(pieces).some((s) => s[1] === last && isWhite(pieces[s]) === (mover === 'w'))) return mover;
  const other = mover === 'w' ? 'b' : 'w';
  if (!pawnMoves(pieces, other).length) return mover;
  return null;
}

function pawnEval(pieces, color) {
  // Sicht von `color`: Material, Fortschritt, freie Bauern
  let score = 0;
  for (const s of Object.keys(pieces)) {
    const white = isWhite(pieces[s]);
    const [f, r] = fr(s);
    const adv = white ? r - 1 : 6 - r; // 0..6
    let v = 100 + adv * adv * 4;
    // Freibauer: kein gegnerischer Bauer davor auf derselben oder einer Nachbarlinie
    const free = !Object.keys(pieces).some((t) => {
      if (isWhite(pieces[t]) === white) return false;
      const [g, q] = fr(t);
      return Math.abs(g - f) <= 1 && (white ? q > r : q < r);
    });
    if (free) v += 30 + adv * 25;
    score += white === (color === 'w') ? v : -v;
  }
  return score;
}

function negamax(pieces, color, depth) {
  const moves = pawnMoves(pieces, color);
  if (!moves.length) return -100000;
  if (depth === 0) return pawnEval(pieces, color);
  let best = -Infinity;
  for (const m of moves) {
    const next = pawnApply(pieces, m);
    const w = pawnWinner(next, color);
    const v = w ? 100000 + depth : -negamax(next, color === 'w' ? 'b' : 'w', depth - 1);
    if (v > best) best = v;
  }
  return best;
}

/** Zug des Computers. level 1 = leicht (2 Halbzüge tief, etwas Zufall), 2 = stärker. */
export function pawnAi(pieces, color = 'b', { level = 1, rnd = Math.random } = {}) {
  const moves = pawnMoves(pieces, color);
  if (!moves.length) return null;
  const depth = level >= 2 ? 3 : 1;
  const noise = level >= 2 ? 10 : 45;
  let best = null; let bestV = -Infinity;
  for (const m of moves) {
    const next = pawnApply(pieces, m);
    const v = (pawnWinner(next, color) ? 1e6 : -negamax(next, color === 'w' ? 'b' : 'w', depth)) + rnd() * noise;
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Jagdspiele: eine weiße Figur gegen schwarze Bauern. Weiß gewinnt, wenn alle Bauern geschlagen sind;
// Schwarz gewinnt, wenn ein Bauer die 1. Reihe erreicht oder die weiße Figur schlägt.

export const CHASES = {
  queen: { piece: 'Q', start: { d1: 'Q', b7: 'p', c7: 'p', d7: 'p', e7: 'p', f7: 'p', g7: 'p' } },
  rook: { piece: 'R', start: { a1: 'R', c7: 'p', f7: 'p' } },
};

/**
 * Zug der Bauern (bewusst nicht perfekt, damit Anfänger gewinnen können):
 * die Figur schlagen > umwandeln > meist ein zufälliger Bauer vor, manchmal ein bedrohter in Sicherheit.
 */
export function chaseBlackMove(pieces, rnd = Math.random) {
  const moves = pawnMoves(pieces, 'b');
  if (!moves.length) return null;
  const white = new Set();
  for (const sq of Object.keys(pieces)) if (isWhite(pieces[sq])) for (const a of attacksFrom(pieces, sq)) white.add(a);
  /** @param {string[]} m */
  const score = ([from, to]) => {
    if (pieces[to] && isWhite(pieces[to])) return 1000;
    if (to[1] === '1') return 900;
    return (white.has(to) ? 0 : 30) + (white.has(from) ? 15 : 0) + rnd() * 60;
  };
  return moves.reduce((best, m) => (score(m) > score(best) ? m : best), moves[0]);
}

/** 'w' (alle Bauern weg), 'b' (Bauer auf Reihe 1 oder weiße Figur geschlagen) oder null */
export function chaseWinner(pieces) {
  const list = Object.entries(pieces);
  if (!list.some(([, p]) => p === 'p')) return 'w';
  if (!list.some(([, p]) => isWhite(p))) return 'b';
  if (list.some(([sq, p]) => p === 'p' && sq[1] === '1')) return 'b';
  return null;
}
