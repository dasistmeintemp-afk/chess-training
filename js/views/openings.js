// Eröffnungstrainer: Lernen (mit Pfeil + Erklärung) und Üben (aus dem Gedächtnis).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { LINES, getLine } from '../openings.js';
import { store } from '../storage.js';

export function renderOpeningList(root) {
  const prog = store.openingProgress();
  root.append(header('Eröffnungen', { back: '#/train' }),
    h('main', { class: 'page' },
      h('p', { class: 'muted' }, 'Lerne die wichtigsten Eröffnungen Zug für Zug – jeder Zug wird erklärt. Im Modus „Üben“ spielst du die Linie aus dem Gedächtnis. Tipp: Im Spiel gegen den Computer kannst du eine Eröffnung vorgeben und der Coach begleitet dich.'),
      h('div', { class: 'list' }, LINES.map((l) => {
        const p = prog[l.id] || {};
        const stars = Math.min(3, p.perfect || 0);
        return h('a', { class: 'list-item', href: `#/opening/${l.id}` },
          h('div', { class: 'lead ' + (l.side === 'w' ? 'g-orange' : 'g-grey') }, h('span', { class: 'small' }, l.eco)),
          h('div', { class: 'grow' }, h('b', {}, l.name), h('div', { class: 'muted small' }, `${l.eco} · ${l.moves.length} Halbzüge · meist ${COLOR_NAME[l.side]}`)),
          h('div', { class: 'stars' }, '★'.repeat(stars) + '☆'.repeat(3 - stars)));
      }))));
}

export function renderOpeningTrainer(root, id) {
  const line = getLine(id);
  if (!line) { location.hash = '#/openings'; return () => {}; }
  let color = line.side;
  let mode = 'learn';
  let idx = 0;
  let errors = 0;
  let timer = null;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: color, onMove });
  const info = h('div', { class: 'card' });
  const listEl = h('div', { class: 'card op-moves' });
  const ctrl = h('div', { class: 'card' });

  root.append(header(line.name, { back: '#/openings' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, ctrl, info, listEl)));

  function drawCtrl() {
    ctrl.innerHTML = '';
    const seg = (opts, cur, set) => h('div', { class: 'seg' }, opts.map(([v, l]) => h('button', { class: v === cur ? 'active' : '', onclick: () => { set(v); restart(); } }, l)));
    ctrl.append(h('p', { class: 'small' }, line.summary),
      seg([['learn', 'Lernen'], ['drill', 'Üben']], mode, (v) => { mode = v; }),
      seg([['w', 'Als Weiß'], ['b', 'Als Schwarz']], color, (v) => { color = v; board.setOrientation(v); }),
      h('a', { class: 'btn small', href: '#/play', onclick: () => { store.saveSettings({ ...store.settings(), lastOpening: line.id, lastColor: color, lastHelp: true }); } }, icon('knight', 16), 'Mit dieser Eröffnung gegen den Computer'));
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

  function restart() {
    clearTimeout(timer);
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

  function step() {
    const c = chessAt(idx);
    const last = idx > 0 ? moveOf(idx - 1) : null;
    drawList();
    info.innerHTML = '';
    if (idx >= line.moves.length) {
      board.set(c, { lastMove: last ? [last.m.from, last.m.to] : undefined });
      sound.good();
      const prog = store.openingProgress();
      const p = prog[line.id] || { done: 0, perfect: 0 };
      p.done++;
      if (mode === 'drill' && errors === 0) p.perfect++;
      prog[line.id] = p;
      store.saveOpeningProgress(prog);
      store.logActivity('opening');
      info.append(h('h3', {}, mode === 'drill' ? (errors ? `Geschafft – mit ${errors} Fehler(n)` : 'Perfekt aus dem Gedächtnis!') : 'Linie gelernt!'),
        h('p', {}, mode === 'learn' ? 'Jetzt im Modus „Üben“ ohne Hilfe wiederholen.' : 'Für 3 Sterne die Linie dreimal fehlerfrei spielen.'),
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

  drawCtrl();
  step();
  return () => { clearTimeout(timer); board.destroy(); };
}
