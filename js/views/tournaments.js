// Mini-Turniere in Gruppen (Jeder gegen jeden, Fernschach): Übersicht im Freunde-Tab und Turnierseite.
import { h, icon, toast, modal, fmtDate, loading } from '../ui.js';
import { header } from '../components.js';
import { tournamentApi } from '../sync.js';
import { refreshOnline } from '../online.js';
import { fmtLeft } from '../onlinegame.js';

const STATUS = { open: 'Anmeldung offen', running: 'läuft', finished: 'beendet', cancelled: 'abgebrochen' };
const myId = (t) => t.players.find((p) => p.me)?.id;
const turnIsMine = (t, g) => g.status === 'active' && (g.turn === 'w' ? g.white.id : g.black.id) === myId(t);

const leftText = (ms) => { const m = Math.max(0, Math.ceil(ms / 60000)); return m >= 1 ? `noch ${m} Min.` : 'letzte Sekunden'; };
function summary(t) {
  if (t.kind === 'arena') {
    if (t.status === 'open') return `⚡ Arena · ${t.tcLabel} · ${t.minutes} Min. · ${t.players.length} angemeldet`;
    if (t.status === 'running') return `⚡ Arena läuft · ${leftText(t.endsAt - t.serverNow)} · ${t.players.length} Spieler`;
  }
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
  const list = h('div', { class: 'list' }, loading());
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
  let group = groups[0].id; let days = 3; let double = false; let kind = 'rr'; let atc = '3+2'; let minutes = 30;
  const name = h('input', { class: 'select', type: 'text', maxlength: 40, placeholder: 'Name, z. B. Winterturnier', value: `Turnier ${new Date().toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}` });
  const seg = (opts, get, set) => { const el = h('div', { class: 'seg' }); const draw = () => el.replaceChildren(...opts.map(([v, l]) => h('button', { class: get() === v ? 'active' : '', onclick: () => { set(v); draw(); } }, l))); draw(); return el; };
  const rrBox = h('div', {},
    h('label', { class: 'muted small' }, 'Bedenkzeit pro Zug'), seg([[1, '1 Tag'], [2, '2 Tage'], [3, '3 Tage'], [7, '1 Woche']], () => days, (v) => { days = v; }),
    h('label', { class: 'muted small' }, 'Modus'), seg([[false, 'Jeder gegen jeden'], [true, 'Hin- und Rückrunde']], () => double, (v) => { double = v; }),
    h('p', { class: 'muted small' }, 'Als Fernschach: Sobald du startest, werden alle Partien angelegt – jeder spielt sie in seinem Tempo. Bis zu 10 Spieler.'));
  const arenaBox = h('div', { hidden: true },
    h('label', { class: 'muted small' }, 'Bedenkzeit'), seg([['3+2', '3 | 2'], ['5+0', '5 Min'], ['5+3', '5 | 3'], ['10+0', '10 Min']], () => atc, (v) => { atc = v; }),
    h('label', { class: 'muted small' }, 'Dauer'), seg([[15, '15 Min.'], [30, '30 Min.'], [45, '45 Min.'], [60, '1 Std.']], () => minutes, (v) => { minutes = v; }),
    h('p', { class: 'muted small' }, 'Live für alle gleichzeitig: Wer gerade frei ist, bekommt sofort den nächsten Gegner. Sieg 2 Punkte, Remis 1 – nach zwei Siegen in Folge zählt jeder Sieg doppelt 🔥. Wer Pause braucht, drückt „Pause“.'));
  const box = h('div', { class: 'tournament-form' },
    h('label', { class: 'muted small' }, 'Name'), name,
    groups.length > 1 ? [h('label', { class: 'muted small' }, 'Gruppe'), seg(groups.map((g) => [g.id, g.name]), () => group, (v) => { group = v; })] : null,
    h('label', { class: 'muted small' }, 'Art'), seg([['rr', 'Jeder gegen jeden'], ['arena', '⚡ Arena (live)']], () => kind, (v) => { kind = v; rrBox.hidden = v !== 'rr'; arenaBox.hidden = v !== 'arena'; }),
    rrBox, arenaBox);
  const ok = await modal('Neues Turnier', box, [{ label: 'Abbrechen', value: false }, { label: 'Anlegen', value: true, class: 'primary' }]);
  if (!ok) return;
  try { const t = await tournamentApi.create(kind === 'arena' ? { group, name: name.value.trim(), kind, tc: atc, minutes } : { group, name: name.value.trim(), days, double }); toast('Turnier angelegt – jetzt können sich alle anmelden'); location.hash = `#/turnier/${t.id}`; } catch (e) { toast(e.message); done?.(); }
}
/** Turnierseite: Tabelle, Partien, Anmelden/Starten */
export function renderTournament(root, id) {
  const main = h('main', { class: 'page narrow tournament-page' }, loading(4));
  root.append(header('Turnier', { back: '#/freunde' }), main);
  let destroyed = false;
  const act = (a, confirmText) => async () => {
    if (confirmText && !(await modal(confirmText[0], confirmText[1], [{ label: 'Abbrechen', value: false }, { label: confirmText[2], value: true, class: 'primary' }]))) return;
    try { await tournamentApi.act(id, a); if (a === 'start') refreshOnline(); load(); } catch (e) { toast(e.message); }
  };
  // ---------- Arena: Restzeit, Pause, Tabelle mit Serie, automatisch zur nächsten Partie ----------
  let knownGame = null; let arenaTimer = null;
  function drawArena(t) {
    if (t.myGame && t.myGame !== knownGame && t.status === 'running' && document.visibilityState === 'visible') { knownGame = t.myGame; refreshOnline(); location.hash = `#/online/${t.myGame}`; return; }
    knownGame = t.myGame;
    const offset = t.serverNow - Date.now();
    const left = h('b', {});
    const tick = () => { left.textContent = t.status === 'running' ? `noch ${fmtLeft(t.endsAt - (Date.now() + offset))}` : t.status === 'open' ? `${t.minutes} Min.` : 'beendet'; };
    tick(); clearInterval(arenaTimer); arenaTimer = setInterval(tick, 1000);
    const me = t.players.find((p) => p.me);
    main.replaceChildren(
      h('section', { class: 'card' },
        h('h2', { style: 'margin:0 0 4px' }, `⚡ ${t.name}`),
        h('div', { class: 'muted small' }, `${t.groupName} · Arena · ${t.tcLabel.replace('+', ' | ')} · ${STATUS[t.status]} · angelegt von ${t.createdBy.name}`),
        h('div', { class: 'arena-clock' }, icon('clock', 18), left),
        t.status === 'running' && me ? h('p', { class: 'small' }, t.myGame ? h('a', { class: 'btn primary', href: `#/online/${t.myGame}` }, icon('play', 16), 'Zu deiner Partie')
          : t.paused ? 'Du machst Pause – du bekommst keine neue Partie.' : h('span', {}, h('span', { class: 'spinner-inline' }), ' Suche Gegner … (bleib auf dieser Seite)')) : null,
        t.status === 'open' ? h('p', {}, `Angemeldet (${t.players.length}): ${t.players.map((p) => p.name + (p.me ? ' (du)' : '')).join(', ')}`) : null,
        h('div', { class: 'row-btns' },
          t.canJoin ? h('button', { class: 'btn primary', onclick: act('join') }, 'Mitmachen') : null,
          t.status === 'open' && t.joined ? h('button', { class: 'btn', onclick: act('leave') }, 'Abmelden') : null,
          t.status === 'running' && me ? h('button', { class: 'btn', onclick: act('pause') }, t.paused ? 'Weiterspielen' : 'Pause') : null,
          t.canStart ? h('button', { class: 'btn primary', onclick: act('start', ['Arena starten?', `${t.players.length} Spieler, ${t.minutes} Minuten. Wer auf der Turnierseite ist, bekommt sofort einen Gegner – Nachzügler können noch einsteigen.`, 'Starten']) }, icon('play', 16), 'Starten') : null,
          t.canCancel ? h('button', { class: 'btn ghost', onclick: act('cancel', ['Arena abbrechen?', 'Laufende Partien werden ohne Wertung beendet.', 'Abbrechen']) }, 'Abbrechen') : null),
        h('p', { class: 'muted small' }, 'Sieg 2, Remis 1, Niederlage 0. Nach zwei Siegen in Folge zählt jeder weitere Sieg doppelt 🔥 – bis zur nächsten Partie ohne Sieg. In der letzten Minute beginnen keine neuen Partien.')),
      t.status === 'open' ? null : h('div', { class: 'section-title' }, 'Tabelle'),
      t.status === 'open' ? null : h('section', { class: 'card' }, h('table', { class: 'table tournament-table arena-table' },
        h('tr', {}, h('th', {}, '#'), h('th', {}, 'Spieler'), h('th', {}, 'Pkt.'), h('th', {}, 'Partien')),
        t.table.map((r, i) => h('tr', { class: t.players.find((p) => p.id === r.id)?.me ? 'me' : '' },
          h('td', {}, t.status === 'finished' && i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`),
          h('td', {}, r.name, r.fire ? ' 🔥' : '', r.playing ? h('span', { class: 'muted small' }, ' · spielt') : null),
          h('td', {}, h('b', {}, String(r.points))),
          h('td', { class: 'arena-sheet small muted' }, r.sheet.join(' ') || '–'))))));
  }

  let fast = false;
  function draw(t) {
    fast = t.kind === 'arena' && t.status !== 'finished' && t.status !== 'cancelled';
    if (t.kind === 'arena') { drawArena(t); return; }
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
  // Arena: alle 3 s (zeigt dem Server auch, dass man bereit ist); sonst alle 30 s
  const timer = setInterval(() => { if (fast || Date.now() % 30000 < 3000) load(); }, 3000);
  return () => { destroyed = true; clearInterval(timer); clearInterval(arenaTimer); };
}
