// Zu zweit an einem Gerät: zwei Menschen spielen gegeneinander (z. B. Eltern und Kind am Tisch).
// Optional mit Uhr; das Brett dreht sich auf Wunsch nach jedem Zug. Fertige Partien landen in
// „Meine Partien“ und lassen sich analysieren (Fehler gehen nicht ins eigene Fehler-Training).
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, modal, playMoveSound, sound, fmtTime, icon, keyed } from '../ui.js';
import { header, MoveList, playerBar, renderCaptured } from '../components.js';
import { store, uid, readJSON, safeSetItem } from '../storage.js';
import { detectOpening } from '../openings.js';
import { submitGame } from '../serveranalysis.js';

const KEY = 'sct.localGame';
/** @type {[string, string, number[]|null][]} Kennung, Beschriftung, [Grundzeit s, Zuschlag s] */
const TIMES = [['none', 'Ohne Uhr', null], ['5', '5 Min', [300, 0]], ['10', '10 Min', [600, 0]], ['15+10', '15 | 10', [900, 10]], ['30', '30 Min', [1800, 0]]];
const START = new Chess().fen();

function avatarFor(name, color) {
  return h('div', { class: `avatar sm ${color === 'w' ? 'g-gold' : 'g-grey'}` }, (name || '?').slice(0, 1).toUpperCase());
}

/** Einstellungen: Namen, Uhr, Brett drehen. */
export function renderLocalSetup(root) {
  const running = readJSON(KEY, null);
  const st = store.settings();
  const names = { w: h('input', { class: 'select', value: st.localWhite || 'Weiß', maxlength: 24, 'aria-label': 'Name für Weiß' }), b: h('input', { class: 'select', value: st.localBlack || 'Schwarz', maxlength: 24, 'aria-label': 'Name für Schwarz' }) };
  let time = st.localTime || 'none';
  let flip = st.localFlip !== false;
  const timeSeg = h('div', { class: 'seg' });
  const drawTimes = () => timeSeg.replaceChildren(...TIMES.map(([k, l]) => h('button', { class: k === time ? 'active' : '', onclick: () => { time = k; drawTimes(); } }, l)));
  drawTimes();
  const start = () => {
    const w = names.w.value.trim() || 'Weiß'; const b = names.b.value.trim() || 'Schwarz';
    store.saveSettings({ ...store.settings(), localWhite: w, localBlack: b, localTime: time, localFlip: flip });
    const tc = TIMES.find((x) => x[0] === time)[2];
    safeSetItem(KEY, JSON.stringify({ id: uid(), players: { w, b }, moves: [], startedAt: Date.now(), time: tc, clocks: tc ? { w: tc[0] * 1000, b: tc[0] * 1000 } : null, flip, result: null }));
    location.hash = '#/zuzweit/partie';
  };
  root.append(header('Zu zweit an einem Gerät', { back: '#/play' }),
    h('main', { class: 'page narrow' },
      running && !running.result ? h('a', { class: 'list-item', href: '#/zuzweit/partie', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-green' }, icon('play', 18)),
        h('div', { class: 'grow' }, h('b', {}, 'Laufende Partie fortsetzen'), h('div', { class: 'muted small' }, `${running.players.w} gegen ${running.players.b} · ${Math.ceil(running.moves.length / 2)} Züge`)), icon('next', 20, 'chev')) : null,
      h('section', { class: 'card' }, h('h3', {}, icon('users', 18), 'Wer spielt?'),
        h('div', { class: 'local-names' },
          h('label', {}, h('span', { class: 'turn-dot w' }), ' Weiß', names.w),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Farben tauschen', 'data-tip': 'Farben tauschen', onclick: () => { [names.w.value, names.b.value] = [names.b.value, names.w.value]; } }, icon('flip', 20)),
          h('label', {}, h('span', { class: 'turn-dot b' }), ' Schwarz', names.b))),
      h('section', { class: 'card' }, h('h3', {}, icon('clock', 18), 'Bedenkzeit'), timeSeg,
        h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Brett nach jedem Zug drehen'), h('div', { class: 'muted small' }, 'Wer am Zug ist, sitzt unten – praktisch mit dem Tablet auf dem Tisch')),
          h('input', { type: 'checkbox', checked: flip, onchange: (e) => { flip = e.target.checked; } }))),
      h('button', { class: 'btn primary big', onclick: start }, icon('knight', 20), 'Partie starten')));
}

/** Die Partie selbst. */
export function renderLocalGame(root) {
  const g = readJSON(KEY, null);
  if (!g) { location.hash = '#/zuzweit'; return () => {}; }
  let destroyed = false; let timer = null; let lastTick = 0;
  const chess = () => { const c = new Chess(START); for (const u of g.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; };
  const save = () => safeSetItem(KEY, JSON.stringify(g));
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: 'w', onMove });
  const moveList = new MoveList({ horizontal: true });
  const clock = { w: h('div', { class: 'clock' }), b: h('div', { class: 'clock' }) };
  const bars = { w: playerBar(avatarFor(g.players.w, 'w'), g.players.w, 'Weiß', g.time ? clock.w : null), b: playerBar(avatarFor(g.players.b, 'b'), g.players.b, 'Schwarz', g.time ? clock.b : null) };
  const top = h('div', {}); const bottom = h('div', {});
  const status = h('div', { class: 'status local-status' });
  const btn = (ic, label, fn, cls = '', key = null) => h('button', { class: 'btn ' + cls, onclick: fn, 'data-key': key }, icon(ic, 20), h('span', {}, label));
  const controls = h('div', { class: 'controls' },
    btn('undo', 'Zurück', undo, '', 'u'),
    keyed(btn('flip', 'Drehen', () => { board.flip(); place(); }), 'f'),
    btn('handshake', 'Remis', offerDraw),
    btn('flag', 'Aufgeben', resign, 'danger'));
  const movesCard = h('div', { class: 'card moves-card' }, moveList.el);
  root.append(header(`${g.players.w} gegen ${g.players.b}`, { back: '#/zuzweit' }),
    h('main', { class: 'game-layout fit fit-game' },
      h('div', { class: 'board-col' }, top, h('div', { class: 'board-row' }, boardHost), bottom, controls),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, status), movesCard)));

  /** Spielerleisten passend zur Brettdrehung: wer unten sitzt, steht unten. */
  function place() {
    const low = board.orientation; const high = low === 'w' ? 'b' : 'w';
    bottom.replaceChildren(bars[low]); top.replaceChildren(bars[high]);
  }

  function redraw() {
    const c = chess();
    const last = g.moves.at(-1);
    board.set(c, { lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : null, interactive: g.result ? null : c.turn() });
    moveList.render(c.history().map((san) => ({ san })));
    renderCaptured(bars.w.captured, c, 'w'); renderCaptured(bars.b.captured, c, 'b');
    const turn = c.turn();
    bars.w.classList.toggle('to-move', !g.result && turn === 'w'); bars.b.classList.toggle('to-move', !g.result && turn === 'b');
    status.replaceChildren(g.result
      ? h('span', {}, icon('flag', 18), ` ${g.result === '1/2-1/2' ? 'Remis' : `${g.result === '1-0' ? g.players.w : g.players.b} gewinnt`} – ${g.reason}`)
      : h('span', {}, h('span', { class: `turn-dot ${turn}` }), ` ${g.players[turn]} ist am Zug${c.inCheck() ? ' – Schach!' : ''}`),
      g.result ? h('div', { class: 'row-btns' }, h('a', { class: 'btn primary small', href: `#/review/${g.id}` }, icon('flask', 16), 'Analysieren'), h('a', { class: 'btn small', href: '#/zuzweit' }, 'Neue Partie')) : null);
    updateClocks();
  }

  function updateClocks() {
    if (!g.time) return;
    const turn = chess().turn();
    for (const col of ['w', 'b']) {
      clock[col].textContent = fmtTime(Math.max(0, g.clocks[col]));
      clock[col].classList.toggle('running', !g.result && g.moves.length >= 2 && col === turn);
      clock[col].classList.toggle('low', g.clocks[col] < 20000);
    }
  }

  function tick() {
    if (destroyed || g.result || !g.time || g.moves.length < 2) return;
    const now = performance.now();
    const col = chess().turn();
    g.clocks[col] -= now - lastTick;
    lastTick = now;
    if (g.clocks[col] <= 0) { g.clocks[col] = 0; finish(col === 'w' ? '0-1' : '1-0', `Zeit abgelaufen (${g.players[col]})`); return; }
    updateClocks();
  }

  function onMove({ from, to, promotion }) {
    const c = chess();
    let m;
    try { m = c.move({ from, to, promotion }); } catch { redraw(); return; }
    // Uhr: erst ab dem zweiten Zug, Zuschlag für den Ziehenden
    if (g.time && g.moves.length >= 2) g.clocks[m.color] += g.time[1] * 1000;
    g.moves.push(m.from + m.to + (m.promotion || ''));
    lastTick = performance.now();
    save();
    playMoveSound(m);
    if (c.isGameOver()) {
      if (c.isCheckmate()) finish(m.color === 'w' ? '1-0' : '0-1', 'Schachmatt');
      else finish('1/2-1/2', c.isStalemate() ? 'Patt' : c.isThreefoldRepetition() ? 'Stellungswiederholung' : c.isInsufficientMaterial() ? 'ungenügendes Material' : '50-Züge-Regel');
      return;
    }
    if (g.flip) setTimeout(() => { if (!destroyed) { board.setOrientation(c.turn()); place(); } }, 350);
    redraw();
  }

  function undo() {
    if (g.result || !g.moves.length) return;
    g.moves.pop(); save();
    if (g.flip) { board.setOrientation(chess().turn()); place(); }
    redraw();
  }

  async function offerDraw() {
    if (g.result || g.moves.length < 2) return;
    const turn = chess().turn(); const other = turn === 'w' ? 'b' : 'w';
    const ok = await modal('Remis?', h('p', {}, `${g.players[turn]} bietet Remis an. Nimmt ${g.players[other]} an?`), [{ label: 'Remis annehmen', value: true, class: 'primary' }, { label: 'Weiterspielen', value: false }]);
    if (ok) finish('1/2-1/2', 'Remis vereinbart');
  }

  async function resign() {
    if (g.result) return;
    const turn = chess().turn();
    const ok = await modal('Aufgeben?', h('p', {}, `${g.players[turn]} (am Zug) gibt die Partie auf.`), [{ label: 'Aufgeben', value: true, class: 'danger' }, { label: 'Weiterspielen', value: false }]);
    if (ok) finish(turn === 'w' ? '0-1' : '1-0', `${g.players[turn]} gibt auf`);
  }

  function finish(result, reason) {
    g.result = result; g.reason = reason; save();
    sound.end(result === '1/2-1/2' ? 'draw' : 'win');
    const c = chess();
    const game = {
      id: g.id, startFen: START, moves: g.moves.slice(), sans: c.history(), userColor: 'w', botId: null, startedAt: g.startedAt, endedAt: Date.now(),
      result, reason, imported: true, local: true, players: { ...g.players }, opening: detectOpening(c.history()),
    };
    if (game.moves.length >= 2) { store.saveGame(game); submitGame(game).catch(() => {}); }
    redraw();
  }

  if (g.flip) board.setOrientation(chess().turn());
  place();
  redraw();
  lastTick = performance.now();
  timer = setInterval(tick, 200);
  return () => { destroyed = true; clearInterval(timer); board.destroy(); };
}
