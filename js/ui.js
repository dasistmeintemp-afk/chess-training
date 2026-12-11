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
export function btn(iconName, label, onclick, cls = '') {
  return h('button', { class: 'btn ' + cls, onclick }, iconName ? icon(iconName, 18) : null, label ? h('span', {}, label) : null);
}

/** Kurzes Vibrieren (Android), falls erlaubt. */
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
  const style = store.settings().uiStyle || 'classic';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.style = style;
  const bar = style === 'classic' ? (dark ? '#262421' : '#ffffff') : (dark ? '#15171a' : '#f3f4f6');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bar);
}

/** Modaler Dialog. buttons: [{label, value, class}] -> Promise<value> */
export function modal(title, body, buttons = [{ label: 'OK', value: true, class: 'primary' }], opts = {}) {
  return new Promise((resolve) => {
    const close = (v) => { wrap.remove(); resolve(v); };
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
let ac = null;
function tone(freq, dur, type = 'sine', vol = 0.15, delay = 0) {
  if (!store.settings().sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = ac.currentTime + delay;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(ac.destination);
    o.start(t0); o.stop(t0 + dur);
  } catch { /* Audio nicht verfügbar */ }
}
export const sound = {
  move: () => tone(420, 0.07, 'triangle', 0.2),
  capture: () => { tone(260, 0.09, 'square', 0.08); tone(180, 0.1, 'triangle', 0.15, 0.03); },
  check: () => { tone(660, 0.1, 'triangle', 0.15); tone(880, 0.12, 'triangle', 0.12, 0.08); },
  good: () => { haptic([12, 40, 12]); tone(523, 0.1); tone(659, 0.1, 'sine', 0.15, 0.09); tone(784, 0.18, 'sine', 0.15, 0.18); },
  bad: () => { haptic([40, 60, 40]); tone(300, 0.15, 'sawtooth', 0.06); tone(220, 0.25, 'sawtooth', 0.06, 0.12); },
  end: () => { tone(392, 0.2); tone(523, 0.3, 'sine', 0.15, 0.18); },
  lowTime: () => { haptic([30, 50, 30]); tone(880, 0.08, 'square', 0.07); tone(880, 0.08, 'square', 0.07, 0.15); },
  notify: () => { haptic(20); tone(587, 0.12, 'triangle', 0.15); tone(784, 0.18, 'triangle', 0.15, 0.12); },
};
export function playMoveSound(move) {
  if (!move) return;
  haptic(move.captured ? 14 : 8);
  if (move.san.includes('+') || move.san.includes('#')) sound.check();
  else if (move.captured) sound.capture();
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
