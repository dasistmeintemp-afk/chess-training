// Online-Statistik (eigene Wertungen je Bedenkzeit, Verlauf, Bilanzen, Gegner, Eröffnungen)
// und Duell-Seite (Head-to-Head gegen eine Person).
import { h, icon, toast, fmtDate, loading, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { onlineApi, syncState } from '../sync.js';
import { detectOpening } from '../openings.js';
import { lineChart } from './stats.js';
import { tcLabel, openChallengeDialog, oppAvatar } from './online.js';

export const CAT = { blitz: 'Blitz', rapid: 'Schnellschach', corr: 'Fernschach' };
const CAT_HINT = { blitz: 'Bullet & Blitz (unter 8 Min)', rapid: 'Schnell & Klassisch', corr: 'Tage pro Zug' };
const half = (n) => (n % 1 ? `${Math.floor(n) || ''}½` : `${n}`);
const wdl = (games) => games.reduce((r, g) => { if (g.score === 1) r.w++; else if (g.score === 0) r.l++; else r.d++; return r; }, { w: 0, d: 0, l: 0 });
const pct = (r) => { const n = r.w + r.d + r.l; return n ? Math.round(((r.w + r.d / 2) / n) * 100) : 0; };

/** Balken Siege/Remis/Niederlagen */
function wdlBar(r, label) {
  const n = r.w + r.d + r.l;
  const part = (k, cls) => (r[k] ? h('span', { class: cls, style: { flex: r[k] } }, r[k]) : null);
  return h('div', { class: 'wdl-row' }, h('span', { class: 'wdl-label' }, label),
    n ? h('div', { class: 'wdl wdl-big' }, part('w', 'w'), part('d', 'd'), part('l', 'b')) : h('span', { class: 'muted small' }, 'noch keine'),
    h('b', { class: 'wdl-pct' }, n ? `${pct(r)} %` : ''));
}

function ratingTiles(ratings, overall, games) {
  return h('div', { class: 'stat-grid rating-tiles' },
    ...Object.entries(CAT).map(([k, l]) => h('div', { class: 'stat-tile' }, h('span', { class: 'muted small' }, l), h('b', {}, ratings?.[k]?.n ? ratings[k].r : '–'),
      h('span', { class: 'muted small' }, ratings?.[k]?.n ? `${ratings[k].n} Partie${ratings[k].n === 1 ? '' : 'n'}` : CAT_HINT[k]))),
    h('div', { class: 'stat-tile' }, h('span', { class: 'muted small' }, 'Gesamt'), h('b', {}, games ? overall : '–'), h('span', { class: 'muted small' }, `${games || 0} gewertet`)));
}

export function renderOnlineStats(root) {
  const main = h('main', { class: 'page narrow online-stats' }, loading(4));
  root.append(header('Online-Statistik', { back: '#/online' }), main);
  if (!syncState().token) { main.replaceChildren(h('p', { class: 'muted' }, 'Bitte zuerst unter Einstellungen → Synchronisierung anmelden.')); return; }
  onlineApi.stats().then((st) => {
    const list = st.list;
    let cat = Object.entries(st.ratings).sort((a, b) => b[1].n - a[1].n)[0]?.[0] || 'blitz';
    const chartBox = h('div');
    const seg = h('div', { class: 'seg small-seg' });
    const drawChart = () => {
      seg.replaceChildren(...Object.entries(CAT).map(([k, l]) => h('button', { class: k === cat ? 'active' : '', onclick: () => { cat = k; drawChart(); } }, l)));
      const pts = list.filter((g) => g.rated && g.cat === cat && g.after != null).reverse().map((g) => ({ v: g.after, label: `${fmtDate(g.ended)} gegen ${g.opp.name}` }));
      // mit nur einer Partie: Startwert davor, damit eine Linie entsteht
      const series = pts.length === 1 ? [{ v: 1200, label: 'Start' }, ...pts] : pts;
      chartBox.replaceChildren(pts.length ? lineChart(series, { label: `Verlauf ${CAT[cat]}` }) : h('p', { class: 'muted small' }, `Noch keine gewertete ${CAT[cat]}-Partie.`));
    };
    drawChart();
    // Gegner
    const byOpp = new Map();
    for (const g of list) { const o = byOpp.get(g.opp.id) || { ...g.opp, games: [] }; o.games.push(g); byOpp.set(g.opp.id, o); }
    const opps = [...byOpp.values()].sort((a, b) => b.games.length - a.games.length).slice(0, 8);
    // Eröffnungen (aus deiner Sicht)
    const byOpening = new Map();
    for (const g of list) {
      const name = detectOpening(g.sans) || null;
      if (!name) continue;
      const k = `${name}|${g.color}`;
      const o = byOpening.get(k) || { name, color: g.color, games: [] }; o.games.push(g); byOpening.set(k, o);
    }
    const openings = [...byOpening.values()].sort((a, b) => b.games.length - a.games.length).slice(0, 8);
    const all = wdl(list);
    main.replaceChildren(
      ratingTiles(st.ratings, st.rating, st.games),
      h('section', { class: 'card' }, h('h3', {}, icon('chart', 18), 'Wertungsverlauf'), seg, chartBox),
      h('section', { class: 'card' }, h('h3', {}, icon('target', 18), `Bilanz · ${list.length} Partien`),
        list.length ? [wdlBar(all, 'Alle'), wdlBar(wdl(list.filter((g) => g.color === 'w')), 'Mit Weiß'), wdlBar(wdl(list.filter((g) => g.color === 'b')), 'Mit Schwarz'),
          ...Object.entries(CAT).map(([k, l]) => wdlBar(wdl(list.filter((g) => g.cat === k)), l))] : h('p', { class: 'muted' }, 'Noch keine beendete Online-Partie.'),
        h('p', { class: 'muted small wdl-legend' }, h('span', { class: 'lg w' }), ' gewonnen ', h('span', { class: 'lg d' }), ' remis ', h('span', { class: 'lg b' }), ' verloren')),
      opps.length ? h('section', { class: 'card' }, h('h3', {}, icon('users', 18), 'Häufigste Gegner'),
        h('div', { class: 'list' }, opps.map((o) => { const r = wdl(o.games); return h('a', { class: 'list-item', href: `#/duell/${o.id}` }, oppAvatar(o.name),
          h('div', { class: 'grow' }, h('b', {}, o.name), h('div', { class: 'muted small' }, `${o.games.length} Partien · ${r.w} S, ${r.d} R, ${r.l} N`)),
          h('b', {}, `${half(r.w + r.d / 2)} : ${half(r.l + r.d / 2)}`), icon('next', 18, 'chev')); }))) : null,
      openings.length ? h('section', { class: 'card' }, h('h3', {}, icon('book', 18), 'Deine Eröffnungen'),
        h('div', { class: 'list' }, openings.map((o) => { const r = wdl(o.games); return h('div', { class: 'list-item' },
          h('span', { class: `turn-dot ${o.color}`, title: `mit ${COLOR_NAME[o.color]}` }),
          h('div', { class: 'grow' }, h('b', {}, o.name), h('div', { class: 'muted small' }, `mit ${COLOR_NAME[o.color]} · ${o.games.length} Partie${o.games.length === 1 ? '' : 'n'}`)),
          h('b', { class: pct(r) >= 50 ? 'rc up' : 'rc down' }, `${pct(r)} %`)); }))) : null);
  }).catch((e) => main.replaceChildren(h('p', { class: 'muted' }, e.message)));
}

/** Duell gegen eine Person: Bilanz, letzte Ergebnisse, Serie, gemeinsame Partien. */
export function renderDuel(root, uid) {
  const main = h('main', { class: 'page narrow duel-page' }, loading(4));
  root.append(header('Duell', { back: '#/online' }), main);
  Promise.all([onlineApi.stats(uid), onlineApi.stats(), onlineApi.players().catch(() => [])]).then(([them, me, players]) => {
    const p = players.find((x) => x.id === uid);
    // Liste aus Sicht des Gegners → auf meine Sicht drehen
    const games = them.list.map((g) => ({ ...g, score: 1 - g.score, color: g.color === 'w' ? 'b' : 'w' }));
    root.querySelector('.topbar h1').textContent = `Du gegen ${them.user.name}`;
    const r = wdl(games);
    const recent = games.slice(0, 12).reverse();
    let streak = 0; const last = games[0]?.score;
    for (const g of games) { if (g.score === last) streak++; else break; }
    const streakText = !games.length ? '' : last === 1 ? `${streak} Sieg${streak === 1 ? '' : 'e'} in Folge` : last === 0 ? `${streak} Niederlage${streak === 1 ? '' : 'n'} in Folge` : `${streak} Remis in Folge`;
    main.replaceChildren(
      h('section', { class: 'card duel-hero' },
        h('div', { class: 'duel-side' }, h('div', { class: 'avatar g-green' }, (syncState().name || 'D').slice(0, 1).toUpperCase()), h('b', {}, 'Du')),
        h('div', { class: 'duel-score' }, h('div', { class: 'duel-num' }, half(r.w + r.d / 2), h('span', {}, ':'), half(r.l + r.d / 2)),
          h('div', { class: 'muted small' }, games.length ? `${r.w} Siege · ${r.d} Remis · ${r.l} Niederlagen` : 'Noch keine gemeinsame Partie'),
          streakText ? h('div', { class: 'duel-streak' }, last === 1 ? '🔥 ' : '', streakText) : null),
        h('div', { class: 'duel-side' }, oppAvatar(them.user.name, false), h('b', {}, them.user.name, p?.online ? h('span', { class: 'online-dot', title: 'online' }) : null))),
      recent.length ? h('div', { class: 'duel-form', title: 'Letzte Ergebnisse (rechts = neueste)' }, recent.map((g) => h('span', { class: g.score === 1 ? 'f-w' : g.score === 0 ? 'f-l' : 'f-d' }, g.score === 1 ? 'S' : g.score === 0 ? 'N' : 'R'))) : null,
      h('div', { class: 'row-btns duel-actions' },
        p ? h('button', { class: 'btn primary', onclick: () => openChallengeDialog(p) }, icon('knight', 18), 'Herausfordern') : null,
        h('a', { class: 'btn', href: '#/online/statistik' }, icon('chart', 18), 'Meine Online-Statistik')),
      h('section', { class: 'card' }, h('h3', {}, icon('chart', 18), 'Wertungen'),
        h('div', { class: 'duel-ratings' }, h('span', {}, ''), h('b', {}, 'Du'), h('b', {}, them.user.name),
          ...Object.entries(CAT).flatMap(([k, l]) => [h('span', { class: 'muted' }, l), h('span', {}, me.ratings[k].n ? me.ratings[k].r : '–'), h('span', {}, them.ratings[k].n ? them.ratings[k].r : '–')]))),
      games.length ? h('section', { class: 'card' }, h('h3', {}, icon('target', 18), 'Bilanz im Detail'),
        wdlBar(wdl(games.filter((g) => g.color === 'w')), 'Du mit Weiß'), wdlBar(wdl(games.filter((g) => g.color === 'b')), 'Du mit Schwarz'),
        ...Object.entries(CAT).map(([k, l]) => wdlBar(wdl(games.filter((g) => g.cat === k)), l))) : null,
      games.length ? h('section', { class: 'card' }, h('h3', {}, icon('library', 18), 'Gemeinsame Partien'),
        h('div', { class: 'list' }, games.slice(0, 50).map((g) => h('a', { class: 'list-item', href: `#/online/${g.id}` },
          h('div', { class: `lead ${g.score === 1 ? 'g-green' : g.score === 0 ? 'g-red' : 'g-grey'}` }, g.score === 1 ? '1' : g.score === 0 ? '0' : '½'),
          h('div', { class: 'grow' }, h('b', {}, `${fmtDate(g.ended)} · du mit ${COLOR_NAME[g.color]}`), h('div', { class: 'muted small' }, `${tcLabel(g.tc)}${g.rated ? '' : ' · ungewertet'} · ${Math.ceil(g.moves / 2)} Züge${detectOpening(g.sans) ? ` · ${detectOpening(g.sans)}` : ''}`)),
          icon('next', 18, 'chev'))))) : null);
  }).catch((e) => { main.replaceChildren(h('p', { class: 'muted' }, e.message)); toast(e.message); });
}
