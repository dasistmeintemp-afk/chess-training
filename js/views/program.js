// Trainingsprogramm: Übersicht, Einstufungstest, Wochenbericht.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, modal, sound, toast, COLOR_NAME, playMoveSound } from '../ui.js';
import { header, progressBar, accColor } from '../components.js';
import { store } from '../storage.js';
import { LESSONS } from '../lessons.js';
import { loadProgram, saveProgram, resetProgram, weekProgress, currentStrength, weekReport, SKILLS, AREAS } from '../program.js';
import { solveSequence } from './puzzles.js';
import { loadPuzzleRange } from '../puzzles.js';
import { nullMoveFen } from './threats.js';

const SELF = [
  { v: 600, label: 'Anfänger', sub: 'Ich kenne die Regeln, spiele aber noch nicht lange.' },
  { v: 1000, label: 'Hobbyspieler', sub: 'Ich spiele ab und zu und kenne einfache Taktiken.' },
  { v: 1400, label: 'Fortgeschritten', sub: 'Ich kenne Eröffnungen, Taktikmotive und Grundendspiele.' },
  { v: 1800, label: 'Vereinsspieler', sub: 'Ich spiele regelmäßig Turniere oder online auf gutem Niveau.' },
];

// ---------------- Übersicht ----------------
export function renderProgram(root) {
  const p = loadProgram();
  root.append(header('Trainingsprogramm', { back: '#/train' }));
  const main = h('main', { class: 'page' });
  root.append(main);
  if (!p?.goal) {
    main.append(h('div', { class: 'hero' }, h('h2', {}, 'Werde Schritt für Schritt stärker'),
      h('p', {}, 'Ein kurzer Einstufungstest (ca. 10 Minuten) bestimmt dein Niveau in Taktik, Wachsamkeit, Wissen und Endspiel. Danach setzt du dir ein Ziel, und die App stellt dir jede Woche einen passenden Trainingsplan zusammen – mit Wochenbericht.'),
      h('a', { class: 'btn', href: '#/program/test' }, icon('play', 18), 'Einstufung starten')));
    return;
  }
  const str = currentStrength(p);
  const span = Math.max(1, p.goal.target - p.goal.from);
  const prog = Math.max(0, Math.min(1, (str.value - p.goal.from) / span));
  const bar = progressBar(); bar.set(prog);
  const wp = weekProgress(p);
  const wbar = progressBar(); wbar.set(wp.pct);
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7);

  main.append(
    h('section', { class: 'card goal-card' },
      h('div', { class: 'goal-row' },
        h('div', {}, h('div', { class: 'muted small' }, 'Dein Ziel'), h('b', { class: 'big-num' }, p.goal.target)),
        h('div', { class: 'center' }, h('div', { class: 'muted small' }, 'Aktuell'), h('b', { class: 'big-num', style: { color: 'var(--accent)' } }, str.value)),
        h('div', { style: { textAlign: 'right' } }, h('div', { class: 'muted small' }, 'Start'), h('b', { class: 'big-num muted' }, p.goal.from))),
      bar.el,
      h('p', { class: 'muted small' }, `Geschätzt aus ${str.source}. ${prog >= 1 ? 'Ziel erreicht – Zeit für ein neues!' : `Noch ${Math.max(0, p.goal.target - str.value)} Punkte bis zum Ziel.`}`)),
    h('section', { class: 'card' },
      h('h3', {}, icon('clock', 18), 'Diese Woche'),
      h('div', { class: 'muted small' }, `${Math.round(wp.pct * 100)} % erledigt · noch ${daysLeft} Tag${daysLeft > 1 ? 'e' : ''}`), wbar.el,
      wp.plan.focus.length ? h('p', { class: 'small' }, h('b', {}, 'Schwerpunkt: '), wp.plan.focus.map((f) => SKILLS[f]).join(' und '), wp.plan.reasons.length ? ` – ${wp.plan.reasons[0]}.` : '') : null,
      h('div', { class: 'week-items' }, wp.items.map((it) => {
        const pct = Math.min(1, it.have / it.target);
        const fill = h('div', { style: { width: `${pct * 100}%` } });
        return h('a', { class: 'week-item' + (pct >= 1 ? ' done' : '') + (wp.plan.focus.includes(it.area) ? ' focus' : ''), href: it.href },
          icon(it.icon, 18), h('span', { class: 'grow' }, it.label), h('span', { class: 'muted small' }, `${Math.min(it.have, it.target)}/${it.target}`),
          h('div', { class: 'week-bar' }, fill));
      }))),
    skillCard(p),
    h('section', { class: 'card row-btns' },
      p.history?.length ? h('a', { class: 'btn small', href: `#/wochenberichte?w=${p.history.at(-1).key}` }, icon('chart', 16), 'Wochenberichte') : null,
      h('a', { class: 'btn small', href: '#/program/test' }, icon('refresh', 16), 'Einstufung wiederholen'),
      h('button', { class: 'btn small', onclick: () => chooseGoal(p.placement, true) }, icon('target', 16), 'Ziel ändern'),
      h('button', { class: 'btn small danger', onclick: async () => { if (await modal('Programm beenden?', 'Ziel, Einstufung und Wochenpläne werden gelöscht. Deine Partien und Fortschritte bleiben.', [{ label: 'Beenden', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { resetProgram(); location.hash = '#/program'; location.reload(); } } }, icon('trash', 16), 'Beenden')));
}

function skillCard(p) {
  const sk = p.placement?.skills || {};
  return h('section', { class: 'card' }, h('h3', {}, icon('sparkles', 18), 'Dein Profil'),
    h('p', { class: 'muted small' }, `Einstufung vom ${new Date(p.placement?.date || Date.now()).toLocaleDateString('de-DE')} – geschätzte Spielstärke ${p.placement?.level ?? '–'}.`),
    h('div', {}, Object.entries(SKILLS).filter(([k]) => sk[k] != null).map(([k, label]) => {
      const fill = h('div', { style: { width: '0%', background: accColor(sk[k]) } });
      requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${sk[k]}%`; }));
      return h('div', { class: 'ins-row' }, h('span', {}, label), h('div', { class: 'cls-bar' }, fill), h('b', {}, `${Math.round(sk[k])} %`));
    })));
}

/** Zeitraum einer Woche als Text, z. B. „22.12.–28.12.“ */
export function weekRange(key) {
  const [y, m, d] = key.split('-').map(Number);
  const f = (dt) => dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  return `${f(new Date(y, m - 1, d))}–${f(new Date(y, m - 1, d + 6))}`;
}

/** Inhalt eines Wochenberichts (Dialog und Seite „Wochenberichte“) */
export function reportBody(key) {
  const r = weekReport(key);
  return h('div', { class: 'report-body' }, r.lines.map((l) => h('p', {}, l)),
    r.planned ? h('div', { class: 'report-items' }, r.planned.map((it) => {
      const a = AREAS.find((x) => x.id === it.id); const have = r.act[a.kind] || 0;
      return h('div', { class: 'report-item' + (have >= it.target ? ' done' : '') }, icon(have >= it.target ? 'check' : a.icon, 16), h('span', { class: 'grow' }, a.label), h('b', {}, `${have}/${it.target}`));
    })) : null);
}

/** Wochenbericht als Dialog (einmal nach Wochenwechsel); jederzeit wieder unter „Wochenberichte“ */
export function showReport(key) {
  return modal(`Wochenbericht ${weekRange(key)}`,
    h('div', {}, reportBody(key), h('p', { class: 'muted small' }, 'Dein neuer Wochenplan ist fertig und berücksichtigt diese Ergebnisse. Alle Berichte findest du jederzeit unter Training → Wochenberichte.')),
    [{ label: 'Zum Wochenplan', value: 'plan', class: 'primary' }, { label: 'Alle Wochenberichte', value: 'all' }, { label: 'Schließen', value: null }], { icon: 'chart', iconClass: 'g-blue' })
    .then((v) => { if (v === 'plan') location.hash = '#/program'; else if (v === 'all') location.hash = `#/wochenberichte?w=${key}`; });
}

/** Beim App-Start: anstehenden Wochenbericht einmal zeigen. */
export function maybeShowWeeklyReport() {
  const p = loadProgram();
  if (!p?.goal) return;
  weekProgress(p); // legt ggf. den neuen Wochenplan an und merkt den Bericht vor
  const q = loadProgram();
  if (!q.pendingReport) return;
  const key = q.pendingReport;
  delete q.pendingReport;
  saveProgram(q);
  setTimeout(() => showReport(key), 900);
}

async function chooseGoal(placement, change = false) {
  const level = placement?.level || 1000;
  const opts = [200, 400, 600].map((d) => ({ label: `${level + d}`, value: level + d }));
  const v = await modal(change ? 'Neues Ziel' : 'Setze dir ein Ziel', `<p>Deine geschätzte Spielstärke: <b>${level}</b>. Ein realistisches Ziel für die nächsten Monate sind +200 bis +400 Punkte.</p>`,
    [...opts.map((o, i) => ({ ...o, class: i === 1 ? 'primary' : '' })), { label: 'Abbrechen', value: null }]);
  if (!v) return false;
  const p = loadProgram() || {};
  p.goal = { from: change ? (p.goal?.from ?? level) : level, target: v, created: Date.now() };
  delete p.week; // Wochenplan neu berechnen
  saveProgram(p);
  toast(`Ziel gesetzt: ${v}`);
  location.hash = '#/program';
  if (change) location.reload();
  return true;
}

// ---------------- Einstufungstest ----------------
export function renderPlacement(root) {
  let destroyed = false;
  const res = { self: null, tactic: { est: 1000, k: 220, n: 0, ok: 0, used: new Set() }, vigilance: { ok: 0, n: 0 }, knowledge: { ok: 0, n: 0 }, endgame: { ok: 0, n: 0 } };
  const TACTIC_N = 8; const THREAT_N = 4;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const boardCol = h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost));
  const info = h('div', { class: 'card' });
  const bar = progressBar();
  const stepLabel = h('div', { class: 'muted small' });
  root.append(header('Einstufung', { back: '#/program' }),
    h('main', { class: 'game-layout' }, boardCol,
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, stepLabel, bar.el), info)));

  const TOTAL = 1 + TACTIC_N + THREAT_N + 7;
  let done = 0;
  const tick = (label) => { bar.set(done / TOTAL); stepLabel.textContent = label; };

  // Quizfragen aus den Lektionen
  const quizzes = (cats) => LESSONS.filter((l) => cats.includes(l.cat)).flatMap((l) => l.steps.filter((s) => s.quiz));
  const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const knowledgeQ = shuffle(quizzes(['basics', 'strategy'])).slice(0, 4);
  const endgameQ = quizzes(['endgame']).slice(0, 3);

  // 1) Selbsteinschätzung
  function stepSelf() {
    boardCol.style.display = 'none';
    tick('Schritt 1 von 5 · Selbsteinschätzung');
    info.replaceChildren(h('h3', {}, 'Wie würdest du dich einschätzen?'), h('p', { class: 'muted small' }, 'Das ist nur ein Startwert – der Test korrigiert ihn.'),
      h('div', { class: 'quiz-options' }, SELF.map((s) => h('button', { class: 'quiz-opt', onclick: () => { res.self = s.v; res.tactic.est = s.v; done++; stepTactic(); } }, h('b', {}, s.label), h('div', { class: 'muted small' }, s.sub)))));
  }

  // 2) Taktik (adaptiv)
  async function stepTactic() {
    const all = await loadPuzzleRange(res.tactic.est - 400, res.tactic.est + 400);
    if (destroyed) return;
    boardCol.style.display = '';
    if (res.tactic.n >= TACTIC_N || !all.length) { stepThreats(); return; }
    tick(`Schritt 2 von 5 · Taktik ${res.tactic.n + 1}/${TACTIC_N}`);
    const t = res.tactic;
    const pool = all.filter((p) => !t.used.has(p.id)).sort((a, b) => Math.abs(a.rating - t.est) - Math.abs(b.rating - t.est)).slice(0, 6);
    const pz = pool[Math.floor(Math.random() * pool.length)];
    t.used.add(pz.id);
    const me = new Chess(pz.fen).turn() === 'w' ? 'b' : 'w';
    info.replaceChildren(h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + me }), h('b', {}, `${COLOR_NAME[me]} am Zug – finde den besten Zug.`)), h('p', { class: 'muted small' }, 'Ein Versuch pro Aufgabe. Lass dir Zeit.'));
    const finish = (ok) => {
      t.n++; if (ok) t.ok++;
      t.est = Math.round(Math.max(300, Math.min(2400, t.est + (ok ? 1 : -1) * t.k * (ok ? Math.max(0.3, 1 - (t.est - pz.rating) / 600) : Math.max(0.3, 1 + (t.est - pz.rating) / 600)))));
      t.k = Math.max(70, Math.round(t.k * 0.82));
      done++;
      sound[ok ? 'good' : 'bad']();
      setTimeout(() => { if (!destroyed) stepTactic(); }, ok ? 700 : 1100);
    };
    solveSequence({ board, fen: pz.fen, moves: pz.moves, onSolved: (clean) => finish(clean), onFail: () => finish(false) });
  }

  // 3) Wachsamkeit (Drohung erkennen)
  let threats = null; let ti = 0;
  async function stepThreats() {
    if (!threats) { try { threats = shuffle(await (await fetch('data/threats.json')).json()).slice(0, THREAT_N); } catch { threats = []; } }
    if (destroyed) return;
    if (ti >= threats.length) { stepQuiz(knowledgeQ, 'knowledge', 'Schritt 4 von 5 · Wissen', () => stepQuiz(endgameQ, 'endgame', 'Schritt 5 von 5 · Endspiel', finishTest)); return; }
    tick(`Schritt 3 von 5 · Wachsamkeit ${ti + 1}/${threats.length}`);
    const ex = threats[ti];
    const opp = ex.me === 'w' ? 'b' : 'w';
    board.setOrientation(ex.me);
    board.set(new Chess(nullMoveFen(ex.fen)), { interactive: opp });
    info.replaceChildren(h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + ex.me }), h('b', {}, `Du spielst ${COLOR_NAME[ex.me]}. Was droht dein Gegner?`)), h('p', { class: 'muted small' }, 'Ziehe die gegnerische Figur so, wie er spielen würde.'));
    board.opts.onMove = ({ from, to, promotion }) => {
      const uci = from + to + (promotion || '');
      const c = new Chess(nullMoveFen(ex.fen));
      try { playMoveSound(c.move({ from, to, promotion })); } catch { /* egal */ }
      const ok = ex.threats.includes(uci) || (ex.mate && c.isCheckmate());
      res.vigilance.n++; if (ok) res.vigilance.ok++;
      sound[ok ? 'good' : 'bad']();
      board.opts.onMove = null;
      done++; ti++;
      setTimeout(() => { if (!destroyed) stepThreats(); }, 700);
    };
  }

  // 4/5) Quizfragen
  function stepQuiz(list, key, label, next) {
    let i = 0;
    const ask = () => {
      if (destroyed) return;
      if (i >= list.length) { next(); return; }
      const q = list[i];
      tick(`${label} ${i + 1}/${list.length}`);
      if (q.fen) { boardCol.style.display = ''; board.setOrientation(new Chess(q.fen).turn()); board.set(new Chess(q.fen), { shapes: [...(q.marks || []).map((m) => ({ orig: m, brush: 'yellow' }))] }); }
      else boardCol.style.display = 'none';
      info.replaceChildren(h('div', { class: 'lesson-q' }, icon('sparkles', 18), h('b', {}, q.quiz)),
        h('div', { class: 'quiz-options' }, q.options.map((o, oi) => h('button', {
          class: 'quiz-opt', onclick: () => {
            const ok = oi === q.answer;
            res[key].n++; if (ok) res[key].ok++;
            sound[ok ? 'good' : 'bad']();
            done++; i++;
            setTimeout(ask, 250);
          },
        }, o))));
    };
    ask();
  }

  function finishTest() {
    boardCol.style.display = 'none';
    bar.set(1); stepLabel.textContent = 'Fertig!';
    const t = res.tactic;
    const pct = (o) => (o.n ? (o.ok / o.n) * 100 : null);
    const pr = store.playerRating();
    let level = Math.round(((res.self || 1000) + t.est * 2) / 3 / 50) * 50;
    if (pr.games >= 5) level = Math.round((level + pr.r * 2) / 3 / 50) * 50;
    // Eröffnung nur bewerten, wenn es Daten gibt (geübte Linien)
    const openingPct = (() => { const op = Object.values(store.openingProgress()); if (!op.length) return null; const n = op.filter((x) => x.perfect > 0).length; return Math.min(100, 30 + n * 12); })();
    const skills = {
      tactics: Math.max(0, Math.min(100, ((t.est - 400) / 1600) * 100)),
      vigilance: pct(res.vigilance),
      knowledge: pct(res.knowledge),
      endgame: pct(res.endgame),
      opening: openingPct,
    };
    const p = loadProgram() || {};
    p.placement = { date: Date.now(), level, tacticEst: t.est, skills, self: res.self };
    delete p.week;
    saveProgram(p);
    store.logActivity('placement');
    const weakest = Object.entries(skills).filter(([, v]) => v != null).sort((a, b) => a[1] - b[1])[0];
    info.replaceChildren(
      h('div', { class: 'result-ico g-green' }, icon('trophy', 32)),
      h('h2', { class: 'center' }, `Geschätzte Spielstärke: ${level}`),
      h('p', { class: 'center muted' }, `Taktik ca. ${t.est} · ${t.ok}/${t.n} Puzzles gelöst`),
      h('div', {}, Object.entries(skills).map(([k, v]) => v == null ? null : h('div', { class: 'ins-row' }, h('span', {}, SKILLS[k]), h('div', { class: 'cls-bar' }, h('div', { style: { width: `${v}%`, background: accColor(v) } })), h('b', {}, `${Math.round(v)} %`)))),
      weakest ? h('p', { class: 'small' }, 'Dein größtes Potenzial: ', h('b', {}, SKILLS[weakest[0]]), '. Dieser Bereich bekommt im Wochenplan mehr Gewicht.') : null,
      h('button', { class: 'btn primary big', onclick: () => chooseGoal(p.placement, !!p.goal) }, icon('target', 18), p.goal ? 'Ziel anpassen' : 'Ziel festlegen'));
  }

  stepSelf();
  return () => { destroyed = true; board.destroy(); };
}
