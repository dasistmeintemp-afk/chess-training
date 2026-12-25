// Übungsrunde zu einer Lektion: 6 echte Puzzles genau zum Thema, leicht -> schwer. 5 richtig = gefestigt.
import { Board } from '../board.js';
import { h, icon, sound } from '../ui.js';
import { header, progressBar } from '../components.js';
import { getLesson, LESSONS } from '../lessons.js';
import { solveSequence } from './puzzles.js';
import { markSeen } from '../puzzles.js';
import { practiceData, practiceProgress, pickRound, savePracticeRound, ROUND, PASS } from '../lessonpractice.js';
import { lessonProgress } from '../due.js';
import { store } from '../storage.js';

export function renderLessonPractice(root, id) {
  const lesson = getLesson(id);
  if (!lesson) { location.hash = '#/lessons'; return () => {}; }
  let destroyed = false; let solver = null;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const bar = progressBar();
  const label = h('div', { class: 'muted small' });
  const info = h('div', { class: 'card' });
  root.append(header(`Üben: ${lesson.title}`, { back: `#/lesson/${id}` }),
    h('main', { class: 'game-layout fit fit-puzzle' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, label, bar.el), info)));

  let list = []; let i = 0; let ok = 0;
  const results = [];
  const start = async () => {
    const all = (await practiceData())[id] || [];
    if (destroyed) return;
    if (!all.length) { info.replaceChildren(h('p', {}, 'Zu dieser Lektion gibt es noch keine Übungen.')); return; }
    list = pickRound(all, practiceProgress()[id]?.seen || []);
    i = 0; ok = 0; results.length = 0;
    next();
  };
  const dots = () => h('div', { class: 'guide-dots' }, list.map((_, k) => h('span', { class: 'gdot' + (k === i ? ' cur' : '') + (results[k] === true ? ' ok' : results[k] === false ? ' fail' : '') })));
  function next() {
    bar.set(i / list.length);
    if (i >= list.length) { finish(); return; }
    const p = list[i];
    markSeen(p.id);
    label.replaceChildren(`Aufgabe ${i + 1} von ${list.length} · ${ok} richtig`, dots());
    const msg = h('div', { class: 'puzzle-msg' });
    const turn = p.fen.split(' ')[1] === 'w' ? 'Schwarz' : 'Weiß';
    msg.replaceChildren(h('b', {}, `${turn} am Zug`), p.note ? ' – finde den Zug, den der Meister gespielt hat. Denk an das Thema der Lektion.' : ` – wende an, was du in „${lesson.title}“ gelernt hast.`);
    const btns = h('div', { class: 'row-btns' });
    // Aufgaben aus Meisterpartien nennen die Partie; Strategie-Aufgaben erklären nach dem Lösen das Thema
    const src = p.src?.w ? `${p.src.w}${p.src.we ? ` (${p.src.we})` : ''} – ${p.src.b}${p.src.be ? ` (${p.src.be})` : ''}${p.src.y ? `, ${p.src.y}` : ''}` : null;
    const why = () => (p.note ? h('p', { class: 'small lp-note' }, icon('bulb', 16), ' ', p.note) : null);
    info.replaceChildren(msg, h('div', { class: 'muted small' }, src ? `Aus der Partie ${src}` : `Puzzle #${p.id} · Wertung ${p.rating}`), btns);
    let failed = false;
    const advance = () => { i++; next(); };
    solver?.stop();
    solver = solveSequence({
      board, fen: p.fen, moves: p.moves,
      onSolved: () => {
        if (destroyed) return;
        results[i] = !failed; if (!failed) ok++;
        msg.replaceChildren(h('b', { style: { color: 'var(--accent)' } }, failed ? 'Gelöst – im zweiten Anlauf.' : 'Richtig!'), why() || '');
        btns.replaceChildren(h('button', { class: 'btn primary', onclick: advance }, i + 1 < list.length ? 'Nächste Aufgabe' : 'Auswertung', icon('next', 16)));
      },
      onFail: () => {
        if (destroyed) return;
        if (!failed) { failed = true; results[i] = false; }
        msg.replaceChildren(h('b', { style: { color: 'var(--danger)' } }, 'Nicht ganz.'), ' Versuch es nochmal oder sieh dir die Lösung an.');
        btns.replaceChildren(
          h('button', { class: 'btn small', onclick: () => { solver.retryFromCurrent(); msg.replaceChildren(`${turn} am Zug – nochmal.`); } }, 'Nochmal'),
          h('button', { class: 'btn small', onclick: () => { const line = solver.showSolution(); msg.replaceChildren(h('b', {}, 'Lösung: '), line, why() || ''); btns.replaceChildren(h('button', { class: 'btn primary', onclick: advance }, 'Weiter', icon('next', 16))); } }, 'Lösung zeigen'));
      },
    });
  }
  function finish() {
    const r = savePracticeRound(id, ok, list.map((p) => p.id));
    store.logActivity('practice');
    const passed = ok >= PASS;
    if (passed) sound.good();
    label.replaceChildren(`${ok} von ${list.length} richtig`, dots());
    /** @type {any[]} */
    const all = LESSONS;
    const idx = all.indexOf(lesson);
    const nxt = all.slice(idx + 1).find((l) => !lessonProgress()[l.id]?.done) || null;
    info.replaceChildren(
      h('div', { class: 'result-ico ' + (passed ? 'g-gold' : 'g-orange') }, icon(passed ? 'trophy' : 'target', 32)),
      h('h2', { class: 'center' }, passed ? 'Gefestigt!' : 'Fast geschafft'),
      h('p', { class: 'center' }, passed ? `${ok} von ${list.length} – das Thema sitzt.` : `${ok} von ${list.length}. Für „gefestigt“ brauchst du ${PASS} – eine neue Runde hat andere Aufgaben.`),
      r.rounds > 1 ? h('p', { class: 'center muted small' }, `Bestes Ergebnis: ${r.best} von ${ROUND}`) : null,
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } },
        h('button', { class: 'btn' + (passed ? '' : ' primary'), onclick: start }, icon('refresh', 16), 'Neue Runde'),
        nxt && passed ? h('a', { class: 'btn primary', href: `#/lesson/${nxt.id}` }, 'Nächste Lektion', icon('next', 16)) : null,
        h('a', { class: 'btn', href: '#/path' }, 'Stufen-Pfad')));
  }
  start();
  return () => { destroyed = true; solver?.stop(); board.destroy(); };
}
