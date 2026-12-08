// Endspiel-Training gegen volle Engine-Stärke.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, toast, sanDe, playMoveSound, sound, COLOR_NAME } from '../ui.js';
import { header, MoveList } from '../components.js';
import { ENDGAMES } from '../endgames.js';
import { store } from '../storage.js';
import { getEngine, formatScore } from '../engine.js';
import { pvToSan, uciToSan, describeMove, sentence } from '../explain.js';

export function renderEndgameList(root) {
  const prog = store.endgameProgress();
  root.append(header('Endspiele', { back: '#/train' }),
    h('main', { class: 'page' },
      h('p', { class: 'muted' }, 'Spiele wichtige Endspiele gegen Stockfish in voller Stärke. Ziel: gewinnen (Matt setzen) oder das Remis halten.'),
      h('div', { class: 'list' }, ENDGAMES.map((e) => h('a', { class: 'list-item', href: `#/endgame/${e.id}` },
        h('div', { class: 'lead ' + (e.goal === 'win' ? 'g-purple' : 'g-teal') }, icon(e.goal === 'win' ? 'crown' : 'target', 18)),
        h('div', { class: 'grow' }, h('b', {}, e.name), h('div', { class: 'muted small' }, `${e.goal === 'win' ? 'Ziel: Gewinnen' : 'Ziel: Remis halten'} · Stufe ${e.level}/5`)),
        prog[e.id]?.solved ? h('div', { class: 'lead g-green' }, icon('check', 18)) : icon('next', 20, 'chev'))))));
}

export function renderEndgame(root, id) {
  const eg = ENDGAMES.find((e) => e.id === id);
  if (!eg) { location.hash = '#/endgames'; return () => {}; }
  const startTurn = new Chess(eg.fen).turn();
  const userColor = eg.side || startTurn;
  const engine = getEngine();
  let moves = []; let destroyed = false; let over = false; let thinking = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: userColor, onMove });
  const info = h('div', { class: 'card' });
  const ml = new MoveList({ startMoveNo: +eg.fen.split(' ')[5] || 1, startColor: startTurn });

  root.append(header(eg.name, { back: '#/endgames' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost),
        h('div', { class: 'controls' },
          h('button', { class: 'btn', onclick: hint }, icon('bulb', 20), h('span', {}, 'Tipp')),
          h('button', { class: 'btn', onclick: undo }, icon('undo', 20), h('span', {}, 'Zurück')),
          h('button', { class: 'btn', onclick: () => { moves = []; over = false; update(); maybeEngine(); } }, icon('refresh', 20), h('span', {}, 'Neustart')))),
      h('div', { class: 'side-col' },
        h('div', { class: 'card' }, h('b', {}, eg.goal === 'win' ? `Ziel: Mit ${COLOR_NAME[userColor]} gewinnen` : `Ziel: Mit ${COLOR_NAME[userColor]} Remis halten`), h('p', { class: 'small' }, eg.tip)),
        info, h('div', { class: 'card' }, ml.el))));

  const chess = () => { const c = new Chess(eg.fen); for (const u of moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; };

  function update(shapes = []) {
    const c = chess();
    const last = moves.at(-1);
    board.set(c, { lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined, interactive: over || thinking ? null : userColor, shapes });
    const sans = []; const t = new Chess(eg.fen);
    for (const u of moves) sans.push({ san: t.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san });
    ml.render(sans);
  }

  function onMove({ from, to, promotion }) {
    const c = chess();
    let m;
    try { m = c.move({ from, to, promotion }); } catch { update(); return; }
    moves.push(m.from + m.to + (m.promotion || ''));
    playMoveSound(m);
    info.innerHTML = '';
    update();
    if (!checkEnd()) maybeEngine();
  }

  async function maybeEngine() {
    const c = chess();
    if (over || c.turn() === userColor) { update(); return; }
    thinking = true; update();
    const r = await engine.analyse({ fen: eg.fen, moves, movetime: 700 });
    thinking = false;
    if (destroyed || !r) return;
    const m = c.move({ from: r.bestmove.slice(0, 2), to: r.bestmove.slice(2, 4), promotion: r.bestmove[4] });
    moves.push(r.bestmove);
    playMoveSound(m);
    update();
    checkEnd();
  }

  function finish(success, text) {
    over = true;
    update();
    info.innerHTML = '';
    if (success) {
      sound.good();
      const p = store.endgameProgress(); p[eg.id] = { solved: true, best: Math.min(p[eg.id]?.best || 999, moves.length) }; store.saveEndgameProgress(p);
      store.logActivity('endgame');
    } else sound.bad();
    info.append(h('div', { class: 'result-ico ' + (success ? 'g-gold' : 'g-red') }, icon(success ? 'trophy' : 'x', 32)), h('h3', { class: 'center' }, success ? 'Geschafft!' : 'Nicht geschafft'), h('p', {}, text),
      h('button', { class: 'btn primary', onclick: () => { moves = []; over = false; info.innerHTML = ''; update(); maybeEngine(); } }, 'Nochmal'));
  }

  function checkEnd() {
    const c = chess();
    const userMoves = moves.filter((_, i) => (i % 2 === 0) === (startTurn === userColor)).length;
    if (c.isCheckmate()) {
      const userWon = c.turn() !== userColor;
      finish(eg.goal === 'win' ? userWon : false, userWon ? `Matt in ${userMoves} Zügen!` : 'Du wurdest mattgesetzt.');
      return true;
    }
    if (c.isDraw() || c.isStalemate()) {
      const why = c.isStalemate() ? 'Patt' : c.isInsufficientMaterial() ? 'ungenügendes Material' : c.isThreefoldRepetition() ? 'Stellungswiederholung' : '50-Züge-Regel';
      finish(eg.goal === 'draw', eg.goal === 'draw' ? `Remis gehalten (${why}).` : `Remis durch ${why} – das sollte gewonnen werden.`);
      return true;
    }
    if (eg.goal === 'draw' && userMoves >= 30) { finish(true, '30 Züge erfolgreich verteidigt!'); return true; }
    return false;
  }

  async function hint() {
    const c = chess();
    if (over || c.turn() !== userColor) return;
    info.innerHTML = '<p class="muted">Rechne …</p>';
    const r = await engine.analyse({ fen: c.fen(), depth: 20, multipv: 1 });
    if (destroyed || !r) return;
    const best = r.lines[0];
    const reasons = describeMove(c.fen(), best.pv[0]);
    info.innerHTML = '';
    info.append(h('p', { html: `<b>${sanDe(uciToSan(c.fen(), best.pv[0]))}</b> (${formatScore(best.score)}) ${reasons.length ? '– ' + sentence(reasons) : ''}` }),
      h('p', { class: 'muted small' }, pvToSan(c.fen(), best.pv, 8)));
    update([arrow(best.pv[0], 'green')]);
  }

  function undo() {
    if (thinking) return;
    over = false;
    const c = chess();
    moves.splice(-(c.turn() === userColor ? 2 : 1));
    if (moves.length < 0) moves = [];
    info.innerHTML = '';
    update();
    maybeEngine();
  }

  update();
  maybeEngine();
  return () => { destroyed = true; engine.cancelAll(); board.destroy(); };
}
