// Sicherheits-Check: Stellung + geplanter Zug – sicher oder Fehler? Bei einem Fehler die Widerlegung selbst finden.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sound, sanDe, playMoveSound, loading } from '../ui.js';
import { header, progressBar } from '../components.js';
import { store } from '../storage.js';
import { loadPuzzleRange } from '../puzzles.js';
import { pvToSan, uciToSan } from '../explain.js';
import { puzzleItems, gameItems, buildRound, isRefutation, recordSafety, safetyAccuracy } from '../safetycheck.js';
import { ownAnalysed } from '../leitplan.js';

const N = 10;
const toMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
const COLOR = { w: 'Weiß', b: 'Schwarz' };

export function renderSafetyCheck(root) {
  let destroyed = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const bar = progressBar();
  const label = h('div', { class: 'muted small' });
  const info = h('div', { class: 'card safety-card' }, loading(2));
  root.append(header('Sicherheits-Check', { back: '#/leitplan' }),
    h('main', { class: 'game-layout fit fit-puzzle' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, label, bar.el), info)));

  let items = []; let i = 0; let correct = 0;
  let cur = null; // { item, phase: 'ask'|'refute'|'done', tries, chess }
  async function start() {
    const r = store.puzzleState().rating;
    const pz = (await loadPuzzleRange(r - 250, r + 150)).filter((p) => p.rating >= r - 250 && p.rating <= r + 150);
    if (destroyed) return;
    let own = [];
    try { own = gameItems(ownAnalysed().slice(-15)); } catch { own = []; }
    items = buildRound(puzzleItems(pz), own, N);
    i = 0; correct = 0;
    if (!items.length) { info.replaceChildren(h('p', {}, 'Keine Beispiele gefunden – bitte einmal online öffnen.')); return; }
    show();
  }
  function show() {
    bar.set(i / items.length);
    if (i >= items.length) { finish(); return; }
    const it = items[i];
    const c = new Chess(it.fen);
    cur = { item: it, phase: 'ask', tries: 0, chess: c };
    info.dataset.key = it.key; // für die Tests
    const san = uciToSan(it.fen, it.move).replace(/[+#]/g, ''); // Schach-/Mattzeichen würde die Antwort verraten
    board.setOrientation(c.turn());
    board.set(c, { shapes: [arrow(it.move, 'blue')] });
    label.textContent = `Beispiel ${i + 1} von ${items.length} · ${correct} richtig`;
    info.replaceChildren(
      it.source === 'game' ? h('div', { class: 'muted small' }, icon('library', 14), ' Aus einer deiner Partien') : null,
      h('p', {}, h('span', { class: `turn-dot ${c.turn()}` }), ` ${COLOR[c.turn()]} möchte `, h('b', {}, sanDe(san)), ' spielen (blauer Pfeil).'),
      h('p', { class: 'small muted' }, 'Prüfe wie vor jedem eigenen Zug: Was hängt danach? Welche Schachs, Schlagzüge und Drohungen hat der Gegner?'),
      h('div', { class: 'row-btns safety-answer' },
        h('button', { class: 'btn primary', onclick: () => answer(true) }, icon('check', 18), 'Sicher'),
        h('button', { class: 'btn danger', onclick: () => answer(false) }, icon('alert', 18), 'Fehler')));
  }
  function playCandidate() {
    const m = cur.chess.move(toMove(cur.item.move));
    playMoveSound(m);
    board.set(cur.chess, { lastMove: [m.from, m.to] });
    return m;
  }
  function answer(saidSafe) {
    if (!cur || cur.phase !== 'ask') return;
    const it = cur.item;
    const right = saidSafe === it.safe;
    if (!it.safe && !saidSafe) {
      // richtig erkannt: jetzt die Widerlegung finden
      cur.phase = 'refute';
      playCandidate();
      board.set(cur.chess, { interactive: cur.chess.turn(), lastMove: [it.move.slice(0, 2), it.move.slice(2, 4)] });
      info.replaceChildren(h('p', {}, h('b', { style: { color: 'var(--accent)' } }, 'Richtig – das ist ein Fehler! '), 'Zeig jetzt, wie der Gegner ihn bestraft: Spiele die Widerlegung.'),
        h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: () => reveal(true, false) }, 'Zeigen')));
      return;
    }
    reveal(right, false);
  }
  function onMove({ from, to, promotion }) {
    if (!cur || cur.phase !== 'refute') return;
    const fen = cur.chess.fen();
    const uci = from + to + (promotion || '');
    const test = new Chess(fen);
    try { test.move({ from, to, promotion }); } catch { board.set(cur.chess, { interactive: cur.chess.turn() }); return; }
    if (isRefutation(fen, uci, cur.item.line[0])) { sound.good(); reveal(true, true); return; }
    cur.tries++;
    sound.bad();
    if (cur.tries >= 2) { reveal(true, false); return; }
    board.set(cur.chess, { interactive: cur.chess.turn() });
    info.querySelector('p')?.replaceChildren(h('b', {}, 'Nicht ganz. '), 'Suche Schachs, Schlagzüge und Drohungen – noch ein Versuch!');
  }
  function reveal(right, refuted) {
    const it = cur.item;
    cur.phase = 'done';
    recordSafety(right, refuted);
    store.logActivity('safety');
    if (right) { correct++; if (!refuted && it.safe) sound.good(); } else sound.bad();
    // Stellung vor dem Zug, Widerlegung bzw. Begründung als Variante
    const start = new Chess(it.fen);
    const san = sanDe(uciToSan(it.fen, it.move));
    let text;
    if (it.safe) {
      text = h('p', {}, h('b', { style: { color: right ? 'var(--accent)' : 'var(--danger)' } }, right ? 'Richtig – der Zug ist in Ordnung. ' : 'Doch, der Zug ist in Ordnung! '),
        `${san} ist ${it.source === 'game' ? 'ein starker Zug aus deiner Partie' : 'sogar der beste Zug'}: ${pvToSan(it.fen, it.line, 6)}`);
      board.set(start, { shapes: [arrow(it.move, 'green')] });
    } else {
      const after = new Chess(it.fen); after.move(toMove(it.move));
      text = h('p', {}, h('b', { style: { color: right ? 'var(--accent)' : 'var(--danger)' } }, refuted ? 'Stark – Fehler erkannt und Widerlegung gefunden! ' : right ? 'Fehler erkannt. ' : 'Vorsicht, das ist ein Fehler! '),
        `Nach ${san} folgt ${pvToSan(after.fen(), it.line, 6)}.`);
      board.set(after, { shapes: [arrow(it.line[0], 'red')], lastMove: [it.move.slice(0, 2), it.move.slice(2, 4)] });
    }
    info.replaceChildren(text, h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', onclick: () => { i++; show(); } }, i + 1 < items.length ? 'Nächstes Beispiel' : 'Auswertung', icon('next', 16))));
  }
  function finish() {
    const acc = safetyAccuracy();
    label.textContent = `${correct} von ${items.length} richtig`;
    info.replaceChildren(
      h('div', { class: 'result-ico ' + (correct >= 8 ? 'g-gold' : 'g-teal') }, icon('shield', 32)),
      h('h2', { class: 'center' }, `${correct} von ${items.length}`),
      h('p', { class: 'center' }, correct >= 8 ? 'Sehr wachsam! Genau diese Prüfung vor jedem Zug verhindert Patzer.' : 'Übung macht wachsam: Prüfe vor jedem Zug, was danach hängt und was der Gegner droht.'),
      acc != null ? h('p', { class: 'center muted small' }, `Trefferquote der letzten 50: ${Math.round(acc * 100)} %`) : null,
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } }, h('button', { class: 'btn primary', onclick: start }, icon('refresh', 16), 'Neue Runde'), h('a', { class: 'btn', href: '#/leitplan' }, 'Zum Leitplan')));
  }
  start();
  return () => { destroyed = true; board.destroy(); };
}
