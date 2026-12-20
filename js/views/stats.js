// Statistik: Elo- und Genauigkeitsverlauf, Schwächen, Einblicke, Erfolge
import { h, fmtDate, CLS, CLS_ORDER, clsBadge, icon, avatar } from '../ui.js';
import { header, accColor } from '../components.js';
import { store } from '../storage.js';
import { getBot } from '../bots.js';
import { achievementStatus } from '../achievements.js';
import { countClasses, unpackAnalysis, MOTIFS } from '../analysis.js';
import { performanceSeries, openingStats, phaseStats, timePressureStats } from '../statinsights.js';
import { PHASE_NAME } from '../analysis.js';
import { themeStats, rankThemes, backfillThemeStats, MIN_N } from '../puzzlestats.js';

let chartSeq = 0;
/** Liniendiagramm: weiche Kurve mit Farbverlauf, zeichnet sich beim Öffnen, Werte beim Darüberfahren. */
/**
 * @param {{ v: number, label: string }[]} points
 * @param {{ min?: number, max?: number, fmt?: (v: number) => any, label: string }} opts
 */
export function lineChart(points, { min, max, fmt = (v) => v, label }) {
  if (points.length < 2) return h('p', { class: 'muted small' }, 'Noch zu wenige Daten für ein Diagramm.');
  const W = 600; const H = 180; const P = 34;
  const lo = min ?? Math.min(...points.map((p) => p.v)) - 20; const hi = max ?? Math.max(...points.map((p) => p.v)) + 20;
  const span = hi - lo || 1;
  const x = (i) => P + (i / (points.length - 1)) * (W - P - 12);
  const y = (v) => 12 + (1 - (v - lo) / span) * (H - 36);
  const pts = points.map((p, i) => [x(i), y(p.v)]);
  // Catmull-Rom → Bézier: weiche Kurve durch alle Punkte
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const id = `cg${++chartSeq}`;
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${P}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1" stroke-dasharray="3 5"/><text x="${P - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(Math.round(v))}</text>`).join('');
  const last = pts[pts.length - 1];
  const svg = `<svg viewBox="0 0 ${W} ${H}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--cta)" stop-opacity=".38"/><stop offset="1" stop-color="var(--cta)" stop-opacity="0"/></linearGradient></defs>${grid}`
    + `<path class="chart-area" d="${d} L ${last[0]} ${H - 24} L ${pts[0][0]} ${H - 24} Z" fill="url(#${id})"/>`
    + `<path class="chart-line" d="${d}" pathLength="1" fill="none" stroke="var(--cta)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle class="chart-end" cx="${last[0]}" cy="${last[1]}" r="5" fill="var(--cta)" stroke="var(--surface)" stroke-width="2.5"/>`
    + `<line class="chart-cross" x1="0" x2="0" y1="10" y2="${H - 24}" stroke="var(--border2)" stroke-width="1"/><circle class="chart-dot" r="5.5" fill="var(--cta)" stroke="var(--surface)" stroke-width="2.5"/></svg>`;
  const tipEl = h('div', { class: 'chart-tip' });
  const el = h('div', { class: 'chart', role: 'img', 'aria-label': label, html: svg });
  el.append(tipEl);
  const svgEl = el.querySelector('svg'); const cross = el.querySelector('.chart-cross'); const dot = el.querySelector('.chart-dot');
  const show = (e) => {
    const r = svgEl.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((fx - P) / (W - P - 12)) * (points.length - 1))));
    const [px, py] = pts[i];
    cross.setAttribute('x1', px); cross.setAttribute('x2', px);
    dot.setAttribute('cx', px); dot.setAttribute('cy', py);
    tipEl.replaceChildren(h('b', {}, fmt(Math.round(points[i].v * 10) / 10)), h('span', {}, points[i].label));
    tipEl.style.left = `${(px / W) * 100}%`; tipEl.style.top = `${(py / H) * 100}%`;
    el.classList.add('hover');
  };
  el.addEventListener('pointermove', show);
  el.addEventListener('pointerdown', show);
  el.addEventListener('pointerleave', () => el.classList.remove('hover'));
  return el;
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
/** Puzzles: Stärken und Schwächen je Thema (erster Versuch gewerteter Puzzles) */
function puzzleThemeCard(ps) {
  const card = h('section', { class: 'card theme-card' });
  const draw = () => {
    const list = rankThemes(themeStats().themes);
    const weak = list.filter((x) => x.weak);
    card.replaceChildren(h('h3', {}, icon('puzzle', 18), 'Taktik: deine Stärken und Schwächen'),
      list.length < 2 ? h('p', { class: 'muted small' }, `Löse gewertete Puzzles – ab ${MIN_N} Versuchen je Thema siehst du hier, was dir liegt und was du üben solltest.`)
        : h('div', {},
          h('p', { class: 'muted small' }, weak.length ? `Am meisten Luft nach oben: ${weak.map((x) => x.label).join(', ')}.` : 'Keine deutliche Schwäche – sehr ausgeglichen!'),
          h('div', { class: 'theme-bars' }, list.slice().reverse().map((x) => h('a', { class: 'theme-row' + (x.weak ? ' weak' : x.strong ? ' strong' : ''), href: `#/puzzles/${x.theme}`, title: `${x.ok} von ${x.n} beim ersten Versuch gelöst` },
            h('span', { class: 'theme-name' }, x.label),
            h('span', { class: 'theme-bar' }, h('span', { style: { width: `${Math.round(x.rate * 100)}%` } })),
            h('b', {}, `${Math.round(x.rate * 100)} %`), h('span', { class: 'muted small' }, `${x.n}×`)))),
          weak.length ? h('div', { class: 'row-btns' }, h('a', { class: 'btn primary small', href: '#/puzzles/weak' }, icon('target', 16), 'Schwächen üben')) : null));
  };
  draw();
  if (!themeStats().backfilled) backfillThemeStats(ps).then((did) => { if (did && card.isConnected) draw(); }).catch(() => {});
  return card;
}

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

function achievementsCard() {
  const list = achievementStatus();
  const n = list.filter((a) => a.done).length;
  return h('section', { class: 'card' }, h('h3', {}, icon('trophy', 18), `Erfolge · ${n}/${list.length}`),
    h('div', { class: 'ach-grid' }, list.map((a) => h('div', { class: 'ach' + (a.done ? ' done' : ''), title: a.desc },
      h('div', { class: 'ach-ico' }, icon(a.icon, 20)), h('b', {}, a.title), h('span', { class: 'muted small' }, a.desc)))));
}

/** Einblicke: Farbe, Figur, Bedenkzeit, Verwertung, Gegnerstärke. */
function insightsCard(analysed) {
  const card = h('section', { class: 'card' }, h('h3', {}, icon('sparkles', 18), 'Einblicke'));
  const games = analysed.slice(-50);
  if (games.length < 3) { card.append(h('p', { class: 'muted' }, 'Ab drei analysierten Partien siehst du hier, wo du stark bist und wo du Punkte verlierst – nach Farbe, Figur, Bedenkzeit und Gegnerstärke.')); return card; }
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const row = (label, val, sub, pct) => {
    const fill = h('div', { style: { width: '0%', background: accColor(pct ?? val) } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${Math.max(0, Math.min(100, pct ?? val ?? 0))}%`; }));
    return h('div', { class: 'ins-row' }, h('span', {}, label), h('div', { class: 'cls-bar' }, fill), h('b', {}, val == null ? '–' : `${Math.round(val)} %`), sub ? h('span', { class: 'muted small ins-sub' }, sub) : null);
  };
  const section = (title) => h('div', { class: 'section-title', style: { margin: '14px 0 6px' } }, title);
  const BAD = new Set(['mistake', 'blunder', 'miss']);
  // pro Zug: Genauigkeit, Figur, Zeit
  const mv = [];
  for (const g of games) g.analysis.moves.forEach((m, i) => { if (m.color === g.userColor) mv.push({ acc: m.accuracy, cls: m.cls, san: g.sans?.[i] || '', t: g.times?.[i], g }); });
  // Farbe
  card.append(section('Nach Farbe'));
  for (const c of ['w', 'b']) {
    const gs = games.filter((g) => g.userColor === c);
    const score = gs.length ? (gs.reduce((a, g) => a + (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (c === 'w') ? 1 : 0), 0) / gs.length) * 100 : null;
    card.append(row(c === 'w' ? 'Mit Weiß' : 'Mit Schwarz', mean(gs.map((g) => g.analysis.accuracy[c]).filter((x) => x != null)), gs.length ? `${gs.length} Partie${gs.length === 1 ? "" : "n"} · ${Math.round(score)} % Punkte` : ''));
  }
  // Figur
  const PIECES = { K: 'König', Q: 'Dame', R: 'Turm', B: 'Läufer', N: 'Springer', P: 'Bauer' };
  const pieceOf = (san) => (san.startsWith('O') ? 'K' : 'NBRQK'.includes(san[0]) ? san[0] : 'P');
  const byPiece = Object.keys(PIECES).map((k) => { const ms = mv.filter((m) => m.san && pieceOf(m.san) === k); return { k, acc: mean(ms.map((m) => m.acc)), n: ms.length, bad: ms.filter((m) => BAD.has(m.cls)).length }; }).filter((x) => x.n >= 5);
  if (byPiece.length) {
    card.append(section('Nach Figur'));
    const worst = byPiece.slice().sort((a, b) => a.acc - b.acc)[0];
    for (const x of byPiece) card.append(row(PIECES[x.k], x.acc, `${x.n} Züge${x.bad ? ` · ${x.bad} Fehler` : ''}`));
    card.append(h('p', { class: 'small muted' }, `Am ungenauesten spielst du mit: ${PIECES[worst.k]}.`));
  }
  // Bedenkzeit
  const timed = mv.filter((m) => m.t != null);
  if (timed.length >= 15) {
    card.append(section('Nach Bedenkzeit'));
    /** @type {[string, (t: number) => boolean][]} */
    const buckets = [['Schnell (< 5 s)', (t) => t < 5000], ['Normal (5–20 s)', (t) => t >= 5000 && t < 20000], ['Lange (> 20 s)', (t) => t >= 20000]];
    const stats = buckets.map(([label, f]) => { const ms = timed.filter((m) => f(m.t)); return { label, acc: mean(ms.map((m) => m.acc)), n: ms.length, bad: ms.filter((m) => BAD.has(m.cls)).length }; });
    for (const x of stats) card.append(row(x.label, x.acc, x.n ? `${x.n} Züge · ${x.bad} Fehler` : 'keine Züge'));
    const fast = stats[0]; const slow = stats[2].n ? stats[2] : stats[1];
    const badFast = timed.filter((m) => BAD.has(m.cls) && m.t < 5000).length; const badAll = timed.filter((m) => BAD.has(m.cls)).length;
    if (fast.n >= 5 && slow.n >= 5 && slow.acc - fast.acc >= 5) card.append(h('p', { class: 'small' }, `Wenn du schnell ziehst, sinkt deine Genauigkeit um ${Math.round(slow.acc - fast.acc)} Prozentpunkte${badAll ? ` – ${Math.round((badFast / badAll) * 100)} % deiner Fehler passierten in unter 5 Sekunden` : ''}. Nimm dir vor kritischen Zügen mehr Zeit.`));
    card.append(h('p', { class: 'small muted' }, `Durchschnittliche Bedenkzeit: ${Math.round(mean(timed.map((m) => m.t)) / 1000)} s pro Zug.`));
  }
  // Verwertung / Verteidigung
  const won = (g) => (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
  const winning = games.filter((g) => g.analysis.moves.some((m) => m.color === g.userColor && m.winBefore >= 85));
  const losing = games.filter((g) => g.analysis.moves.some((m) => m.color === g.userColor && m.winBefore <= 15));
  if (winning.length || losing.length) {
    card.append(section('Verwertung und Verteidigung'));
    if (winning.length) { const conv = winning.filter(won).length; card.append(row('Gewinnstellung verwertet', (conv / winning.length) * 100, `${conv} von ${winning.length} Partien`)); }
    if (losing.length) { const saved = losing.filter((g) => won(g) || g.result === '1/2-1/2').length; card.append(row('Verlorene Stellung gerettet', (saved / losing.length) * 100, `${saved} von ${losing.length} Partien`)); }
  }
  // Gegnerstärke
  /** @type {[string, (e: number) => boolean][]} */
  const groups = [['Gegner unter 1000', (e) => e < 1000], ['Gegner 1000–1599', (e) => e >= 1000 && e < 1600], ['Gegner ab 1600', (e) => e >= 1600]];
  const gRows = groups.map(([label, f]) => { const gs = games.filter((g) => g.botId && f(getBot(g.botId).elo)); return { label, gs }; }).filter((x) => x.gs.length);
  if (gRows.length) {
    card.append(section('Nach Gegnerstärke'));
    for (const { label, gs } of gRows) {
      const score = (gs.reduce((a, g) => a + (won(g) ? 1 : g.result === '1/2-1/2' ? 0.5 : 0), 0) / gs.length) * 100;
      card.append(row(label, score, `${gs.length} Partie${gs.length === 1 ? "" : "n"} · Ø Genauigkeit ${Math.round(mean(gs.map((g) => g.analysis.accuracy[g.userColor] ?? 0)))} %`));
    }
  }
  // Partiephasen über alle Partien
  const phs = phaseStats(games);
  const phList = Object.entries(phs).filter(([, x]) => x.n >= 10);
  if (phList.length) {
    card.append(section('Nach Partiephase'));
    for (const [k, x] of phList) card.append(row(PHASE_NAME[k], x.acc, `${x.n} Züge · ${x.errors} Fehler (${x.per10.toFixed(1)} je 10 Züge)`));
    if (phList.length >= 2) {
      const worst = phList.slice().sort((a, b) => (a[1].acc ?? 0) - (b[1].acc ?? 0))[0];
      card.append(h('p', { class: 'small muted' }, `Am meisten Punkte lässt du ${worst[0] === 'opening' ? 'in der Eröffnung' : worst[0] === 'endgame' ? 'im Endspiel' : 'im Mittelspiel'} liegen.`,
        worst[0] === 'endgame' ? h('a', { href: '#/endgames' }, ' Zum Endspiel-Training') : worst[0] === 'opening' ? h('a', { href: '#/openings' }, ' Zu den Eröffnungen') : null));
    }
  }
  // Zeitnot
  const tp = timePressureStats(games);
  if (tp.low.n >= 5 && tp.rest.n >= 10) {
    card.append(section('In Zeitnot'));
    card.append(row('Mit genug Zeit', tp.rest.acc, `${tp.rest.n} Züge · ${tp.rest.per10.toFixed(1)} Fehler je 10 Züge`));
    card.append(row('In Zeitnot', tp.low.acc, `${tp.low.n} Züge · ${tp.low.per10.toFixed(1)} Fehler je 10 Züge`));
    const worse = tp.low.per10 - tp.rest.per10;
    card.append(h('p', { class: 'small' }, worse > 0.5 ? `In Zeitnot machst du deutlich mehr Fehler. Teile dir die Zeit früher ein – in der Eröffnung reichen oft wenige Sekunden pro Zug.` : 'Auch mit wenig Zeit auf der Uhr spielst du sicher – stark!',
      tp.lostOnTime ? ` ${tp.lostOnTime} Partie${tp.lostOnTime === 1 ? '' : 'n'} hast du auf Zeit verloren.` : ''));
  }
  return card;
}

/** Erfolg je eigener Eröffnung (alle Partien mit Ergebnis, auch ohne Analyse) */
function openingsCard(allGames) {
  const list = openingStats(allGames);
  const card = h('section', { class: 'card opening-stats' }, h('h3', {}, icon('book', 18), 'Deine Eröffnungen'));
  if (!list.length) { card.append(h('p', { class: 'muted small' }, 'Ab zwei Partien mit derselben Eröffnung siehst du hier, wie gut sie dir liegt.')); return card; }
  const scoreColor = (v) => (v >= 60 ? 'var(--cta)' : v <= 40 ? 'var(--danger)' : 'inherit');
  const tableRow = (x) => h('tr', {}, h('td', {}, h('span', { class: 'op-name' }, h('span', { class: `turn-dot ${x.color}`, title: x.color === 'w' ? 'mit Weiß' : 'mit Schwarz' }), x.name)), h('td', {}, x.n), h('td', { style: { color: scoreColor(x.score) } }, `${Math.round(x.score)} %`), h('td', {}, x.acc != null ? `${Math.round(x.acc)} %` : '–'),
    h('td', {}, x.training ? h('a', { class: 'btn small' + (x.score <= 40 ? ' primary' : ''), href: x.training.href, title: x.training.label }, icon('book', 14), 'Üben') : null));
  card.append(h('table', { class: 'table opening-table' }, h('tr', {}, h('th', {}, 'Eröffnung'), h('th', {}, 'Partien'), h('th', {}, 'Punkte'), h('th', {}, 'Genauigkeit'), h('th', {}, '')), list.slice(0, 8).map(tableRow)));
  const enough = list.filter((x) => x.n >= 3);
  if (enough.length >= 2) {
    const best = enough.slice().sort((a, b) => b.score - a.score)[0]; const worst = enough.slice().sort((a, b) => a.score - b.score)[0];
    if (best !== worst && best.score - worst.score >= 20) {
      card.append(h('p', { class: 'small' }, `Am besten läuft ${best.name} (${Math.round(best.score)} %), am schwersten tust du dich mit ${worst.name} (${Math.round(worst.score)} %).`,
        worst.training ? h('a', { href: worst.training.href }, ` ${worst.training.label === 'Konter üben' ? 'Im Konter-Training' : 'Im Eröffnungstrainer'} üben`) : null));
    }
  }
  return card;
}

/** Gespielte Stärke je Partie (aus der Genauigkeit geschätzt) */
function performanceCard(analysed) {
  const { points, recentAvg } = performanceSeries(analysed);
  const pr = store.playerRating();
  const card = h('section', { class: 'card perf-card' }, h('h3', {}, icon('chart', 18), 'Gespielte Stärke'));
  if (!points.length) { card.append(h('p', { class: 'muted small' }, 'Analysiere Partien – dann siehst du, auf welchem Niveau du jeweils gespielt hast.')); return card; }
  card.append(h('p', {}, h('b', { class: 'big-num' }, `≈ ${recentAvg}`), h('span', { class: 'muted small' }, ` im Schnitt deiner letzten ${Math.min(5, points.length)} analysierten Partien${pr.games ? ` · deine Wertung: ${pr.r}` : ''}`)),
    lineChart(points.slice(-40).map((x) => ({ v: x.r, label: fmtDate(x.t) })), { label: 'Gespielte Stärke je Partie' }),
    h('p', { class: 'muted small' }, 'Geschätzt aus der Genauigkeit deiner Züge – eine einzelne Partie kann stark schwanken, der Schnitt sagt mehr.'));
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
  // Für Einblicke, gespielte Stärke und Eröffnungen zählen auch eigene Partien von Lichess und chess.com
  const own = store.games().filter((g) => (!g.imported || g.external) && g.result);
  const ownAnalysed = own.filter((g) => g.analysis).reverse();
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
  root.append(header('Statistik', { back: '#/' }),
    h('main', { class: 'page' },
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, icon('trophy', 20), h('b', {}, `${w}/${d}/${l}`), h('span', {}, 'S / R / N')),
        h('div', { class: 'stat' }, icon('target', 20), h('b', {}, avgAcc != null ? avgAcc.toFixed(1) : '–'), h('span', {}, 'Ø Genauigkeit')),
        h('div', { class: 'stat' }, icon('puzzle', 20), h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung'))),
      h('section', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, icon('trophy', 18), `Deine Elo: ${pr.games ? pr.r : '–'}`),
        pr.games ? lineChart([{ v: 800, label: 'Start' }, ...eloPts], { label: 'Verlauf deiner Elo' }) : h('p', { class: 'muted small' }, 'Spiele „gewertete Partien“ (ohne Tipps und Zurücknehmen), damit die App deine Spielstärke berechnet. Der Gegner „Mitwachsend“ passt sich automatisch an.')),
      h('section', { class: 'card' }, h('h3', {}, 'Genauigkeit pro Partie'), lineChart(accPts, { min: 0, max: 100, label: 'Genauigkeit je Partie' })),
      h('section', { class: 'card' }, h('h3', {}, 'Puzzle-Wertung'), lineChart(ratingPts, { label: 'Verlauf der Puzzle-Wertung' })),
      puzzleThemeCard(ps),
      weaknessCard(analysed),
      performanceCard(ownAnalysed),
      insightsCard(ownAnalysed),
      openingsCard(own),
      achievementsCard(),
      h('section', { class: 'card' }, h('h3', {}, 'Deine Zugqualität'), bars),
      h('section', { class: 'card' }, h('h3', {}, 'Bilanz pro Gegner'),
        Object.keys(byBot).length ? h('table', { class: 'table' }, h('tr', {}, h('th', {}, 'Gegner'), h('th', {}, 'Siege'), h('th', {}, 'Remis'), h('th', {}, 'Niederl.')),
          Object.entries(byBot).map(([id, b]) => h('tr', {}, h('td', {}, h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, avatar(getBot(id), true), `${getBot(id).name} (${getBot(id).elo})`)), h('td', {}, b.w), h('td', {}, b.d), h('td', {}, b.l))))
          : h('p', { class: 'muted' }, 'Noch keine Partien.'))));
}
