// Taktik-Puzzles (offline, mit Stockfish erzeugt) inkl. Wertung und Puzzle-Rush.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, toast, sanDe, playMoveSound, sound, fmtTime } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';
import { uciToMove, pvToSan, explainSolution, explainWrongMove } from '../explain.js';
import { evalPosition } from '../analysis.js';
import { formatScore } from '../engine.js';

let PUZZLES = null;
export async function loadPuzzles() {
  if (PUZZLES) return PUZZLES;
  try { PUZZLES = await (await fetch('data/puzzles.json')).json(); } catch { PUZZLES = []; }
  return PUZZLES;
}

export const THEMES = {
  all: 'Alle Themen', mate: 'Matt', mateIn1: 'Matt in 1', mateIn2: 'Matt in 2', mateIn3: 'Matt in 3+', backRank: 'Grundreihe', fork: 'Gabel', pin: 'Fesselung', skewer: 'Spieß', discovered: 'Abzug', hanging: 'Hängende Figur schlagen',
  sacrifice: 'Opfer', material: 'Materialgewinn', check: 'Mit Schach', endgame: 'Endspiel', middlegame: 'Mittelspiel', opening: 'Frühe Partiephase', promotion: 'Umwandlung',
};

function hasTheme(p, t) {
  if (t === 'all') return true;
  if (t === 'mate') return p.themes.some((x) => x.startsWith('mateIn'));
  if (t === 'mateIn3') return p.themes.some((x) => /^mateIn[345]$/.test(x));
  return p.themes.includes(t);
}

/**
 * Generischer Löser für Zugfolgen.
 * opts: { board, fen, moves (UCI; moves[0] = Gegnerzug, danach abwechselnd Lösung/Antwort),
 *         onSolved(), onFail(move), onProgress(text) }
 */
export function solveSequence({ board, fen, moves, onSolved, onFail, onStep }) {
  const ch = new Chess(fen);
  let idx = 0;
  let failed = false;
  const userColor = ch.turn() === 'w' ? 'b' : 'w';
  board.setOrientation(userColor);
  board.set(ch, {});
  const playOpp = () => {
    const m = ch.move(uciToMove(moves[idx]));
    idx++;
    playMoveSound(m);
    board.set(ch, { lastMove: [m.from, m.to], interactive: userColor });
  };
  setTimeout(playOpp, 600);
  board.opts.onMove = ({ from, to, promotion }) => {
    const expected = moves[idx];
    let m;
    const test = new Chess(ch.fen());
    try { m = test.move({ from, to, promotion }); } catch { board.set(ch, { interactive: userColor }); return; }
    const uci = m.from + m.to + (m.promotion || '');
    const correct = uci === expected || test.isCheckmate();
    if (!correct) {
      failed = true;
      sound.bad();
      board.set(test, { lastMove: [from, to] });
      board.setShapes([{ orig: to, brush: 'red' }]);
      onFail(m);
      return;
    }
    ch.move(uciToMove(uci));
    idx++;
    playMoveSound(m);
    board.set(ch, { lastMove: [m.from, m.to] });
    if (idx >= moves.length || ch.isGameOver()) { sound.good(); onSolved(!failed); return; }
    onStep?.(idx);
    setTimeout(playOpp, 450);
  };
  return {
    retryFromCurrent: () => { board.set(ch, { interactive: userColor, lastMove: undefined }); },
    showSolution: () => {
      const rest = moves.slice(idx);
      const c2 = new Chess(ch.fen());
      let i = 0;
      const tick = () => {
        if (i >= rest.length) return;
        const m = c2.move(uciToMove(rest[i]));
        playMoveSound(m);
        board.set(c2, { lastMove: [m.from, m.to], shapes: [] });
        i++;
        setTimeout(tick, 700);
      };
      tick();
      return pvToSan(ch.fen(), rest, 12);
    },
    hint: () => { board.setShapes([{ orig: moves[idx].slice(0, 2), brush: 'yellow' }]); },
    get fen() { return ch.fen(); },
    get expected() { return moves[idx]; },
    get userColor() { return userColor; },
  };
}

function updateRating(state, puzzleRating, win) {
  const k = state.rd > 150 ? 40 : 24;
  const exp = 1 / (1 + Math.pow(10, (puzzleRating - state.rating) / 400));
  const delta = Math.round(k * ((win ? 1 : 0) - exp));
  state.rating = Math.max(100, state.rating + delta);
  state.rd = Math.max(60, state.rd - 8);
  return delta;
}

export function renderPuzzles(root, mode = 'rated', initialTheme = 'all') {
  let destroyed = false;
  let theme = THEMES[initialTheme] ? initialTheme : 'all';
  let current = null; let solver = null; let attemptCounted = false;
  let rush = null;
  const state = store.puzzleState();
  let learn = !!state.learnMode;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const flash = (good) => { board.wrap.classList.remove('flash-good', 'flash-bad'); void board.wrap.offsetWidth; board.wrap.classList.add(good ? 'flash-good' : 'flash-bad'); setTimeout(() => board.wrap.classList.remove('flash-good', 'flash-bad'), 700); };
  const info = h('div', { class: 'card' });
  const ratingEl = h('div', { class: 'puzzle-rating' });
  const themeSel = h('select', { class: 'select', onchange: (e) => { theme = e.target.value; next(); } },
    Object.entries(THEMES).map(([k, v]) => h('option', { value: k, selected: k === theme }, v)));
  // Anzahl je Thema nachtragen, sobald die Puzzles geladen sind
  loadPuzzles().then((all) => { for (const o of themeSel.options) { const n = all.filter((x) => hasTheme(x, o.value)).length; o.textContent = `${THEMES[o.value]} (${n})`; o.disabled = !n; } });
  const rushBar = h('div', { class: 'rush-bar' });

  root.append(header(mode === 'rush' ? 'Puzzle-Rush' : 'Taktik-Puzzles', { back: mode === 'rush' ? '#/train' : null }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, mode === 'rush' ? rushBar : null, h('div', { class: 'board-row' }, boardHost)),
      // Aufgabe direkt unter dem Brett, Wertung und Filter kompakt darunter
      h('div', { class: 'side-col' }, info, mode === 'rated' ? h('div', { class: 'card puzzle-bar' }, ratingEl,
        h('div', { class: 'puzzle-filters' }, themeSel,
          h('label', { class: 'learn-toggle', title: 'Lernmodus: ungewertet, Fehler werden erklärt, beliebig viele Versuche' }, h('span', { class: 'small' }, 'Lernmodus'),
            h('input', { type: 'checkbox', class: 'toggle', checked: learn, onchange: (e) => { learn = e.target.checked; state.learnMode = learn; store.savePuzzleState(state); drawRating(); } })))) : null)));

  function drawRating() {
    ratingEl.innerHTML = '';
    ratingEl.append(h('div', {}, 'Wertung ', h('b', { class: 'big-num' }, state.rating)),
      h('div', { class: 'muted small' }, `Gelöst ${Object.values(state.done).filter((x) => x === 1).length} · Serie ${state.streak} · Rekord ${state.best}${learn ? ' · Lernmodus' : ''}`));
  }

  async function next() {
    const all = await loadPuzzles();
    if (destroyed) return;
    if (!all.length) { info.innerHTML = '<p>Keine Puzzles gefunden.</p>'; return; }
    let pool;
    if (mode === 'rush') {
      const target = 500 + rush.solved * 70;
      pool = all.filter((p) => Math.abs(p.rating - target) < 150 && !rush.seen.has(p.id));
      if (pool.length < 3) pool = all.filter((p) => !rush.seen.has(p.id) && p.rating >= target - 300);
    } else {
      const cand = all.filter((p) => hasTheme(p, theme) && state.done[p.id] !== 1);
      for (const w of [120, 250, 450, 9999]) {
        pool = cand.filter((p) => Math.abs(p.rating - state.rating) <= w);
        if (pool.length >= 3) break;
      }
      if (!pool.length) pool = all.filter((p) => hasTheme(p, theme));
    }
    if (!pool.length) { info.innerHTML = '<p>Alle Puzzles in dieser Kategorie gelöst!</p>'; return; }
    current = pool[Math.floor(Math.random() * pool.length)];
    rush?.seen.add(current.id);
    attemptCounted = false;
    start();
  }

  function start() {
    const p = current;
    info.innerHTML = '';
    const msg = h('div', { class: 'puzzle-msg' });
    const userColor = new Chess(p.fen).turn() === 'w' ? 'b' : 'w';
    const solveLen = Math.ceil((p.moves.length - 1) / 2);
    msg.innerHTML = `<span class="turn-dot ${userColor}"></span><b>${userColor === 'w' ? 'Weiß' : 'Schwarz'} am Zug</b>${p.themes.some((t) => t.startsWith('mateIn')) ? ` – <b>Matt in ${solveLen}</b>!` : ` – bester Zug? <span class="muted">(${solveLen} ${solveLen > 1 ? 'Züge' : 'Zug'})</span>`}`;
    const btns = h('div', { class: 'row-btns' });
    const expl = h('div', { class: 'puzzle-expl' });
    const showExplanation = () => { expl.innerHTML = `<div class="section-title" style="margin:12px 0 6px">Erklärung</div>${explainSolution(p.fen, p.moves)}`; };
    const src = p.src ? h('div', { class: 'puzzle-src' }, icon('book', 14), h('span', {}, `${p.src.w}${p.src.we ? ` (${p.src.we})` : ''} – ${p.src.b}${p.src.be ? ` (${p.src.be})` : ''}`), h('span', { class: 'muted' }, ` · ${p.src.ev}${p.src.y && !String(p.src.ev).includes(p.src.y) ? ` ${p.src.y}` : ''}`)) : null;
    info.append(...[msg, src, mode === 'rated' ? h('div', { class: 'muted small' }, `Puzzle #${p.id} · Wertung ${p.rating}${learn ? ' · Lernmodus' : ''}`) : null, btns, expl].filter(Boolean));
    if (mode === 'rated') {
      btns.append(
        h('button', { class: 'btn small', onclick: () => { countAttempt(false); solver.hint(); } }, icon('bulb', 16), 'Hinweis'),
        h('button', { class: 'btn small', onclick: () => { countAttempt(false); const s = solver.showSolution(); msg.innerHTML = `Lösung: <b>${s}</b>`; showNext(); showExplanation(); } }, icon('eye', 16), 'Lösung'),
        h('button', { class: 'btn small', onclick: next }, icon('next', 16), 'Überspringen'));
    }
    const showNext = () => {
      btns.innerHTML = '';
      btns.append(h('button', { class: 'btn primary', onclick: next }, 'Nächstes Puzzle', icon('next', 18)),
        h('button', { class: 'btn small', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(p.fen)}`; } }, icon('flask', 16), 'Analysieren'));
    };
    solver = solveSequence({
      board, fen: p.fen, moves: p.moves,
      onSolved: (clean) => {
        store.logActivity('puzzle');
        if (mode === 'rush') { rush.solved++; drawRush(); setTimeout(next, 400); return; }
        const d = countAttempt(clean);
        if (clean) { state.streak++; state.best = Math.max(state.best, state.streak); }
        store.savePuzzleState(state);
        drawRating();
        flash(true);
        msg.innerHTML = clean ? `<b style="color:var(--accent)">Gelöst!</b> ${d != null ? `(${d >= 0 ? '+' : ''}${d})` : ''}` : '<b style="color:var(--accent)">Gelöst</b> (mit Hilfe).';
        showNext();
        showExplanation();
      },
      onFail: (m) => {
        if (mode === 'rush') {
          flash(false); rush.errors++; drawRush();
          if (rush.errors >= 3) { endRush(); return; }
          setTimeout(next, 700);
          return;
        }
        // Warum war der Zug falsch? (Engine)
        const failFen = solver.fen; const best = solver.expected;
        expl.innerHTML = '<p class="muted">Prüfe deinen Zug …</p>';
        explainWrongMove(failFen, m.from + m.to + (m.promotion || ''), best, (f) => evalPosition(f, { depth: 12, multipv: 1 }), formatScore)
          .then((html) => { if (!destroyed && current === p) expl.innerHTML = html; });
        if (learn) {
          flash(false);
          msg.innerHTML = `<b style="color:var(--danger)">${sanDe(m.san)}</b> funktioniert nicht – lies die Erklärung und versuch es nochmal.`;
          setTimeout(() => { if (!destroyed && current === p) solver.retryFromCurrent(); }, 900);
          return;
        }
        const d = countAttempt(false);
        state.streak = 0;
        store.savePuzzleState(state);
        drawRating();
        flash(false);
        msg.innerHTML = `<b style="color:var(--danger)">${sanDe(m.san)}</b> ist nicht die Lösung. ${d != null ? `(${d})` : ''}`;
        btns.innerHTML = '';
        btns.append(h('button', { class: 'btn primary', onclick: () => { solver.retryFromCurrent(); msg.textContent = 'Versuch es nochmal!'; } }, 'Nochmal versuchen'),
          h('button', { class: 'btn small', onclick: () => { const s = solver.showSolution(); msg.innerHTML = `Lösung: <b>${s}</b>`; showNext(); showExplanation(); } }, 'Lösung zeigen'),
          h('button', { class: 'btn small', onclick: next }, 'Nächstes'));
      },
    });
  }

  function countAttempt(win) {
    if (attemptCounted || mode !== 'rated' || learn) return null;
    attemptCounted = true;
    const d = updateRating(state, current.rating, win);
    state.done[current.id] = win ? 1 : 0;
    state.history.push({ t: Date.now(), r: state.rating });
    state.history = state.history.slice(-500);
    store.savePuzzleState(state);
    return d;
  }

  // ----- Rush -----
  let rushTimer = null;
  function drawRush() {
    rushBar.innerHTML = '';
    rushBar.append(h('span', { class: 'big-num' }, `${rush.solved} gelöst`), h('span', { class: 'lives' }, [0, 1, 2].map((i) => h('span', { class: i < rush.errors ? 'lost' : '' }))),
      h('span', { class: 'clock running' }, fmtTime(rush.left)));
  }
  function endRush() {
    clearInterval(rushTimer);
    const best = store.puzzleState().rushBest || 0;
    const s = store.puzzleState();
    s.rushBest = Math.max(best, rush.solved);
    store.savePuzzleState(s);
    board.set(new Chess(current.fen), {});
    info.innerHTML = '';
    info.append(h('div', { class: 'result-ico g-gold' }, icon('trophy', 32)), h('h2', { class: 'center' }, `${rush.solved} gelöst`), h('p', { class: 'center' }, rush.solved > best ? 'Neuer Rekord!' : `Rekord: ${best}`),
      h('button', { class: 'btn primary', onclick: startRush }, 'Nochmal'));
  }
  function startRush() {
    rush = { solved: 0, errors: 0, left: 180000, seen: new Set() };
    clearInterval(rushTimer);
    let last = Date.now();
    rushTimer = setInterval(() => {
      const now = Date.now(); rush.left -= now - last; last = now;
      if (rush.left <= 0) { rush.left = 0; drawRush(); endRush(); return; }
      drawRush();
    }, 250);
    drawRush();
    next();
  }

  if (mode === 'rush') {
    info.append(h('div', { class: 'result-ico g-gold' }, icon('zap', 32)), h('h2', { class: 'center' }, 'Puzzle-Rush'), h('p', {}, 'Löse in 3 Minuten so viele Puzzles wie möglich. Sie werden immer schwerer. Nach 3 Fehlern ist Schluss.'),
      h('p', { class: 'muted' }, `Rekord: ${state.rushBest || 0}`),
      h('button', { class: 'btn primary big', onclick: startRush }, 'Start'));
  } else { drawRating(); next(); }

  return () => { destroyed = true; clearInterval(rushTimer); board.destroy(); };
}

export { arrow };
