// Startseite, Partienarchiv, Statistik, Einstellungen.
import { h, modal, toast, fmtDate, CLS, CLS_ORDER, clsBadge, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { store, DEFAULT_SETTINGS } from '../storage.js';
import { getBot } from '../bots.js';
import { dueMistakes } from './mistakes.js';
import { countClasses } from '../analysis.js';

export function renderHome(root) {
  const cur = store.currentGame();
  const due = dueMistakes().length;
  const ps = store.puzzleState();
  const streak = store.streak();
  const games = store.games().filter((g) => !g.imported);
  const tile = (href, icon, title, sub, badge) => h('a', { class: 'tile', href },
    h('div', { class: 'tile-icon' }, icon), h('div', { class: 'tile-title' }, title), h('div', { class: 'tile-sub' }, sub),
    badge ? h('span', { class: 'tile-badge' }, badge) : null);
  root.append(
    h('header', { class: 'topbar home' }, h('h1', {}, '♞ Schachtrainer'), h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': 'Einstellungen' }, '⚙️')),
    h('main', { class: 'page' },
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, h('b', {}, `🔥 ${streak}`), h('span', {}, 'Tage Serie')),
        h('div', { class: 'stat' }, h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung')),
        h('div', { class: 'stat' }, h('b', {}, games.length), h('span', {}, 'Partien'))),
      cur && !cur.result ? h('a', { class: 'btn primary big resume', href: '#/game' }, `▶ Partie gegen ${getBot(cur.botId).name} fortsetzen`) : null,
      h('div', { class: 'tiles' },
        tile('#/play', '♟️', 'Spielen', 'Gegen Computer, 250–3200 Elo, mit Coach'),
        tile('#/puzzles', '🧩', 'Puzzles', 'Taktik mit Wertung'),
        tile('#/mistakes', '🎯', 'Fehler-Training', 'Deine eigenen Fehler üben', due ? `${due}` : null),
        tile('#/openings', '📖', 'Eröffnungen', 'Linien lernen mit Erklärungen'),
        tile('#/endgames', '♚', 'Endspiele', 'Technik gegen die Engine'),
        tile('#/rush', '⚡', 'Puzzle-Rush', '3 Minuten, so viele wie möglich'),
        tile('#/analysis', '🔬', 'Analysebrett', 'Stellungen & PGN untersuchen'),
        tile('#/games', '📚', 'Meine Partien', 'Archiv & Analysen'),
        tile('#/stats', '📈', 'Statistik', 'Fortschritt im Blick')),
      h('p', { class: 'muted small center' }, 'Läuft komplett offline · Stockfish 19 im Gerät')));
}

export function renderGames(root) {
  const list = h('div', { class: 'list' });
  const draw = () => {
    list.innerHTML = '';
    const games = store.games();
    if (!games.length) list.append(h('p', { class: 'muted' }, 'Noch keine Partien. Spiel eine Partie oder lade eine PGN im Analysebrett.'));
    for (const g of games) {
      const bot = getBot(g.botId);
      const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
      const icon = g.imported ? '📥' : g.result === '1/2-1/2' ? '½' : won ? '✅' : '❌';
      const acc = g.analysis?.accuracy?.[g.userColor];
      list.append(h('div', { class: 'list-item' },
        h('a', { href: `#/review/${g.id}`, class: 'grow' },
          h('div', {}, h('b', {}, `${icon} ${g.imported ? 'Importierte Partie' : `vs. ${bot.name} (${bot.elo})`}`), g.help ? ' 🎓' : ''),
          h('div', { class: 'muted small' }, `${fmtDate(g.startedAt)} · ${COLOR_NAME[g.userColor]} · ${Math.ceil(g.moves.length / 2)} Züge · ${g.reason || ''}`),
          h('div', { class: 'muted small' }, `${g.opening || ''}${acc != null ? ` · Genauigkeit ${acc.toFixed(1)}` : ' · noch nicht analysiert'}`)),
        h('button', {
          class: 'icon-btn', 'aria-label': 'Löschen',
          onclick: async () => { if (await modal('Partie löschen?', '', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { store.deleteGame(g.id); draw(); } },
        }, '🗑')));
    }
  };
  draw();
  root.append(header('📚 Meine Partien'), h('main', { class: 'page' }, list));
}

/** Einfaches Liniendiagramm (eine Reihe) mit Tooltip pro Punkt. */
function lineChart(points, { min, max, fmt = (v) => v, label }) {
  if (points.length < 2) return h('p', { class: 'muted small' }, 'Noch zu wenige Daten für ein Diagramm.');
  const W = 600; const H = 160; const P = 28;
  const lo = min ?? Math.min(...points.map((p) => p.v)); const hi = max ?? Math.max(...points.map((p) => p.v));
  const span = hi - lo || 1;
  const x = (i) => P + (i / (points.length - 1)) * (W - P - 8);
  const y = (v) => 8 + (1 - (v - lo) / span) * (H - 28);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${P}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/><text x="${P - 4}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(Math.round(v))}</text>`).join('');
  const dots = points.map((p, i) => `<g><circle cx="${x(i)}" cy="${y(p.v)}" r="10" fill="transparent"/><circle cx="${x(i)}" cy="${y(p.v)}" r="4" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/><title>${p.label}: ${fmt(Math.round(p.v * 10) / 10)}</title></g>`).join('');
  return h('div', { class: 'chart', role: 'img', 'aria-label': label, html: `<svg viewBox="0 0 ${W} ${H}">${grid}<path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>` });
}

export function renderStats(root) {
  const games = store.games().filter((g) => !g.imported && g.result);
  const ps = store.puzzleState();
  let w = 0, d = 0, l = 0;
  for (const g of games) {
    const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
    if (g.result === '1/2-1/2') d++; else if (won) w++; else l++;
  }
  const analysed = games.filter((g) => g.analysis).reverse();
  const accPts = analysed.map((g) => ({ v: g.analysis.accuracy[g.userColor] ?? 0, label: `${fmtDate(g.startedAt)} vs. ${getBot(g.botId).name}` }));
  const avgAcc = accPts.length ? accPts.reduce((a, b) => a + b.v, 0) / accPts.length : null;
  const ratingPts = ps.history.slice(-60).map((x) => ({ v: x.r, label: fmtDate(x.t) }));
  const cls = {};
  for (const g of analysed) for (const [k, v] of Object.entries(countClasses(g.analysis.moves, g.userColor))) cls[k] = (cls[k] || 0) + v;
  const totalMoves = Object.values(cls).reduce((a, b) => a + b, 0) || 1;
  // Bilanz pro Gegner
  const byBot = {};
  for (const g of games) {
    const b = byBot[g.botId] = byBot[g.botId] || { w: 0, d: 0, l: 0 };
    const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
    if (g.result === '1/2-1/2') b.d++; else if (won) b.w++; else b.l++;
  }
  root.append(header('📈 Statistik'),
    h('main', { class: 'page' },
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, h('b', {}, `${w} / ${d} / ${l}`), h('span', {}, 'Siege / Remis / Niederlagen')),
        h('div', { class: 'stat' }, h('b', {}, avgAcc != null ? avgAcc.toFixed(1) : '–'), h('span', {}, 'Ø Genauigkeit')),
        h('div', { class: 'stat' }, h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung'))),
      h('section', { class: 'card' }, h('h3', {}, 'Genauigkeit pro Partie'), lineChart(accPts, { min: 0, max: 100, label: 'Genauigkeit je Partie' })),
      h('section', { class: 'card' }, h('h3', {}, 'Puzzle-Wertung'), lineChart(ratingPts, { label: 'Verlauf der Puzzle-Wertung' })),
      h('section', { class: 'card' }, h('h3', {}, 'Deine Züge (alle analysierten Partien)'),
        h('div', { class: 'cls-bars' }, CLS_ORDER.map((k) => h('div', { class: 'cls-bar-row' }, clsBadge(k), h('span', { class: 'cls-bar-label' }, CLS[k].label),
          h('div', { class: 'cls-bar' }, h('div', { style: { width: `${((cls[k] || 0) / totalMoves) * 100}%`, background: CLS[k].color } })),
          h('b', {}, cls[k] || 0))))),
      h('section', { class: 'card' }, h('h3', {}, 'Bilanz pro Gegner'),
        Object.keys(byBot).length ? h('table', { class: 'table' }, h('tr', {}, h('th', {}, 'Gegner'), h('th', {}, '+'), h('th', {}, '='), h('th', {}, '−')),
          Object.entries(byBot).map(([id, b]) => h('tr', {}, h('td', {}, `${getBot(id).name} (${getBot(id).elo})`), h('td', {}, b.w), h('td', {}, b.d), h('td', {}, b.l))))
          : h('p', { class: 'muted' }, 'Noch keine Partien.'))));
}

export function renderSettings(root) {
  const s = store.settings();
  const set = (k, v) => { s[k] = v; store.saveSettings(s); };
  const row = (label, input, sub) => h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), input);
  const check = (k) => h('input', { type: 'checkbox', checked: s[k], onchange: (e) => set(k, e.target.checked) });
  const select = (k, opts, num = false) => h('select', { class: 'select', onchange: (e) => set(k, num ? +e.target.value : e.target.value) },
    opts.map(([v, l]) => h('option', { value: v, selected: s[k] === v }, l)));
  root.append(header('⚙️ Einstellungen'),
    h('main', { class: 'page' },
      h('section', { class: 'card' },
        row('Töne', check('sound')),
        row('Koordinaten anzeigen', check('coords')),
        row('Legale Züge anzeigen', check('showLegal')),
        row('Automatisch zur Dame umwandeln', check('autoQueen')),
        row('Brett-Farben', select('theme', [['green', 'Grün'], ['brown', 'Holz'], ['blue', 'Blau'], ['grey', 'Grau']])),
        row('Analysetiefe', select('analysisDepth', [[12, 'Schnell (12)'], [15, 'Normal (15)'], [18, 'Tief (18)'], [21, 'Sehr tief (21) – langsam']], true), 'Gilt für die Partieanalyse. Tiefer = genauer, aber langsamer.')),
      h('section', { class: 'card' }, h('h3', {}, 'Daten'),
        h('p', { class: 'muted small' }, 'Alle Daten liegen nur auf diesem Gerät. Mit einem Backup kannst du sie sichern oder auf ein anderes Gerät übertragen.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn', onclick: exportData }, '💾 Backup exportieren'),
          h('button', { class: 'btn', onclick: importData }, '📂 Backup importieren'),
          h('button', {
            class: 'btn danger',
            onclick: async () => { if (await modal('Alles löschen?', 'Alle Partien, Puzzles und Fortschritte werden gelöscht.', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { store.resetAll(); toast('Gelöscht'); location.hash = '#/'; } },
          }, '🗑 Alles zurücksetzen'))),
      h('section', { class: 'card small muted' },
        h('p', {}, 'Engine: Stockfish 19 (lite, WebAssembly) – GPLv3. Figuren: cburnett (CC BY-SA 3.0 / GPLv2+). Brett: chessground (GPLv3). Regeln: chess.js (BSD-2).'),
        h('p', {}, 'Die App funktioniert vollständig offline. Installiere sie über das Browser-Menü („Zum Startbildschirm hinzufügen“).'))));
}

function exportData() {
  const blob = new Blob([store.exportAll()], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `schachtrainer-backup-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
}

function importData() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try { store.importAll(await f.text()); toast('Backup importiert'); location.hash = '#/'; location.reload(); }
    catch (e) { toast('Import fehlgeschlagen: ' + e.message); }
  };
  input.click();
}

export { DEFAULT_SETTINGS };
