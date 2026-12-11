// Updates: neue Version erkennen, Hinweis anzeigen, nach dem Neuladen „Was ist neu“.
import { h, icon, modal } from './ui.js';
import { APP_VERSION, CHANGELOG } from './version.js';
import { safeSetItem } from './storage.js';

let registration = null;
let banner = null;

function showBanner(worker) {
  if (banner) return;
  banner = h('div', { class: 'update-banner' },
    icon('download', 20),
    h('div', { class: 'grow' }, h('b', {}, 'Neue Version verfügbar'), h('div', { class: 'small' }, 'Tippe auf „Aktualisieren“, um sie zu laden.')),
    h('button', {
      class: 'btn small primary',
      onclick: () => { banner.querySelector('button').disabled = true; worker.postMessage('skipWaiting'); },
    }, 'Aktualisieren'),
    h('button', { class: 'icon-btn', 'aria-label': 'Später', onclick: () => { banner.remove(); banner = null; } }, icon('x', 18)));
  document.body.append(banner);
}

function watch(reg) {
  if (reg.waiting && navigator.serviceWorker.controller) showBanner(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => {
      // „installed“ + bereits kontrollierte Seite = Update (nicht die erste Installation)
      if (w.state === 'installed' && navigator.serviceWorker.controller) showBanner(w);
    });
  });
}

export function setupUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let reloading = false;
  // Nur neu laden, wenn ein bestehender Service Worker ersetzt wird (nicht bei der Erstinstallation)
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !hadController) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    registration = reg;
    watch(reg);
    const check = () => reg.update().catch(() => {});
    // beim Zurückkehren in die App und stündlich nach Updates schauen
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch((e) => console.warn('Service Worker nicht registriert:', e));
}

/** Manuelle Prüfung (Einstellungen). Gibt einen Text für die Anzeige zurück. */
export async function checkForUpdate() {
  if (!registration) return 'Updates werden in dieser Umgebung nicht über den Browser geladen.';
  try { await registration.update(); } catch { return 'Keine Verbindung – Prüfung nicht möglich.'; }
  if (registration.installing || registration.waiting) return 'Ein Update wird geladen – gleich erscheint der Hinweis.';
  return `Du hast die neueste Version (${APP_VERSION}).`;
}

/** Nach einem Update einmalig zeigen, was neu ist. */
export function showWhatsNew() {
  const KEY = 'sct.seenVersion';
  const seen = localStorage.getItem(KEY);
  safeSetItem(KEY, APP_VERSION);
  if (!seen || seen === APP_VERSION) return; // Erstinstallation oder nichts Neues
  const all = CHANGELOG.filter((c) => cmp(c.version, seen) > 0);
  if (!all.length) return;
  const fresh = all.slice(0, 4); // nach langer Pause nicht alles auf einmal
  setTimeout(() => modal(`Neu in Version ${APP_VERSION}`,
    h('div', {}, fresh.map((c) => h('div', {}, fresh.length > 1 ? h('div', { class: 'section-title', style: { margin: '8px 0 4px' } }, `Version ${c.version}`) : null,
      h('ul', { class: 'whatsnew' }, c.items.map((i) => h('li', {}, i))))),
      all.length > fresh.length ? h('p', { class: 'muted small' }, `… und ${all.length - fresh.length} ältere Versionen.`) : null),
    [{ label: 'Los geht’s', value: true, class: 'primary' }], { icon: 'sparkles', iconClass: 'g-green' }), 500);
}

/** Versionsvergleich "1.2.10" vs "1.2.9" */
export function cmp(a, b) {
  const pa = String(a).split('.').map(Number); const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}
