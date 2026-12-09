// Eröffnungs-Explorer: Zugstatistik aus Meisterpartien, Beispielpartien, Training gegen die Datenbank.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound } from '../ui.js';
import { header, MoveList, EvalBar } from '../components.js';
import { store } from '../storage.js';
import { evalPosition } from '../analysis.js';
import { winPctFor, formatScore } from '../engine.js';
import { detectOpening } from '../openings.js';
import { loadExplorer, loadMasterGames, explorerMoves, gameInfo, sampleMove } from '../explorer.js';

const pct = (x) => `${Math.round(x * 100)}%`;
const fmtN = (n) => n.toLocaleString('de-DE');
const strip = (s) => s.replace(/[+#!?]/g, '');

/** Ergebnisbalken Weiß / Remis / Schwarz. */
function wdlBar(m) {
  const n = m.w + m.d + m.b;
  const seg = (cls, v) => h('span', { class: cls, style: `width:${(v / n) * 100}%` }, v / n >= 0.14 ? pct(v / n) : '');
  return h('div', { class: 'wdl' }, seg('w', m.w), seg('d', m.d), seg('b', m.b));
}

export function renderExplorer(root) {
  let destroyed = false;
  let sans = []; let cursor = 0; let train = null; let evalToken = 0;
  const boardHost = h('div', { class: 'board-host' });
  const evalBar = new EvalBar();
  const board = new Board(boardHost, { onMove });
  const nameEl = h('div', { class: 'explorer-name' });
  const table = h('div', { class: 'explorer-table' });
  const exBox = h('div');
  const trainBox = h('div', { class: 'card hidden' });
  const moveList = new MoveList({ onSelect: (i) => { cursor = i + 1; draw(); } });
  const engineLine = h('div', { class: 'muted small' });
  const controls = h('div', { class: 'controls' },
    h('button', { class: 'btn', onclick: () => { cursor = 0; draw(); } }, icon('first', 20), 'Anfang'),
    h('button', { class: 'btn', onclick: () => { if (cursor > 0) { cursor--; draw(); } } }, icon('back', 20), 'Zurück'),
    h('button', { class: 'btn', onclick: () => { if (cursor < sans.length) { cursor++; draw(); } } }, icon('next', 20), 'Weiter'),
    h('button', { class: 'btn', onclick: () => { board.flip(); evalBar.setOrientation(board.orientation); } }, icon('flip', 20), 'Drehen'),
    h('button', { class: 'btn', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(fen())}`; } }, icon('flask', 20), 'Analyse'));
  root.append(header('Eröffnungs-Explorer', { back: '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, evalBar.el, boardHost), controls),
      h('div', { class: 'side-col' },
        trainBox,
        h('div', { class: 'card' }, nameEl, engineLine, table),
        h('div', { class: 'card' }, h('div', { class: 'section-title', style: 'margin-top:0' }, 'Zugfolge'), moveList.el,
          h('div', { class: 'row-btns' },
            h('button', { class: 'btn primary small', onclick: () => startTraining('w') }, icon('dumbbell', 16), 'Als Weiß üben'),
            h('button', { class: 'btn small', onclick: () => startTraining('b') }, icon('dumbbell', 16), 'Als Schwarz üben'))),
        exBox)));

  const chessAt = (n = cursor) => { const c = new Chess(); for (let i = 0; i < n; i++) c.move(sans[i]); return c; };
  const fen = () => chessAt().fen();

  function play(san) {
    sans = sans.slice(0, cursor);
    sans.push(san);
    cursor = sans.length;
    draw(true);
  }

  function onMove({ from, to, promotion }) {
    const c = chessAt();
    let m;
    try { m = c.move({ from, to, promotion }); } catch { draw(); return; }
    if (train) { trainUserMove(m); return; }
    play(m.san);
  }

  async function draw(sound_ = false) {
    const c = chessAt();
    const hist = c.history({ verbose: true });
    const last = hist.at(-1);
    if (sound_ && last) playMoveSound(last);
    const data = await loadExplorer();
    if (destroyed) return;
    const info = explorerMoves(c.fen());
    board.set(c, {
      lastMove: last ? [last.from, last.to] : undefined, interactive: train ? (c.turn() === train.side ? train.side : null) : c.turn(),
      shapes: train ? [] : info.moves.slice(0, 3).map((m, i) => { const mm = new Chess(c.fen()).move(m.san); return arrow(mm.from + mm.to, i === 0 ? 'blue' : 'paleBlue'); }),
    });
    moveList.render(sans.map((s) => ({ san: s })), cursor - 1);
    const name = detectOpening(sans.slice(0, cursor));
    nameEl.replaceChildren(h('b', {}, name || (cursor ? 'Unbekannte Eröffnung' : 'Ausgangsstellung')),
      h('div', { class: 'muted small' }, info.total ? `${fmtN(info.total)} Partien · Spieler ab Elo ${data.minElo || 2200}` : 'Keine Meisterpartien mit dieser Stellung'));
    if (!train) drawTable(info, c); else table.replaceChildren();
    drawExamples(info.examples);
    // Engine-Bewertung (kurz)
    const tok = ++evalToken;
    engineLine.textContent = 'Stockfish rechnet …';
    const r = await evalPosition(c.fen(), { depth: 14, multipv: 1 });
    if (destroyed || tok !== evalToken || !r) return;
    evalBar.set(r.score);
    const best = r.best ? (() => { try { return new Chess(c.fen()).move({ from: r.best.slice(0, 2), to: r.best.slice(2, 4), promotion: r.best[4] }).san; } catch { return null; } })() : null;
    engineLine.textContent = `Stockfish: ${formatScore(r.score)}${best ? ` · bester Zug ${sanDe(best)}` : ''}`;
  }

  function drawTable(info, c) {
    if (!info.moves.length) { table.replaceChildren(h('p', { class: 'muted small' }, 'Hier endet die Datenbank. Spiele weiter mit dem Analysebrett oder gehe zurück.')); return; }
    const turn = c.turn();
    table.replaceChildren(
      h('div', { class: 'explorer-row head' }, h('span', {}, 'Zug'), h('span', {}, 'Partien'), h('span', {}, 'Weiß / Remis / Schwarz'), h('span', {}, 'Elo')),
      ...info.moves.slice(0, 12).map((m) => h('button', { class: 'explorer-row', onclick: () => play(m.san), title: `Erfolg für ${turn === 'w' ? 'Weiß' : 'Schwarz'}: ${pct(m.score)}` },
        h('b', {}, sanDe(m.san)),
        h('span', {}, h('span', {}, fmtN(m.n)), h('span', { class: 'muted small' }, ` ${pct(m.share)}`)),
        wdlBar(m),
        h('span', { class: 'muted small' }, m.elo))));
  }

  async function drawExamples(ids) {
    if (!ids.length) { exBox.replaceChildren(); return; }
    const games = await loadMasterGames();
    if (destroyed) return;
    exBox.replaceChildren(h('div', { class: 'section-title' }, 'Beispielpartien'),
      h('div', { class: 'list' }, ids.map((i) => {
        const g = gameInfo(games[i]);
        return h('a', { class: 'list-item', href: `#/master/${i}/${cursor}` },
          h('div', { class: 'grow' }, h('b', {}, `${g.white.split(',')[0]} – ${g.black.split(',')[0]}`),
            h('div', { class: 'muted small' }, `${g.we}–${g.be} · ${g.event}${g.year && !g.event.includes(g.year) ? ` ${g.year}` : ''}`)),
          h('span', { class: 'game-res' }, g.result));
      })));
  }

  // ---------- Training gegen die Datenbank (wie ein Eröffnungstrainer) ----------
  function startTraining(side) {
    train = { side, ok: 0, rare: 0, bad: 0, startPly: cursor };
    sans = sans.slice(0, cursor);
    board.setOrientation(side); evalBar.setOrientation(side);
    trainBox.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    trainMsg(`Du spielst ${side === 'w' ? 'Weiß' : 'Schwarz'}. Der Gegner antwortet wie die Meister – so oft, wie sie den Zug gespielt haben.`);
    draw();
    if (chessAt().turn() !== side) setTimeout(trainOpponent, 600);
  }
  function stopTraining() { train = null; trainBox.classList.add('hidden'); draw(); }
  function trainMsg(text, extra) {
    trainBox.replaceChildren(...[h('div', { class: 'row-between' }, h('b', {}, 'Training gegen die Datenbank'), h('button', { class: 'btn small ghost', onclick: stopTraining }, icon('x', 16), 'Beenden')),
      h('div', { class: 'task-msg', html: text }), extra,
      h('div', { class: 'muted small' }, `Meisterzüge: ${train.ok} · seltene Züge: ${train.rare} · Fehler: ${train.bad}`)].filter(Boolean));
  }
  function trainOpponent() {
    if (destroyed || !train) return;
    const m = sampleMove(fen());
    if (!m) return trainEnd();
    play(m.san);
  }
  async function trainUserMove(m) {
    const before = chessAt();
    const info = explorerMoves(before.fen());
    const hit = info.moves.find((x) => strip(x.san) === strip(m.san));
    const top = info.moves.slice(0, 3).map((x) => `<b>${sanDe(x.san)}</b> (${pct(x.share)})`).join(', ');
    if (hit && hit.share >= 0.05) {
      train.ok++; sound.good();
      play(m.san);
      trainMsg(`<span style="color:var(--accent)"><b>${sanDe(m.san)}</b> – Meisterzug</span>: in ${pct(hit.share)} der Partien gespielt, ${pct(hit.score)} Erfolg.`);
      setTimeout(trainOpponent, 700);
      return;
    }
    // Selten oder nicht in der Datenbank: Stockfish entscheidet
    trainMsg('<span class="muted">Prüfe deinen Zug …</span>');
    const after = new Chess(before.fen()); after.move(m.san);
    const [rb, ra] = await Promise.all([evalPosition(before.fen(), { depth: 13, multipv: 1 }), evalPosition(after.fen(), { depth: 13, multipv: 1 })]);
    if (destroyed || !train) return;
    const loss = rb && ra ? winPctFor(rb.score, train.side) - winPctFor(ra.score, train.side) : 0;
    if (loss <= 6) {
      train.rare++;
      play(m.san);
      trainMsg(`<b>${sanDe(m.san)}</b> ist spielbar (Stockfish ${formatScore(ra.score)}), aber ${hit ? `selten (${pct(hit.share)})` : 'in Meisterpartien nicht gespielt'}. Üblich sind: ${top}.`);
      if (explorerMoves(fen()).moves.length) setTimeout(trainOpponent, 900); else trainEnd();
    } else {
      train.bad++; sound.bad();
      trainMsg(`<span style="color:var(--danger)"><b>${sanDe(m.san)}</b> ist ungenau</span> (Stockfish ${formatScore(ra.score)}). Die Meister spielen hier: ${top}. Versuch es noch einmal.`);
      draw();
    }
  }
  function trainEnd() {
    const n = train.ok + train.rare + train.bad;
    store.logActivity('opening');
    const pl = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    trainMsg(`<b>Die Datenbank endet hier.</b> ${pl(n, 'Zug', 'Züge')}: ${pl(train.ok, 'Meisterzug', 'Meisterzüge')}, ${pl(train.rare, 'seltener', 'seltene')}, ${pl(train.bad, 'Fehler', 'Fehler')}.`,
      h('div', { class: 'row-btns' }, h('button', { class: 'btn primary small', onclick: () => { const s = train.side; cursor = train.startPly; startTraining(s); } }, icon('refresh', 16), 'Nochmal'),
        h('button', { class: 'btn small', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(fen())}`; } }, icon('flask', 16), 'Stellung analysieren')));
    train.side && board.set(chessAt(), {});
  }

  draw();
  return () => { destroyed = true; board.destroy(); };
}

/** Beispielpartie nachspielen. */
export function renderMasterGame(root, idx, startPly) {
  let destroyed = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const infoEl = h('div', { class: 'card' });
  const moveList = new MoveList({ onSelect: (i) => { cur = i + 1; draw(); } });
  let g = null; let cur = +startPly || 0;
  root.append(header('Meisterpartie', { back: '#/explorer' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost),
        h('div', { class: 'controls' },
          h('button', { class: 'btn', onclick: () => { cur = 0; draw(); } }, icon('first', 20), 'Anfang'),
          h('button', { class: 'btn', onclick: () => { if (cur > 0) { cur--; draw(); } } }, icon('back', 20), 'Zurück'),
          h('button', { class: 'btn', onclick: () => { if (g && cur < g.sans.length) { cur++; draw(true); } } }, icon('next', 20), 'Weiter'),
          h('button', { class: 'btn', onclick: () => { if (g) { cur = g.sans.length; draw(); } } }, icon('last', 20), 'Ende'),
          h('button', { class: 'btn', onclick: () => board.flip() }, icon('flip', 20), 'Drehen'))),
      h('div', { class: 'side-col' }, infoEl, h('div', { class: 'card' }, moveList.el,
        h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(at().fen())}`; } }, icon('flask', 16), 'Ab hier analysieren'))))));
  const at = () => { const c = new Chess(); for (let i = 0; i < cur; i++) c.move(g.sans[i]); return c; };
  function draw(snd) {
    if (!g) return;
    const c = at(); const last = c.history({ verbose: true }).at(-1);
    if (snd && last) playMoveSound(last);
    board.set(c, { lastMove: last ? [last.from, last.to] : undefined });
    moveList.render(g.sans.map((s) => ({ san: s })), cur - 1);
  }
  loadMasterGames().then((games) => {
    if (destroyed) return;
    const raw = games[+idx];
    if (!raw) { infoEl.textContent = 'Partie nicht gefunden.'; return; }
    g = gameInfo(raw);
    infoEl.replaceChildren(h('b', {}, `${g.white} (${g.we}) – ${g.black} (${g.be})`), h('div', { class: 'muted small' }, `${g.event}${g.year && !g.event.includes(g.year) ? ` ${g.year}` : ''} · Ergebnis ${g.result} · ${Math.ceil(g.sans.length / 2)} Züge`),
      h('div', { class: 'muted small' }, detectOpening(g.sans) || ''));
    draw();
  });
  document.onkeydown = (e) => { if (e.key === 'ArrowRight' && g && cur < g.sans.length) { cur++; draw(true); } if (e.key === 'ArrowLeft' && cur > 0) { cur--; draw(); } };
  return () => { destroyed = true; board.destroy(); };
}
