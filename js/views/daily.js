// Tagespuzzle: jeden Tag ein Puzzle für alle, der erste Versuch zählt. Mit Rangliste der Gruppe (wenn angemeldet)
// und Serie gelöster Tage. Geht auch offline (Ergebnis wird später gemeldet).
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, fmtTime, loading } from '../ui.js';
import { header } from '../components.js';
import { solveSequence } from './puzzles.js';
import { markSeen } from '../puzzles.js';
import { dayKey, dailyPuzzle, dailyResult, saveDailyResult, dailyStreak, flushCompetitions } from '../competitions.js';
import { competitionApi, syncState } from '../sync.js';

const secs = (ms) => fmtTime(Math.max(0, ms));

/** Rangliste des Tages (Leute aus den eigenen Gruppen) */
async function drawBoard(el, day) {
  if (!syncState().token) { el.replaceChildren(h('p', { class: 'muted small' }, 'Mit einem Konto auf eurem Server seht ihr hier, wer das Tagespuzzle am schnellsten gelöst hat.')); return; }
  el.replaceChildren(loading(2));
  await flushCompetitions();
  try {
    const { results } = await competitionApi.daily(day);
    el.replaceChildren(results.length ? h('div', { class: 'list compact-rank daily-rank' }, results.map((r, i) => h('div', { class: 'list-item rank-row' + (r.me ? ' me' : '') },
      h('span', { class: 'rank-pos' }, r.ok ? `${i + 1}.` : '–'), h('b', { class: 'grow' }, r.name),
      h('span', { class: 'verdict ' + (r.ok ? 'v-punish' : 'v-blunder') }, r.ok ? `✓ ${secs(r.ms)}` : '✗ verfehlt'))))
      : h('p', { class: 'muted small' }, 'Heute hat in deinen Gruppen noch niemand gespielt – sei die oder der Erste!'));
  } catch (e) { el.replaceChildren(h('p', { class: 'muted small' }, navigator.onLine === false ? 'Offline – die Rangliste erscheint, sobald du wieder online bist.' : e.message)); }
}

export function renderDaily(root) {
  const day = dayKey();
  let destroyed = false; let timer = null; let solver = null;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const msg = h('div', { class: 'puzzle-msg' });
  const clock = h('span', { class: 'clock' }, '0:00');
  const rankEl = h('div', {});
  const actions = h('div', { class: 'row-btns' });
  const streakEl = h('p', { class: 'muted small' });
  const info = h('div', { class: 'card daily-card' },
    h('div', { class: 'daily-head' }, h('b', {}, new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })), clock), msg, actions, streakEl,
    h('div', { class: 'section-title' }, 'Heute in deinen Gruppen'), rankEl);
  const main = h('main', { class: 'game-layout fit fit-puzzle' },
    h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)), h('div', { class: 'side-col' }, info));
  root.append(header('Tagespuzzle', { back: '#/puzzles' }), main);
  const showStreak = () => { const n = dailyStreak(); streakEl.textContent = n > 1 ? `🔥 ${n} Tage in Folge gelöst` : ''; };

  (async () => {
    const p = await dailyPuzzle(day);
    if (destroyed) return;
    if (!p) { msg.replaceChildren('Das Tagespuzzle konnte nicht geladen werden – bitte einmal online öffnen.'); return; }
    markSeen(p.id);
    const done = dailyResult(day);
    const turn = p.fen.split(' ')[1] === 'w' ? 'Schwarz' : 'Weiß'; // nach dem ersten (gegnerischen) Zug
    let failed = false; let finished = false;
    const start = Date.now();
    const stopClock = () => { clearInterval(timer); timer = null; };
    const finish = async (ok) => {
      if (finished) return; finished = true; stopClock();
      const ms = Date.now() - start;
      if (!done) await saveDailyResult(day, { id: p.id, ok, ms });
      const r = dailyResult(day);
      clock.textContent = secs(r?.ms ?? ms);
      showStreak();
      drawBoard(rankEl, day);
      return r;
    };
    const play = () => {
      solver?.stop();
      solver = solveSequence({
        board, fen: p.fen, moves: p.moves,
        onSolved: async () => {
          const r = await finish(!failed);
          if (destroyed) return;
          msg.replaceChildren(h('b', {}, failed ? 'Gelöst – im zweiten Anlauf.' : '✓ Gelöst!'), ` ${done ? 'Dein Ergebnis von heute steht schon.' : r?.ok ? `In ${secs(r.ms)}.` : 'Für die Rangliste zählt der erste Versuch.'} Morgen gibt es ein neues.`);
          actions.replaceChildren(h('a', { class: 'btn primary', href: '#/puzzles' }, 'Weitere Puzzles'));
        },
        onFail: async () => {
          if (!failed) { failed = true; if (!done) await finish(false); }
          if (destroyed) return;
          msg.replaceChildren(h('b', {}, 'Nicht ganz.'), ' Für die Rangliste zählt nur der erste Versuch – du kannst aber weiter knobeln.');
          actions.replaceChildren(
            h('button', { class: 'btn primary', onclick: () => { solver.retryFromCurrent(); msg.replaceChildren(`${turn} am Zug – versuch es nochmal.`); actions.replaceChildren(); } }, 'Nochmal'),
            h('button', { class: 'btn', onclick: () => { const line = solver.showSolution(); msg.replaceChildren(h('b', {}, 'Lösung: '), line); actions.replaceChildren(h('a', { class: 'btn primary', href: '#/puzzles' }, 'Weitere Puzzles')); } }, 'Lösung zeigen'));
        },
      });
    };
    if (done) {
      clock.textContent = secs(done.ms);
      msg.replaceChildren(h('b', {}, done.ok ? `✓ Heute schon gelöst (${secs(done.ms)}).` : 'Heute schon gespielt – leider verfehlt.'), ' Du kannst es dir nochmal ansehen.');
      actions.replaceChildren(h('button', { class: 'btn', onclick: () => { actions.replaceChildren(); msg.replaceChildren(`${turn} am Zug.`); play(); } }, 'Nochmal ansehen'), h('a', { class: 'btn primary', href: '#/puzzles' }, 'Weitere Puzzles'));
      board.setOrientation(turn === 'Weiß' ? 'w' : 'b');
      board.set(new Chess(p.fen), {});
      finished = true;
    } else {
      msg.replaceChildren(`${turn} am Zug – die Uhr läuft. Der erste Versuch zählt!`);
      timer = setInterval(() => { clock.textContent = secs(Date.now() - start); }, 500);
      play();
    }
    showStreak();
    drawBoard(rankEl, day);
  })();
  return () => { destroyed = true; clearInterval(timer); solver?.stop(); board.destroy(); };
}
