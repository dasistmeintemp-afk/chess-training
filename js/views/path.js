// Stufen-Pfad: Übersicht der Stufen und Abschlussprüfung.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, sound, toast, loading } from '../ui.js';
import { header, progressBar } from '../components.js';
import { STAGES, stageStatus, currentStage, saveExam } from '../path.js';
import { solveSequence } from './puzzles.js';
import { loadPuzzles, loadPuzzleRange } from '../puzzles.js';
import { currentStrength } from '../program.js';
import { store } from '../storage.js';
import { dueReviews, practiceData } from '../lessonpractice.js';
import { STAGE_TARGET, ownAnalysed, errorRate } from '../leitplan.js';

const EXAM_N = 10; const EXAM_PASS = 7;

export function renderPath(root) {
  const main = h('main', { class: 'page' }, loading(4));
  root.append(header('Stufen-Pfad', { back: '#/train' }), main);
  practiceData().catch(() => {}); // Übungen schon mal laden (auch für offline)
  loadPuzzles().then((puzzles) => {
    const cur = currentStage(puzzles);
    const strength = currentStrength();
    main.replaceChildren(
      h('div', { class: 'card' },
        h('b', {}, `Deine Stufe: ${cur.title} (${cur.range})`),
        h('p', { class: 'muted small' }, `Jede Stufe ab „Einsteiger“ endet mit einer Prüfung: ${EXAM_N} Puzzles, ${EXAM_PASS} musst du lösen. Du kannst die Prüfung jederzeit ablegen – wer sie besteht, darf weiter. Geschätzte Stärke: ${strength.value} (aus ${strength.source}).`)),
      (() => {
        const due = dueReviews().length;
        return due ? h('a', { class: 'card path-review', href: '#/lesson/wiederholung' }, h('div', { class: 'lead g-teal' }, icon('refresh', 20)),
          h('div', { class: 'grow' }, h('b', {}, `Wiederholung: ${due} ${due === 1 ? 'Aufgabe' : 'Aufgaben'} fällig`), h('div', { class: 'muted small' }, 'Aus deinen abgeschlossenen Lektionen – damit das Gelernte sitzt.')), icon('next', 18, 'chev')) : null;
      })(),
      ...STAGES.map((st) => stageCard(st, stageStatus(st, puzzles), st === cur)));
  });
}

function stageCard(st, s, open) {
  const bar = progressBar();
  bar.set(s.passed ? 1 : s.done / s.total);
  const nextStep = s.infos.find((i) => !i.done);
  const body = h('div', { class: 'path-steps' + (open ? '' : ' hidden') },
    s.infos.map((i) => h('a', { class: 'path-step' + (i.done ? ' done' : i === nextStep ? ' next' : ''), href: i.href },
      h('span', { class: 'path-node' }, i.done ? icon('check', 16) : icon(i.icon, 16)),
      h('span', { class: 'grow' }, h('span', { class: 'muted small' }, i.kind), h('b', {}, i.title)),
      i.sub ? h('span', { class: 'muted small' }, i.sub) : null)),
    !st.exam ? null : h('a', { class: 'path-step exam' + (s.passed ? ' done' : ''), href: `#/path/exam/${st.id}` },
      h('span', { class: 'path-node' }, s.passed ? icon('check', 16) : icon('trophy', 16)),
      h('span', { class: 'grow' }, h('span', { class: 'muted small' }, 'Abschluss'), h('b', {}, `Prüfung: ${EXAM_N} Puzzles, ${EXAM_PASS} richtig`)),
      s.exam.best ? h('span', { class: 'muted small' }, `Bestwert ${s.exam.best}/${EXAM_N}`) : null));
  const head = h('button', { class: 'path-head', onclick: () => body.classList.toggle('hidden') },
    h('div', { class: 'tile-icon ' + st.grad }, s.passed ? icon('check', 22) : icon(st.icon, 22)),
    h('div', { class: 'grow' }, h('b', {}, `${st.title} · ${st.range}`), h('div', { class: 'muted small' }, s.skipped ? 'Übersprungen – du kennst die Regeln schon' : s.passed ? (st.exam ? 'Bestanden' : 'Geschafft') : `${s.done}/${s.total} Schritte · ${st.desc}`)),
    icon('next', 18, 'chev'));
  const target = STAGE_TARGET[st.id];
  const er = open && target ? errorRate(ownAnalysed()).recent : null;
  return h('section', { class: 'card path-stage' + (s.passed ? ' passed' : '') + (open ? ' current' : '') }, head, bar.el,
    open && target ? h('a', { class: 'path-target small', href: '#/leitplan' }, icon('target', 14), ` Ziel dieser Stufe: unter ${String(target).replace('.', ',')} Fehler je Partie`, er != null ? h('span', { class: er <= target ? 'ok' : 'muted' }, ` · du: ${er.toFixed(1).replace('.', ',')}`) : h('span', { class: 'muted' }, ' · analysiere Partien, um es zu messen')) : null,
    open && nextStep ? h('a', { class: 'btn primary', href: nextStep.href, style: 'width:100%;margin-top:10px' }, icon('play', 18), `Weiter: ${nextStep.title}`) : null, body);
}

export function renderPathExam(root, stageId) {
  const st = STAGES.find((s) => s.id === stageId);
  if (!st || !st.exam) { location.hash = '#/path'; return; }
  let destroyed = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const info = h('div', { class: 'card' });
  const bar = progressBar();
  const label = h('div', { class: 'muted small' });
  root.append(header(`Prüfung: ${st.title}`, { back: '#/path' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, label, bar.el), info)));
  let list = []; let i = 0; let ok = 0;
  loadPuzzleRange(st.exam.min, st.exam.max - 1).then((all) => {
    if (destroyed) return;
    const done = store.puzzleState().done || {};
    const inRange = all.filter((p) => p.rating >= st.exam.min && p.rating < st.exam.max);
    // bevorzugt Puzzles, die man noch nicht gelöst hat; nach Schwierigkeit sortiert (leicht -> schwer)
    const fresh = inRange.filter((p) => done[p.id] !== 1);
    const pool = (fresh.length >= EXAM_N ? fresh : inRange).map((p) => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    list = pool.slice(0, EXAM_N).sort((a, b) => a.rating - b.rating);
    if (list.length < EXAM_N) { info.replaceChildren(h('p', {}, 'Für diese Stufe gibt es noch zu wenige Puzzles.')); return; }
    nextPuzzle();
  });
  function nextPuzzle() {
    bar.set(i / EXAM_N);
    if (i >= EXAM_N) return finish();
    const left = EXAM_N - i;
    label.textContent = `Aufgabe ${i + 1}/${EXAM_N} · ${ok} richtig`;
    if (ok + left < EXAM_PASS) return finish();
    const pz = list[i];
    const me = new Chess(pz.fen).turn() === 'w' ? 'b' : 'w';
    info.replaceChildren(h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + me }), h('b', {}, `${me === 'w' ? 'Weiß' : 'Schwarz'} am Zug – finde den besten Zug.`)),
      h('p', { class: 'muted small' }, 'Ein Versuch pro Aufgabe, keine Hinweise.'));
    const end = (win) => {
      ok += win ? 1 : 0; i++;
      sound[win ? 'good' : 'bad']();
      setTimeout(() => { if (!destroyed) nextPuzzle(); }, win ? 700 : 1200);
    };
    solveSequence({ board, fen: pz.fen, moves: pz.moves, onSolved: (clean) => end(clean), onFail: () => end(false) });
  }
  function finish() {
    const passed = ok >= EXAM_PASS;
    saveExam(st.id, ok, passed);
    store.logActivity('puzzle');
    bar.set(1);
    label.textContent = `Ergebnis: ${ok}/${EXAM_N}`;
    const nextSt = STAGES[STAGES.indexOf(st) + 1];
    if (passed) toast(`Stufe ${st.title} bestanden!`);
    info.replaceChildren(
      h('h3', {}, passed ? `Bestanden – ${ok} von ${EXAM_N}!` : `${ok} von ${EXAM_N} – noch nicht bestanden`),
      h('p', {}, passed ? (nextSt ? `Du hast die Stufe „${st.title}“ geschafft. Weiter geht es mit „${nextSt.title}“.` : 'Du hast alle Stufen geschafft – stark!') : `Du brauchst ${EXAM_PASS} richtige Lösungen. Arbeite die Schritte dieser Stufe durch und versuche es dann noch einmal.`),
      h('div', { class: 'row-btns' },
        h('a', { class: 'btn primary', href: '#/path' }, 'Zum Stufen-Pfad'),
        passed ? null : h('button', { class: 'btn small', onclick: () => window.dispatchEvent(new HashChangeEvent('hashchange')) }, icon('refresh', 16), 'Nochmal')));
  }
  return () => { destroyed = true; board.destroy(); };
}
