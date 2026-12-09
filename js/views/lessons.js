// Lektionskurs: Übersicht und interaktive Lektionen (Erklärung, Aufgabe, Quiz).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, toast } from '../ui.js';
import { header, progressBar } from '../components.js';
import { CATEGORIES, LESSONS, getLesson } from '../lessons.js';
import { store } from '../storage.js';
import { evalPosition } from '../analysis.js';
import { winPctFor, formatScore, getEngine } from '../engine.js';
import { explainWrongMove } from '../explain.js';

const KEY = 'sct.lessons';
export const lessonProgress = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const saveProgress = (p) => localStorage.setItem(KEY, JSON.stringify(p));
const strip = (san) => san.replace(/[+#!?]/g, '');

/** Nächste unerledigte Lektion (für „Weiter lernen“). */
export function nextLesson() {
  const p = lessonProgress();
  return LESSONS.find((l) => !p[l.id]?.done) || null;
}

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
        next ? h('a', { class: 'btn primary', href: `#/lesson/${next.id}` }, icon('play', 18), done ? `Weiter: ${next.title}` : `Starten: ${next.title}`) : h('p', {}, 'Alle Lektionen abgeschlossen – stark!')),
      CATEGORIES.map((c) => {
        const ls = LESSONS.filter((l) => l.cat === c.id);
        const n = ls.filter((l) => prog[l.id]?.done).length;
        return [
          h('div', { class: 'section-title' }, `${c.title} · ${n}/${ls.length}`),
          h('div', { class: 'list' }, ls.map((l) => {
            const p = prog[l.id];
            const tasks = l.steps.filter((s) => s.task || s.quiz).length;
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
  const lesson = getLesson(id);
  if (!lesson) { location.hash = '#/lessons'; return () => {}; }
  const cat = CATEGORIES.find((c) => c.id === lesson.cat);
  const prog = lessonProgress();
  const state = prog[id] || {};
  let idx = state.done ? 0 : Math.min(state.step || 0, lesson.steps.length - 1);
  let solved = new Set(); // Schritte, die erledigt sind (Weiter freigeschaltet)
  let firstTry = new Set(state.firstTry || []);
  let destroyed = false;
  let lastFen = new Chess().fen();
  let task = null; // laufende Aufgabe

  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const bar = progressBar();
  const stepLabel = h('div', { class: 'muted small' });
  const content = h('div', { class: 'card lesson-card' });
  const prevBtn = h('button', { class: 'btn', onclick: () => go(idx - 1) }, icon('back', 18), 'Zurück');
  const nextBtn = h('button', { class: 'btn primary', onclick: () => go(idx + 1) }, 'Weiter', icon('next', 18));

  root.append(header(lesson.title, { back: '#/lessons' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' },
        h('div', { class: 'card' }, h('div', { class: 'lesson-head' }, h('span', { class: 'chip ' + cat.grad }, cat.title), stepLabel), bar.el),
        content,
        h('div', { class: 'lesson-nav' }, prevBtn, nextBtn))));

  function persist(extra = {}) {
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
    task = null;
    const st = lesson.steps[idx];
    bar.set((idx + 1) / lesson.steps.length);
    stepLabel.textContent = `Schritt ${idx + 1} von ${lesson.steps.length}`;
    prevBtn.disabled = idx === 0;
    content.replaceChildren();
    content.classList.remove('lesson-anim'); void content.offsetWidth; content.classList.add('lesson-anim');
    const fen = st.fen || lastFen;
    lastFen = fen;
    const c = new Chess(fen);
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
        if (ok) {
          sound.good();
          solved.add(idx);
          if (tries === 1) firstTry.add(idx);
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
  function renderTask(st, c) {
    task = { st, ch: new Chess(st.fen), k: 0, failed: false, done: solved.has(idx) };
    const me = task.ch.turn();
    const msg = h('div', { class: 'task-msg' });
    const expl = h('div', { class: 'task-expl' });
    task.msg = msg; task.expl = expl;
    content.append(
      h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + me }), h('b', {}, st.task)),
      msg, expl,
      h('div', { class: 'row-btns' },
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
    solved.add(idx);
    if (!task.failed && !viaSolution) firstTry.add(idx);
    persist();
    if (!viaSolution) sound.good();
    task.msg.innerHTML = viaSolution ? '<b>Lösung:</b>' : `<b style="color:var(--accent)">${task.failed ? 'Gelöst (mit Hilfe).' : 'Richtig!'}</b>`;
    task.expl.innerHTML = `<p>${task.st.explain}</p>`;
    board.wrap.classList.add('flash-good'); setTimeout(() => board.wrap.classList.remove('flash-good'), 700);
    setNext(true);
  }

  async function onMove({ from, to, promotion }) {
    if (!task || task.done) return;
    const { st, ch } = task;
    const fen = ch.fen();
    const test = new Chess(fen);
    let m;
    try { m = test.move({ from, to, promotion }); } catch { board.set(ch, { interactive: ch.turn() }); return; }
    const expected = st.solution[task.k];
    const lastUserMove = task.k >= st.solution.length - 1 || task.k + 2 >= st.solution.length;
    const expectedMate = st.solution.at(-1).includes('#');
    let ok = strip(m.san) === strip(expected) || (task.k === 0 && (st.alts || []).some((a) => strip(a) === strip(m.san)));
    if (!ok && lastUserMove && expectedMate) ok = test.isCheckmate();
    let equal = false;
    if (!ok && !(lastUserMove && expectedMate)) {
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
    const expUci = (() => { const mm = new Chess(fen).move(expected); return mm.from + mm.to + (mm.promotion || ''); })();
    explainWrongMove(fen, m.from + m.to + (m.promotion || ''), expUci, (f) => evalPosition(f, { depth: 12, multipv: 1 }), formatScore)
      .then((html) => { if (!destroyed && task && task.ch.fen() === fen) task.expl.innerHTML = html; });
    setTimeout(() => { if (!destroyed && task && task.ch.fen() === fen) board.set(task.ch, { interactive: task.ch.turn() }); }, 900);
  }

  function finish() {
    const tasks = lesson.steps.map((s, i) => (s.task || s.quiz ? i : -1)).filter((i) => i >= 0);
    const score = tasks.filter((i) => firstTry.has(i)).length;
    persist({ done: true, score, step: 0, doneAt: Date.now() });
    store.logActivity('lesson');
    sound.good();
    const i = LESSONS.indexOf(lesson);
    const nxt = LESSONS.slice(i + 1).find((l) => !lessonProgress()[l.id]?.done) || LESSONS[i + 1];
    content.replaceChildren(
      h('div', { class: 'result-ico g-gold' }, icon('trophy', 32)),
      h('h2', { class: 'center' }, 'Lektion abgeschlossen!'),
      h('p', { class: 'center' }, tasks.length ? `${score} von ${tasks.length} Übungen auf Anhieb richtig.` : 'Gut gemacht.'),
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } },
        nxt ? h('a', { class: 'btn primary', href: `#/lesson/${nxt.id}` }, 'Nächste Lektion', icon('next', 18)) : null,
        h('a', { class: 'btn', href: '#/lessons' }, 'Zur Übersicht')));
    nextBtn.disabled = true;
  }

  render();
  return () => { destroyed = true; getEngine().cancelAll(); board.destroy(); };
}
