// Feiern: Konfetti bei Siegen, kleiner Funkenregen bei gelösten Aufgaben, Serien-Anzeige
// und ein animiertes Aufdecken neuer Erfolge. Bei „Bewegung reduzieren“ bleibt alles still.
import { h, icon } from './ui.js';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLORS = ['#a6e05a', '#c8f08f', '#ffd23f', '#ffffff', '#6aa9ff', '#7fcf3a'];

/**
 * Partikel auf einer Leinwand über der Seite. origin: {x,y} in Pixeln (sonst oben über die Breite verteilt).
 * @param {{ count?: number, origin?: { x: number, y: number }|null, spread?: number, duration?: number }} [opts]
 */
export function confetti({ count = 150, origin = null, spread = 1, duration = 2600 } = {}) {
  if (reduced()) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cv = h('canvas', { class: 'confetti' });
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  document.body.append(cv);
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  const parts = Array.from({ length: count }, () => {
    const a = origin ? Math.random() * Math.PI * 2 : Math.PI / 2 + (Math.random() - 0.5) * 0.9;
    const v = origin ? (4 + Math.random() * 7) * spread : 3 + Math.random() * 5;
    return {
      x: origin ? origin.x : Math.random() * innerWidth, y: origin ? origin.y : -20 - Math.random() * innerHeight * 0.3,
      vx: Math.cos(a) * v * (origin ? 1 : 0.6), vy: origin ? Math.sin(a) * v - 4 : Math.sin(a) * v,
      w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      c: COLORS[(Math.random() * COLORS.length) | 0], round: Math.random() < 0.3,
    };
  });
  const t0 = performance.now();
  const frame = (t) => {
    const p = (t - t0) / duration;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p - 0.7) / 0.3);
    for (const q of parts) {
      q.vy += 0.16; q.vx *= 0.99; q.vy *= 0.99; q.x += q.vx; q.y += q.vy; q.r += q.vr;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.r); ctx.fillStyle = q.c;
      if (q.round) { ctx.beginPath(); ctx.arc(0, 0, q.h / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h * Math.abs(Math.cos(q.r * 2)) + 1);
      ctx.restore();
    }
    if (p < 1) requestAnimationFrame(frame); else cv.remove();
  };
  requestAnimationFrame(frame);
}

/** Funkenregen aus der Brettmitte (oder einem Element). */
/** @param {HTMLElement|null} [el] */
export function burst(el = /** @type {HTMLElement|null} */ (document.querySelector('.board-wrap'))) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  confetti({ count: 46, origin: { x: r.left + r.width / 2, y: r.top + r.height / 2 }, spread: 0.85, duration: 1400 });
  el.classList.remove('glow-good'); void el.offsetWidth; el.classList.add('glow-good');
}

// Serie: mehrere Erfolge kurz hintereinander
let combo = 0; let lastGood = 0;
function comboBadge(n) {
  document.querySelector('.combo')?.remove();
  const b = h('div', { class: 'combo' }, h('span', { class: 'combo-flame' }, '🔥'), h('b', {}, n), ' in Folge');
  document.body.append(b);
  setTimeout(() => b.classList.add('out'), 1500);
  setTimeout(() => b.remove(), 2000);
}

/** Neue Erfolge feierlich zeigen: Karte gleitet von oben herein (blockiert nichts), dazu Konfetti. */
export function revealAchievements(list) {
  if (!list.length) return;
  document.querySelector('.ach-pop')?.remove();
  const card = h('a', { class: 'ach-pop', href: '#/stats' },
    h('div', { class: 'ach-badge' }, icon('trophy', 26)),
    h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, list.length === 1 ? 'Neuer Erfolg' : `${list.length} neue Erfolge`),
      h('b', {}, list.map((a) => a.title).slice(0, 3).join(' · ')),
      list.length === 1 && list[0].desc ? h('div', { class: 'muted small' }, list[0].desc) : null));
  document.body.append(card);
  setTimeout(() => confetti({ count: 110 }), 250);
  setTimeout(() => card.classList.add('out'), 5200);
  setTimeout(() => card.remove(), 5800);
}

/** Auf Erfolgs-Klänge reagieren (sound.good / sound.end in ui.js lösen das Ereignis aus). */
export function initCelebrations() {
  addEventListener('cc-good', () => {
    const now = Date.now();
    combo = now - lastGood < 90000 ? combo + 1 : 1;
    lastGood = now;
    burst();
    if (combo >= 3) comboBadge(combo);
  });
  addEventListener('cc-bad', () => { combo = 0; });
  addEventListener('cc-end', (e) => { if (/** @type {CustomEvent} */ (e).detail === 'win') setTimeout(() => confetti(), 150); });
}
