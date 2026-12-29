// Lektionskurs: Übersicht und interaktive Lektionen (Erklärung, Aufgabe, Quiz).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, toast } from '../ui.js';
import { header, progressBar } from '../components.js';
import { CATEGORIES, LESSONS, RULE_LESSONS, getLesson, categoryOf } from '../lessons.js';
import { freeDests, applyFree, boardFen, attackedByBlack, starsDone, minMoves, pawnStart, pawnMoves, pawnApply, pawnWinner, pawnAi, CHASES, chaseBlackMove, chaseWinner } from '../freeboard.js';
import { store, safeSetItem } from '../storage.js';
import { wonAgainst } from '../path.js';
import { evalPosition } from '../analysis.js';
import { winPctFor, formatScore, getEngine } from '../engine.js';
import { explainWrongMove } from '../explain.js';
import { lessonProgress, nextLesson, nextRuleLesson } from '../due.js';
import { askCoachCard } from './askcoach.js';
import { scheduleLesson, reviewLesson, reviewAnswer, hasPractice, ROUND } from '../lessonpractice.js';

const KEY = 'sct.lessons';
export { lessonProgress, nextLesson, nextRuleLesson };
const saveProgress = (p) => safeSetItem(KEY, JSON.stringify(p));
const strip = (san) => san.replace(/[+#!?]/g, '');
// Stellungen ohne Könige (Regelkurs) zeigen, ohne dass chess.js sie ablehnt
const anyChess = (fen) => { try { return new Chess(fen); } catch { return new Chess(fen, { skipValidation: true }); } };
const STAR = '<polygon points="50,18 58,39 80,40 63,54 69,76 50,64 31,76 37,54 20,40 42,39" fill="#f6c343" stroke="#a87a00" stroke-width="3" stroke-linejoin="round"/>';
const DANGER = '<rect x="3" y="3" width="94" height="94" rx="8" fill="#e5484d" fill-opacity=".38"/>';
const starShape = (sq) => ({ orig: sq, customSvg: { html: STAR } });
/** zählt als Übung (für „auf Anhieb richtig“) */
export const isExercise = (s) => !!(s.task || s.quiz || s.stars || s.game || s.chase);


export function renderLessonList(root) {
  const prog = lessonProgress();
  const done = LESSONS.filter((l) => prog[l.id]?.done).length;
  const next = nextLesson();
  const bar = progressBar();
  bar.set(done / LESSONS.length);
  root.append(header('Lektionen', { back: '#/train' }),
    h('main', { class: 'page' },
      h('div', { class: 'card' },
        h('div', { class: 'lesson-overview' }, h('div', {}, h('b', {}, `${done} von ${LESSONS.length} Lektionen abgeschlossen`),
          h('div', { class: 'muted small' }, 'Ein Kurs vom Anfänger zum Vereinsspieler – mit Erklärungen, Aufgaben und Quizfragen.'))),
        bar.el,
        h('div', { class: 'row-btns' },
          next ? h('a', { class: 'btn primary', href: `#/lesson/${next.id}` }, icon('play', 18), done ? `Weiter: ${next.title}` : `Starten: ${next.title}`) : h('p', {}, 'Alle Lektionen abgeschlossen – stark!'),
          h('a', { class: 'btn', href: '#/prinzipien' }, icon('book', 18), 'Alle Schachprinzipien'))),
      CATEGORIES.map((c) => {
        const ls = LESSONS.filter((l) => l.cat === c.id);
        const n = ls.filter((l) => prog[l.id]?.done).length;
        return [
          h('div', { class: 'section-title' }, `${c.title} · ${n}/${ls.length}`),
          h('div', { class: 'list' }, ls.map((l) => {
            const p = prog[l.id];
            const tasks = l.steps.filter(isExercise).length;
            return h('a', { class: 'list-item', href: `#/lesson/${l.id}` },
              h('div', { class: 'lead ' + c.grad }, p?.done ? icon('check', 20) : icon(c.icon, 18)),
              h('div', { class: 'grow' }, h('b', {}, l.title),
                h('div', { class: 'muted small' }, p?.done ? `Abgeschlossen · ${p.score}/${tasks} auf Anhieb richtig` : p?.step ? `Begonnen · Schritt ${p.step + 1} von ${l.steps.length}` : `${l.steps.length} Schritte · ${tasks} Übungen`)),
              icon('next', 20, 'chev'));
          })),
        ];
      })));
}

export function renderLesson(root, id) {
  // „Wiederholung“: fällige Aufgaben und Quizfragen aus abgeschlossenen Lektionen, wie eine Lektion durchgespielt
  const review = id === 'wiederholung';
  /** @type {any} */
  const lesson = review ? reviewLesson() : getLesson(id);
  if (!lesson) { location.hash = '#/lessons'; return () => {}; }
  if (review && !lesson.steps.length) {
    root.append(header('Wiederholung', { back: '#/path' }), h('main', { class: 'page narrow' }, h('section', { class: 'card center' },
      h('div', { class: 'result-ico g-green' }, icon('check', 32)), h('h2', {}, 'Nichts fällig'),
      h('p', { class: 'muted' }, 'Aufgaben aus abgeschlossenen Lektionen kommen nach 1, 3, 7, 16 und 35 Tagen wieder – so bleibt das Gelernte hängen.'),
      h('a', { class: 'btn primary', href: '#/path' }, 'Zum Stufen-Pfad'))));
    return () => {};
  }
  const cat = review ? { title: 'Wiederholung', grad: 'g-teal' } : categoryOf(lesson);
  const rules = lesson.cat === 'rules';
  /** @type {any[]} */
  const list = rules ? RULE_LESSONS : LESSONS;
  const back = review ? '#/path' : rules ? '#/basics' : '#/lessons';
  const prog = lessonProgress();
  const state = review ? {} : prog[id] || {};
  const reviewed = new Map(); // Wiederholung: Schlüssel -> auf Anhieb richtig?
  const noteReview = (st, ok) => { if (review && st._key && !reviewed.has(st._key)) { reviewed.set(st._key, ok); reviewAnswer(st._key, ok); } };
  let idx = state.done ? 0 : Math.min(state.step || 0, lesson.steps.length - 1);
  const solved = new Set(); // Schritte, die erledigt sind (Weiter freigeschaltet)
  const firstTry = new Set(state.firstTry || []);
  let destroyed = false;
  let lastFen = new Chess().fen();
  let task = null; // laufende Aufgabe
  let free = null; // laufende Sterne-Aufgabe oder Bauernspiel

  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const bar = progressBar();
  const stepLabel = h('div', { class: 'muted small' });
  const content = h('div', { class: 'card lesson-card' });
  const prevBtn = h('button', { class: 'btn', onclick: () => go(idx - 1) }, icon('back', 18), 'Zurück');
  const nextBtn = h('button', { class: 'btn primary', onclick: () => go(idx + 1) }, 'Weiter', icon('next', 18));

  root.append(header(lesson.title, { back }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' },
        h('div', { class: 'card' }, h('div', { class: 'lesson-head' }, h('span', { class: 'chip ' + cat.grad }, cat.title), stepLabel), bar.el),
        content,
        h('div', { class: 'lesson-nav' }, prevBtn, nextBtn),
        // eigene Fragen zum aktuellen Schritt (mit KI-Coach, sonst aus den Schachprinzipien)
        review ? null : askCoachCard({ title: lesson.title, lesson: lesson.id, get: () => { const st = lesson.steps[idx] || {}; return { text: [st.text, st.q, st.explain].filter(Boolean).join(' '), fen: st.fen || lastFen }; } }))));

  function persist(extra = {}) {
    if (review) return;
    const p = lessonProgress();
    p[id] = { ...(p[id] || {}), step: idx, firstTry: [...firstTry], ...extra };
    saveProgress(p);
  }

  function go(i) {
    if (i < 0) return;
    if (i >= lesson.steps.length) { finish(); return; }
    idx = i;
    persist();
    render();
  }

  function shapesOf(st) {
    return [...(st.arrows || []).map((a) => arrow(a, 'green')), ...(st.marks || []).map((m) => ({ orig: m, brush: 'yellow' }))];
  }

  function render() {
    task = null; free = null;
    const st = lesson.steps[idx];
    bar.set((idx + 1) / lesson.steps.length);
    stepLabel.textContent = `Schritt ${idx + 1} von ${lesson.steps.length}`;
    prevBtn.disabled = idx === 0;
    content.replaceChildren();
    content.classList.remove('lesson-anim'); void content.offsetWidth; content.classList.add('lesson-anim');
    if (st._from) content.append(h('div', { class: 'muted small review-from' }, icon('refresh', 14), ` Aus der Lektion „${st._from}“`));
    if (st.stars) return renderStars(st);
    if (st.game) return renderPawnGame(st);
    if (st.chase) return renderChase(st);
    const fen = st.fen || lastFen;
    lastFen = fen;
    const c = anyChess(fen);
    board.setOrientation(st.task ? c.turn() : (st.fen ? c.turn() : board.orientation));
    if (st.task) return renderTask(st, c);
    board.set(c, { shapes: shapesOf(st) });
    if (st.quiz) return renderQuiz(st);
    content.append(h('div', { class: 'lesson-text', html: st.text }));
    if (st.link) content.append(h('a', { class: 'btn small', href: st.link[0] }, icon('play', 16), st.link[1]));
    setNext(true);
  }

  function setNext(enabled) {
    nextBtn.disabled = !enabled;
    nextBtn.replaceChildren(...(idx === lesson.steps.length - 1 ? [icon('check', 18), 'Lektion abschließen'] : ['Weiter', icon('next', 18)]));
  }

  // ---------- Sterne sammeln / Figuren schlagen (freies Brett) ----------
  function renderStars(st) {
    board.setOrientation('w');
    const par = minMoves(st);
    const msg = h('div', { class: 'task-msg' });
    const expl = h('div', { class: 'task-expl' });
    const count = h('span', { class: 'muted small' });
    const start = () => {
      free = { kind: 'stars', st, pieces: { ...st.pieces }, stars: [...(st.targets || [])], moves: 0, done: false, msg, expl, count, par };
      msg.replaceChildren(); expl.replaceChildren();
      drawStars();
    };
    content.append(
      h('div', { class: 'lesson-q' }, icon('sparkles', 18), h('b', {}, st.stars)),
      h('div', { class: 'stars-info' }, count),
      msg, expl,
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn small stars-hint', onclick: () => { msg.innerHTML = `<p class="muted">${st.hint}</p>`; } }, icon('bulb', 16), 'Tipp'),
        h('button', { class: 'btn small', onclick: start }, icon('refresh', 16), 'Von vorn')));
    start();
    setNext(solved.has(idx));
  }

  function drawStars(lastMove) {
    const f = free;
    const done = starsDone(f.pieces, f.stars, f.st.capture);
    const left = f.stars.length + (f.st.capture ? Object.values(f.pieces).filter((p) => p === p.toLowerCase()).length : 0);
    const hintBtn = content.querySelector('.stars-hint'); if (hintBtn) /** @type {HTMLElement} */ (hintBtn).hidden = done; // geschafft: kein Tipp mehr
    f.count.textContent = done ? `${f.moves} ${f.moves === 1 ? 'Zug' : 'Züge'}` : `Noch ${left} · ${f.moves} ${f.moves === 1 ? 'Zug' : 'Züge'}`;
    const danger = f.st.safe ? [...attackedByBlack(f.pieces)].filter((x) => !f.pieces[x]).map((x) => ({ orig: x, customSvg: { html: DANGER } })) : [];
    board.setFree({ fen: boardFen(f.pieces), dests: done ? new Map() : freeDests(f.pieces, f.st), lastMove, shapes: [...danger, ...f.stars.map(starShape)] });
  }

  function onFreeMove(from, to) {
    const f = free;
    if (f.kind === 'game') return onPawnMove(from, to);
    if (f.kind === 'chase') return onChaseMove(from, to);
    if (f.done) return;
    const r = applyFree(f.pieces, from, to);
    f.pieces = r.pieces; f.moves++;
    const got = f.stars.includes(to);
    f.stars = f.stars.filter((x) => x !== to);
    playMoveSound({ captured: r.captured, flags: r.captured ? 'c' : 'n', san: r.captured ? 'x' : '' });
    if (got) sound.good();
    if (r.promoted) toast('Umwandlung: Aus dem Bauern wird eine Dame!');
    if (starsDone(f.pieces, f.stars, f.st.capture)) {
      f.done = true;
      const perfect = f.par == null || f.moves <= f.par;
      solved.add(idx);
      if (perfect) firstTry.add(idx);
      persist();
      if (!got) sound.good();
      f.msg.innerHTML = `<p><b style="color:var(--accent)">Geschafft in ${f.moves} ${f.moves === 1 ? 'Zug' : 'Zügen'}!</b> ${perfect ? (f.par ? 'Schneller geht es nicht. ⭐' : '') : `Es geht sogar in ${f.par} Zügen – probier es mit „Von vorn“, wenn du magst.`}</p>`;
      f.expl.innerHTML = `<p>${f.st.explain}</p>`;
      board.wrap.classList.add('flash-good'); setTimeout(() => board.wrap.classList.remove('flash-good'), 700);
      setNext(true);
    }
    drawStars([from, to]);
  }

  // ---------- Bauernspiel ----------
  function renderPawnGame(st) {
    board.setOrientation('w');
    const msg = h('div', { class: 'task-msg' });
    const levelSel = h('div', { class: 'seg small-seg' });
    let level = 1;
    const drawLevel = () => levelSel.replaceChildren(.../** @type {[number, string][]} */ ([[1, 'Leicht'], [2, 'Schwerer']]).map(([v, l]) => h('button', { class: level === v ? 'active' : '', onclick: () => { level = v; drawLevel(); start(); } }, l)));
    const start = () => {
      free = { kind: 'game', pieces: pawnStart(), turn: 'w', over: false, msg, get level() { return level; } };
      msg.innerHTML = '<p>Du bist am Zug (Weiß).</p>';
      drawPawns();
    };
    drawLevel();
    content.append(h('div', { class: 'lesson-q' }, icon('sparkles', 18), h('b', {}, st.text)), levelSel, msg,
      h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: start }, icon('refresh', 16), 'Neues Spiel')));
    start();
    setNext(solved.has(idx) || !!state.done);
  }

  function drawPawns(lastMove) {
    const f = free;
    const dests = new Map();
    if (!f.over && f.turn === 'w') for (const [a, b] of pawnMoves(f.pieces, 'w')) { if (!dests.has(a)) dests.set(a, []); dests.get(a).push(b); }
    board.setFree({ fen: boardFen(f.pieces), dests, lastMove });
  }

  function endPawnGame(winner) {
    const f = free; f.over = true;
    if (winner === 'w') {
      sound.good();
      solved.add(idx); firstTry.add(idx); persist();
      f.msg.innerHTML = '<p><b style="color:var(--accent)">Gewonnen! 🎉</b> Du hast das Bauernspiel für dich entschieden.</p>';
      board.wrap.classList.add('flash-good'); setTimeout(() => board.wrap.classList.remove('flash-good'), 700);
    } else {
      sound.bad();
      f.msg.innerHTML = '<p><b>Diesmal hat der Computer gewonnen.</b> Versuch es noch einmal – achte darauf, deine Bauern gegenseitig zu decken. Du kannst auch einfach weitergehen.</p>';
    }
    setNext(true);
  }

  function onPawnMove(from, to) {
    const f = free;
    if (f.over || f.turn !== 'w' || !pawnMoves(f.pieces, 'w').some(([a, b]) => a === from && b === to)) { drawPawns(); return; }
    const captured = f.pieces[to];
    f.pieces = pawnApply(f.pieces, [from, to]);
    playMoveSound({ captured, flags: captured ? 'c' : 'n', san: captured ? 'x' : '' });
    const w = pawnWinner(f.pieces, 'w');
    if (w) { drawPawns([from, to]); endPawnGame('w'); return; }
    f.turn = 'b';
    drawPawns([from, to]);
    f.msg.innerHTML = '<p class="muted">Der Computer überlegt …</p>';
    setTimeout(() => {
      if (destroyed || free !== f) return;
      const m = pawnAi(f.pieces, 'b', { level: f.level });
      const cap = f.pieces[m[1]];
      f.pieces = pawnApply(f.pieces, m);
      playMoveSound({ captured: cap, flags: cap ? 'c' : 'n', san: cap ? 'x' : '' });
      f.turn = 'w';
      drawPawns(m);
      const wb = pawnWinner(f.pieces, 'b');
      if (wb) { endPawnGame('b'); return; }
      f.msg.innerHTML = '<p>Du bist am Zug.</p>';
    }, 500);
  }

  // ---------- Jagdspiel: eine Figur gegen Bauern ----------
  function renderChase(st) {
    board.setOrientation('w');
    const msg = h('div', { class: 'task-msg' });
    let showDanger = true;
    const dangerBox = h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { showDanger = e.target.checked; drawChase(); } }), ' Gefährliche Felder zeigen');
    const start = () => {
      free = { kind: 'chase', pieces: { ...CHASES[st.chase].start }, over: false, turn: 'w', msg, moves: 0, danger: () => showDanger };
      msg.innerHTML = '<p>Du bist am Zug.</p>';
      drawChase();
    };
    content.append(h('div', { class: 'lesson-q' }, icon('sparkles', 18), h('b', {}, st.text)), dangerBox, msg,
      h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: start }, icon('refresh', 16), 'Neues Spiel')));
    start();
    setNext(solved.has(idx) || !!state.done);
  }

  function drawChase(lastMove) {
    const f = free;
    const pawnsLeft = Object.values(f.pieces).filter((p) => p === 'p').length;
    const danger = f.danger() && !f.over ? [...attackedByBlack(f.pieces)].filter((x) => !f.pieces[x] || f.pieces[x] !== 'p').map((x) => ({ orig: x, customSvg: { html: DANGER } })) : [];
    board.setFree({ fen: boardFen(f.pieces), dests: !f.over && f.turn === 'w' ? freeDests(f.pieces) : new Map(), lastMove, shapes: danger });
    f.left = pawnsLeft;
  }

  function endChase(winner, why) {
    const f = free; f.over = true;
    if (winner === 'w') {
      sound.good();
      solved.add(idx); firstTry.add(idx); persist();
      f.msg.innerHTML = `<p><b style="color:var(--accent)">Gewonnen in ${f.moves} Zügen! 🎉</b> Alle Bauern sind geschlagen.</p>`;
      board.wrap.classList.add('flash-good'); setTimeout(() => board.wrap.classList.remove('flash-good'), 700);
    } else {
      sound.bad();
      f.msg.innerHTML = `<p><b>${why}</b> Versuch es noch einmal – oder geh einfach weiter.</p>`;
    }
    setNext(true);
    drawChase();
  }

  function onChaseMove(from, to) {
    const f = free;
    if (f.over || f.turn !== 'w') return;
    const r = applyFree(f.pieces, from, to);
    f.pieces = r.pieces; f.moves++;
    playMoveSound({ captured: r.captured, flags: r.captured ? 'c' : 'n', san: r.captured ? 'x' : '' });
    if (chaseWinner(f.pieces) === 'w') { drawChase([from, to]); endChase('w'); return; }
    f.turn = 'b';
    drawChase([from, to]);
    setTimeout(() => {
      if (destroyed || free !== f) return;
      const m = chaseBlackMove(f.pieces);
      if (m) {
        const cap = f.pieces[m[1]];
        f.pieces = pawnApply(f.pieces, m);
        playMoveSound({ captured: cap, flags: cap ? 'c' : 'n', san: cap ? 'x' : '' });
        const w = chaseWinner(f.pieces);
        if (w === 'b') { drawChase(m); endChase('b', cap ? 'Ein Bauer hat deine Figur geschlagen!' : 'Ein Bauer ist durchgekommen.'); return; }
      }
      f.turn = 'w';
      f.msg.innerHTML = `<p>Du bist am Zug · noch ${Object.values(f.pieces).filter((p) => p === 'p').length} Bauern.</p>`;
      drawChase(m);
    }, 450);
  }

  // ---------- Quiz ----------
  function renderQuiz(st) {
    const answered = solved.has(idx);
    const fb = h('div', { class: 'quiz-fb' });
    let tries = 0;
    const opts = h('div', { class: 'quiz-options' }, st.options.map((o, i) => h('button', {
      class: 'quiz-opt', onclick: (e) => {
        if (solved.has(idx)) return;
        tries++;
        const ok = i === st.answer;
        e.currentTarget.classList.add(ok ? 'right' : 'wrong');
        if (!ok) noteReview(st, false);
        if (ok) {
          sound.good();
          solved.add(idx);
          if (tries === 1) firstTry.add(idx);
          noteReview(st, tries === 1);
          persist();
          fb.innerHTML = `<p><b style="color:var(--accent)">Richtig!</b> ${st.explain}</p>`;
          setNext(true);
        } else {
          sound.bad();
          fb.innerHTML = '<p><b style="color:var(--danger)">Nicht ganz.</b> Versuch es noch einmal.</p>';
        }
      },
    }, o)));
    content.append(h('div', { class: 'lesson-q' }, icon('sparkles', 18), h('b', {}, st.quiz)), opts, fb);
    if (answered) { opts.children[st.answer].classList.add('right'); fb.innerHTML = `<p>${st.explain}</p>`; }
    setNext(answered);
  }

  // ---------- Aufgabe ----------
  function renderTask(st, _c) {
    task = { st, ch: new Chess(st.fen), k: 0, failed: false, done: solved.has(idx), msg: null, expl: null };
    const me = task.ch.turn();
    const msg = h('div', { class: 'task-msg' });
    const expl = h('div', { class: 'task-expl' });
    task.msg = msg; task.expl = expl;
    content.append(
      h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + me }), h('b', {}, st.task)),
      msg, expl,
      task.done ? null : h('div', { class: 'row-btns task-help' },
        h('button', { class: 'btn small', onclick: showHint }, icon('bulb', 16), 'Tipp'),
        h('button', { class: 'btn small', onclick: showSolution }, icon('eye', 16), 'Lösung zeigen')));
    if (task.done) {
      // bereits gelöst: Endstellung zeigen
      for (const san of st.solution) task.ch.move(san);
      board.set(task.ch, {});
      msg.innerHTML = '<b style="color:var(--accent)">Gelöst.</b>';
      expl.innerHTML = `<p>${st.explain}</p>`;
      setNext(true);
      return;
    }
    board.set(task.ch, { interactive: me });
    setNext(false);
  }

  function showHint() {
    if (!task || task.done) return;
    task.failed = true;
    const san = task.st.solution[task.k];
    const m = new Chess(task.ch.fen()).move(san);
    board.setShapes([{ orig: m.from, brush: 'yellow' }]);
    task.msg.innerHTML = `<p class="muted">${task.st.hint || 'Schau dir die markierte Figur an.'}</p>`;
  }

  function showSolution() {
    if (!task || task.done || task.revealing) return;
    task.revealing = true; // nicht doppelt abspielen
    task.failed = true;
    const rest = task.st.solution.slice(task.k);
    let i = 0;
    const tick = () => {
      if (destroyed || !task) return;
      if (i >= rest.length) { complete(true); return; }
      const m = task.ch.move(rest[i]);
      playMoveSound(m);
      board.set(task.ch, { lastMove: [m.from, m.to] });
      i++;
      setTimeout(tick, 650);
    };
    tick();
  }

  function complete(viaSolution = false) {
    if (!task) return;
    task.done = true;
    content.querySelector('.task-help')?.remove(); // Tipp/Lösung nach dem Lösen weg
    solved.add(idx);
    if (!task.failed && !viaSolution) firstTry.add(idx);
    noteReview(task.st, !task.failed && !viaSolution);
    persist();
    if (!viaSolution) sound.good();
    task.msg.innerHTML = viaSolution ? '<b>Lösung:</b>' : `<b style="color:var(--accent)">${task.failed ? 'Gelöst (mit Hilfe).' : 'Richtig!'}</b>`;
    task.expl.innerHTML = `<p>${task.st.explain}</p>`;
    board.wrap.classList.add('flash-good'); setTimeout(() => board.wrap.classList.remove('flash-good'), 700);
    setNext(true);
  }

  async function onMove({ from, to, promotion }) {
    if (free) { onFreeMove(from, to); return; }
    if (!task || task.done) return;
    const { st, ch } = task;
    const fen = ch.fen();
    const test = new Chess(fen);
    let m;
    try { m = test.move({ from, to, promotion }); } catch { board.set(ch, { interactive: ch.turn() }); return; }
    const expected = st.solution[task.k];
    const lastUserMove = task.k >= st.solution.length - 1 || task.k + 2 >= st.solution.length;
    const expectedMate = st.solution.at(-1).includes('#');
    let ok = !!st.any || strip(m.san) === strip(expected) || (task.k === 0 && (st.alts || []).some((a) => strip(a) === strip(m.san)));
    if (!ok && lastUserMove && expectedMate) ok = test.isCheckmate();
    let equal = false;
    if (!ok && !rules && !(lastUserMove && expectedMate)) {
      // gleichwertiger Zug? (Engine)
      task.msg.innerHTML = '<p class="muted">Prüfe deinen Zug …</p>';
      board.set(test, { lastMove: [from, to] });
      const exp = new Chess(fen); exp.move(expected);
      const [a, b] = await Promise.all([evalPosition(test.fen(), { depth: 14, multipv: 1 }), evalPosition(exp.fen(), { depth: 14, multipv: 1 })]);
      if (destroyed || !task || task.ch.fen() !== fen) return;
      if (a && b && winPctFor(a.score, ch.turn()) >= winPctFor(b.score, ch.turn()) - 3) equal = true;
    }
    if (ok || equal) {
      ch.move({ from, to, promotion });
      playMoveSound(m);
      board.set(ch, { lastMove: [from, to] });
      if (equal) {
        task.msg.innerHTML = `<p><b style="color:var(--accent)">Auch gut!</b> ${sanDe(m.san)} ist gleichwertig. Die geplante Lösung war ${sanDe(new Chess(fen).move(expected).san)}.</p>`;
        complete(); return;
      }
      task.k++;
      if (task.k >= st.solution.length || ch.isGameOver()) { complete(); return; }
      // Antwort des Gegners automatisch
      task.msg.innerHTML = '<p class="muted">Gut! Der Gegner antwortet …</p>';
      setTimeout(() => {
        if (destroyed || !task) return;
        const r = ch.move(st.solution[task.k]);
        task.k++;
        playMoveSound(r);
        board.set(ch, { lastMove: [r.from, r.to], interactive: ch.turn() });
        if (task.k >= st.solution.length) { complete(); return; }
        task.msg.innerHTML = '<p>Richtig – und weiter!</p>';
      }, 550);
      return;
    }
    // falscher Zug
    task.failed = true;
    sound.bad();
    board.set(test, { lastMove: [from, to] });
    board.wrap.classList.add('flash-bad'); setTimeout(() => board.wrap.classList.remove('flash-bad'), 600);
    task.msg.innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> ist nicht die Lösung.</p>`;
    if (rules) {
      // Regelkurs: keine Engine-Erklärung, sondern der Tipp
      task.expl.innerHTML = `<p class="muted">${st.hint}</p>`;
      setTimeout(() => { if (!destroyed && task && task.ch.fen() === fen) board.set(task.ch, { interactive: task.ch.turn() }); }, 900);
      return;
    }
    const expUci = (() => { const mm = new Chess(fen).move(expected); return mm.from + mm.to + (mm.promotion || ''); })();
    explainWrongMove(fen, m.from + m.to + (m.promotion || ''), expUci, (f) => evalPosition(f, { depth: 12, multipv: 1 }), formatScore)
      .then((html) => { if (!destroyed && task && task.ch.fen() === fen) task.expl.innerHTML = html; });
    setTimeout(() => { if (!destroyed && task && task.ch.fen() === fen) board.set(task.ch, { interactive: task.ch.turn() }); }, 900);
  }

  function finish() {
    const tasks = lesson.steps.map((s, i) => (isExercise(s) ? i : -1)).filter((i) => i >= 0);
    const score = tasks.filter((i) => firstTry.has(i)).length;
    if (review) {
      const ok = [...reviewed.values()].filter(Boolean).length;
      store.logActivity('review');
      sound.good();
      content.replaceChildren(
        h('div', { class: 'result-ico g-teal' }, icon('refresh', 32)), h('h2', { class: 'center' }, 'Wiederholung geschafft'),
        h('p', { class: 'center' }, `${ok} von ${reviewed.size} auf Anhieb richtig. Richtige kommen erst in ein paar Tagen wieder, die anderen schon morgen.`),
        h('div', { class: 'row-btns', style: { justifyContent: 'center' } }, h('a', { class: 'btn primary', href: '#/path' }, 'Zum Stufen-Pfad')));
      nextBtn.disabled = true;
      return;
    }
    persist({ done: true, score, step: 0, doneAt: Date.now() });
    scheduleLesson(lesson);
    store.logActivity('lesson');
    sound.good();
    const i = list.indexOf(lesson);
    const nxt = list.slice(i + 1).find((l) => !lessonProgress()[l.id]?.done) || list[i + 1];
    content.replaceChildren(
      h('div', { class: 'result-ico g-gold' }, icon('trophy', 32)),
      h('h2', { class: 'center' }, 'Lektion abgeschlossen!'),
      h('p', { class: 'center' }, tasks.length ? `${score} von ${tasks.length} Übungen auf Anhieb richtig.` : 'Gut gemacht.'),
      hasPractice(lesson.id) ? h('p', { class: 'center muted small' }, `Festige das Gelernte mit ${ROUND} echten Puzzles zum Thema.`) : null,
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } },
        hasPractice(lesson.id) ? h('a', { class: 'btn primary', href: `#/lesson/${lesson.id}/uebung` }, icon('target', 18), 'Jetzt üben') : null,
        nxt ? h('a', { class: 'btn' + (hasPractice(lesson.id) ? '' : ' primary'), href: `#/lesson/${nxt.id}` }, 'Nächste Lektion', icon('next', 18)) : null,
        h('a', { class: 'btn', href: back }, 'Zur Übersicht')));
    nextBtn.disabled = true;
  }

  render();
  return () => { destroyed = true; getEngine().cancelAll(); board.destroy(); };
}

// ---------- Kurs „Schach von null“ ----------
/** Nächste unerledigte Regel-Lektion (null, wenn alle geschafft) */

export function renderBasics(root) {
  const prog = lessonProgress();
  const done = RULE_LESSONS.filter((l) => prog[l.id]?.done).length;
  const next = nextRuleLesson();
  const bar = progressBar();
  bar.set(done / RULE_LESSONS.length);
  const bruno = wonAgainst('b1');
  root.append(header('Schach von null', { back: '#/train' }),
    h('main', { class: 'page' },
      h('div', { class: 'card' },
        h('div', { class: 'lesson-overview' }, h('div', {}, h('b', {}, `${done} von ${RULE_LESSONS.length} Lektionen geschafft`),
          h('div', { class: 'muted small' }, 'Noch nie Schach gespielt? Hier lernst du alle Regeln – mit kleinen Aufgaben, einem Bauernspiel und am Ende deiner ersten Partie.'))),
        bar.el,
        next ? h('a', { class: 'btn primary', href: `#/lesson/${next.id}` }, icon('play', 18), done ? `Weiter: ${next.title}` : `Los geht’s: ${next.title}`)
          : h('a', { class: 'btn primary', href: '#/play?bot=b1' }, icon('knight', 18), bruno ? 'Noch eine Partie gegen Bruno' : 'Jetzt die erste Partie gegen Bruno')),
      h('div', { class: 'list' }, RULE_LESSONS.map((l, i) => {
        const p = prog[l.id];
        return h('a', { class: 'list-item', href: `#/lesson/${l.id}` },
          h('div', { class: 'lead g-green' }, p?.done ? icon('check', 20) : h('b', {}, String(i + 1))),
          h('div', { class: 'grow' }, h('b', {}, l.title),
            h('div', { class: 'muted small' }, p?.done ? 'Geschafft' : p?.step ? `Begonnen · Schritt ${p.step + 1} von ${l.steps.length}` : `${l.steps.length} Schritte`)),
          icon('next', 20, 'chev'));
      }),
      h('a', { class: 'list-item', href: '#/play?bot=b1' },
        h('div', { class: 'lead g-gold' }, bruno ? icon('check', 20) : icon('trophy', 18)),
        h('div', { class: 'grow' }, h('b', {}, 'Erste Partie: gewinne gegen Bruno'), h('div', { class: 'muted small' }, bruno ? 'Geschafft – weiter geht es im Stufen-Pfad' : 'Mit Coach, Tipps und Zurücknehmen')),
        icon('next', 20, 'chev'))),
      bruno && !next ? h('a', { class: 'btn', href: '#/path', style: { marginTop: '12px' } }, icon('flag', 18), 'Weiter im Stufen-Pfad') : null));
}
