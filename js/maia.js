// Maia (CSSLab, Universität Toronto; GPL-3.0): neuronale Netze, die vorhersagen, welchen Zug ein Mensch einer
// bestimmten Spielstärke spielen würde – trainiert auf Millionen Lichess-Partien. Hier ohne Bibliothek in reinem
// JavaScript ausgewertet (6 Residualblöcke mit 64 Filtern, Squeeze-Excitation; nur der Zugkopf), offline im Gerät.
// Gewichte: engine/maia/maia-<stufe>.bin (Float16, siehe tools/maia-export.py), Zugtabelle: engine/maia/policy.json.
import { Chess } from './vendor/chess.js';

export const MAIA_LEVELS = [1100, 1300, 1500, 1700, 1900];
const C = 64; const BLOCKS = 6; const SE = 8;
const START_BOARD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

/** Nächstgelegene Maia-Stufe für eine Spielstärke */
export const maiaLevel = (elo) => MAIA_LEVELS.reduce((a, b) => (Math.abs(b - elo) < Math.abs(a - elo) ? b : a));

// ---------- Laden ----------
let base = new URL('../engine/maia/', import.meta.url).href;
/** Für Tests (Node): anderer Ort und eigenes Laden */
let loader = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(`Maia: ${path} fehlt`); return r.arrayBuffer(); };
export function setMaiaLoader(fn, dir = '') { loader = fn; base = dir; }

let policyP = null;
const netP = new Map();
function loadPolicy() {
  policyP ||= loader(base + 'policy.json').then((buf) => {
    const { moves, map } = JSON.parse(new TextDecoder().decode(buf));
    const index = new Map(moves.map((m, i) => [m, i]));
    return { index, map: Int32Array.from(map) };
  }).catch((e) => { policyP = null; throw e; });
  return policyP;
}

function f16(bits) {
  const s = bits & 0x8000 ? -1 : 1; const e = (bits >> 10) & 0x1f; const f = bits & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

function parseNet(buf) {
  const u16 = new Uint16Array(buf);
  const all = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) all[i] = f16(u16[i]);
  let o = 0;
  const take = (n) => { const a = all.subarray(o, o + n); o += n; return a; };
  const conv = (cin, cout, k = 9) => ({ w: take(cout * cin * k), b: take(cout), cin, cout });
  /** @type {{ input: any, blocks: any[], p1?: any, p2?: any }} */
  const net = { input: conv(112, C), blocks: [] };
  for (let i = 0; i < BLOCKS; i++) {
    net.blocks.push({ c1: conv(C, C), c2: conv(C, C), m1: take(C * SE), a1: take(SE), m2: take(SE * 2 * C), a2: take(2 * C) });
  }
  net.p1 = conv(C, C); net.p2 = conv(C, 80);
  if (o !== all.length) throw new Error('Maia: Gewichtsdatei passt nicht zum Netz');
  return net;
}

/** Netz einer Stufe laden (einmal, danach im Speicher) */
export function loadMaia(level) {
  if (!netP.has(level)) netP.set(level, loader(`${base}maia-${level}.bin`).then(parseNet).catch((e) => { netP.delete(level); throw e; }));
  return netP.get(level);
}

// ---------- Rechnen ----------
/** 3×3-Faltung (Padding 1) auf 8×8, optional ReLU */
function conv3(x, L, relu) {
  const { w, b, cin, cout } = L;
  const out = new Float32Array(cout * 64);
  for (let co = 0; co < cout; co++) {
    const o = out.subarray(co * 64, co * 64 + 64);
    o.fill(b[co]);
    for (let ci = 0; ci < cin; ci++) {
      const xi = ci * 64; const wi = (co * cin + ci) * 9;
      for (let ky = 0; ky < 3; ky++) {
        for (let kx = 0; kx < 3; kx++) {
          const wv = w[wi + ky * 3 + kx];
          if (wv === 0) continue;
          const dy = ky - 1; const dx = kx - 1;
          const y0 = dy < 0 ? 1 : 0; const y1 = dy > 0 ? 7 : 8;
          const x0 = dx < 0 ? 1 : 0; const x1 = dx > 0 ? 7 : 8;
          for (let y = y0; y < y1; y++) {
            const src = xi + (y + dy) * 8 + dx; const dst = y * 8;
            for (let xx = x0; xx < x1; xx++) o[dst + xx] += wv * x[src + xx];
          }
        }
      }
    }
    if (relu) for (let i = 0; i < 64; i++) if (o[i] < 0) o[i] = 0;
  }
  return out;
}

function block(x, B) {
  const h = conv3(conv3(x, B.c1, true), B.c2, false);
  // Squeeze-Excitation: Mittel je Kanal → 8 → 128 (Faktor γ und Verschiebung β je Kanal)
  const mean = new Float32Array(C);
  for (let c = 0; c < C; c++) { let s = 0; for (let i = 0; i < 64; i++) s += h[c * 64 + i]; mean[c] = s / 64; }
  const z = new Float32Array(SE);
  for (let j = 0; j < SE; j++) { let s = B.a1[j]; for (let c = 0; c < C; c++) s += mean[c] * B.m1[c * SE + j]; z[j] = s > 0 ? s : 0; }
  const gb = new Float32Array(2 * C);
  for (let k = 0; k < 2 * C; k++) { let s = B.a2[k]; for (let j = 0; j < SE; j++) s += z[j] * B.m2[j * 2 * C + k]; gb[k] = s; }
  const out = new Float32Array(C * 64);
  for (let c = 0; c < C; c++) {
    const g = 1 / (1 + Math.exp(-gb[c])); const be = gb[C + c];
    for (let i = 0; i < 64; i++) { const v = g * h[c * 64 + i] + be + x[c * 64 + i]; out[c * 64 + i] = v > 0 ? v : 0; }
  }
  return out;
}

// ---------- Stellung kodieren (Lc0 „classical 112 planes“) ----------
const PIECES = 'pnbrqk';

/**
 * @param {string[]} fens alle Stellungen der Partie bis zur aktuellen (letzte = am Zug); genutzt werden die letzten 8.
 * Fehlt Vorgeschichte, bleibt sie leer, wenn die Partie in der Grundstellung begann – sonst wird die erste wiederholt (wie Lc0).
 */
export function encode(fens) {
  const planes = new Float32Array(112 * 64);
  const cur = fens[fens.length - 1].split(' ');
  const us = cur[1]; const flip = us === 'b';
  const key = (f) => f.split(' ').slice(0, 4).join(' ');
  for (let i = 0; i < 8; i++) {
    let idx = fens.length - 1 - i;
    if (idx < 0) { if (fens[0].startsWith(START_BOARD + ' ')) break; idx = 0; }
    const fen = fens[idx];
    const rows = fen.split(' ')[0].split('/');
    const base = i * 13 * 64;
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const white = ch === ch.toUpperCase();
        const t = PIECES.indexOf(ch.toLowerCase());
        const mine = (white ? 'w' : 'b') === us;
        const rank = 7 - r;
        const sq = (flip ? 7 - rank : rank) * 8 + f;
        planes[base + ((mine ? 0 : 6) + t) * 64 + sq] = 1;
        f++;
      }
    }
    // Wiederholung: gleiche Stellung schon früher in der Partie
    const k = key(fen);
    let rep = false;
    for (let j = 0; j < idx; j++) if (key(fens[j]) === k) { rep = true; break; }
    if (rep) planes.fill(1, base + 12 * 64, base + 13 * 64);
  }
  const cast = cur[2];
  const has = (c) => cast.includes(c);
  const A = 104 * 64;
  const set = (p) => planes.fill(1, A + p * 64, A + p * 64 + 64);
  if (us === 'w' ? has('Q') : has('q')) set(0);
  if (us === 'w' ? has('K') : has('k')) set(1);
  if (us === 'w' ? has('q') : has('Q')) set(2);
  if (us === 'w' ? has('k') : has('K')) set(3);
  if (flip) set(4);
  planes.fill(+cur[4] || 0, A + 5 * 64, A + 6 * 64);
  set(7);
  return planes;
}

/** Zug (chess.js, verbose) → Lc0-Zugname aus Sicht der Seite am Zug */
function lc0Move(m, flip) {
  let to = m.to;
  if (m.flags.includes('k')) to = 'h' + m.from[1];
  else if (m.flags.includes('q')) to = 'a' + m.from[1];
  const sq = (s) => s[0] + (flip ? 9 - +s[1] : +s[1]);
  return sq(m.from) + sq(to) + (m.promotion && m.promotion !== 'n' ? m.promotion : '');
}

/**
 * Wahrscheinlichkeiten der legalen Züge, wie ein Mensch der Stufe sie spielen würde.
 * @param {number} level 1100…1900
 * @param {string} startFen Anfangsstellung der Partie
 * @param {string[]} ucis bisherige Züge
 * @returns {Promise<{ uci: string, san: string, p: number }[]>} absteigend sortiert
 */
export async function maiaPolicy(level, startFen, ucis) {
  const [net, pol] = await Promise.all([loadMaia(level), loadPolicy()]);
  const ch = new Chess(startFen);
  const fens = [ch.fen()];
  for (const u of ucis) { ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); fens.push(ch.fen()); }
  const legal = ch.moves({ verbose: true });
  if (!legal.length) return [];
  const x0 = encode(fens);
  let x = conv3(x0, net.input, true);
  for (const B of net.blocks) x = block(x, B);
  const logits = conv3(conv3(x, net.p1, true), net.p2, false);
  const flip = ch.turn() === 'b';
  const out = legal.map((m) => {
    const i = pol.index.get(lc0Move(m, flip));
    return { uci: m.from + m.to + (m.promotion || ''), san: m.san, l: i === undefined ? -1e9 : logits[pol.map[i]], p: 0 };
  });
  const mx = Math.max(...out.map((o) => o.l));
  let sum = 0;
  for (const o of out) { o.p = Math.exp(o.l - mx); sum += o.p; }
  return out.map(({ uci, san, p }) => ({ uci, san, p: p / sum })).sort((a, b) => b.p - a.p);
}
