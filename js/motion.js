// Bewegung und Mikro-Interaktionen: gestaffeltes Einblenden, hochzählende Zahlen,
// sich füllende Ringe, Licht unter dem Mauszeiger, Klick-Wellen, gleitende Navigationsmarke.
// Alles rein dekorativ: bei „Bewegung reduzieren“ passiert nichts.

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

/** Inhalte einer neu gezeichneten Ansicht nacheinander einblenden. */
const STAGGER = [
  '.page > *', '.home-main > *', '.home-side > *', '.tiles > *', '.list > *', '.stat-row > *',
  '.bot-grid > *', '.plan-items > *', '.side-col > *', '.ach-grid > *', '.path-steps > *',
];
export function animateView(root) {
  if (reduced() || !root) return;
  const seen = new Set();
  for (const sel of STAGGER) {
    root.querySelectorAll(sel).forEach((el, i) => {
      if (seen.has(el) || el.matches('.home-main, .home-side')) return;
      seen.add(el);
      el.style.setProperty('--i', Math.min(i, 14));
      el.classList.add('rise');
      el.addEventListener('animationend', () => el.classList.remove('rise'), { once: true });
    });
  }
  // Kennzahlen hochzählen
  root.querySelectorAll('.stat b, .big-num, .ring .val').forEach((el) => countUp(el));
  // Ringe und Balken füllen sich
  root.querySelectorAll('circle[stroke-dasharray][stroke-dashoffset]').forEach((c) => {
    const end = c.getAttribute('stroke-dashoffset');
    const full = parseFloat(c.getAttribute('stroke-dasharray'));
    if (!Number.isFinite(full)) return;
    c.style.transition = 'none';
    c.style.strokeDashoffset = full;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      c.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.2,.8,.2,1) .15s';
      c.style.strokeDashoffset = end;
    }));
  });
  root.querySelectorAll('.mini-bar > div, .progress-fill, .week-bar > div, .phase-bar > div, .cls-bar > div').forEach((b) => {
    const w = b.style.width;
    if (!w || w === '0%') return;
    b.style.width = '0%';
    requestAnimationFrame(() => requestAnimationFrame(() => { b.style.width = w; }));
  });
}

/** Ganze Zahl (ggf. mit Vorzeichen, Prozent) von 0 hochzählen. */
export function countUp(el, ms = 900) {
  const txt = el.textContent.trim();
  const m = txt.match(/^([+-]?)(\d{1,6})(%?)$/);
  if (!m || reduced()) return;
  const to = +m[2];
  if (to < 2) return;
  const t0 = performance.now();
  const step = (t) => {
    const p = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = `${m[1]}${Math.round(to * e)}${m[3]}`;
    if (p < 1 && el.isConnected) requestAnimationFrame(step); else el.textContent = txt;
  };
  requestAnimationFrame(step);
}

/** Gleitende Marke unter dem aktiven Eintrag (Seitenleiste senkrecht, Dock waagerecht). */
let lastMark = null;
export function placeIndicator(nav) {
  let mark = nav.querySelector('.nav-mark');
  if (!mark) { mark = document.createElement('span'); mark.className = 'nav-mark'; nav.prepend(mark); }
  const active = nav.querySelector('.tab.active');
  if (!active) { mark.style.opacity = '0'; return; }
  // Seitenleiste: nur die Höhe wandert (die Breite folgt dem Auf- und Zuklappen per CSS)
  const vertical = getComputedStyle(nav).flexDirection === 'column';
  const box = { x: vertical ? 0 : active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight, vertical };
  if (lastMark && lastMark.vertical !== vertical) lastMark = null;
  const apply = (b) => {
    mark.style.transform = `translate(${b.x}px, ${b.y}px)`;
    mark.style.width = b.vertical ? '' : `${b.w}px`;
    mark.style.height = `${b.h}px`;
  };
  mark.style.opacity = '1';
  if (lastMark && !reduced()) {
    mark.style.transition = 'none';
    apply(lastMark);
    void mark.offsetWidth;
    mark.style.transition = '';
  }
  requestAnimationFrame(() => apply(box));
  lastMark = box;
}

let started = false;
/** Globale Effekte einmalig einrichten. */
export function initMotion() {
  if (started) return;
  started = true;
  // Licht folgt dem Mauszeiger auf Karten, Kacheln und Listen
  const GLOW = '.tile, .card, .list-item, .stat, .bot-card, .coach, .hero, .key-moment, .quiz-opt';
  document.addEventListener('pointermove', (e) => {
    if (!finePointer()) return;
    const el = /** @type {HTMLElement} */ (/** @type {Element} */ (e.target).closest?.(GLOW));
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
    if (el.classList.contains('hero') && !reduced()) {
      el.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - 0.5) * -8}deg`);
      el.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 10}deg`);
    }
  }, { passive: true });
  document.addEventListener('pointerout', (e) => {
    const el = /** @type {HTMLElement} */ (/** @type {Element} */ (e.target).closest?.('.hero'));
    if (el && !el.contains(/** @type {Node} */ (e.relatedTarget))) { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); }
  }, { passive: true });
  // Klick-Welle auf Knöpfen
  document.addEventListener('pointerdown', (e) => {
    if (reduced()) return;
    const b = /** @type {HTMLButtonElement} */ (/** @type {Element} */ (e.target).closest?.('.btn, .tab, .seg button, .tc-btn, .bot-card, .controls .btn'));
    if (!b || b.disabled) return;
    const r = b.getBoundingClientRect();
    const s = Math.max(r.width, r.height) * 2.2;
    const w = document.createElement('span');
    w.className = 'ripple';
    w.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
    b.append(w);
    w.addEventListener('animationend', () => w.remove(), { once: true });
  }, { passive: true });
}
