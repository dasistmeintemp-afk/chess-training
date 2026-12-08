// Freies Analysebrett mit Live-Engine (3 Varianten), FEN/PGN-Import.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, toast, modal, sanDe, playMoveSound } from '../ui.js';
import { header, MoveList, EvalBar } from '../components.js';
import { getEngine, formatScore } from '../engine.js';
import { pvToSan, uciToSan, describeMove, sentence } from '../explain.js';
import { detectOpening } from '../openings.js';
import { store, uid } from '../storage.js';

export function renderAnalysisBoard(root, fenParam) {
  const engine = getEngine();
  let destroyed = false;
  let startFen = new Chess().fen();
  if (fenParam) { try { new Chess(fenParam); startFen = fenParam; } catch { toast('Ungültige FEN'); } }
  let moves = []; let sans = []; let cursor = 0; // cursor = Anzahl gespielter Züge in Ansicht
  let engineOn = true;
  let lastLines = [];
  const evalBar = new EvalBar();
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const linesEl = h('div', { class: 'card engine-lines' });
  const ml = new MoveList({ onSelect: (i) => { cursor = i + 1; update(); } });
  const openingEl = h('div', { class: 'opening-name' });

  root.append(header('Analysebrett', { back: '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, evalBar.el, boardHost),
        h('div', { class: 'controls' },
          h('button', { class: 'btn', onclick: () => { cursor = 0; update(); } }, icon('first', 20), h('span', {}, 'Anfang')),
          h('button', { class: 'btn', onclick: () => { cursor = Math.max(0, cursor - 1); update(); } }, icon('back', 20), h('span', {}, 'Zurück')),
          h('button', { class: 'btn', onclick: () => { cursor = Math.min(moves.length, cursor + 1); update(); } }, icon('next', 20), h('span', {}, 'Weiter')),
          h('button', { class: 'btn', onclick: () => { board.flip(); evalBar.setOrientation(board.orientation); } }, icon('flip', 20), h('span', {}, 'Drehen')),
          h('button', { class: 'btn', onclick: () => { engineOn = !engineOn; update(); } }, icon('zap', 20), h('span', {}, 'Engine')))),
      h('div', { class: 'side-col' }, openingEl, linesEl, h('div', { class: 'card' }, ml.el),
        h('div', { class: 'card row-btns' },
          h('button', { class: 'btn small', onclick: importDialog }, icon('upload', 16), 'FEN / PGN laden'),
          h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(fen()); toast('FEN kopiert'); } }, icon('copy', 16), 'FEN kopieren'),
          h('button', { class: 'btn small', onclick: () => { startFen = new Chess().fen(); moves = []; sans = []; cursor = 0; update(); } }, icon('refresh', 16), 'Grundstellung'),
          h('button', { class: 'btn small', onclick: saveForReview }, icon('search', 16), 'Als Partie analysieren')))));

  const chessAt = (n) => { const c = new Chess(startFen); for (const u of moves.slice(0, n)) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; };
  const fen = () => chessAt(cursor).fen();

  function onMove({ from, to, promotion }) {
    const c = chessAt(cursor);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { update(); return; }
    const uci = m.from + m.to + (m.promotion || '');
    if (moves[cursor] !== uci) { moves = moves.slice(0, cursor); sans = sans.slice(0, cursor); moves.push(uci); sans.push(m.san); }
    cursor++;
    playMoveSound(m);
    update();
  }

  function update() {
    const c = chessAt(cursor);
    const last = cursor > 0 ? moves[cursor - 1] : null;
    board.set(c, { lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined, interactive: c.turn() });
    ml.render(sans.map((s) => ({ san: s })), cursor - 1);
    const name = startFen === new Chess().fen() ? detectOpening(sans.slice(0, cursor)) : null;
    openingEl.replaceChildren(...(name ? [icon('book', 16), name] : []));
    runEngine();
  }

  async function runEngine() {
    engine.cancelAll();
    linesEl.innerHTML = '';
    const c = chessAt(cursor);
    if (c.isGameOver()) { linesEl.append(h('p', {}, c.isCheckmate() ? 'Schachmatt.' : 'Remis.')); evalBar.set(c.isCheckmate() ? { mate: 0 } : { cp: 0 }); return; }
    if (!engineOn) { linesEl.append(h('p', { class: 'muted' }, 'Engine ausgeschaltet.')); board.setShapes([]); return; }
    const f = c.fen();
    const depthEl = h('div', { class: 'muted small' }, 'Stockfish 19 · rechnet …');
    const list = h('div');
    linesEl.append(depthEl, list);
    const draw = (lines, depth) => {
      if (destroyed || fen() !== f) return;
      lastLines = lines;
      depthEl.textContent = `Stockfish 19 · Tiefe ${depth}`;
      list.innerHTML = '';
      lines.forEach((l, i) => {
        list.append(h('div', { class: 'eline', onclick: () => playLine(l.pv) },
          h('span', { class: 'escore' + (l.score.mate !== undefined ? ' mate' : '') }, formatScore(l.score)),
          h('span', { class: 'epv' }, pvToSan(f, l.pv, 10))));
      });
      if (lines[0]) {
        evalBar.set(lines[0].score);
        board.setShapes(lines.slice(0, 3).map((l, i) => arrow(l.pv[0], i === 0 ? 'green' : 'paleGreen')));
      }
    };
    const r = await engine.analyse({ fen: f, depth: 22, multipv: 3, onInfo: draw });
    if (!r || destroyed || fen() !== f) return;
    draw(r.lines, r.lines[0]?.depth || 22);
    const best = r.lines[0];
    if (best) {
      const reasons = describeMove(f, best.pv[0]);
      if (reasons.length) list.append(h('p', { class: 'small', html: `<b>${sanDe(uciToSan(f, best.pv[0]))}</b>: ${sentence(reasons)}` }));
    }
  }

  function playLine(pv) {
    const c = chessAt(cursor);
    moves = moves.slice(0, cursor); sans = sans.slice(0, cursor);
    for (const u of pv.slice(0, 1)) { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); moves.push(u); sans.push(m.san); playMoveSound(m); }
    cursor = moves.length;
    update();
  }

  async function importDialog() {
    const ta = h('textarea', { class: 'textarea', rows: 6, placeholder: 'FEN oder PGN hier einfügen' });
    const v = await modal('Stellung / Partie laden', ta, [{ label: 'Laden', value: true, class: 'primary' }, { label: 'Abbrechen', value: false }]);
    if (!v) return;
    const text = ta.value.trim();
    if (!text) return;
    try {
      const c = new Chess(text);
      startFen = c.fen(); moves = []; sans = []; cursor = 0; update(); return;
    } catch { /* keine FEN */ }
    try {
      const c = new Chess();
      c.loadPgn(text);
      const hist = c.history({ verbose: true });
      const hdr = c.header();
      startFen = hdr.FEN || new Chess().fen();
      moves = hist.map((m) => m.from + m.to + (m.promotion || ''));
      sans = hist.map((m) => m.san);
      cursor = 0; update();
      toast(`${moves.length} Halbzüge geladen`);
    } catch (e) { toast('Konnte weder FEN noch PGN lesen.'); }
  }

  function saveForReview() {
    if (!moves.length) { toast('Keine Züge zum Analysieren.'); return; }
    const g = { id: uid(), startFen, moves, sans, userColor: board.orientation, botId: null, startedAt: Date.now(), result: '*', reason: 'Importiert', imported: true, opening: detectOpening(sans) };
    store.saveGame(g);
    location.hash = `#/review/${g.id}`;
  }

  update();
  return () => { destroyed = true; engine.cancelAll(); board.destroy(); };
}
