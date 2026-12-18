// Schnellsuche (Strg/⌘ + K): zu jeder Seite und Aktion springen, ganz ohne Maus.
import { h, icon } from './ui.js';

const ENTRIES = [
  ['Start', '#/', 'home', 'Übersicht, Tagesplan'],
  ['Neue Partie', '#/play', 'knight', 'Gegen den Computer, mit Coach'],
  ['Online spielen', '#/online', 'globe', 'Familie & Freunde, Fernschach'],
  ['Zu zweit an einem Gerät', '#/zuzweit', 'users', 'Gegeneinander am selben Gerät'],
  ['Online-Statistik', '#/online/statistik', 'chart', 'Wertungen je Bedenkzeit, Verlauf, Bilanzen'],
  ['Puzzles', '#/puzzles', 'puzzle', 'Taktik mit eigener Wertung'],
  ['Puzzle-Rush', '#/rush', 'zap', 'So viele Puzzles wie möglich'],
  ['Training', '#/train', 'dumbbell', 'Alle Trainingsbereiche'],
  ['Stufen-Pfad', '#/path', 'flag', 'Schritt für Schritt stärker'],
  ['Trainingsprogramm', '#/program', 'target', 'Einstufung, Ziel, Wochenplan'],
  ['Lektionen', '#/lessons', 'cap', 'Taktik & Strategie'],
  ['Schach von null', '#/basics', 'book', 'Die Regeln lernen'],
  ['Fehler-Training', '#/mistakes', 'target', 'Eigene Fehler üben'],
  ['Was droht?', '#/threats', 'alert', 'Drohungen erkennen'],
  ['Eröffnungen', '#/openings', 'book', 'Linien lernen'],
  ['Konter-Training', '#/konter', 'flag', 'Gegen Eröffnungen des Gegners'],
  ['Repertoire', '#/repertoire', 'library', 'Dein Eröffnungsrepertoire'],
  ['Fallen', '#/traps', 'alert', 'Eröffnungsfallen'],
  ['Endspiele', '#/endgames', 'crown', 'Technik gegen die Engine'],
  ['Meisterpartien', '#/classics', 'trophy', 'Kommentiert & Zug erraten'],
  ['Rechnen & Visualisieren', '#/calc', 'flask', 'Lösungen im Kopf'],
  ['Brettvision', '#/vision', 'eye', 'Koordinaten finden'],
  ['Woodpecker', '#/woodpecker', 'refresh', 'Puzzle-Serien wiederholen'],
  ['Analysebrett', '#/analysis', 'flask', 'Stellungen & PGN untersuchen'],
  ['Eröffnungs-Explorer', '#/explorer', 'search', 'Was die Meister spielen'],
  ['Meine Partien', '#/games', 'library', 'Archiv & Analysen'],
  ['Statistik', '#/stats', 'chart', 'Fortschritt & Schwächen'],
  ['Freunde', '#/freunde', 'users', 'Gruppen, Rangliste, Turniere'],
  ['Einstellungen', '#/settings', 'settings', 'Darstellung, Klänge, Konto'],
];

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');
/** Treffer-Bewertung: Anfang des Titels > Wortanfang > irgendwo > Beschreibung. */
function score(e, q) {
  if (!q) return 1;
  const t = norm(e[0]); const d = norm(e[3]);
  if (t.startsWith(q)) return 4;
  if (t.split(/[\s-]/).some((w) => w.startsWith(q))) return 3;
  if (t.includes(q)) return 2;
  if (d.includes(q)) return 1;
  // Buchstaben in Reihenfolge („wdr“ → „Was droht“)
  let i = 0; for (const c of t) if (c === q[i]) i++;
  return i === q.length ? 0.5 : 0;
}

let open = null;
export function openPalette() {
  if (open) return;
  let sel = 0; let list = [];
  const input = h('input', { class: 'pal-input', placeholder: 'Wohin möchtest du? Seite oder Training suchen …', 'aria-label': 'Suchen', autocomplete: 'off', spellcheck: 'false' });
  const results = h('div', { class: 'pal-results', role: 'listbox' });
  const close = () => { wrap.classList.add('closing'); setTimeout(() => wrap.remove(), 160); open = null; removeEventListener('keydown', onKey, true); };
  const go = (e) => { close(); location.hash = e[1]; };
  const draw = () => {
    const q = norm(input.value.trim());
    list = ENTRIES.map((e) => /** @type {[string[], number]} */ ([e, score(e, q)])).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).map(([e]) => e);
    sel = Math.min(sel, Math.max(0, list.length - 1));
    results.replaceChildren(...(list.length ? list.map((e, i) => h('button', { class: 'pal-item' + (i === sel ? ' sel' : ''), role: 'option', onclick: () => go(e), onpointermove: () => { if (sel !== i) { sel = i; mark(); } } },
      h('span', { class: 'pal-ico' }, icon(e[2], 18)), h('span', { class: 'grow' }, h('b', {}, e[0]), h('span', { class: 'muted small' }, e[3])), icon('next', 16, 'pal-go')))
      : [h('div', { class: 'pal-empty muted' }, 'Nichts gefunden')]));
  };
  const mark = () => { [...results.children].forEach((c, i) => c.classList.toggle('sel', i === sel)); results.children[sel]?.scrollIntoView({ block: 'nearest' }); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); sel = Math.min(list.length - 1, sel + 1); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); sel = Math.max(0, sel - 1); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (list[sel]) go(list[sel]); }
  };
  input.addEventListener('input', () => { sel = 0; draw(); });
  const wrap = h('div', { class: 'pal-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
    h('div', { class: 'pal' }, h('div', { class: 'pal-head' }, icon('search', 20), input, h('kbd', {}, 'Esc')), results,
      h('div', { class: 'pal-foot muted small' }, h('span', {}, h('kbd', {}, '↑'), h('kbd', {}, '↓'), ' auswählen'), h('span', {}, h('kbd', {}, '↵'), ' öffnen'))));
  document.body.append(wrap);
  open = wrap;
  addEventListener('keydown', onKey, true);
  draw();
  requestAnimationFrame(() => input.focus());
}

/** Tastenkürzel Strg/⌘ + K einrichten. */
export function initPalette() {
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  });
}
