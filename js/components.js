// Wiederverwendbare UI-Bausteine: Kopfzeile, Bewertungsbalken, Zugliste, Graph, Spielerleiste.
import { h, CLS, clsBadge, icon, moveText } from './ui.js';
import { winPctWhite, formatScore } from './engine.js';

export function header(title, { back = '#/', right = null } = {}) {
  return h('header', { class: 'topbar' },
    back ? h('a', { class: 'icon-btn', href: back, 'aria-label': 'Zurück', onclick: (e) => { if (history.length > 1 && back === 'history') { e.preventDefault(); history.back(); } } }, icon('back', 24)) : h('span', { class: 'icon-btn' }),
    h('h1', {}, title),
    right || h('span', { class: 'icon-btn' }));
}

export class EvalBar {
  constructor() {
    this.el = h('div', { class: 'evalbar' }, this.fill = h('div', { class: 'evalbar-fill' }), this.label = h('div', { class: 'evalbar-label' }));
    this.set(null);
  }
  setOrientation(o) { this.el.classList.toggle('flipped', o === 'b'); }
  set(score) {
    const w = score ? winPctWhite(score) : 50;
    this.fill.style.height = `${w}%`;
    this.label.textContent = score ? formatScore(score).replace('+', '') : '';
    this.label.classList.toggle('top', w < 50);
  }
}

/** Zugliste. moves: [{san, cls?}], onSelect(ply) */
export class MoveList {
  /** @param {{ onSelect?: (ply: number) => void, startMoveNo?: number, startColor?: string, horizontal?: boolean }} [opts] */
  constructor({ onSelect, startMoveNo = 1, startColor = 'w', horizontal = false } = {}) {
    this.onSelect = onSelect;
    this.startMoveNo = startMoveNo;
    this.startColor = startColor;
    this.horizontal = horizontal; // einzeilige Leiste (z. B. über dem Brett)
    this.el = h('div', { class: 'movelist' + (horizontal ? ' strip' : '') });
  }
  render(moves, current = -1) {
    const frag = document.createDocumentFragment();
    let no = this.startMoveNo;
    let color = this.startColor;
    moves.forEach((m, i) => {
      if (color === 'w') frag.append(h('span', { class: 'mno' }, `${no}.`));
      else if (i === 0) frag.append(h('span', { class: 'mno' }, `${no}…`), h('span', { class: 'mv-gap' }));
      const showBadge = m.cls && !['best', 'excellent', 'good', 'book', 'forced'].includes(m.cls);
      frag.append(h('span', {
        class: 'mv' + (i === current ? ' current' : ''),
        onclick: this.onSelect ? () => this.onSelect?.(i) : null,
      }, h('span', { class: 'mv-san' }, moveText(m.san)), showBadge ? clsBadge(m.cls) : null));
      if (color === 'b') no++;
      color = color === 'w' ? 'b' : 'w';
    });
    if (!moves.length) frag.append(h('span', { class: 'muted small' }, 'Noch keine Züge'));
    this.el.replaceChildren(frag);
    if (this.horizontal) {
      const cur = this.el.querySelector('.current');
      this.el.scrollLeft = cur ? cur.offsetLeft - this.el.clientWidth / 2 : this.el.scrollWidth;
      return;
    }
    // nur die Liste scrollen, nicht die ganze Seite
    const cur = this.el.querySelector('.current');
    if (cur) {
      const top = cur.offsetTop - this.el.offsetTop;
      if (top < this.el.scrollTop || top > this.el.scrollTop + this.el.clientHeight - 30) this.el.scrollTop = top - 40;
    } else this.el.scrollTop = this.el.scrollHeight;
  }
}

/** Bewertungsgraph als SVG mit weicher Kurve. scores: Weiß-Sicht-Scores je Stellung (Index 0 = Start). */
export function evalGraph(scores, moves, current, onSelect) {
  const W = 600; const H = 110;
  const n = scores.length;
  const x = (i) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (s) => H - (winPctWhite(s) / 100) * (H - 6) - 3;
  const pts = scores.map((s, i) => [x(i), y(s)]);
  // Catmull-Rom -> Bézier für eine weiche Linie
  let line = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    line += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  const area = `${line} L ${W} ${H} L 0 ${H} Z`;
  const dots = moves.map((m, i) => {
    if (!['blunder', 'mistake', 'miss', 'brilliant', 'great'].includes(m.cls)) return '';
    return `<circle cx="${x(i + 1)}" cy="${y(scores[i + 1])}" r="5.5" fill="${CLS[m.cls].color}" stroke="#fff" stroke-width="2"/>`;
  }).join('');
  const cur = current >= 0 ? `<line x1="${x(current + 1)}" x2="${x(current + 1)}" y1="0" y2="${H}" stroke="#4f9cf7" stroke-width="2.5"/>` : '';
  const el = h('div', {
    class: 'evalgraph',
    html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect width="${W}" height="${H}" fill="#2f3237"/>`
      + `<path d="${area}" fill="#f2f2f2"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#8a919a" stroke-opacity=".5" stroke-dasharray="4 5"/>${cur}${dots}</svg>`,
  });
  el.addEventListener('click', (e) => {
    const r = el.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
    onSelect(Math.max(-1, Math.min(n - 2, i - 1)));
  });
  return el;
}

/** Spielerleiste mit Avatar, Name, geschlagenen Figuren und optional Uhr. */
export function playerBar(avatarEl, name, sub, clockEl) {
  const captured = h('div', { class: 'captured cg-wrap' });
  const el = h('div', { class: 'playerbar' },
    h('div', { class: 'pinfo' }, avatarEl, h('div', { class: 'pname' }, h('b', {}, name, sub ? h('span', { class: 'muted small' }, ' ' + sub) : null), captured)),
    clockEl || null);
  el.captured = captured;
  return el;
}

const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
/** Zeigt die von `color` geschlagenen Figuren und den Materialvorsprung. */
export function renderCaptured(el, chess, color) {
  const cnt = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const row of chess.board()) for (const p of row) if (p && p.type !== 'k') cnt[p.color][p.type]++;
  const opp = color === 'w' ? 'b' : 'w';
  const frag = document.createDocumentFragment();
  for (const t of ['p', 'n', 'b', 'r', 'q']) {
    const missing = Math.max(0, START[t] - cnt[opp][t]);
    for (let i = 0; i < missing; i++) frag.append(h('piece', { class: `${NAMES[t]} ${opp === 'w' ? 'white' : 'black'}` }));
  }
  const mat = (c) => Object.entries(cnt[c]).reduce((a, [t, n]) => a + VAL[t] * n, 0);
  const diff = mat(color) - mat(opp);
  if (diff > 0) frag.append(h('span', { class: 'diff' }, `+${diff}`));
  el.replaceChildren(frag);
}

export function progressBar() {
  const fill = h('div', { class: 'progress-fill' });
  const el = h('div', { class: 'progress' }, fill);
  return { el, set: (p) => { fill.style.width = `${Math.round(p * 100)}%`; } };
}

/** Kreisdiagramm für die Genauigkeit. */
export function accuracyRing(value, color = 'var(--accent)') {
  const r = 42; const c = 2 * Math.PI * r;
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  const el = h('div', {
    class: 'ring',
    html: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="9"/>`
      + `<circle cx="50" cy="50" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}"/></svg>`
      + `<div class="val">${value == null ? '–' : value.toFixed(1)}</div>`,
  });
  requestAnimationFrame(() => requestAnimationFrame(() => { el.querySelectorAll('circle')[1].style.strokeDashoffset = c * (1 - v / 100); }));
  return el;
}

export function accColor(v) {
  if (v == null) return 'var(--muted)';
  return v >= 90 ? '#7ac74f' : v >= 80 ? '#96bc4b' : v >= 70 ? '#f4c542' : v >= 55 ? '#e8902a' : '#ef5a4c';
}

/** Ergebnisbalken Weiß / Remis / Schwarz (Eröffnungsstatistik) */
export function wdlBar(m) {
  const n = m.w + m.d + m.b;
  const pct = (x) => `${Math.round(x * 100)}%`;
  const seg = (cls, v) => h('span', { class: cls, style: `width:${(v / n) * 100}%` }, v / n >= 0.14 ? pct(v / n) : '');
  return h('div', { class: 'wdl' }, seg('w', m.w), seg('d', m.d), seg('b', m.b));
}
