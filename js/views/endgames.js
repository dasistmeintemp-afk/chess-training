// Endspiel-Training gegen volle Engine-Stärke. Hat der eigene Server die Endspiel-Datenbank (bis 5 Steine),
// verteidigt der Gegner perfekt und die App sagt sofort, wenn ein Zug den Gewinn (oder das Remis) verschenkt.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, COLOR_NAME } from '../ui.js';
import { header, MoveList } from '../components.js';
import { ENDGAMES, judgeTablebaseMove } from '../endgames.js';
import { tablebaseProbe, tablebaseUsable, checkServerEngine } from '../serverengine.js';
import { store } from '../storage.js';
import { getEngine, formatScore } from '../engine.js';
import { pvToSan, uciToSan, describeMove, sentence } from '../explain.js';

export function renderEndgameList(root) {
  const prog = store.endgameProgress();
  root.append(header('Endspiele', { back: '#/train' }),
    h('main', { class: 'page' },
      h('p', { class: 'muted' }, 'Spiele wichtige Endspiele gegen Stockfish in voller Stärke. Ziel: gewinnen (Matt setzen) oder das Remis halten. Hat euer Server die Endspiel-Datenbank, verteidigt der Gegner bei bis zu 5 Steinen perfekt und du siehst sofort, wenn ein Zug den Gewinn verschenkt.'),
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
  let tbSlips = 0; let tbUsed = false; // Fehler laut Datenbank in diesem Versuch
  /** @type {Map<string, Promise<any>>} */
  const probes = new Map();
  const probe = (fen) => { if (!tablebaseUsable(fen)) return Promise.resolve(null); if (!probes.has(fen)) probes.set(fen, tablebaseProbe(fen)); return /** @type {Promise<any>} */ (probes.get(fen)); };
  const tbEl = h('div', { class: 'tb-status small', hidden: true });
  const RES = { win: 'gewonnen', draw: 'remis', loss: 'verloren' };
  const forUser = (res, turn) => (turn === userColor ? res : res === 'win' ? 'loss' : res === 'loss' ? 'win' : 'draw');
  /** Stand laut Datenbank anzeigen (aus Sicht des Nutzers) */
  async function showTb() {
    const c = chess(); const fen = c.fen();
    const p = await probe(fen);
    if (destroyed || chess().fen() !== fen) return;
    tbEl.hidden = !p;
    if (p) { tbUsed = true; tbEl.replaceChildren(icon('crown', 14), h('b', {}, ' Endspiel-Datenbank: '), `Stellung ist für dich ${RES[forUser(p.result, c.turn())]}. Der Gegner verteidigt perfekt.`); }
  }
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
          h('button', { class: 'btn', onclick: restart }, icon('refresh', 20), h('span', {}, 'Neustart')))),
      h('div', { class: 'side-col' },
        h('div', { class: 'card' }, h('b', {}, eg.goal === 'win' ? `Ziel: Mit ${COLOR_NAME[userColor]} gewinnen` : `Ziel: Mit ${COLOR_NAME[userColor]} Remis halten`), h('p', { class: 'small' }, eg.tip), tbEl),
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

  function restart() { moves = []; over = false; tbSlips = 0; info.innerHTML = ''; update(); maybeEngine(); }

  async function onMove({ from, to, promotion }) {
    const c = chess();
    const before = c.fen();
    let m;
    try { m = c.move({ from, to, promotion }); } catch { update(); return; }
    const uci = m.from + m.to + (m.promotion || '');
    moves.push(uci);
    playMoveSound(m);
    info.innerHTML = '';
    update();
    if (checkEnd()) return;
    // Datenbank: hat der Zug den Gewinn oder das Remis verschenkt? (Abfrage lief schon, während du überlegt hast)
    const j = judgeTablebaseMove(await probe(before), uci);
    if (destroyed) return;
    if (j && j.kind !== 'ok') {
      tbSlips++;
      const san = sanDe(uciToSan(before, uci));
      const better = j.better.slice(0, 3).map((u) => sanDe(uciToSan(before, u))).join(', ');
      info.append(h('div', { class: 'tb-slip' }, h('b', {}, j.kind === 'lostWin' ? `Mit ${san} ist der Gewinn weg` : `Mit ${san} verlierst du`),
        ` – laut Endspiel-Datenbank ist die Stellung jetzt ${RES[j.now === 'win' ? 'win' : j.now]}. ${j.kind === 'lostWin' ? 'Gewonnen hätte' : 'Remis gehalten hätte'}: ${better}.`,
        h('div', { class: 'row-btns' }, h('button', { class: 'btn small primary', onclick: undo }, icon('undo', 16), 'Zug zurücknehmen'))));
      sound.bad();
    }
    maybeEngine();
  }

  async function maybeEngine() {
    const c = chess();
    if (over || c.turn() === userColor) { update(); return; }
    thinking = true; update();
    const fen = c.fen(); const n = moves.length;
    // perfekte Verteidigung aus der Datenbank (bester Zug zuerst), sonst die Engine im Gerät
    const p = await probe(fen);
    const t0 = Date.now();
    const best = p?.moves[0]?.uci || (await engine.analyse({ fen: eg.fen, moves, movetime: 700 }))?.bestmove;
    if (p) await new Promise((ok) => setTimeout(ok, Math.max(0, 450 - (Date.now() - t0)))); // nicht schneller als ein Mensch
    thinking = false;
    if (destroyed || !best || moves.length !== n || over) { update(); return; }
    const m = c.move({ from: best.slice(0, 2), to: best.slice(2, 4), promotion: best[4] });
    moves.push(best);
    playMoveSound(m);
    update();
    if (!checkEnd()) showTb();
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
    const tbNote = tbUsed ? (tbSlips ? `Laut Endspiel-Datenbank ${tbSlips === 1 ? 'ein ungenauer Zug' : `${tbSlips} ungenaue Züge`} unterwegs.` : 'Laut Endspiel-Datenbank ohne einen einzigen Fehler!') : null;
    info.append(h('div', { class: 'result-ico ' + (success ? 'g-gold' : 'g-red') }, icon(success ? 'trophy' : 'x', 32)), h('h3', { class: 'center' }, success ? 'Geschafft!' : 'Nicht geschafft'), h('p', {}, text),
      tbNote ? h('p', { class: 'muted small' }, tbNote) : null,
      h('button', { class: 'btn primary', onclick: restart }, 'Nochmal'));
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
    const p = await probe(c.fen());
    if (destroyed) return;
    if (p) {
      const good = p.moves.filter((x) => x.result === p.result);
      info.innerHTML = '';
      info.append(h('p', {}, h('b', {}, `Laut Endspiel-Datenbank ${p.result === 'win' ? 'gewinnen' : p.result === 'draw' ? 'halten das Remis' : 'wehren sich am längsten'}: `), good.slice(0, 4).map((x) => sanDe(uciToSan(c.fen(), x.uci))).join(', ')),
        good.length > 1 ? h('p', { class: 'muted small' }, `${good.length} von ${p.moves.length} Zügen ${p.result === 'win' ? 'halten den Gewinn' : 'sind gleich gut'}. Der Pfeil zeigt den schnellsten.`) : null);
      update([arrow(good[0].uci, 'green')]);
      return;
    }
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
    showTb();
  }

  update();
  checkServerEngine().then(() => { if (!destroyed) { showTb(); maybeEngine(); } });
  return () => { destroyed = true; engine.cancelAll(); board.destroy(); };
}
