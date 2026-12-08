// Wiederverwendbare UI-Bausteine: Bewertungsbalken, Zugliste, Bewertungsgraph, Kopfzeile.
import { h, sanDe, CLS, clsBadge } from './ui.js';
import { winPctWhite, formatScore } from './engine.js';

export function header(title, { back = '#/', right = null } = {}) {
  return h('header', { class: 'topbar' },
    back ? h('a', { class: 'icon-btn', href: back, 'aria-label': 'Zurück' }, '‹') : h('span', { class: 'icon-btn' }),
    h('h1', {}, title),
    right || h('span', { class: 'icon-btn' }));
}

export class EvalBar {
  constructor() {
    this.el = h('div', { class: 'evalbar' }, this.fill = h('div', { class: 'evalbar-fill' }), this.label = h('div', { class: 'evalbar-label' }));
    this.orientation = 'w';
    this.set(null);
  }
  setOrientation(o) { this.orientation = o; this.el.classList.toggle('flipped', o === 'b'); }
  set(score) {
    const w = score ? winPctWhite(score) : 50;
    this.fill.style.height = `${w}%`;
    this.label.textContent = score ? formatScore(score).replace('+', '') : '';
    this.label.classList.toggle('top', w < 50);
  }
}

/** Zugliste. moves: [{san, cls?}], onSelect(ply) */
export class MoveList {
  constructor({ onSelect, startMoveNo = 1, startColor = 'w' } = {}) {
    this.onSelect = onSelect;
    this.startMoveNo = startMoveNo;
    this.startColor = startColor;
    this.el = h('div', { class: 'movelist' });
  }
  render(moves, current = -1) {
    this.el.innerHTML = '';
    let no = this.startMoveNo;
    let color = this.startColor;
    moves.forEach((m, i) => {
      if (color === 'w') this.el.append(h('span', { class: 'mno' }, `${no}.`));
      else if (i === 0) this.el.append(h('span', { class: 'mno' }, `${no}…`));
      const item = h('span', {
        class: 'mv' + (i === current ? ' current' : '') + (m.cls ? ' cls-' + m.cls : ''),
        onclick: this.onSelect ? () => this.onSelect(i) : null,
      }, sanDe(m.san), m.cls && !['best', 'excellent', 'good', 'book', 'forced'].includes(m.cls) ? clsBadge(m.cls) : null,
      m.cls && ['brilliant', 'great'].includes(m.cls) ? '' : null);
      this.el.append(item);
      if (color === 'b') no++;
      color = color === 'w' ? 'b' : 'w';
    });
    // nur die Liste scrollen, nicht die ganze Seite
    const cur = this.el.querySelector('.current');
    if (cur) {
      const top = cur.offsetTop - this.el.offsetTop;
      if (top < this.el.scrollTop || top > this.el.scrollTop + this.el.clientHeight - 30) this.el.scrollTop = top - 40;
    } else this.el.scrollTop = this.el.scrollHeight;
  }
}

/** Bewertungsgraph als SVG. scores: Weiß-Sicht-Scores je Stellung (Index 0 = Start). */
export function evalGraph(scores, moves, current, onSelect) {
  const W = 600; const H = 110;
  const n = scores.length;
  const x = (i) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (s) => H - (winPctWhite(s) / 100) * H;
  let d = `M 0 ${H} `;
  scores.forEach((s, i) => { d += `L ${x(i).toFixed(1)} ${y(s).toFixed(1)} `; });
  d += `L ${W} ${H} Z`;
  const dots = moves.map((m, i) => {
    if (!['blunder', 'mistake', 'miss', 'brilliant', 'great', 'inaccuracy'].includes(m.cls)) return '';
    return `<circle cx="${x(i + 1)}" cy="${y(scores[i + 1])}" r="5" fill="${CLS[m.cls].color}" stroke="#222" stroke-width="1"/>`;
  }).join('');
  const cur = current >= 0 ? `<line x1="${x(current + 1)}" x2="${x(current + 1)}" y1="0" y2="${H}" stroke="#4a9eff" stroke-width="2"/>` : '';
  const svg = h('div', {
    class: 'evalgraph',
    html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><rect width="${W}" height="${H}" fill="#403d39"/>`
      + `<path d="${d}" fill="#f0f0f0"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#888" stroke-dasharray="4 4"/>${cur}${dots}</svg>`,
  });
  svg.addEventListener('click', (e) => {
    const r = svg.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (n - 1));
    onSelect(Math.max(-1, Math.min(n - 2, i - 1)));
  });
  return svg;
}

export function playerBar(name, sub, clockEl) {
  return h('div', { class: 'playerbar' },
    h('div', { class: 'pname' }, h('b', {}, name), sub ? h('span', { class: 'muted' }, ' ' + sub) : null),
    clockEl || null);
}

export function progressBar() {
  const fill = h('div', { class: 'progress-fill' });
  const el = h('div', { class: 'progress' }, fill);
  return { el, set: (p) => { fill.style.width = `${Math.round(p * 100)}%`; } };
}
