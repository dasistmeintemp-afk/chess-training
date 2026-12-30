// Meine Partien: Archiv mit Filtern und Import von Lichess/chess.com
import { h, modal, fmtDate, COLOR_NAME, icon } from '../ui.js';
import { header, accColor } from '../components.js';
import { store } from '../storage.js';
import { getBot } from '../bots.js';
import { fetchLichess, fetchChessCom, saveImported, SITE_NAME } from '../gameimport.js';
import { pullAnalyses } from '../serveranalysis.js';

const GAME_KIND = (g) => (g.local ? 'local' : g.external ? 'extern' : g.imported ? 'import' : g.online || String(g.botId || '').startsWith('online:') ? 'online' : 'bot');
const GAME_FILTERS = [['all', 'Alle'], ['bot', 'Computer'], ['online', 'Online'], ['local', 'Zu zweit'], ['extern', 'Lichess & chess.com'], ['import', 'Importiert']];

/** Einstellungen: Benachrichtigungen (Web Push vom eigenen Server). */
/** Karte „Eigene Partien holen“: Lichess- oder chess.com-Name eingeben, letzte Partien importieren. */
function importCard(onDone) {
  const st = store.settings();
  let site = st.importSite || 'lichess';
  const nameIn = h('input', { class: 'select', placeholder: 'Benutzername', autocomplete: 'off', spellcheck: 'false', value: (site === 'lichess' ? st.importLichess : st.importChessCom) || '' });
  const count = h('select', { class: 'select', 'aria-label': 'Anzahl' }, [10, 20, 50].map((n) => h('option', { value: n, selected: n === (st.importCount || 20) }, `letzte ${n}`)));
  const status = h('div', { class: 'muted small import-status' });
  const seg = h('div', { class: 'seg small-seg' });
  const drawSeg = () => seg.replaceChildren(...[['lichess', 'Lichess'], ['chesscom', 'chess.com']].map(([k, l]) => h('button', { class: k === site ? 'active' : '', onclick: () => { site = k; const s2 = store.settings(); nameIn.value = (k === 'lichess' ? s2.importLichess : s2.importChessCom) || ''; drawSeg(); } }, l)));
  drawSeg();
  const go = async () => {
    const name = nameIn.value.trim();
    if (!/^[\w-]{2,30}$/.test(name)) { status.textContent = 'Bitte deinen Benutzernamen eingeben.'; return; }
    btn.disabled = true; status.replaceChildren(h('span', { class: 'spinner-inline' }), ` Lade Partien von ${SITE_NAME[site]} …`);
    try {
      const n = +count.value;
      const list = site === 'lichess' ? await fetchLichess(name, n) : await fetchChessCom(name, n);
      const added = saveImported(list);
      store.saveSettings({ ...store.settings(), importSite: site, importCount: n, [site === 'lichess' ? 'importLichess' : 'importChessCom']: name, importedAt: Date.now() });
      status.textContent = added ? `${added} neue Partie${added === 1 ? '' : 'n'} importiert. Dein Server analysiert sie im Hintergrund; Fehler landen im Fehler-Training.` : list.length ? 'Keine neuen Partien – alle schon importiert.' : 'Keine passenden Partien gefunden (nur normales Schach, mindestens 2 Züge je Seite).';
      if (added) { pullAnalyses().catch(() => {}); onDone(); }
    } catch (e) {
      status.textContent = e.message || 'Laden fehlgeschlagen.';
    } finally { btn.disabled = false; }
  };
  const btn = h('button', { class: 'btn primary', onclick: go }, icon('download', 18), 'Partien holen');
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('details', { class: 'card import-card', open: !store.games().some((g) => g.external) || undefined },
    h('summary', {}, h('b', {}, 'Eigene Partien von Lichess oder chess.com holen'), h('span', { class: 'muted small' }, ' – analysieren und Fehler üben')),
    seg, h('div', { class: 'import-row' }, nameIn, count, btn), status,
    h('p', { class: 'muted small' }, 'Es werden nur öffentliche Partien deines Kontos geladen (ohne Anmeldung, direkt von deinem Gerät). Gespeichert wird nur bei dir.'));
}
export function renderGames(root) {
  const list = h('div', { class: 'list' });
  let filter = store.settings().gamesFilter || 'all';
  const filterEl = h('div', { class: 'seg games-filter' });
  const draw = () => {
    list.replaceChildren();
    const all = store.games();
    const counts = { all: all.length };
    for (const g of all) counts[GAME_KIND(g)] = (counts[GAME_KIND(g)] || 0) + 1;
    if (filter !== 'all' && !counts[filter]) filter = 'all';
    filterEl.replaceChildren(...GAME_FILTERS.filter(([k]) => k === 'all' || counts[k]).map(([k, l]) => h('button', {
      class: k === filter ? 'active' : '', onclick: () => { filter = k; store.saveSettings({ ...store.settings(), gamesFilter: k }); draw(); },
    }, l, h('span', { class: 'muted small' }, ` ${counts[k] || 0}`))));
    filterEl.hidden = Object.keys(counts).length <= 2; // nur eine Art -> kein Filter nötig
    const games = filter === 'all' ? all : all.filter((g) => GAME_KIND(g) === filter);
    if (!games.length) list.append(h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'Noch keine Partien.'), h('a', { class: 'btn primary', href: '#/play' }, 'Partie spielen')));
    for (const g of games) {
      const bot = getBot(g.botId);
      const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
      const draw_ = g.result === '1/2-1/2';
      const lead = g.local ? h('div', { class: 'lead g-gold' }, icon('users', 18)) : g.imported && !g.external ? h('div', { class: 'lead g-grey' }, icon('upload', 18))
        : h('div', { class: 'lead ' + (draw_ ? 'g-grey' : won ? 'g-green' : 'g-red') }, draw_ ? '½' : won ? icon('check', 20) : icon('x', 20));
      const acc = g.analysis?.accuracy?.[g.userColor];
      list.append(h('div', { class: 'list-item' }, lead,
        h('a', { href: `#/review/${g.id}`, class: 'grow' },
          h('div', {}, h('b', {}, g.self ? 'Gegen dich selbst' : g.local ? `${g.players.w} – ${g.players.b}` : g.external ? `vs. ${g.opponent}` : g.imported ? 'Importierte Partie' : `vs. ${bot.name} (${bot.elo})`), g.external ? h('span', { class: 'muted small' }, ` · ${SITE_NAME[g.external]}`) : '', g.help ? h('span', { class: 'muted small' }, ' · Coach') : '', GAME_KIND(g) === 'online' ? h('span', { class: 'muted small' }, ' · Online') : ''),
          h('div', { class: 'muted small' }, `${fmtDate(g.startedAt)} · ${g.local ? `Zu zweit · ${g.result === '1/2-1/2' ? 'Remis' : g.result === '1-0' ? `${g.players.w} gewinnt` : `${g.players.b} gewinnt`}` : COLOR_NAME[g.userColor]} · ${Math.ceil(g.moves.length / 2)} Züge${g.reason ? ' · ' + g.reason : ''}`),
          h('div', { class: 'muted small' }, g.opening || '', g.ratingChange != null ? h('span', { class: 'rc ' + (g.ratingChange >= 0 ? 'up' : 'down') }, ` · ${g.ratingChange >= 0 ? '+' : ''}${g.ratingChange} Elo`) : null)),
        acc != null ? h('div', { class: 'game-acc' }, h('b', { style: { color: accColor(acc) } }, acc.toFixed(0) + '%'),
          !g.local && g.analysis?.rating?.[g.userColor] ? h('span', { class: 'muted small', title: 'Gespielte Stärke (geschätzt)' }, `≈ ${g.analysis.rating[g.userColor]}`) : null)
          : h('span', { class: 'muted small' }, 'neu'),
        h('button', {
          class: 'icon-btn', 'aria-label': 'Löschen',
          onclick: async () => { if (await modal('Partie löschen?', '', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { store.deleteGame(g.id); draw(); } },
        }, icon('trash', 18))));
    }
  };
  draw();
  root.append(header('Meine Partien', { back: '#/train' }), h('main', { class: 'page narrow' }, importCard(() => draw()), filterEl, list));
}
