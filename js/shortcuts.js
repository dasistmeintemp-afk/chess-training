// Tastenkürzel und Tooltips (Computer).
// Kürzel: Jedes sichtbare Element mit data-key="h" wird per Taste ausgelöst; „?“ zeigt alle Kürzel der Seite.
// Tooltips: title/data-tip (und Symbol-Knöpfe mit aria-label) bekommen eine eigene, animierte Blase.
import { h } from './ui.js';
import { openPalette } from './palette.js';

const finePointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const typing = (t) => t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]');
const visible = (el) => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0) && !el.closest('[hidden]') && !el.disabled;
const labelOf = (el) => el.dataset.tip || el.getAttribute('aria-label') || el.textContent.trim();

// ---------- Tooltips ----------
/** @type {HTMLElement|null} */
let tip = null; /** @type {any} */ let tipTimer = 0; /** @type {HTMLElement|null} */ let tipFor = null;
function hideTip() { clearTimeout(tipTimer); tipFor = null; if (tip) { tip.classList.remove('show'); } }
function showTip(el) {
  const text = el.dataset.tip;
  if (!text) return;
  if (!tip) { const el = h('div', { class: 'tip', role: 'tooltip' }); tip = el; document.body.append(el); }
  const t = /** @type {HTMLElement} */ (tip);
  t.replaceChildren(h('span', {}, text), el.dataset.key ? h('kbd', {}, el.dataset.key.split(' ')[0].toUpperCase()) : null);
  const r = el.getBoundingClientRect();
  t.style.left = '0px'; t.style.top = '0px';
  t.classList.add('measure');
  const tw = t.offsetWidth; const th = t.offsetHeight;
  t.classList.remove('measure');
  const above = r.top > th + 14;
  t.style.left = `${Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2))}px`;
  t.style.top = `${above ? r.top - th - 8 : r.bottom + 8}px`;
  t.classList.toggle('below', !above);
  requestAnimationFrame(() => t.classList.add('show'));
}
function tipTarget(t) {
  const el = t?.closest?.('[title], [data-tip], .icon-btn[aria-label], .controls .btn[data-key]');
  if (!el || el.closest('.tabbar .nav-text') || el.classList.contains('xsel-native')) return null;
  // title in data-tip umziehen, damit der Browser-Tooltip nicht zusätzlich erscheint
  if (el.hasAttribute('title')) { if (el.title) el.dataset.tip = el.title; el.removeAttribute('title'); }
  if (!el.dataset.tip && el.getAttribute('aria-label') && el.classList.contains('icon-btn')) el.dataset.tip = el.getAttribute('aria-label');
  if (!el.dataset.tip && el.dataset.key) el.dataset.tip = labelOf(el);
  return el.dataset.tip ? el : null;
}

// ---------- Kürzel-Übersicht ----------
let helpEl = null;
function closeHelp() { if (helpEl) { helpEl.classList.add('closing'); const el = helpEl; setTimeout(() => el.remove(), 160); helpEl = null; } }
function openHelp() {
  if (helpEl) { closeHelp(); return; }
  const seen = new Set();
  const local = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-key]')]).filter(visible).filter((el) => {
    const k = (el.dataset.key || '').split(' ')[0];
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).map((el) => [(el.dataset.key || '').split(' ')[0].toUpperCase(), labelOf(el)]);
  if (document.onkeydown) local.push(['← →', 'Züge vor und zurück']);
  if (document.querySelector('cg-board')) {
    if (document.onkeydown) local.push(['Mausrad', 'Über dem Brett: Züge vor und zurück']);
    local.push(['Enter', 'Zug eintippen (z. B. Sf3, e4, 0-0) – wenn du am Zug bist']);
  }
  if (document.querySelector('cg-board')) local.push(['Rechtsklick', 'Pfeil oder Kreis zeichnen – von einer Figur aus nur entlang ihrer Zugmöglichkeiten (Shift: rot, Alt: blau)']);
  const general = [[navigator.platform?.startsWith('Mac') ? '⌘ K' : 'Strg K', 'Schnellsuche: zu jeder Seite springen'], ['?', 'Diese Übersicht'], ['Esc', 'Dialog oder Menü schließen']];
  const rows = (list) => list.map(([k, l]) => h('div', { class: 'keys-row' }, h('span', {}, l), h('span', {}, ...k.split(' ').map((x) => h('kbd', {}, x)))));
  helpEl = h('div', { class: 'pal-wrap keys-wrap', onclick: (e) => { if (e.target === helpEl) closeHelp(); } },
    h('div', { class: 'pal keys' },
      h('div', { class: 'keys-head' }, h('b', {}, 'Tastenkürzel'), h('kbd', {}, 'Esc')),
      local.length ? h('div', { class: 'keys-sec' }, h('div', { class: 'eyebrow' }, 'Auf dieser Seite'), rows(local)) : null,
      h('div', { class: 'keys-sec' }, h('div', { class: 'eyebrow' }, 'Überall'), rows(general))));
  document.body.append(helpEl);
}

export function initShortcuts() {
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && helpEl) { e.preventDefault(); closeHelp(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector('.pal-wrap:not(.keys-wrap), .xsel-menu')) return;
    if (e.key === '?') { e.preventDefault(); openHelp(); return; }
    if (helpEl || document.querySelector('.modal-wrap')) return;
    if (e.key === '/') { e.preventDefault(); openPalette(); return; }
    const k = e.key.toLowerCase();
    if (k.length !== 1) return;
    const el = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-key]')]).find((x) => (x.dataset.key || '').split(' ').includes(k) && visible(x));
    if (!el) return;
    e.preventDefault();
    el.classList.remove('key-hit'); void el.offsetWidth; el.classList.add('key-hit');
    el.click();
  });
  // Tooltips nur mit Maus
  document.addEventListener('pointerover', (e) => {
    if (!finePointer()) return;
    const el = tipTarget(e.target);
    if (!el || el === tipFor) return;
    hideTip();
    tipFor = el;
    tipTimer = window.setTimeout(() => { if (tipFor === el && el.isConnected) showTip(el); }, 380);
  }, { passive: true });
  document.addEventListener('pointerout', (e) => { if (tipFor && !tipFor.contains(e.relatedTarget)) hideTip(); }, { passive: true });
  document.addEventListener('pointerdown', hideTip, { passive: true, capture: true });
  addEventListener('scroll', hideTip, { passive: true, capture: true });
  addEventListener('hashchange', () => { hideTip(); closeHelp(); });
}
