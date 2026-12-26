// Eröffnungstrainer: Lernen (mit Pfeil + Erklärung) und Üben (aus dem Gedächtnis).
import { Chess } from '../vendor/chess.js';
import { counterVariants } from '../counters.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { LINES, getLine, strip } from '../openings.js';
import { store } from '../storage.js';
import { theoryFor } from '../openingtheory.js';
import { dueOpenings } from '../due.js';
import { askCoachCard } from './askcoach.js';

const OP_INTERVALS = [1, 3, 7, 16, 35, 90];

export { dueOpenings };

/** Passende Trainingslinie zu einer Partie (längste gemeinsame Zugfolge, mind. 4 Halbzüge). */
function lineFor(sans) {
  let best = null; let bestLen = 3;
  for (const l of LINES) {
    let n = 0;
    while (n < l.moves.length && n < sans.length && strip(l.moves[n][0]) === strip(sans[n])) n++;
    if (n > bestLen) { best = l; bestLen = n; }
  }
  return best;
}

/** Repertoire aus den eigenen Partien: Eröffnung + Farbe -> Bilanz. */
function repertoire() {
  const rows = {};
  for (const g of store.games()) {
    if (g.imported || !g.result || !g.opening) continue;
    const k = g.userColor + '|' + g.opening;
    const r = rows[k] = rows[k] || { color: g.userColor, name: g.opening, w: 0, d: 0, l: 0, n: 0, line: null, sans: g.sans };
    const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
    if (g.result === '1/2-1/2') r.d++; else if (won) r.w++; else r.l++;
    r.n++;
    r.line = r.line || lineFor(g.sans);
  }
  return Object.values(rows).sort((a, b) => b.n - a.n);
}

export function renderOpeningList(root) {
  const prog = store.openingProgress();
  const due = new Set(dueOpenings().map((l) => l.id));
  const rep = repertoire();
  const repCard = h('section', { class: 'card' }, h('h3', {}, icon('library', 18), 'Dein Repertoire'));
  if (!rep.length) repCard.append(h('p', { class: 'muted small' }, 'Sobald du ein paar Partien gespielt hast, siehst du hier, welche Eröffnungen du spielst und wie erfolgreich.'));
  else {
    for (const c of ['w', 'b']) {
      const mine = rep.filter((r) => r.color === c).slice(0, 5);
      if (!mine.length) continue;
      repCard.append(h('div', { class: 'section-title', style: { margin: '10px 0 6px' } }, c === 'w' ? 'Mit Weiß' : 'Mit Schwarz'));
      for (const r of mine) {
        const score = Math.round(((r.w + r.d / 2) / r.n) * 100);
        repCard.append(h('div', { class: 'rep-row' },
          h('div', { class: 'grow' }, h('b', {}, r.name), h('div', { class: 'muted small' }, `${r.n} Partie${r.n > 1 ? 'n' : ''} · +${r.w} =${r.d} −${r.l}`)),
          h('b', { class: 'rep-score', style: { color: score >= 60 ? 'var(--accent)' : score >= 40 ? 'var(--gold)' : 'var(--danger)' } }, `${score} %`),
          r.line ? h('a', { class: 'btn small', href: `#/opening/${r.line.id}?c=${r.color}` }, 'Üben') : null));
      }
    }
  }
  const lines = LINES.slice().sort((a, b) => (due.has(b.id) ? 1 : 0) - (due.has(a.id) ? 1 : 0));
  root.append(header('Eröffnungen', { back: '#/train' }),
    h('main', { class: 'page' },
      h('p', { class: 'muted' }, 'Lerne die wichtigsten Eröffnungen Zug für Zug – jeder Zug wird erklärt. Im Modus „Üben“ spielst du die Linie aus dem Gedächtnis; gelernte Linien werden in wachsenden Abständen wiederholt.'),
      h('a', { class: 'list-item', href: '#/repertoire', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-blue' }, icon('library', 18)), h('div', { class: 'grow' }, h('b', {}, 'Mein Repertoire aufbauen'), h('div', { class: 'muted small' }, 'Weiß, gegen 1.e4, gegen 1.d4 – mit Nebenvarianten und Wiederholung')), icon('next', 20, 'chev')),
      repCard,
      h('div', { class: 'section-title' }, due.size ? `Linien · ${due.size} zur Wiederholung fällig` : 'Linien'),
      h('div', { class: 'list' }, lines.map((l) => {
        const p = prog[l.id] || {};
        const stars = Math.min(3, p.perfect || 0);
        return h('a', { class: 'list-item', href: `#/opening/${l.id}${due.has(l.id) ? '?drill' : ''}` },
          h('div', { class: 'lead ' + (l.side === 'w' ? 'g-orange' : 'g-grey') }, h('span', { class: 'small' }, l.eco)),
          h('div', { class: 'grow' }, h('b', {}, l.name), h('div', { class: 'muted small' }, `${l.moves.length} Halbzüge · meist ${COLOR_NAME[l.side]}`),
            due.has(l.id) ? h('span', { class: 'due-chip' }, 'Wiederholen fällig') : p.due ? h('span', { class: 'muted small' }, `Nächste Wiederholung: ${new Date(p.due).toLocaleDateString('de-DE')}`) : null),
          h('div', { class: 'stars' }, '★'.repeat(stars) + '☆'.repeat(3 - stars)));
      }))));
}

export function renderOpeningTrainer(root, rawId) {
  const [id, query = ''] = rawId.split('?');
  const params = new URLSearchParams(query);
  const baseLine = getLine(id);
  if (!baseLine) { location.hash = '#/openings'; return () => {}; }
  // Konter-Linien haben Abzweigungen: Lernen mit wählbarer Variante, Üben mit zufälliger Variante.
  const variants = baseLine.branches?.length ? counterVariants(baseLine) : [baseLine];
  let vi = Math.min(variants.length - 1, +params.get('v') || 0);
  const fixedVariant = params.has('v');
  let line = variants[vi];
  let color = params.get('c') === 'b' || params.get('c') === 'w' ? params.get('c') : line.side;
  const theory = theoryFor(baseLine.id);
  // Erst die Theorie (warum die Eröffnung gut ist, Pläne, Fallen), dann Zug für Zug lernen, dann üben
  let mode = params.has('drill') ? 'drill' : theory && (params.has('theorie') || !store.openingProgress()[baseLine.id]?.done) ? 'theory' : 'learn';
  let idx = 0;
  let errors = 0;
  let timer = null;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: color, onMove });
  const info = h('div', { class: 'card' });
  const listEl = h('div', { class: 'card op-moves' });
  const ctrl = h('div', { class: 'card' });

  root.append(header(baseLine.name, { back: baseLine.id.startsWith('k-') ? `#/konter/${baseLine.id}` : '#/openings' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, ctrl, info, listEl)));

  function drawCtrl() {
    ctrl.innerHTML = '';
    const seg = (opts, cur, set) => h('div', { class: 'seg' }, opts.map(([v, l]) => h('button', { class: v === cur ? 'active' : '', onclick: () => { set(v); restart(); } }, l)));
    ctrl.append(h('p', { class: 'small' }, line.summary),
      seg([...(theory ? [['theory', 'Theorie']] : []), ['learn', 'Lernen'], ['drill', 'Üben']], mode, (v) => { mode = v; }),
      variants.length > 1 ? h('label', { class: 'variant-pick' }, h('span', { class: 'muted small' }, mode === 'drill' && !fixedVariant ? 'Variante (beim Üben zufällig):' : 'Variante:'),
        h('select', { class: 'select', onchange: (e) => { vi = +e.target.value; line = variants[vi]; restart(true); } },
          variants.map((v, i) => h('option', { value: i, selected: i === vi }, v.label)))) : null,
      seg([['w', 'Als Weiß'], ['b', 'Als Schwarz']], color, (v) => { color = v; board.setOrientation(v); }),
      baseLine.id.startsWith('k-') ? h('a', { class: 'btn small', href: `#/konter/${baseLine.id}` }, icon('flag', 16), 'Zur Übersicht (Stärken, Schwächen, Ausspielen)')
        : h('a', { class: 'btn small', href: '#/play', onclick: () => { store.saveSettings({ ...store.settings(), lastOpening: line.id, lastColor: color, lastHelp: true }); } }, icon('knight', 16), 'Mit dieser Eröffnung gegen den Computer'));
  }

  function chessAt(n) {
    const c = new Chess();
    for (let i = 0; i < n; i++) c.move(line.moves[i][0]);
    return c;
  }

  function moveOf(n) {
    const c = chessAt(n);
    const m = c.move(line.moves[n][0]);
    return { uci: m.from + m.to + (m.promotion || ''), san: m.san, m };
  }

  function restart(keepVariant = false) {
    clearTimeout(timer);
    // Üben: jedes Mal eine zufällige Variante (der Gegner weicht wie im echten Spiel ab)
    if (mode === 'drill' && variants.length > 1 && !keepVariant && !fixedVariant) { vi = Math.floor(Math.random() * variants.length); line = variants[vi]; }
    idx = 0; errors = 0;
    drawCtrl();
    step();
  }

  function drawList() {
    listEl.innerHTML = '';
    listEl.append(h('h4', {}, 'Zugfolge'));
    const wrap = h('div', { class: 'op-list' });
    line.moves.forEach(([san, expl], i) => {
      const shown = i < idx || mode === 'learn';
      wrap.append(h('div', { class: 'op-row' + (i === idx ? ' current' : '') + (i < idx ? ' done' : '') },
        h('span', { class: 'mno' }, i % 2 === 0 ? `${i / 2 + 1}.` : '…'),
        h('b', {}, shown ? sanDe(san) : '???'),
        i < idx ? h('span', { class: 'small muted' }, ' ' + expl) : null));
    });
    listEl.append(wrap);
    const cur = wrap.querySelector('.current');
    if (cur) requestAnimationFrame(() => { wrap.scrollTop = cur.offsetTop - wrap.offsetTop - 60; });
  }

  /** Theorie: Idee, warum gut, Pläne beider Seiten (eigene zuerst), worauf achten – mit der Stellung am Ende der Linie */
  function renderTheory() {
    const end = chessAt(line.moves.length);
    const lastM = moveOf(line.moves.length - 1).m;
    board.set(end, { lastMove: [lastM.from, lastM.to] });
    listEl.innerHTML = '';
    listEl.append(h('h4', {}, 'Die Linie mit Erklärungen'), h('div', { class: 'op-list' }, line.moves.map(([san, expl], i) => h('div', { class: 'op-row done' },
      h('span', { class: 'mno' }, i % 2 === 0 ? `${i / 2 + 1}.` : '…'), h('b', {}, sanDe(san)), h('span', { class: 'small muted' }, ' ' + expl)))));
    const other = color === 'w' ? 'b' : 'w';
    const ul = (items) => h('ul', { class: 'theory-list' }, items.map((t) => h('li', {}, t)));
    info.innerHTML = '';
    info.append(h('div', { class: 'theory' },
      h('h3', {}, icon('book', 18), 'Die Idee'), h('p', {}, theory.idea),
      h('h3', {}, icon('check', 18), 'Warum sie gut ist'), ul(theory.why),
      h('h3', {}, icon('target', 18), `Dein Plan als ${COLOR_NAME[color]}`), ul(theory.plans[color]),
      h('h3', {}, icon('knight', 18), `Was ${COLOR_NAME[other]} vorhat`), ul(theory.plans[other]),
      h('h3', {}, icon('alert', 18), 'Achtung'), ul(theory.watch),
      h('p', { class: 'muted small' }, 'Auf dem Brett: die Stellung am Ende der Linie.'),
      h('button', { class: 'btn primary', onclick: () => { mode = 'learn'; restart(); } }, icon('play', 18), 'Jetzt Zug für Zug lernen')),
    askCoachCard({ title: `Eröffnung: ${line.name}`, chips: ['Warum ist diese Eröffnung gut?', 'Was mache ich, wenn der Gegner abweicht?', 'Welche typischen Fehler gibt es?'],
      get: () => ({ text: `${theory.idea} Warum gut: ${theory.why.join(' ')} Pläne ${COLOR_NAME[color]}: ${theory.plans[color].join(' ')} Achtung: ${theory.watch.join(' ')}`, fen: end.fen(), extra: `Zugfolge: ${line.moves.map(([san]) => sanDe(san)).join(' ')}. Der Spieler hat ${COLOR_NAME[color]}.` }) }));
  }

  function step() {
    if (mode === 'theory') { renderTheory(); return; }
    const c = chessAt(idx);
    const last = idx > 0 ? moveOf(idx - 1) : null;
    drawList();
    info.innerHTML = '';
    if (idx >= line.moves.length) {
      board.set(c, { lastMove: last ? [last.m.from, last.m.to] : undefined });
      sound.good();
      const prog = store.openingProgress();
      const p = prog[baseLine.id] || { done: 0, perfect: 0 };
      p.done++;
      if (mode === 'drill' && errors === 0) p.perfect++;
      // Wiederholung in wachsenden Abständen (wie Karteikarten)
      if (mode === 'drill') {
        p.box = errors === 0 ? Math.min(OP_INTERVALS.length - 1, (p.box ?? -1) + 1) : 0;
        p.due = Date.now() + OP_INTERVALS[p.box] * 86400000;
      } else if (p.box == null) { p.box = 0; p.due = Date.now() + 86400000; }
      prog[baseLine.id] = p;
      store.saveOpeningProgress(prog);
      store.logActivity('opening');
      info.append(h('h3', {}, mode === 'drill' ? (errors ? `Geschafft – mit ${errors} Fehler(n)` : 'Perfekt aus dem Gedächtnis!') : 'Linie gelernt!'),
        h('p', {}, mode === 'learn' ? 'Jetzt im Modus „Üben“ ohne Hilfe wiederholen.' : `Nächste Wiederholung: ${new Date(p.due).toLocaleDateString('de-DE')}. Für 3 Sterne die Linie dreimal fehlerfrei spielen.`),
        h('button', { class: 'btn primary', onclick: () => { if (mode === 'learn') mode = 'drill'; restart(); } }, mode === 'learn' ? 'Jetzt üben' : 'Nochmal'));
      return;
    }
    const mover = c.turn();
    const [, expl] = line.moves[idx];
    const nm = moveOf(idx);
    if (mover !== color) {
      board.set(c, { lastMove: last ? [last.m.from, last.m.to] : undefined });
      info.append(h('p', { class: 'muted' }, 'Gegner zieht …'));
      timer = setTimeout(() => {
        playMoveSound(nm.m);
        idx++;
        step();
        info.prepend(h('p', { class: 'opp-note', html: `Gegner: <b>${sanDe(nm.san)}</b> – ${expl}` }));
      }, idx === 0 ? 500 : 650);
      return;
    }
    board.set(c, { lastMove: last ? [last.m.from, last.m.to] : undefined, interactive: color, shapes: mode === 'learn' ? [arrow(nm.uci, 'green')] : [] });
    if (mode === 'learn') info.append(h('p', { html: `Spiele <b>${sanDe(nm.san)}</b>: ${expl}` }));
    else info.append(h('p', {}, 'Dein Zug – welcher Zug gehört zur Linie?'));
  }

  function onMove({ from, to, promotion }) {
    const expected = moveOf(idx);
    const c = chessAt(idx);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { step(); return; }
    if (m.from + m.to + (m.promotion || '') === expected.uci) {
      playMoveSound(m);
      idx++;
      step();
      if (mode === 'drill') info.prepend(h('p', { class: 'ok-note', html: `<b>${sanDe(m.san)}</b> – ${line.moves[idx - 1][1]}` }));
    } else {
      errors++;
      sound.bad();
      board.set(c, { lastMove: [from, to] });
      info.innerHTML = '';
      info.append(h('p', { class: 'opp-note', html: `<b style="color:var(--danger)">${sanDe(m.san)}</b> gehört nicht zur Linie. Richtig ist <b>${sanDe(expected.san)}</b>: ${line.moves[idx][1]}` }));
      timer = setTimeout(() => {
        const c2 = chessAt(idx);
        board.set(c2, { interactive: color, shapes: [arrow(expected.uci, 'green')] });
      }, 900);
    }
  }

  restart();
  return () => { clearTimeout(timer); board.destroy(); };
}
