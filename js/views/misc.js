// Startseite, Trainings-Übersicht, Partienarchiv, Statistik, Einstellungen.
import { h, modal, toast, fmtDate, CLS, CLS_ORDER, clsBadge, COLOR_NAME, icon, avatar, applyTheme } from '../ui.js';
import { header, accuracyRing, accColor } from '../components.js';
import { store } from '../storage.js';
import { getBot } from '../bots.js';
import { dueMistakes } from './mistakes.js';
import { dueOpenings } from './openings.js';
import { nextLesson, lessonProgress } from './lessons.js';
import { LESSONS } from '../lessons.js';
import { countClasses, unpackAnalysis, MOTIFS } from '../analysis.js';

const tile = (href, ic, grad, title, sub, badge) => h('a', { class: 'tile', href },
  h('div', { class: 'tile-icon ' + grad }, icon(ic, 22)), h('div', { class: 'tile-title' }, title), h('div', { class: 'tile-sub' }, sub),
  badge ? h('span', { class: 'tile-badge' }, badge) : null);

export function renderHome(root) {
  const cur = store.currentGame();
  const due = dueMistakes().length;
  const ps = store.puzzleState();
  const streak = store.streak();
  const pr = store.playerRating();
  const games = store.games().filter((g) => !g.imported);
  const hour = new Date().getHours();
  const greet = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend';
  let hero;
  if (cur && !cur.result) {
    const bot = getBot(cur.botId);
    hero = h('div', { class: 'hero' }, h('h2', {}, 'Partie läuft'), h('p', {}, `Gegen ${bot.name} (${bot.elo}) · ${Math.ceil(cur.moves.length / 2)} Züge gespielt`),
      h('a', { class: 'btn', href: '#/game' }, icon('play', 18), 'Weiterspielen'));
  } else if (due) {
    hero = h('div', { class: 'hero' }, h('h2', {}, `${due} Fehler zum Wiederholen`), h('p', {}, 'Übe die Stellungen, in denen du zuletzt danebengegriffen hast.'),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/mistakes' }, icon('target', 18), 'Jetzt üben'), h('a', { class: 'btn glass', href: '#/play' }, 'Neue Partie')));
  } else {
    hero = h('div', { class: 'hero' }, h('h2', {}, `${greet}!`), h('p', {}, games.length ? 'Bereit für die nächste Partie? Der Coach ist dabei.' : 'Starte deine erste Partie – mit Coach, der jeden Zug erklärt.'),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/play' }, icon('knight', 18), 'Partie starten'), h('a', { class: 'btn glass', href: '#/puzzles' }, 'Puzzle lösen')));
  }
  root.append(
    h('header', { class: 'topbar home' }, h('h1', {}, h('span', { class: 'logo' }, icon('knight', 18)), 'Schachtrainer'),
      h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': 'Einstellungen' }, icon('settings', 22))),
    h('main', { class: 'page' },
      hero,
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, icon('flame', 20), h('b', {}, streak), h('span', {}, 'Tage Serie')),
        h('div', { class: 'stat' }, icon('puzzle', 20), h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung')),
        h('div', { class: 'stat' }, icon('trophy', 20), h('b', {}, pr.games ? pr.r : '–'), h('span', {}, pr.games ? (pr.games < 10 ? 'Elo (vorläufig)' : 'Deine Elo') : 'Elo: gewertet spielen'))),
      h('div', { class: 'section-title' }, 'Trainieren'),
      h('div', { class: 'tiles' },
        tile(nextLesson() ? `#/lesson/${nextLesson().id}` : '#/lessons', 'cap', 'g-teal', 'Lektionen', nextLesson() ? `Weiter: ${nextLesson().title}` : 'Alle Lektionen geschafft'),
        tile('#/play', 'knight', 'g-green', 'Spielen', 'Gegen den Computer, 250–3200 Elo, mit Coach'),
        tile('#/puzzles', 'puzzle', 'g-blue', 'Puzzles', 'Taktik mit eigener Wertung'),
        tile('#/mistakes', 'target', 'g-red', 'Fehler-Training', 'Deine eigenen Fehler üben', due ? `${due}` : null),
        tile('#/threats', 'alert', 'g-orange', 'Was droht?', 'Drohungen erkennen und abwehren'),
        tile('#/openings', 'book', 'g-orange', 'Eröffnungen', 'Linien lernen mit Erklärungen'),
        tile('#/endgames', 'crown', 'g-purple', 'Endspiele', 'Technik gegen die Engine'),
        tile('#/rush', 'zap', 'g-gold', 'Puzzle-Rush', '3 Minuten, so viele wie möglich'),
        tile('#/classics', 'trophy', 'g-gold', 'Meisterpartien', 'Lerne von den Großen')),
      h('div', { class: 'section-title' }, 'Werkzeuge'),
      h('div', { class: 'tiles' },
        tile('#/analysis', 'flask', 'g-teal', 'Analysebrett', 'Stellungen & PGN untersuchen'),
        tile('#/games', 'library', 'g-grey', 'Meine Partien', 'Archiv & Analysen')),
      h('p', { class: 'muted small center', style: { marginTop: '18px' } }, 'Läuft komplett offline · Stockfish 19 im Gerät')));
}

export function renderTraining(root) {
  const due = dueMistakes().length;
  const total = store.mistakes().length;
  root.append(header('Training', { back: null }),
    h('main', { class: 'page' },
      h('div', { class: 'tiles' },
        tile('#/lessons', 'cap', 'g-teal', 'Lektionen', `${Object.values(lessonProgress()).filter((p) => p.done).length}/${LESSONS.length} abgeschlossen`),
        tile('#/mistakes', 'target', 'g-red', 'Fehler-Training', total ? `${total} Stellungen, ${due} fällig` : 'Füllt sich mit deinen analysierten Partien', due ? `${due}` : null),
        tile('#/threats', 'alert', 'g-orange', 'Was droht?', 'Drohungen erkennen und abwehren'),
        tile('#/classics', 'trophy', 'g-gold', 'Meisterpartien', 'Kommentiert & „Zug erraten“'),
        tile('#/openings', 'book', 'g-orange', 'Eröffnungen', dueOpenings().length ? `${dueOpenings().length} Linie(n) wiederholen` : '18 Linien, jeder Zug erklärt', dueOpenings().length ? `${dueOpenings().length}` : null),
        tile('#/endgames', 'crown', 'g-purple', 'Endspiele', '12 Lehrstellungen'),
        tile('#/rush', 'zap', 'g-gold', 'Puzzle-Rush', 'Tempo-Taktik'),
        tile('#/analysis', 'flask', 'g-teal', 'Analysebrett', 'Freie Analyse mit Engine'),
        tile('#/games', 'library', 'g-grey', 'Meine Partien', 'Archiv & Partieanalysen'))));
}

export function renderGames(root) {
  const list = h('div', { class: 'list' });
  const draw = () => {
    list.replaceChildren();
    const games = store.games();
    if (!games.length) list.append(h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'Noch keine Partien.'), h('a', { class: 'btn primary', href: '#/play' }, 'Partie spielen')));
    for (const g of games) {
      const bot = getBot(g.botId);
      const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
      const draw_ = g.result === '1/2-1/2';
      const lead = g.imported ? h('div', { class: 'lead g-grey' }, icon('upload', 18))
        : h('div', { class: 'lead ' + (draw_ ? 'g-grey' : won ? 'g-green' : 'g-red') }, draw_ ? '½' : won ? icon('check', 20) : icon('x', 20));
      const acc = g.analysis?.accuracy?.[g.userColor];
      list.append(h('div', { class: 'list-item' }, lead,
        h('a', { href: `#/review/${g.id}`, class: 'grow' },
          h('div', {}, h('b', {}, g.imported ? 'Importierte Partie' : `vs. ${bot.name} (${bot.elo})`), g.help ? h('span', { class: 'muted small' }, ' · Coach') : ''),
          h('div', { class: 'muted small' }, `${fmtDate(g.startedAt)} · ${COLOR_NAME[g.userColor]} · ${Math.ceil(g.moves.length / 2)} Züge${g.reason ? ' · ' + g.reason : ''}`),
          h('div', { class: 'muted small' }, g.opening || '', g.ratingChange != null ? h('span', { class: 'rc ' + (g.ratingChange >= 0 ? 'up' : 'down') }, ` · ${g.ratingChange >= 0 ? '+' : ''}${g.ratingChange} Elo`) : null)),
        acc != null ? h('b', { style: { color: accColor(acc) } }, acc.toFixed(0) + '%') : h('span', { class: 'muted small' }, 'neu'),
        h('button', {
          class: 'icon-btn', 'aria-label': 'Löschen',
          onclick: async () => { if (await modal('Partie löschen?', '', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { store.deleteGame(g.id); draw(); } },
        }, icon('trash', 18))));
    }
  };
  draw();
  root.append(header('Meine Partien', { back: '#/train' }), h('main', { class: 'page' }, list));
}

/** Einfaches Liniendiagramm (eine Reihe) mit Tooltip pro Punkt. */
function lineChart(points, { min, max, fmt = (v) => v, label }) {
  if (points.length < 2) return h('p', { class: 'muted small' }, 'Noch zu wenige Daten für ein Diagramm.');
  const W = 600; const H = 160; const P = 30;
  const lo = min ?? Math.min(...points.map((p) => p.v)) - 20; const hi = max ?? Math.max(...points.map((p) => p.v)) + 20;
  const span = hi - lo || 1;
  const x = (i) => P + (i / (points.length - 1)) * (W - P - 10);
  const y = (v) => 10 + (1 - (v - lo) / span) * (H - 30);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${P}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/><text x="${P - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(Math.round(v))}</text>`).join('');
  const dots = points.map((p, i) => `<g><circle cx="${x(i)}" cy="${y(p.v)}" r="12" fill="transparent"/><circle cx="${x(i)}" cy="${y(p.v)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/><title>${p.label}: ${fmt(Math.round(p.v * 10) / 10)}</title></g>`).join('');
  return h('div', { class: 'chart', role: 'img', 'aria-label': label, html: `<svg viewBox="0 0 ${W} ${H}">${grid}<path d="${d} L ${x(points.length - 1)} ${H - 20} L ${x(0)} ${H - 20} Z" fill="var(--accent-soft)"/><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>${dots}</svg>` });
}

/** Ältere Analysen um Fehlerursachen ergänzen (einmalig). */
function ensureMotifs() {
  const fenMotif = new Map();
  for (const g of store.games()) {
    if (!g.analysis) continue;
    const missing = g.analysis.moves.some((m) => ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(m.cls) && !m.motif);
    if (!missing) continue;
    const full = unpackAnalysis(g.analysis, g.startFen, g.moves);
    if (!full?.moves) continue;
    for (const m of full.moves) if (m.motif) fenMotif.set(m.fenBefore, m.motif);
    store.saveGame({ ...g, analysis: full });
  }
  if (fenMotif.size) {
    const list = store.mistakes();
    let changed = false;
    for (const m of list) if (!m.motif && fenMotif.has(m.fen)) { m.motif = fenMotif.get(m.fen); changed = true; }
    if (changed) store.saveMistakes(list);
  }
}

/** Schwächenprofil aus den letzten analysierten Partien. */
function weaknessCard(analysed) {
  const W = { inaccuracy: 1, mistake: 2, miss: 2, blunder: 3 };
  const score = {}; let total = 0; let n = 0;
  for (const g of analysed.slice(-30)) {
    for (const m of g.analysis.moves) {
      if (m.color !== g.userColor || !m.motif || !W[m.cls]) continue;
      score[m.motif] = (score[m.motif] || 0) + W[m.cls]; total += W[m.cls]; n++;
    }
  }
  const card = h('section', { class: 'card' }, h('h3', {}, icon('target', 18), 'Deine Schwächen'));
  if (n < 3) { card.append(h('p', { class: 'muted' }, 'Sobald ein paar Partien analysiert sind, erkennt die App hier, welche Fehler du am häufigsten machst.')); return card; }
  const sorted = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [topKey] = sorted[0];
  const top = MOTIFS[topKey];
  const haveMistakes = store.mistakes().some((m) => m.motif === topKey);
  card.append(h('div', { class: 'weak-top' },
    h('div', { class: 'muted small' }, 'Häufigste Fehlerursache'),
    h('b', {}, top.label),
    h('p', { class: 'small' }, top.tip),
    h('div', { class: 'row-btns' },
      h('a', { class: 'btn small primary', href: top.action[0] }, top.action[1]),
      haveMistakes && !top.action[0].startsWith('#/mistakes') ? h('a', { class: 'btn small', href: `#/mistakes/${topKey}` }, 'Eigene Fehler dazu üben') : null)));
  card.append(h('div', { class: 'weak-bars' }, sorted.map(([k, v]) => {
    const fill = h('div', { style: { width: '0%' } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${(v / total) * 100}%`; }));
    return h('a', { class: 'weak-row', href: MOTIFS[k].action[0] }, h('span', {}, MOTIFS[k].label), h('div', { class: 'cls-bar' }, fill), h('b', {}, `${Math.round((v / total) * 100)} %`));
  })));
  card.append(h('p', { class: 'muted small' }, `Grundlage: ${n} Fehler aus den letzten ${Math.min(30, analysed.length)} analysierten Partien (Patzer zählen dreifach).`));
  return card;
}

export function renderStats(root) {
  ensureMotifs();
  const games = store.games().filter((g) => !g.imported && g.result);
  const ps = store.puzzleState();
  let w = 0, d = 0, l = 0;
  const byBot = {};
  for (const g of games) {
    const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
    const b = byBot[g.botId] = byBot[g.botId] || { w: 0, d: 0, l: 0 };
    if (g.result === '1/2-1/2') { d++; b.d++; } else if (won) { w++; b.w++; } else { l++; b.l++; }
  }
  const analysed = games.filter((g) => g.analysis).reverse();
  const accPts = analysed.map((g) => ({ v: g.analysis.accuracy[g.userColor] ?? 0, label: `${fmtDate(g.startedAt)} vs. ${getBot(g.botId).name}` }));
  const avgAcc = accPts.length ? accPts.reduce((a, b) => a + b.v, 0) / accPts.length : null;
  const ratingPts = ps.history.slice(-60).map((x) => ({ v: x.r, label: fmtDate(x.t) }));
  const pr = store.playerRating();
  const eloPts = pr.history.slice(-60).map((x) => ({ v: x.r, label: fmtDate(x.t) }));
  const cls = {};
  for (const g of analysed) for (const [k, v] of Object.entries(countClasses(g.analysis.moves, g.userColor))) cls[k] = (cls[k] || 0) + v;
  const totalMoves = Object.values(cls).reduce((a, b) => a + b, 0) || 1;
  const bars = h('div', { class: 'cls-bars' }, CLS_ORDER.map((k) => {
    const fill = h('div', { style: { width: '0%', background: CLS[k].color } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${((cls[k] || 0) / totalMoves) * 100}%`; }));
    return h('div', { class: 'cls-bar-row' }, clsBadge(k), h('span', {}, CLS[k].label), h('div', { class: 'cls-bar' }, fill), h('b', {}, cls[k] || 0));
  }));
  root.append(header('Statistik', { back: null }),
    h('main', { class: 'page' },
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, icon('trophy', 20), h('b', {}, `${w}/${d}/${l}`), h('span', {}, 'S / R / N')),
        h('div', { class: 'stat' }, icon('target', 20), h('b', {}, avgAcc != null ? avgAcc.toFixed(1) : '–'), h('span', {}, 'Ø Genauigkeit')),
        h('div', { class: 'stat' }, icon('puzzle', 20), h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung'))),
      h('section', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, icon('trophy', 18), `Deine Elo: ${pr.games ? pr.r : '–'}`),
        pr.games ? lineChart([{ v: 800, label: 'Start' }, ...eloPts], { label: 'Verlauf deiner Elo' }) : h('p', { class: 'muted small' }, 'Spiele „gewertete Partien“ (ohne Tipps und Zurücknehmen), damit die App deine Spielstärke berechnet. Der Gegner „Mitwachsend“ passt sich automatisch an.')),
      h('section', { class: 'card' }, h('h3', {}, 'Genauigkeit pro Partie'), lineChart(accPts, { min: 0, max: 100, label: 'Genauigkeit je Partie' })),
      h('section', { class: 'card' }, h('h3', {}, 'Puzzle-Wertung'), lineChart(ratingPts, { label: 'Verlauf der Puzzle-Wertung' })),
      weaknessCard(analysed),
      h('section', { class: 'card' }, h('h3', {}, 'Deine Zugqualität'), bars),
      h('section', { class: 'card' }, h('h3', {}, 'Bilanz pro Gegner'),
        Object.keys(byBot).length ? h('table', { class: 'table' }, h('tr', {}, h('th', {}, 'Gegner'), h('th', {}, 'Siege'), h('th', {}, 'Remis'), h('th', {}, 'Niederl.')),
          Object.entries(byBot).map(([id, b]) => h('tr', {}, h('td', {}, h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, avatar(getBot(id), true), `${getBot(id).name} (${getBot(id).elo})`)), h('td', {}, b.w), h('td', {}, b.d), h('td', {}, b.l))))
          : h('p', { class: 'muted' }, 'Noch keine Partien.'))));
}

export function renderSettings(root) {
  const s = store.settings();
  const set = (k, v) => { s[k] = v; store.saveSettings(s); };
  const row = (label, input, sub) => h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), input);
  const check = (k, def = true) => h('input', { type: 'checkbox', checked: s[k] ?? def, onchange: (e) => set(k, e.target.checked) });
  const select = (k, opts, num = false, after) => h('select', { class: 'select', onchange: (e) => { set(k, num ? +e.target.value : e.target.value); after?.(); } },
    opts.map(([v, l]) => h('option', { value: v, selected: s[k] === v }, l)));
  root.append(header('Einstellungen'),
    h('main', { class: 'page' },
      h('div', { class: 'section-title' }, 'Darstellung'),
      h('section', { class: 'card' },
        row('Farbschema', select('appearance', [['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'Wie System']], false, applyTheme)),
        row('Brett-Farben', select('theme', [['green', 'Grün'], ['brown', 'Holz'], ['blue', 'Blau'], ['purple', 'Lila'], ['grey', 'Grau']])),
        row('Animationen', select('animation', [[0, 'Aus'], [150, 'Schnell'], [250, 'Normal'], [400, 'Langsam']], true)),
        row('Koordinaten anzeigen', check('coords')),
        row('Legale Züge anzeigen', check('showLegal'))),
      h('div', { class: 'section-title' }, 'Spiel'),
      h('section', { class: 'card' },
        row('Töne', check('sound')),
        row('Vibration', check('haptics'), 'Kurzes Feedback bei Zügen und Fehlern (Android)'),
        row('Automatisch zur Dame umwandeln', check('autoQueen', false)),
        row('Analysetiefe', select('analysisDepth', [[12, 'Schnell (12)'], [15, 'Normal (15)'], [18, 'Tief (18)'], [21, 'Sehr tief (21)']], true), 'Für die Partieanalyse. Tiefer = genauer, aber langsamer.')),
      h('div', { class: 'section-title' }, 'Daten'),
      h('section', { class: 'card' },
        h('p', { class: 'muted small' }, 'Alle Daten liegen nur auf diesem Gerät. Mit einem Backup kannst du sie sichern oder übertragen.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn', onclick: exportData }, icon('download', 18), 'Backup exportieren'),
          h('button', { class: 'btn', onclick: importData }, icon('upload', 18), 'Backup importieren'),
          h('button', {
            class: 'btn danger',
            onclick: async () => { if (await modal('Alles löschen?', 'Alle Partien, Puzzles und Fortschritte werden gelöscht.', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { await store.resetAll(); toast('Gelöscht'); location.hash = '#/'; } },
          }, icon('trash', 18), 'Zurücksetzen'))),
      h('section', { class: 'card small muted' },
        h('p', {}, 'Engine: Stockfish 19 (lite, WebAssembly) – GPLv3. Figuren: cburnett (CC BY-SA 3.0 / GPLv2+). Brett: chessground (GPLv3). Regeln: chess.js (BSD-2).'),
        h('p', {}, 'Die App funktioniert vollständig offline.'))));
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
    try { await store.importAll(await f.text()); toast('Backup importiert'); location.hash = '#/'; location.reload(); }
    catch (e) { toast('Import fehlgeschlagen: ' + e.message); }
  };
  input.click();
}
