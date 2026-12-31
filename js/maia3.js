// Maia-3 (CSSLab, Universität Toronto; AGPL-3.0): ein Netz für alle Spielstärken – die Wertung geht als Zahl ein.
// Sagt vorher, welchen Zug ein Mensch dieser Stärke spielt (trainiert auf Lichess-Partien), auch weit unter 1100.
// Hier ohne Bibliothek in reinem JavaScript: Transformer mit 8 Schichten (Breite 256, 8 Köpfe, „GAB“-Aufmerksamkeits-
// verschiebung), Eingabe = die letzten 8 Stellungen je Feld, Ausgabe = Von-/Nach-Feld-Paare plus Umwandlungen.
// Gewichte: engine/maia3/maia3-5m.bin (Float16, siehe tools/maia3-export.py). Nachgebaut nach github.com/CSSLab/maia3.
import { Chess } from './vendor/chess.js';

const D = 256; const H = 8; const HD = D / H; const FF = 512; const L = 8; const EMB = 128; const HIST = 8;
const GEN = 64; const GI = 64; const HEAD = 256;

let base = new URL('../engine/maia3/', import.meta.url).href;
let loader = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(`Maia-3: ${path} fehlt`); return r.arrayBuffer(); };
/** Für Tests (Node): anderer Ort und eigenes Laden */
export function setMaia3Loader(fn, dir = '') { loader = fn; base = dir; netP = null; }

function f16(bits) {
  const s = bits & 0x8000 ? -1 : 1; const e = (bits >> 10) & 0x1f; const f = bits & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

function parse(buf) {
  const u16 = new Uint16Array(buf);
  const lut = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) lut[i] = f16(i);
  const all = new Float32Array(u16.length);
  for (let i = 0; i < u16.length; i++) all[i] = lut[u16[i]];
  let o = 0;
  const take = (n) => { const a = all.subarray(o, o + n); o += n; return a; };
  /** @type {any} */
  const net = { gab: take(4096 * GEN), eloLow: take(EMB), eloHigh: take(EMB), tokW: take(D * (12 * HIST + 2 * EMB)), tokB: take(D), layers: [] };
  for (let i = 0; i < L; i++) {
    net.layers.push({
      inW: take(3 * D * D), outW: take(D * D),
      sm2W: take(GI * D), sm2B: take(GI), ln1W: take(GI), ln1B: take(GI),
      sm3W: take(H * GEN * GI), sm3B: take(H * GEN), ln2W: take(H * GEN), ln2B: take(H * GEN),
      l1W: take(FF * D), l1B: take(FF), l2W: take(D * FF), l2B: take(D),
      n1: take(D), n2: take(D),
    });
  }
  Object.assign(net, { normW: take(D), normB: take(D), fromW: take(HEAD * D), toW: take(HEAD * D), promoW: take(4 * HEAD) });
  if (o !== all.length) throw new Error('Maia-3: Gewichtsdatei passt nicht zum Netz');
  return net;
}

let netP = null;
/** Netz laden (einmal, danach im Speicher) */
export function loadMaia3() {
  netP ||= loader(base + 'maia3-5m.bin').then(parse).catch((e) => { netP = null; throw e; });
  return netP;
}

// ---------- Bausteine ----------
/** y[n×out] = x[n×inn] · Wᵀ (+ b); W zeilenweise [out×inn]. Je 4 Zeilen × 2 Ausgänge zugleich (weniger Speicherzugriffe) */
function linear(x, n, inn, W, out, b) {
  const y = new Float32Array(n * out);
  let i = 0;
  for (; i + 3 < n; i += 4) {
    const x0 = i * inn; const x1 = x0 + inn; const x2 = x1 + inn; const x3 = x2 + inn;
    let o = 0;
    for (; o + 1 < out; o += 2) {
      const wa = o * inn; const wb = wa + inn;
      let a0 = 0; let a1 = 0; let a2 = 0; let a3 = 0; let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0;
      for (let k = 0; k < inn; k++) {
        const va = W[wa + k]; const vb = W[wb + k];
        const p0 = x[x0 + k]; const p1 = x[x1 + k]; const p2 = x[x2 + k]; const p3 = x[x3 + k];
        a0 += p0 * va; a1 += p1 * va; a2 += p2 * va; a3 += p3 * va;
        b0 += p0 * vb; b1 += p1 * vb; b2 += p2 * vb; b3 += p3 * vb;
      }
      const ba = b ? b[o] : 0; const bb = b ? b[o + 1] : 0;
      y[i * out + o] = a0 + ba; y[(i + 1) * out + o] = a1 + ba; y[(i + 2) * out + o] = a2 + ba; y[(i + 3) * out + o] = a3 + ba;
      y[i * out + o + 1] = b0 + bb; y[(i + 1) * out + o + 1] = b1 + bb; y[(i + 2) * out + o + 1] = b2 + bb; y[(i + 3) * out + o + 1] = b3 + bb;
    }
    for (; o < out; o++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < inn; k++) s += x[x0 + r * inn + k] * W[o * inn + k]; y[(i + r) * out + o] = s + (b ? b[o] : 0); }
  }
  for (; i < n; i++) {
    const xo = i * inn;
    for (let o = 0; o < out; o++) {
      const wo = o * inn; let s0 = 0; let s1 = 0;
      let k = 0;
      for (; k + 1 < inn; k += 2) { s0 += x[xo + k] * W[wo + k]; s1 += x[xo + k + 1] * W[wo + k + 1]; }
      if (k < inn) s0 += x[xo + k] * W[wo + k];
      y[i * out + o] = s0 + s1 + (b ? b[o] : 0);
    }
  }
  return y;
}
// exakte GELU über erf (Abramowitz/Stegun 7.1.26 – Fehler < 1,5e-7)
function erf(x) {
  const s = x < 0 ? -1 : 1; const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
}
const gelu = (v) => 0.5 * v * (1 + erf(v / Math.SQRT2));
function geluIn(a) { for (let i = 0; i < a.length; i++) a[i] = gelu(a[i]); return a; }
function layerNorm(a, n, d, w, b, eps = 1e-5) {
  for (let i = 0; i < n; i++) {
    const o = i * d; let m = 0; for (let k = 0; k < d; k++) m += a[o + k]; m /= d;
    let v = 0; for (let k = 0; k < d; k++) { const t = a[o + k] - m; v += t * t; } v /= d;
    const r = 1 / Math.sqrt(v + eps);
    for (let k = 0; k < d; k++) a[o + k] = (a[o + k] - m) * r * w[k] + (b ? b[k] : 0);
  }
  return a;
}
const RMS_EPS = 1.1920928955078125e-7; // torch.nn.RMSNorm ohne eps: Maschinengenauigkeit von float32
function rmsNorm(a, n, d, w) {
  for (let i = 0; i < n; i++) {
    const o = i * d; let s = 0; for (let k = 0; k < d; k++) s += a[o + k] * a[o + k];
    const r = 1 / Math.sqrt(s / d + RMS_EPS);
    for (let k = 0; k < d; k++) a[o + k] *= r * w[k];
  }
  return a;
}

function layer(x, P, gab) {
  // GAB: Verschiebung der Aufmerksamkeit je Feldpaar aus dem Mittel aller Felder
  const mean = new Float32Array(D);
  for (let i = 0; i < 64; i++) for (let k = 0; k < D; k++) mean[k] += x[i * D + k];
  for (let k = 0; k < D; k++) mean[k] /= 64;
  const g1 = layerNorm(geluIn(linear(mean, 1, D, P.sm2W, GI, P.sm2B)), 1, GI, P.ln1W, P.ln1B);
  const g2 = layerNorm(geluIn(linear(g1, 1, GI, P.sm3W, H * GEN, P.sm3B)), 1, H * GEN, P.ln2W, P.ln2B);
  const bias = linear(g2, H, GEN, gab, 4096); // [H × 4096] = je Kopf 64×64
  // Aufmerksamkeit
  const qkv = linear(x, 64, D, P.inW, 3 * D);
  const att = new Float32Array(64 * D);
  const sc = new Float32Array(64); const scale = 1 / Math.sqrt(HD);
  for (let h = 0; h < H; h++) {
    const qo = h * HD; const ko = D + h * HD; const vo = 2 * D + h * HD; const bo = h * 4096;
    for (let i = 0; i < 64; i++) {
      let mx = -Infinity;
      for (let j = 0; j < 64; j++) {
        let s = 0; const qi = i * 3 * D + qo; const kj = j * 3 * D + ko;
        for (let k = 0; k < HD; k++) s += qkv[qi + k] * qkv[kj + k];
        s = s * scale + bias[bo + i * 64 + j];
        sc[j] = s; if (s > mx) mx = s;
      }
      let sum = 0; for (let j = 0; j < 64; j++) { sc[j] = Math.exp(sc[j] - mx); sum += sc[j]; }
      const ao = i * D + h * HD;
      for (let j = 0; j < 64; j++) {
        const p = sc[j] / sum; const vj = j * 3 * D + vo;
        for (let k = 0; k < HD; k++) att[ao + k] += p * qkv[vj + k];
      }
    }
  }
  const a = linear(att, 64, D, P.outW, D);
  for (let i = 0; i < a.length; i++) a[i] += x[i];
  rmsNorm(a, 64, D, P.n1);
  const f = linear(geluIn(linear(a, 64, D, P.l1W, FF, P.l1B)), 64, FF, P.l2W, D, P.l2B);
  for (let i = 0; i < f.length; i++) f[i] += a[i];
  return rmsNorm(f, 64, D, P.n2);
}

// ---------- Eingabe ----------
const PIECES = 'pnbrqk';
/** Eine Stellung aus Sicht der Seite am Zug (Schwarz: Brett gespiegelt, Farben getauscht) → [64 × 12] */
function tokenize(fen) {
  const t = new Float32Array(64 * 12);
  const [board, turn] = fen.split(' ');
  const flip = turn === 'b';
  const rows = board.split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') { f += +ch; continue; }
      const white = ch === ch.toUpperCase();
      const mine = white !== flip;
      const rank = 7 - r;
      const sq = (flip ? 7 - rank : rank) * 8 + f;
      t[sq * 12 + (mine ? 0 : 6) + PIECES.indexOf(ch.toLowerCase())] = 1;
      f++;
    }
  }
  return t;
}

/** Gewichtung der Wertung wie im Original (linear zwischen zwei gelernten Vektoren, 0…5000) */
function eloEmb(net, elo) {
  const w = Math.max(0, Math.min(5000, elo)) / 5000;
  const e = new Float32Array(EMB);
  for (let k = 0; k < EMB; k++) e[k] = w * net.eloLow[k] + (1 - w) * net.eloHigh[k];
  return e;
}

/**
 * Wahrscheinlichkeiten der legalen Züge eines Menschen mit Wertung selfElo (gegen oppoElo).
 * @param {number} selfElo @param {number} oppoElo
 * @param {string} startFen @param {string[]} ucis
 * @returns {Promise<{ uci: string, san: string, p: number }[]>} absteigend sortiert
 */
export async function maia3Policy(selfElo, oppoElo, startFen, ucis) {
  const net = await loadMaia3();
  const ch = new Chess(startFen);
  const fens = [ch.fen()];
  for (const u of ucis) { ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); fens.push(ch.fen()); }
  const legal = ch.moves({ verbose: true });
  if (!legal.length) return [];
  // letzte 8 Stellungen (älteste zuerst), fehlende mit der ersten auffüllen
  const hist = fens.slice(-HIST);
  while (hist.length < HIST) hist.unshift(hist[0]);
  const toks = hist.map(tokenize);
  const IN = 12 * HIST + 2 * EMB;
  const inp = new Float32Array(64 * IN);
  const se = eloEmb(net, selfElo); const oe = eloEmb(net, oppoElo);
  for (let sq = 0; sq < 64; sq++) {
    const o = sq * IN;
    for (let h = 0; h < HIST; h++) for (let k = 0; k < 12; k++) inp[o + h * 12 + k] = toks[h][sq * 12 + k];
    inp.set(se, o + 12 * HIST); inp.set(oe, o + 12 * HIST + EMB);
  }
  let x = linear(inp, 64, IN, net.tokW, D, net.tokB);
  for (const P of net.layers) x = layer(x, P, net.gab);
  layerNorm(x, 64, D, net.normW, net.normB);
  const fr = linear(x, 64, D, net.fromW, HEAD); const to = linear(x, 64, D, net.toW, HEAD);
  const sc = Math.sqrt(HEAD);
  const pair = (a, b) => { let s = 0; for (let k = 0; k < HEAD; k++) s += fr[a * HEAD + k] * to[b * HEAD + k]; return s / sc; };
  const flip = ch.turn() === 'b';
  const sqOf = (s) => (flip ? 8 - +s[1] : +s[1] - 1) * 8 + (s.charCodeAt(0) - 97);
  const PROMO = 'qrbn';
  const out = legal.map((m) => {
    const a = sqOf(m.from); const b = sqOf(m.to);
    let l = pair(a, b);
    if (m.promotion) { // Umwandlung: Feldpaar plus Figuren-Verschiebung am Zielfeld
      let s = 0; const pi = PROMO.indexOf(m.promotion);
      for (let k = 0; k < HEAD; k++) s += to[b * HEAD + k] * net.promoW[pi * HEAD + k];
      l += s * sc;
    }
    return { uci: m.from + m.to + (m.promotion || ''), san: m.san, l, p: 0 };
  });
  const mx = Math.max(...out.map((o) => o.l));
  let sum = 0;
  for (const o of out) { o.p = Math.exp(o.l - mx); sum += o.p; }
  return out.map(({ uci, san, p }) => ({ uci, san, p: p / sum })).sort((a, b) => b.p - a.p);
}
