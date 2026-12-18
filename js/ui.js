// Kleine UI-Helfer, Notation, Klassifizierungs-Metadaten, Sounds.
import { store } from './storage.js';
import { icon } from './icons.js';

export { icon };

// replaceChildren/append wie h(): null, undefined und false werden ausgelassen (statt als Text „null“)
const present = (n) => n !== null && n !== undefined && n !== false;
if (typeof Element !== 'undefined') { // nicht in Node.js-Tests
  for (const proto of [Element.prototype, DocumentFragment.prototype]) {
    for (const name of ['replaceChildren', 'append', 'prepend']) {
      const orig = proto[name];
      proto[name] = function (...nodes) { return orig.apply(this, nodes.filter(present)); };
    }
  }
}

export function h(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function toast(msg, ms = 2200) {
  const t = h('div', { class: 'toast' }, msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

/** Button mit Icon. */
/** Schimmernder Platzhalter, solange etwas lädt (Zeilen wie eine Liste). */
export function loading(rows = 3, label = 'Lädt …') {
  return h('div', { class: 'loading', role: 'status', 'aria-label': label },
    Array.from({ length: rows }, (_, i) => h('div', { class: 'sk-row' }, h('div', { class: 'sk-dot skeleton' }), h('div', { class: 'sk-lines' }, h('div', { class: 'skeleton', style: { width: `${70 - i * 12}%` } }), h('div', { class: 'skeleton sk-sub', style: { width: `${45 - i * 6}%` } })))));
}

/** Tastenkürzel an ein Element hängen (siehe js/shortcuts.js). */
export function keyed(el, key) { el.dataset.key = key; return el; }

export function btn(iconName, label, onclick, cls = '') {
  return h('button', { class: 'btn ' + cls, onclick }, iconName ? icon(iconName, 18) : null, label ? h('span', {}, label) : null);
}

/** Kurzes Vibrieren (Android), falls erlaubt. */
/** @param {number|number[]} [pattern] Vibration in ms (oder Muster) */
export function haptic(pattern = 8) {
  try { if (store.settings().haptics !== false && navigator.vibrate && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(pattern); } catch { /* egal */ }
}

/** Avatar eines Gegners (Farbverlauf + Emoji). */
const AV_GRAD = ['g-green', 'g-blue', 'g-purple', 'g-orange', 'g-teal', 'g-red', 'g-gold', 'g-grey'];
export function avatar(bot, small = false) {
  if (!bot) return h('div', { class: 'avatar g-grey' + (small ? ' sm' : '') }, '?');
  const n = parseInt(String(bot.id).replace(/\D/g, ''), 10);
  const i = bot.online ? 3 : Number.isFinite(n) ? Math.max(0, n - 1) % AV_GRAD.length : AV_GRAD.length - 1;
  return h('div', { class: `avatar ${AV_GRAD[i]}` + (small ? ' sm' : '') }, bot.emoji);
}
export function userAvatar(small = false) {
  return h('div', { class: 'avatar g-blue' + (small ? ' sm' : '') }, icon('user', small ? 18 : 22));
}

/** Farbschema anwenden (dunkel / hell / System). */
export function applyTheme() {
  const pref = store.settings().appearance || 'dark';
  const dark = pref === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : pref === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.body.className = document.body.className.replace(/\bpieces-\S+/g, '').trim();
  const ps = store.settings().pieceSet;
  if (ps && ps !== 'cburnett') document.body.classList.add(`pieces-${ps}`);
  const bar = dark ? '#08090a' : '#f4f3ef';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bar);
}

/**
 * Modaler Dialog; liefert den Wert des gedrückten Knopfs (null bei Schließen/Seitenwechsel).
 * @param {string} title
 * @param {string|Node} body HTML-Text (nur feste Texte!) oder ein Element
 * @param {{ label: string, value: any, class?: string }[]} [buttons]
 * @param {{ icon?: string, iconClass?: string, dismissable?: boolean }} [opts]
 * @returns {Promise<any>}
 */
export function modal(title, body, buttons = [{ label: 'OK', value: true, class: 'primary' }], opts = {}) {
  return new Promise((resolve) => {
    // Seitenwechsel (z. B. Zurück-Taste) schließt den Dialog, statt die neue Seite zu verdecken
    const onNav = () => close(null);
    const close = (v) => { removeEventListener('hashchange', onNav); wrap.remove(); resolve(v); };
    addEventListener('hashchange', onNav);
    const wrap = h('div', { class: 'modal-wrap', onclick: (e) => { if (e.target === wrap && opts.dismissable !== false) close(null); } },
      h('div', { class: 'modal' },
        opts.icon ? h('div', { class: 'result-ico ' + (opts.iconClass || 'g-green') }, icon(opts.icon, 32)) : null,
        title ? h('h2', { class: opts.icon ? 'center' : '' }, title) : null,
        typeof body === 'string' ? h('div', { class: 'modal-body', html: body }) : h('div', { class: 'modal-body' }, body),
        h('div', { class: 'modal-buttons' }, buttons.map((b) => h('button', { class: 'btn ' + (b.class || ''), onclick: () => close(b.value) }, b.label))),
      ));
    document.body.append(wrap);
  });
}

// ---------- Notation ----------
const DE = { N: 'S', B: 'L', R: 'T', Q: 'D', K: 'K' };
/** Englische SAN in deutsche Notation (S, L, T, D, K). */
export function sanDe(san) {
  if (!san) return '';
  return san.replace(/^[NBRQK]/, (c) => DE[c]).replace(/=([NBRQ])/, (_, c) => '=' + DE[c]);
}
/** Zug für Zuglisten: deutsche Buchstaben oder – in den Einstellungen wählbar – Figurensymbole (♘f3). */
const FIG = { N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔' };
export function moveText(san) {
  if (!san) return '';
  if (!store.settings().figurines) return sanDe(san);
  return san.replace(/^[NBRQK]/, (c) => FIG[c]).replace(/=([NBRQ])/, (_, c) => '=' + FIG[c]);
}
export const PIECE_NAME = { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' };
export const PIECE_ACC = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
export const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const COLOR_NAME = { w: 'Weiß', b: 'Schwarz' };

// ---------- Klassifizierung ----------
export const CLS = {
  brilliant: { label: 'Brillant', sym: '!!', color: '#1baca6' },
  great: { label: 'Großartig', sym: '!', color: '#5c8bb0' },
  best: { label: 'Bester Zug', sym: '★', color: '#81b64c' },
  excellent: { label: 'Exzellent', sym: '👍', color: '#96bc4b' },
  good: { label: 'Gut', sym: '✓', color: '#97af8b' },
  book: { label: 'Buchzug', sym: '📖', color: '#a88865' },
  inaccuracy: { label: 'Ungenauigkeit', sym: '?!', color: '#f7c631' },
  mistake: { label: 'Fehler', sym: '?', color: '#e58f2a' },
  miss: { label: 'Verpasst', sym: '✗', color: '#ee6b55' },
  blunder: { label: 'Patzer', sym: '??', color: '#ca3431' },
  forced: { label: 'Erzwungen', sym: '→', color: '#97af8b' },
};
export const CLS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export function clsBadge(cls) {
  const c = CLS[cls];
  if (!c) return h('span');
  return h('span', { class: 'cls-badge', style: { background: c.color }, title: c.label }, c.sym);
}

/** SVG-Symbol für die Klassifizierung oben rechts auf einem Feld (für chessground customSvg). */
export function clsSvg(cls) {
  const c = CLS[cls];
  if (!c) return null;
  const sym = { '★': '★', '👍': '✓', '📖': 'B', '✓': '✓', '→': '→' }[c.sym] || c.sym;
  return `<g transform="translate(72 4)"><circle cx="12" cy="12" r="12" fill="${c.color}" stroke="#fff" stroke-width="2"/>`
    + `<text x="12" y="17" text-anchor="middle" font-size="${sym.length > 1 ? 11 : 15}" font-weight="700" font-family="sans-serif" fill="#fff">${esc(sym)}</text></g>`;
}

// ---------- Sounds (synthetisch, offline) ----------
// Holzfiguren: kurzer Rauschimpuls durch einen Bandpass (Holzresonanz) plus tiefer „Körper“-Ton.
// Erfolg: Glockenklang aus Grundton und Obertönen mit weichem Ausklingen – keine Piepstöne.
let ac = null; let noiseBuf = null;
function liveCtx() {
  if (!store.settings().sound) return null;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    return ac;
  } catch { return null; }
}
function noiseOf(c) {
  if (!noiseBuf || noiseBuf.sampleRate !== c.sampleRate) {
    const len = Math.floor(c.sampleRate * 0.4);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = 0.6 * last + 0.4 * w; d[i] = last; } // leicht gedämpftes Rauschen
  }
  return noiseBuf;
}
function env(c, g, t, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
/** Holz auf Holz */
function knock(c, out, t, { freq = 950, q = 1.4, vol = 0.55, decay = 0.07, body = 140, bodyVol = 0.32 } = {}) {
  const src = c.createBufferSource(); src.buffer = noiseOf(c);
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = c.createGain(); env(c, g, t, vol, 0.0015, decay);
  src.connect(bp).connect(g).connect(out); src.start(t); src.stop(t + decay + 0.03);
  const o = c.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(body * 1.7, t); o.frequency.exponentialRampToValueAtTime(body, t + 0.025);
  const og = c.createGain(); env(c, og, t, bodyVol, 0.002, decay * 1.2);
  o.connect(og).connect(out); o.start(t); o.stop(t + decay * 1.2 + 0.03);
}
/** Glocke: Teiltöne mit leicht unharmonischen Verhältnissen, höhere klingen schneller aus */
function bell(c, out, t, f, { vol = 0.14, dur = 1.1 } = {}) {
  [[1, 1], [2, 0.42], [3.01, 0.2], [4.2, 0.1], [5.4, 0.05]].forEach(([r, a], i) => {
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * r;
    const g = c.createGain(); env(c, g, t, vol * a, 0.004, dur / (1 + i * 0.7));
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  });
}
/** weicher, tiefer Ton (für „nicht richtig“) */
function soft(c, out, t, f, { vol = 0.1, dur = 0.22 } = {}) {
  const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
  const g = c.createGain(); env(c, g, t, vol, 0.01, dur);
  o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
}
/** Klang-Bausteine: (Kontext, Ziel, Startzeit) – auch zum Vorhören/Rendern nutzbar */
export const SOUNDS = {
  move: (c, o, t) => knock(c, o, t),
  capture: (c, o, t) => { knock(c, o, t, { freq: 1500, vol: 0.62, decay: 0.05, body: 200, bodyVol: 0.3 }); knock(c, o, t + 0.035, { freq: 800, vol: 0.5, decay: 0.09, body: 120, bodyVol: 0.38 }); },
  check: (c, o, t) => { knock(c, o, t); bell(c, o, t + 0.02, 1175, { vol: 0.06, dur: 0.45 }); },
  good: (c, o, t) => { bell(c, o, t, 1047, { vol: 0.13, dur: 1.2 }); bell(c, o, t + 0.11, 1568, { vol: 0.1, dur: 1.4 }); },
  bad: (c, o, t) => { soft(c, o, t, 392); soft(c, o, t + 0.13, 311, { dur: 0.3 }); },
  end: (c, o, t) => { bell(c, o, t, 523, { vol: 0.12, dur: 1.6 }); bell(c, o, t + 0.12, 659, { vol: 0.1, dur: 1.6 }); bell(c, o, t + 0.24, 784, { vol: 0.1, dur: 1.8 }); },
  lowTime: (c, o, t) => { knock(c, o, t, { freq: 2600, vol: 0.4, decay: 0.03, body: 900, bodyVol: 0.08 }); knock(c, o, t + 0.16, { freq: 2600, vol: 0.4, decay: 0.03, body: 900, bodyVol: 0.08 }); },
  notify: (c, o, t) => { bell(c, o, t, 988, { vol: 0.1, dur: 0.8 }); bell(c, o, t + 0.13, 1319, { vol: 0.09, dur: 1 }); },
};
// ---------- Klang-Sets ----------
// „mix“ (Standard): Figuren von PyChess, Erfolg/Partieende von Lichess „piano“; „lichess“: Lichess „sfx“;
// „synth“: im Gerät erzeugt. Fehlt in einem Set ein Klang, wird der passende erzeugte Klang gespielt.
const SOUND_SETS = {
  mix: { move: 'mix/move', capture: 'mix/capture', check: 'mix/check', castle: 'mix/castle', bad: 'mix/invalid', good: 'mix/success', win: 'mix/win', loss: 'mix/loss', draw: 'mix/success', end: 'mix/success', lowTime: 'mix/lowtime', notify: 'mix/success' },
  lichess: { move: 'lichess-sfx/move', capture: 'lichess-sfx/capture', check: 'lichess-sfx/move', castle: 'lichess-sfx/move', good: 'lichess-sfx/notify', win: 'lichess-sfx/win', loss: 'lichess-sfx/loss', draw: 'lichess-sfx/notify', end: 'lichess-sfx/notify', lowTime: 'lichess-sfx/lowtime', notify: 'lichess-sfx/notify' },
  synth: {},
};
const SYNTH_FALLBACK = { castle: 'move', win: 'end', loss: 'end', draw: 'end' };
const buffers = new Map(); // Datei -> AudioBuffer | Promise
function loadBuffer(c, file) {
  if (buffers.has(file)) return buffers.get(file);
  const p = fetch(`sounds/${file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
    .then((ab) => c.decodeAudioData(ab)).then((b) => { buffers.set(file, b); return b; })
    .catch(() => { buffers.set(file, null); return null; });
  buffers.set(file, p);
  return p;
}
const soundSet = () => SOUND_SETS[store.settings().soundSet] || SOUND_SETS.mix;
/** Klänge des gewählten Sets im Voraus laden (sonst wäre der erste Zug stumm) */
export function preloadSounds() {
  const c = liveCtx(); if (!c) return;
  for (const f of new Set(Object.values(soundSet()))) loadBuffer(c, f);
}
function play(name) {
  const c = liveCtx();
  if (!c) return;
  const file = soundSet()[name];
  const synth = () => { try { (SOUNDS[name] || SOUNDS[SYNTH_FALLBACK[name]] || SOUNDS.move)(c, c.destination, c.currentTime + 0.01); } catch { /* Audio nicht verfügbar */ } };
  if (!file) return synth();
  const b = buffers.get(file);
  const start = (buf) => {
    if (!buf) return synth();
    try { const src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination); src.start(); } catch { synth(); }
  };
  if (b instanceof AudioBuffer) start(b);
  else if (b === null) synth();
  else loadBuffer(c, file).then(start); // erstes Mal: kurz laden
}
export const sound = {
  move: () => play('move'),
  capture: () => play('capture'),
  check: () => play('check'),
  castle: () => play('castle'),
  good: () => { dispatchEvent(new Event('cc-good')); haptic([12, 40, 12]); play('good'); },
  bad: () => { dispatchEvent(new Event('cc-bad')); haptic([40, 60, 40]); play('bad'); },
  /** Partieende; kind: 'win' | 'loss' | 'draw' (ohne Angabe: neutraler Klang) */
  end: (kind) => { dispatchEvent(new CustomEvent('cc-end', { detail: kind })); play(kind || 'end'); },
  lowTime: () => { haptic([30, 50, 30]); play('lowTime'); },
  notify: () => { haptic(20); play('notify'); },
};
export function playMoveSound(move) {
  if (!move) return;
  haptic(move.captured ? 14 : 8);
  if (move.san.includes('+') || move.san.includes('#')) sound.check();
  else if (move.captured) sound.capture();
  else if (move.san.startsWith('O-O')) sound.castle();
  else sound.move();
}

export function fmtTime(ms) {
  if (ms == null) return '';
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function fmtDate(ts) {
  return new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
    + ' ' + new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
}
