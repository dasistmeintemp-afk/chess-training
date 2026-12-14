// Konter-Training: Übersicht nach Gruppen (mit „triffst du oft“) und Detailseite mit Idee,
// Vor- und Nachteilen, Konter-Plan, Linie zum Nachspielen, Üben und Ausspielen gegen den Computer.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, sanDe, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';
import { COUNTERS, COUNTER_GROUPS, getCounter, counterStats } from '../counters.js';

const progressOf = (id) => store.openingProgress()[id] || null;
const uid = () => Math.random().toString(36).slice(2, 10);

/** Stand im Üben: gelernt / fällig / neu */
function badge(id) {
  const p = progressOf(id);
  if (!p) return null;
  if (p.due && p.due <= Date.now()) return h('span', { class: 'chip g-orange' }, 'fällig');
  return h('span', { class: 'chip g-green' }, '✓ geübt');
}

export function renderCounters(root) {
  const main = h('main', { class: 'page narrow counters-page' });
  root.append(header('Konter-Training', { back: '#/train' }), main);
  const stats = counterStats(store.games());
  const met = COUNTERS.filter((c) => stats[c.id]?.games).sort((a, b) => stats[b.id].games - stats[a.id].games);
  const search = h('input', { class: 'select', type: 'search', placeholder: 'Eröffnung suchen, z. B. London, Stafford, Sizilianisch …' });
  const listEl = h('div');
  const row = (c) => {
    const st = stats[c.id];
    return h('a', { class: 'list-item counter-row', href: `#/konter/${c.id}` },
      h('div', { class: 'lead ' + (c.side === 'w' ? 'g-orange' : 'g-grey') }, h('span', { class: 'small' }, c.eco)),
      h('div', { class: 'grow' }, h('b', {}, c.name),
        h('div', { class: 'muted small' }, `du spielst ${COLOR_NAME[c.side]}`, st ? ` · ${st.games}× in deinen Partien, ${Math.round((st.points / st.games) * 100)} % Punkte` : '')),
      badge(c.id), icon('next', 18, 'chev'));
  };
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const match = (c) => !q || `${c.name} ${c.eco} ${c.summary}`.toLowerCase().includes(q);
    const parts = [];
    if (!q && met.length) {
      parts.push(h('div', { class: 'section-title' }, 'Triffst du in deinen Partien'),
        h('div', { class: 'list' }, met.slice(0, 5).map(row)));
    }
    for (const [g, title] of COUNTER_GROUPS) {
      const items = COUNTERS.filter((c) => c.group === g && match(c));
      if (!items.length) continue;
      parts.push(h('div', { class: 'section-title' }, title), h('div', { class: 'list' }, items.map(row)));
    }
    if (!parts.length) parts.push(h('p', { class: 'muted' }, 'Nichts gefunden.'));
    listEl.replaceChildren(...parts);
  };
  search.addEventListener('input', draw);
  main.append(
    h('section', { class: 'card' },
      h('p', { style: 'margin-top:0' }, `${COUNTERS.length} Eröffnungen, die dir als Gegner begegnen: Was hat der Gegner vor, was ist daran stark, wo ist die Schwachstelle – und wie bestrafst du sie?`),
      h('p', { class: 'muted small' }, 'Jede Antwortlinie ist mit Stockfish geprüft. Geübte Linien kommen in wachsenden Abständen wieder.'),
      search),
    listEl);
  draw();
}

export function renderCounter(root, id) {
  const c = getCounter(id);
  if (!c) { location.hash = '#/konter'; return; }
  const main = h('main', { class: 'game-layout counter-detail' });
  root.append(header(c.name, { back: '#/konter' }), main);
  // Brett zeigt die Stellung nach der Eröffnung (die kennzeichnenden Züge); mit Zurück/Weiter durch die Linie
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: c.side });
  let ply = c.key;
  const moveInfo = h('div', { class: 'counter-move' });
  const show = () => {
    const ch = new Chess();
    for (const [san] of c.moves.slice(0, ply)) ch.move(san);
    const last = ply ? ch.history({ verbose: true }).at(-1) : null;
    board.set(ch, { lastMove: last ? [last.from, last.to] : undefined });
    const m = c.moves[ply - 1];
    const mover = ply % 2 === 1 ? 'w' : 'b';
    moveInfo.replaceChildren(ply === 0 ? h('span', { class: 'muted' }, 'Ausgangsstellung')
      : h('span', {}, h('b', {}, `${Math.ceil(ply / 2)}${mover === 'w' ? '.' : '…'} ${sanDe(m[0])} `), h('span', { class: mover === c.side ? 'you-tag' : 'opp-tag' }, mover === c.side ? 'du' : 'Gegner'), ` ${m[1]}`));
  };
  const nav = h('div', { class: 'controls' },
    h('button', { class: 'btn', onclick: () => { ply = 0; show(); } }, icon('first', 20), h('span', {}, 'Anfang')),
    h('button', { class: 'btn', onclick: () => { ply = Math.max(0, ply - 1); show(); } }, icon('back', 20), h('span', {}, 'Zurück')),
    h('button', { class: 'btn', onclick: () => { ply = Math.min(c.moves.length, ply + 1); show(); } }, icon('next', 20), h('span', {}, 'Weiter')),
    h('button', { class: 'btn', onclick: () => { ply = c.moves.length; show(); } }, icon('last', 20), h('span', {}, 'Ende')));
  const st = counterStats(store.games())[c.id];
  const playVsBot = () => {
    const s = store.settings();
    store.saveCurrentGame({
      id: uid(), startFen: new Chess().fen(), moves: [], sans: [], userColor: c.side, botId: s.lastBot && s.lastBot !== 'adaptive' ? s.lastBot : 'b5', rated: false,
      time: null, clocks: null, help: true, openingId: c.id, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null,
    });
    location.hash = '#/game';
  };
  const list = (items, cls) => h('ul', { class: 'pc-list ' + cls }, items.map((t) => h('li', {}, t)));
  main.append(
    h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost), moveInfo, nav),
    h('div', { class: 'side-col' },
      h('section', { class: 'card' },
        h('div', { class: 'muted small' }, `${c.eco} · gespielt von ${COLOR_NAME[c.by]} · du konterst mit ${COLOR_NAME[c.side]}`),
        h('p', {}, c.summary),
        st ? h('p', { class: 'muted small' }, `In deinen Partien: ${st.games}×, ${Math.round((st.points / st.games) * 100)} % Punkte.`) : null),
      h('section', { class: 'card pros-cons' },
        h('div', {}, h('h3', {}, icon('check', 16), ' Stärken der Eröffnung'), list(c.pros, 'pros')),
        h('div', {}, h('h3', {}, icon('alert', 16), ' Schwachstellen'), list(c.cons, 'cons'))),
      h('section', { class: 'card counter-plan' }, h('h3', {}, icon('target', 16), ' So konterst du'), h('p', {}, c.plan),
        c.trap ? h('a', { class: 'more-link', href: `#/trap/${c.trap}` }, 'Die passende Falle im Fallen-Kurs', icon('next', 14)) : null),
      h('section', { class: 'card' },
        h('div', { class: 'row-btns', style: 'margin-top:0' },
          h('a', { class: 'btn primary', href: `#/opening/${c.id}?c=${c.side}` }, icon('book', 16), 'Lernen'),
          h('a', { class: 'btn', href: `#/opening/${c.id}?c=${c.side}&drill` }, icon('target', 16), 'Üben'),
          h('button', { class: 'btn', onclick: playVsBot }, icon('knight', 16), 'Gegen Computer ausspielen')),
        h('p', { class: 'muted small' }, 'Beim Ausspielen eröffnet der Computer genau so, der Coach erklärt jeden Zug der Linie.'))));
  show();
  return () => board.destroy();
}
