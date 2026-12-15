// Konter-Training: Übersicht nach Gruppen (mit „triffst du oft“) und Detailseite mit Idee,
// Vor- und Nachteilen, Konter-Plan, Linie zum Nachspielen, Üben und Ausspielen gegen den Computer.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, sanDe, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';
import { COUNTERS, COUNTER_GROUPS, getCounter, counterStats, counterVariants, counterVerdict } from '../counters.js';

const progressOf = (id) => store.openingProgress()[id] || null;
const FREQ = { 3: 'häufig', 2: 'gelegentlich', 1: 'selten' };
const verdictChip = (c) => { const v = counterVerdict(c); return v ? h('span', { class: `verdict v-${v.key}` }, v.label) : null; };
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
        h('div', { class: 'muted small' }, `du spielst ${COLOR_NAME[c.side]} · ${FREQ[c.freq]}`, st ? ` · ${st.games}× in deinen Partien, ${Math.round((st.points / st.games) * 100)} % Punkte` : ''),
        h('div', { class: 'row-chips' }, verdictChip(c), c.freq === 3 ? h('span', { class: 'verdict v-freq' }, 'häufig') : null)),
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
      const items = COUNTERS.filter((c) => c.group === g && match(c)).sort((a, b) => b.freq - a.freq); // häufige zuerst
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
      h('a', { class: 'list-item counter-basics', href: '#/lesson/counter-principles' }, h('div', { class: 'lead g-teal' }, icon('cap', 18)),
        h('div', { class: 'grow' }, h('b', {}, 'Erst die Grundlagen: worauf du achten musst'), h('div', { class: 'muted small' }, 'Die vier Fragen nach jedem Eröffnungszug, frühe Dame bestrafen, Gambits richtig behandeln')),
        icon('next', 18, 'chev')),
      h('p', { class: 'muted small' }, 'Jede Antwortlinie und jede Abzweigung ist mit Stockfish geprüft. Beim Üben weicht der Gegner zufällig ab; geübte Eröffnungen kommen in wachsenden Abständen wieder.'),
      h('div', { class: 'verdict-legend muted small' }, h('span', { class: 'verdict v-punish' }, 'Bestrafbar'), ' unkorrekt · ', h('span', { class: 'verdict v-edge' }, 'Riskant'), ' Vorteil möglich · ', h('span', { class: 'verdict v-equal' }, 'Ausgeglichen'), ' Ziel: Ausgleich'),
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
  const variants = counterVariants(c);
  let vi = 0; let line = variants[0];
  let ply = c.key;
  const moveInfo = h('div', { class: 'counter-move' });
  const show = () => {
    const ch = new Chess();
    for (const [san] of line.moves.slice(0, ply)) ch.move(san);
    const last = ply ? ch.history({ verbose: true }).at(-1) : null;
    board.set(ch, { lastMove: last ? [last.from, last.to] : undefined });
    const m = line.moves[ply - 1];
    const mover = ply % 2 === 1 ? 'w' : 'b';
    moveInfo.replaceChildren(ply === 0 ? h('span', { class: 'muted' }, 'Ausgangsstellung')
      : h('span', {}, h('b', {}, `${Math.ceil(ply / 2)}${mover === 'w' ? '.' : '…'} ${sanDe(m[0])} `), h('span', { class: mover === c.side ? 'you-tag' : 'opp-tag' }, mover === c.side ? 'du' : 'Gegner'), ` ${m[1]}`));
  };
  const nav = h('div', { class: 'controls' },
    h('button', { class: 'btn', onclick: () => { ply = 0; show(); } }, icon('first', 20), h('span', {}, 'Anfang')),
    h('button', { class: 'btn', onclick: () => { ply = Math.max(0, ply - 1); show(); } }, icon('back', 20), h('span', {}, 'Zurück')),
    h('button', { class: 'btn', onclick: () => { ply = Math.min(line.moves.length, ply + 1); show(); } }, icon('next', 20), h('span', {}, 'Weiter')),
    h('button', { class: 'btn', onclick: () => { ply = line.moves.length; show(); } }, icon('last', 20), h('span', {}, 'Ende')));
  const variantSeg = h('div', { class: 'variant-list' });
  const drawVariants = () => variantSeg.replaceChildren(...variants.map((v, i) => h('button', { class: 'btn small' + (i === vi ? ' primary' : ''), onclick: () => {
    vi = i; line = variants[i];
    ply = i === 0 ? c.key : c.branches[i - 1].at + 1; // bei einer Abzweigung direkt den abweichenden Zug zeigen
    drawVariants(); show(); learnLink.href = `#/opening/${c.id}?c=${c.side}&v=${vi}`;
  } }, v.label)));
  const st = counterStats(store.games())[c.id];
  const playVsBot = () => {
    const s = store.settings();
    store.saveCurrentGame({
      id: uid(), startFen: new Chess().fen(), moves: [], sans: [], userColor: c.side, botId: s.lastBot && s.lastBot !== 'adaptive' ? s.lastBot : 'b5', rated: false,
      // gewählte Variante, sonst eine zufällige (wie ein echter Gegner)
      time: null, clocks: null, help: true, openingId: `${c.id}~${vi || Math.floor(Math.random() * variants.length)}`, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null,
    });
    location.hash = '#/game';
  };
  const list = (items, cls) => h('ul', { class: 'pc-list ' + cls }, items.map((t) => h('li', {}, t)));
  const verdict = counterVerdict(c);
  const learnLink = h('a', { class: 'btn primary', href: `#/opening/${c.id}?c=${c.side}&v=0` }, icon('book', 16), 'Lernen');
  main.append(
    h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost), moveInfo, nav,
      h('div', { class: 'section-title' }, 'Varianten'), variantSeg),
    h('div', { class: 'side-col' },
      h('section', { class: 'card' },
        h('div', { class: 'muted small' }, `${c.eco} · gespielt von ${COLOR_NAME[c.by]} · du konterst mit ${COLOR_NAME[c.side]}`),
        h('p', {}, c.summary),
        verdict ? h('div', { class: 'verdict-box' }, h('span', { class: `verdict v-${verdict.key}` }, verdict.label), h('span', { class: 'small' }, ` ${verdict.text} (Stockfish nach der Hauptlinie: ${verdict.pct} % Gewinnchance für dich)`)) : null,
        st ? h('p', { class: 'muted small' }, `In deinen Partien: ${st.games}×, ${Math.round((st.points / st.games) * 100)} % Punkte.`) : null),
      h('section', { class: 'card pros-cons' },
        h('div', {}, h('h3', {}, icon('check', 16), ' Stärken der Eröffnung'), list(c.pros, 'pros')),
        h('div', {}, h('h3', {}, icon('alert', 16), ' Schwachstellen'), list(c.cons, 'cons'))),
      c.beware.length ? h('section', { class: 'card beware' }, h('h3', {}, icon('alert', 16), ' Vorsicht'), list(c.beware, 'cons')) : null,
      h('section', { class: 'card counter-plan' }, h('h3', {}, icon('target', 16), ' So konterst du'), h('p', {}, c.plan),
        c.trap ? h('a', { class: 'more-link', href: `#/trap/${c.trap}` }, 'Die passende Falle im Fallen-Kurs', icon('next', 14)) : null),
      h('section', { class: 'card' },
        h('div', { class: 'row-btns', style: 'margin-top:0' },
          learnLink,
          h('a', { class: 'btn', href: `#/opening/${c.id}?c=${c.side}&drill` }, icon('target', 16), 'Üben (alle Varianten)'),
          h('button', { class: 'btn', onclick: playVsBot }, icon('knight', 16), 'Gegen Computer ausspielen')),
        h('p', { class: 'muted small' }, 'Beim Ausspielen eröffnet der Computer genau so (in der gewählten oder einer zufälligen Variante), der Coach erklärt jeden Zug der Linie.'))));
  drawVariants();
  show();
  return () => board.destroy();
}
