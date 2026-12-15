// Mini-Turniere in Gruppen (Jeder gegen jeden, Fernschach): Übersicht im Freunde-Tab und Turnierseite.
import { h, icon, toast, modal, fmtDate } from '../ui.js';
import { header } from '../components.js';
import { tournamentApi } from '../sync.js';
import { refreshOnline } from '../online.js';

const STATUS = { open: 'Anmeldung offen', running: 'läuft', finished: 'beendet', cancelled: 'abgebrochen' };
const myId = (t) => t.players.find((p) => p.me)?.id;
const turnIsMine = (t, g) => g.status === 'active' && (g.turn === 'w' ? g.white.id : g.black.id) === myId(t);

function summary(t) {
  if (t.status === 'open') return `${t.players.length} angemeldet · ${t.days} ${t.days === 1 ? 'Tag' : 'Tage'} pro Zug${t.double ? ' · Hin- und Rückrunde' : ''}`;
  if (t.status === 'running') {
    const mine = t.games.filter((g) => turnIsMine(t, g)).length;
    return `${t.done} von ${t.games.length} Partien fertig${mine ? ` · du bist ${mine}× am Zug` : ''}`;
  }
  if (t.status === 'finished') return `Sieger: ${t.table[0]?.name || '–'} (${fmtPts(t.table[0]?.points || 0)} Punkte)`;
  return STATUS[t.status] || t.status;
}
const fmtPts = (p) => String(p).replace('.5', '½').replace(/^0½$/, '½');

/** Abschnitt „Turniere“ für den Freunde-Tab */
export function tournamentsSection(getGroups) {
  const list = h('div', { class: 'list' }, h('p', { class: 'muted small' }, 'Lade …'));
  const el = h('div', {},
    h('div', { class: 'section-title title-row' }, h('span', {}, 'Turniere'), h('button', { class: 'more-link link-btn', onclick: () => createDialog(getGroups(), load) }, icon('plus', 14), 'Neues Turnier')),
    list);
  function load() {
    tournamentApi.list().then((ts) => {
      list.replaceChildren(...(ts.length ? ts.map((t) => h('a', { class: 'list-item tournament-row' + (t.status === 'running' && t.games.some((g) => turnIsMine(t, g)) ? ' attention' : ''), href: `#/turnier/${t.id}` },
        h('div', { class: 'lead ' + (t.status === 'finished' ? 'g-gold' : t.status === 'open' ? 'g-blue' : 'g-green') }, icon('trophy', 18)),
        h('div', { class: 'grow' }, h('b', {}, t.name), h('div', { class: 'muted small' }, `${t.groupName} · ${STATUS[t.status]} · ${summary(t)}`)),
        t.canJoin ? h('button', { class: 'btn small primary', onclick: (e) => { e.preventDefault(); tournamentApi.act(t.id, 'join').then(() => { toast(`Angemeldet für „${t.name}“`); load(); }).catch((err) => toast(err.message)); } }, 'Mitmachen') : icon('next', 18, 'chev')))
        : [h('p', { class: 'muted small' }, 'Noch kein Turnier. Lege eins an: Jeder spielt gegen jeden, als Fernschach in eurem Tempo.')]));
    }).catch((e) => list.replaceChildren(h('p', { class: 'muted small' }, e.message)));
  }
  load();
  return { el, load };
}

async function createDialog(groups, done) {
  if (!groups.length) { toast('Du bist in keiner Gruppe.'); return; }
  let group = groups[0].id; let days = 3; let double = false;
  const name = h('input', { class: 'select', type: 'text', maxlength: 40, placeholder: 'Name, z. B. Winterturnier', value: `Turnier ${new Date().toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}` });
  const seg = (opts, get, set) => { const el = h('div', { class: 'seg' }); const draw = () => el.replaceChildren(...opts.map(([v, l]) => h('button', { class: get() === v ? 'active' : '', onclick: () => { set(v); draw(); } }, l))); draw(); return el; };
  const box = h('div', { class: 'tournament-form' },
    h('label', { class: 'muted small' }, 'Name'), name,
    groups.length > 1 ? [h('label', { class: 'muted small' }, 'Gruppe'), seg(groups.map((g) => [g.id, g.name]), () => group, (v) => { group = v; })] : null,
    h('label', { class: 'muted small' }, 'Bedenkzeit pro Zug'), seg([[1, '1 Tag'], [2, '2 Tage'], [3, '3 Tage'], [7, '1 Woche']], () => days, (v) => { days = v; }),
    h('label', { class: 'muted small' }, 'Modus'), seg([[false, 'Jeder gegen jeden'], [true, 'Hin- und Rückrunde']], () => double, (v) => { double = v; }),
    h('p', { class: 'muted small' }, 'Wer mitmachen will, meldet sich im Freunde-Tab an. Sobald du startest, werden alle Partien angelegt – jeder spielt sie in seinem Tempo. Bis zu 10 Spieler.'));
  const ok = await modal('Neues Turnier', box, [{ label: 'Abbrechen', value: false }, { label: 'Anlegen', value: true, class: 'primary' }]);
  if (!ok) return;
  try { const t = await tournamentApi.create({ group, name: name.value.trim(), days, double }); toast('Turnier angelegt – jetzt können sich alle anmelden'); location.hash = `#/turnier/${t.id}`; } catch (e) { toast(e.message); done?.(); }
}

/** Turnierseite: Tabelle, Partien, Anmelden/Starten */
export function renderTournament(root, id) {
  const main = h('main', { class: 'page narrow tournament-page' }, h('p', { class: 'muted' }, 'Lade …'));
  root.append(header('Turnier', { back: '#/freunde' }), main);
  let destroyed = false;
  const act = (a, confirmText) => async () => {
    if (confirmText && !(await modal(confirmText[0], confirmText[1], [{ label: 'Abbrechen', value: false }, { label: confirmText[2], value: true, class: 'primary' }]))) return;
    try { await tournamentApi.act(id, a); if (a === 'start') refreshOnline(); load(); } catch (e) { toast(e.message); }
  };
  function draw(t) {
    const rounds = [...new Set(t.games.map((g) => g.round))];
    const result = (g) => (g.status === 'finished' ? g.result.replace('1/2-1/2', '½–½').replace('-', '–') : g.status === 'active' ? (turnIsMine(t, g) ? 'du bist am Zug' : `${g.turn === 'w' ? g.white.name : g.black.name} am Zug`) : 'abgebrochen');
    main.replaceChildren(
      h('section', { class: 'card' },
        h('h2', { style: 'margin:0 0 4px' }, t.name),
        h('div', { class: 'muted small' }, `${t.groupName} · ${STATUS[t.status]} · ${t.days} ${t.days === 1 ? 'Tag' : 'Tage'} pro Zug · ${t.double ? 'Hin- und Rückrunde' : 'jeder gegen jeden'} · angelegt von ${t.createdBy.name}${t.started ? ` · gestartet ${fmtDate(t.started)}` : ''}`),
        t.status === 'open' ? h('p', {}, `Angemeldet (${t.players.length}): ${t.players.map((p) => p.name + (p.me ? ' (du)' : '')).join(', ')}`) : null,
        h('div', { class: 'row-btns' },
          t.canJoin ? h('button', { class: 'btn primary', onclick: act('join') }, 'Mitmachen') : null,
          t.status === 'open' && t.joined ? h('button', { class: 'btn', onclick: act('leave') }, 'Abmelden') : null,
          t.canStart ? h('button', { class: 'btn primary', onclick: act('start', ['Turnier starten?', `${t.players.length} Spieler, ${t.double ? t.players.length * (t.players.length - 1) : (t.players.length * (t.players.length - 1)) / 2} Partien. Danach kann sich niemand mehr anmelden.`, 'Starten']) }, icon('play', 16), 'Starten') : null,
          t.canCancel ? h('button', { class: 'btn ghost', onclick: act('cancel', ['Turnier abbrechen?', 'Laufende Partien werden ohne Wertung beendet.', 'Abbrechen']) }, 'Turnier abbrechen') : null)),
      t.status === 'open' ? null : h('div', { class: 'section-title' }, 'Tabelle'),
      t.status === 'open' ? null : h('section', { class: 'card' }, h('table', { class: 'table tournament-table' },
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Spieler'), h('th', {}, 'Pkt.'), h('th', {}, 'Part.'), h('th', {}, 'S/R/N'), h('th', { title: 'Sonneborn-Berger-Wertung (Feinwertung)' }, 'SB')),
        t.table.map((r, i) => h('tr', { class: t.players.find((p) => p.id === r.id)?.me ? 'me' : '' },
          h('td', {}, t.status === 'finished' && i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`), h('td', {}, r.name), h('td', {}, h('b', {}, fmtPts(r.points))), h('td', {}, `${r.played}/${t.double ? (t.players.length - 1) * 2 : t.players.length - 1}`),
          h('td', {}, `${r.w}/${r.d}/${r.l}`), h('td', {}, fmtPts(Math.round(r.sb * 2) / 2)))))),
      ...rounds.flatMap((r) => [h('div', { class: 'section-title' }, `Runde ${r}`), h('div', { class: 'list' }, t.games.filter((g) => g.round === r).map((g) => {
        const row = [h('div', { class: 'grow' }, h('b', {}, `${g.white.name} – ${g.black.name}`), h('div', { class: 'muted small' }, `${result(g)}${g.plies ? ` · ${Math.ceil(g.plies / 2)} ${Math.ceil(g.plies / 2) === 1 ? 'Zug' : 'Züge'}` : ''}`))];
        return g.mine ? h('a', { class: 'list-item' + (turnIsMine(t, g) ? ' attention' : ''), href: `#/online/${g.id}` }, ...row, icon('next', 18, 'chev')) : h('div', { class: 'list-item' }, ...row);
      }))]));
  }
  function load() { tournamentApi.get(id).then((t) => { if (!destroyed) draw(t); }).catch((e) => { if (!destroyed) main.replaceChildren(h('section', { class: 'card' }, h('p', {}, e.message))); }); }
  load();
  const timer = setInterval(load, 30000);
  return () => { destroyed = true; clearInterval(timer); };
}
