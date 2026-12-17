// Eltern-Ansicht: Gruppen-Admins sehen, wer wie viel trainiert und woran es hakt.
// Grundlage ist die Zusammenfassung, die jede App beim Synchronisieren mitschickt
// (Details nur, wenn das Mitglied sie nicht abgeschaltet hat).
import { h, icon, fmtDate, loading } from '../ui.js';
import { header } from '../components.js';
import { groupProgress, getGroups } from '../sync.js';
import { MOTIFS } from '../analysis.js';
import { LESSONS } from '../lessons.js';

const KIND = { puzzle: 'Puzzles', game: 'Partien', lesson: 'Lektionen', mistake: 'Fehler-Training', threat: 'Was droht?', opening: 'Eröffnungen', endgame: 'Endspiele', calc: 'Rechnen', vision: 'Brettvision', classic: 'Meisterpartien' };

function ago(ts) {
  if (!ts) return 'noch nie synchronisiert';
  const d = Math.floor((Date.now() - ts) / 86400000);
  return d <= 0 ? 'heute aktiv' : d === 1 ? 'gestern aktiv' : `vor ${d} Tagen aktiv`;
}

/** 14 kleine Balken: Trainingseinheiten pro Tag. */
function bars(recent) {
  const max = Math.max(1, ...recent);
  return h('div', { class: 'act-bars', role: 'img', 'aria-label': `Aktivität der letzten 14 Tage: ${recent.join(', ')}` },
    recent.map((n, i) => h('span', { class: n ? '' : 'zero', style: { height: `${Math.max(6, (n / max) * 100)}%`, '--i': i }, title: `${n} Einheiten` })));
}

function memberCard(m) {
  const s = m.summary || {};
  const card = h('section', { class: 'card member-card' });
  const name = h('div', { class: 'member-head' }, h('div', { class: 'avatar g-green' }, m.displayName.slice(0, 1).toUpperCase()),
    h('div', { class: 'grow' }, h('b', {}, m.displayName, m.me ? h('span', { class: 'muted small' }, ' (du)') : null), h('div', { class: 'muted small' }, ago(m.lastSync))),
    s.streak ? h('span', { class: 'chip g-gold' }, `🔥 ${s.streak} Tage`) : null);
  card.append(name);
  if (!m.summary) { card.append(h('p', { class: 'muted small' }, 'Noch keine Daten – das Mitglied synchronisiert, sobald es angemeldet ist und trainiert.')); return card; }
  const tile = (label, value, sub) => h('div', { class: 'stat-tile' }, h('span', { class: 'muted small' }, label), h('b', {}, value ?? '–'), sub ? h('span', { class: 'muted small' }, sub) : null);
  card.append(h('div', { class: 'member-stats' },
    tile('Puzzle-Wertung', s.puzzleRating, `${s.puzzlesSolved || 0} gelöst`),
    tile('Lektionen', `${s.lessonsDone || 0}/${LESSONS.length}`),
    tile('Elo (gewertet)', s.eloGames ? s.elo : null, s.eloGames ? `${s.eloGames} Partien` : 'noch keine'),
    tile('Aufgaben', m.tasks?.received ? `${m.tasks.solved}/${m.tasks.received}` : '–', 'gelöst'),
    m.onlineGames ? tile('Online', m.onlineRating, `${m.onlineGames} Partien`) : null));
  if (s.shareProgress === false) { card.append(h('p', { class: 'muted small' }, 'Weitere Details hat dieses Mitglied in seinen Einstellungen ausgeschaltet.')); return card; }
  if (s.recent?.length) {
    const week = Object.entries(s.week7 || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    card.append(h('div', { class: 'member-activity' },
      h('div', {}, h('div', { class: 'eyebrow' }, 'Letzte 14 Tage'), bars(s.recent)),
      h('div', { class: 'member-week' }, h('div', { class: 'eyebrow' }, 'Diese Woche'),
        week.length ? week.slice(0, 5).map(([k, n]) => h('div', { class: 'small' }, h('b', {}, n), ` ${KIND[k] || k}`)) : h('div', { class: 'muted small' }, 'noch nichts trainiert'))));
  }
  const notes = [];
  if (s.accuracy != null) notes.push(h('div', {}, icon('target', 15), ` Genauigkeit zuletzt ${s.accuracy} %${s.gamesWeek ? ` · ${s.gamesWeek} Partie${s.gamesWeek === 1 ? '' : 'n'} diese Woche` : ''}`));
  if (s.mistakesTotal) notes.push(h('div', {}, icon('refresh', 15), ` Fehler-Training: ${s.mistakesDue || 0} fällig, ${s.mistakesMastered || 0} von ${s.mistakesTotal} sitzen`));
  if (s.weak?.length) notes.push(h('div', { class: 'member-weak' }, icon('alert', 15), ' Häufigste Fehler: ', s.weak.map((k) => MOTIFS[k]?.label || k).join(' · ')));
  if (notes.length) card.append(h('div', { class: 'member-notes small' }, notes));
  if (s.weak?.[0] && MOTIFS[s.weak[0]]) card.append(h('p', { class: 'muted small member-tip' }, `Tipp zum Üben: ${MOTIFS[s.weak[0]].tip}`));
  return card;
}

export function renderGroupProgress(root, gid) {
  const main = h('main', { class: 'page narrow progress-page' }, loading(3));
  root.append(header('Fortschritt', { back: '#/freunde' }), main);
  Promise.all([groupProgress(gid), getGroups().catch(() => [])]).then(([rows, groups]) => {
    const g = groups.find((x) => x.id === gid);
    root.querySelector('.topbar h1').textContent = g ? `Fortschritt: ${g.name}` : 'Fortschritt';
    rows.sort((a, b) => (a.me - b.me) || (b.lastSync || 0) - (a.lastSync || 0));
    main.replaceChildren(
      h('p', { class: 'muted small' }, 'Diese Übersicht sehen nur Gruppen-Admins (z. B. Eltern). Jedes Mitglied kann die Details unter Einstellungen → Synchronisierung abschalten.'),
      ...rows.map(memberCard),
      h('p', { class: 'muted small center' }, `Stand: ${fmtDate(Date.now())} · Daten kommen bei jeder Synchronisierung der Mitglieder`));
  }).catch((e) => main.replaceChildren(h('section', { class: 'card' }, h('p', {}, e.message))));
}
