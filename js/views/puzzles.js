// Taktik-Puzzles (offline, mit Stockfish erzeugt) inkl. Wertung und Puzzle-Rush.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, fmtTime } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';
import { uciToMove, pvToSan, explainSolution, explainWrongMove } from '../explain.js';
import { evalPosition } from '../analysis.js';
import { formatScore, getEngine } from '../engine.js';
import { reviewFailed, reviewResult, dueReviews, REVIEW_DAYS } from '../puzzlereview.js';
import { recordThemeResult, pickWeakTheme, backfillThemeStats } from '../puzzlestats.js';
import { THEMES, loadPuzzles, loadPuzzleRange, puzzleIndex, pickRated, markSeen, recentSeen, serverPoolStatus, takeFromPool, refillPool, rememberShown, anyPuzzlesById } from '../puzzles.js';

export { loadPuzzles, THEMES };

/** Bewertung in Worten (Score aus Sicht von Weiß). */
function verdict(sc) {
  if (!sc) return '';
  if (sc.mate !== undefined) return sc.mate === 0 ? 'Matt' : `${sc.mate > 0 ? 'Weiß' : 'Schwarz'} setzt matt in ${Math.abs(sc.mate)}`;
  const v = Math.abs(sc.cp); const side = sc.cp > 0 ? 'Weiß' : 'Schwarz';
  if (v < 40) return 'ausgeglichen';
  if (v < 120) return `leichter Vorteil für ${side}`;
  if (v < 300) return `Vorteil für ${side}`;
  return `${side} steht klar besser`;
}

/**
 * Generischer Löser für Zugfolgen.
 * opts: { board, fen, moves (UCI; moves[0] = Gegnerzug, danach abwechselnd Lösung/Antwort),
 *         onSolved(), onFail(move), onProgress(text) }
 * @param {{ board: any, fen: string, moves: string[], onSolved?: Function, onFail?: Function, onStep?: Function }} opts
 */
export function solveSequence({ board, fen, moves, onSolved, onFail, onStep }) {
  const ch = new Chess(fen);
  let idx = 0;
  let failed = false;
  let stopped = false; // nach stop(): keine Züge/Animationen mehr (z. B. beim Weiterspielen)
  const userColor = ch.turn() === 'w' ? 'b' : 'w';
  board.setOrientation(userColor);
  board.set(ch, {});
  const playOpp = () => {
    if (stopped) return;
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
        if (stopped || i >= rest.length) return;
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
    stop: () => { stopped = true; },
    resume: () => { stopped = false; },
    get fen() { return ch.fen(); },
    get expected() { return moves[idx]; },
    get userColor() { return userColor; },
  };
}

/** Rush-Varianten: Zeit (null = ohne Uhr) und wo der Rekord steht */
const RUSH = {
  3: { label: '3 Minuten', desc: 'Der Klassiker', ms: 180000, key: 'rushBest' },
  5: { label: '5 Minuten', desc: 'Mehr Zeit – wie weit kommst du?', ms: 300000, key: 'rushBest5' },
  survival: { label: 'Survival', desc: 'Ohne Uhr – nur 3 Fehler', ms: null, key: 'rushBestSurvival' },
};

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
  let theme = THEMES[initialTheme] || initialTheme === 'weak' ? initialTheme : 'all';
  let weakNow = null; // bei „Meine Schwächen“: das gerade geübte Thema
  let current = null; let solver = null; let attemptCounted = false;
  let isReview = false; let reviewOutcome = null; // Wiederholung eines verpatzten Puzzles?
  let rush = null;
  const state = store.puzzleState();
  let learn = !!state.learnMode;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const boardIntoView = () => { const r = board.wrap.getBoundingClientRect(); const head = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0; if (r.top < head || r.bottom > innerHeight) board.wrap.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const flash = (good) => { board.wrap.classList.remove('flash-good', 'flash-bad'); void board.wrap.offsetWidth; board.wrap.classList.add(good ? 'flash-good' : 'flash-bad'); setTimeout(() => board.wrap.classList.remove('flash-good', 'flash-bad'), 700); };
  const info = h('div', { class: 'card' });
  const ratingEl = h('div', { class: 'puzzle-rating' });
  const themeSel = h('select', { class: 'select', onchange: (e) => { theme = e.target.value; next(); } },
    [h('option', { value: 'weak', selected: theme === 'weak' }, 'Meine Schwächen'), ...Object.entries(THEMES).map(([k, v]) => h('option', { value: k, selected: k === theme }, v))]);
  backfillThemeStats(state).catch(() => {}); // einmalig: bisher gespielte Puzzles auswerten
  // Anzahl je Thema nachtragen, sobald die Puzzles geladen sind
  // Anzahl je Thema: mit Server-Vorrat dessen Zahlen (die Puzzles der App sind darin enthalten)
  Promise.all([puzzleIndex(), serverPoolStatus().catch(() => null)]).then(([idx, srv]) => {
    const counts = srv?.enabled && srv.themes?.all ? srv.themes : idx.themes;
    for (const o of themeSel.options) {
      if (o.value === 'weak') continue;
      if (o.value === 'review') { const n = dueReviews().length; o.textContent = `Wiederholen (${n} fällig)`; o.disabled = !n && theme !== 'review'; continue; }
      const n = Math.max(counts[o.value] || 0, idx.themes[o.value] || 0); o.textContent = `${THEMES[o.value]} (${n.toLocaleString('de-DE')})`; o.disabled = !n;
    }
  });
  const rushBar = h('div', { class: 'rush-bar' });

  root.append(header(mode === 'rush' ? 'Puzzle-Rush' : 'Taktik-Puzzles', { back: mode === 'rush' ? '#/train' : null }),
    h('main', { class: 'game-layout fit fit-puzzle' },
      h('div', { class: 'board-col' }, mode === 'rush' ? rushBar : null, h('div', { class: 'board-row' }, boardHost)),
      // Aufgabe direkt unter dem Brett, Wertung und Filter kompakt darunter
      h('div', { class: 'side-col' }, info, mode === 'rated' ? h('div', { class: 'card puzzle-bar' }, ratingEl,
        h('div', { class: 'row-btns puzzle-more' }, h('a', { class: 'btn small', href: '#/tagespuzzle' }, icon('zap', 16), 'Tagespuzzle'), h('a', { class: 'btn small', href: '#/puzzleduelle' }, icon('users', 16), 'Duell')),
        h('div', { class: 'puzzle-filters' }, themeSel,
          h('label', { class: 'learn-toggle', title: 'Lernmodus: ungewertet, Fehler werden erklärt, beliebig viele Versuche' }, h('span', { class: 'small' }, 'Lernmodus'),
            h('input', { type: 'checkbox', class: 'toggle', checked: learn, onchange: (e) => { learn = e.target.checked; state.learnMode = learn; store.savePuzzleState(state); drawRating(); } })))) : null)));

  function drawRating() {
    ratingEl.innerHTML = '';
    ratingEl.append(h('div', {}, 'Wertung ', h('b', { class: 'big-num' }, state.rating)),
      h('div', { class: 'muted small' }, `Gelöst ${Object.values(state.done).filter((x) => x === 1).length} · Serie ${state.streak} · Rekord ${state.best}${learn ? ' · Lernmodus' : ''}`));
  }

  let nextSeq = 0; // nur die zuletzt angestoßene Auswahl zählt (z. B. bei doppeltem Antippen von „Überspringen“)
  async function next() {
    const seq = ++nextSeq;
    const stale = () => destroyed || seq !== nextSeq;
    // Nur die Teile rund um die gesuchte Wertung laden; erst wenn dort nichts passt, mehr
    let pool;
    if (mode === 'rush') {
      const target = 500 + rush.solved * 70;
      const near = await loadPuzzleRange(target - 300, target + 300);
      if (stale()) return;
      // möglichst Puzzles, die man in letzter Zeit nicht gesehen hat
      const recent = new Set(recentSeen());
      pool = near.filter((p) => Math.abs(p.rating - target) < 150 && !rush.seen.has(p.id) && !recent.has(p.id));
      if (pool.length < 3) pool = near.filter((p) => Math.abs(p.rating - target) < 150 && !rush.seen.has(p.id));
      if (pool.length < 3) pool = (await loadPuzzleRange(target - 300, Infinity)).filter((p) => !rush.seen.has(p.id) && p.rating >= target - 300);
      if (stale()) return;
    } else {
      // Meine Schwächen: eines der schwächsten Themen (ohne genug Daten: alle Themen)
      weakNow = theme === 'weak' ? pickWeakTheme() : null;
      const th = theme === 'weak' ? weakNow || 'all' : theme;
      // Fällige Wiederholungen: als eigenes Thema oder eingestreut (etwa jedes dritte Puzzle)
      const due = dueReviews();
      const duePz = due.length && (th === 'review' || th === 'all') ? await anyPuzzlesById(due) : [];
      if (stale()) return;
      if (th === 'review' || (th === 'all' && duePz.length && (Math.random() < 0.34 || duePz.length >= 10))) {
        if (duePz.length) {
          current = duePz[0]; isReview = true; reviewOutcome = null; attemptCounted = false;
          start();
          return;
        }
        if (th === 'review') { info.innerHTML = '<p><b>Keine Wiederholungen fällig.</b> Verpatzte Puzzles kommen nach 1, 3, 7 und 16 Tagen wieder.</p>'; return; }
      }
      // zuerst der Vorrat vom eigenen Server (wenn vorhanden), sonst die Puzzles der App;
      // nie gespielte zuerst, nicht kürzlich gezeigte danach; verpatzte nur über die Wiederholung
      const want = { rating: state.rating, theme: th, done: state.done, seen: recentSeen() };
      let fromServer = takeFromPool(want);
      if (!fromServer && (await serverPoolStatus().catch(() => null))?.enabled && navigator.onLine !== false) {
        await Promise.race([refillPool(state.rating, th), new Promise((r) => setTimeout(r, 2500))]);
        if (stale()) return;
        fromServer = takeFromPool(want);
      }
      const pick = fromServer ? null : await pickRated(want);
      if (stale()) return;
      pool = fromServer ? [fromServer] : pick ? [pick.puzzle] : [];
      refillPool(state.rating, th).catch(() => {}); // im Hintergrund nachfüllen
    }
    if (!pool.length) { info.innerHTML = '<p>Keine Puzzles in dieser Kategorie gefunden.</p>'; return; }
    current = pool[Math.floor(Math.random() * pool.length)];
    rush?.seen.add(current.id);
    attemptCounted = false; isReview = false; reviewOutcome = null;
    start();
  }

  function start() {
    const p = current;
    markSeen(p.id);
    rememberShown(p);
    info.innerHTML = '';
    const msg = h('div', { class: 'puzzle-msg' });
    const userColor = new Chess(p.fen).turn() === 'w' ? 'b' : 'w';
    const solveLen = Math.ceil((p.moves.length - 1) / 2);
    msg.innerHTML = `<span class="turn-dot ${userColor}"></span><b>${userColor === 'w' ? 'Weiß' : 'Schwarz'} am Zug</b>${p.themes.some((t) => t.startsWith('mateIn')) ? ` – <b>Matt in ${solveLen}</b>!` : ` – bester Zug? <span class="muted">(${solveLen} ${solveLen > 1 ? 'Züge' : 'Zug'})</span>`}`;
    const btns = h('div', { class: 'row-btns' });
    const expl = h('div', { class: 'puzzle-expl' });
    const showExplanation = () => { expl.innerHTML = `<div class="section-title" style="margin:12px 0 6px">Erklärung</div>${explainSolution(p.fen, p.moves)}`; };
    const src = p.src?.lichess ? h('div', { class: 'puzzle-src' }, icon('book', 14), h('span', {}, 'Aus einer Partie auf '), h('a', { href: p.src.lichess, target: '_blank', rel: 'noopener' }, 'Lichess'))
      : p.src ? h('div', { class: 'puzzle-src' }, icon('book', 14), h('span', {}, `${p.src.w}${p.src.we ? ` (${p.src.we})` : ''} – ${p.src.b}${p.src.be ? ` (${p.src.be})` : ''}`), h('span', { class: 'muted' }, ` · ${p.src.ev}${p.src.y && !String(p.src.ev).includes(p.src.y) ? ` ${p.src.y}` : ''}`)) : null;
    const weakEl = theme === 'weak' && mode === 'rated' && !isReview ? h('div', { class: 'muted small weak-tag' }, icon('target', 14), weakNow ? ` Deine Schwäche: ${THEMES[weakNow]}` : ' Noch zu wenig gelöst, um Schwächen zu erkennen – erst gemischte Puzzles.') : null;
    info.append(...[msg, weakEl, src, mode === 'rated' ? h('div', { class: 'muted small' }, isReview ? h('span', { class: 'review-tag' }, '↻ Wiederholung') : null, `${isReview ? ' ' : ''}Puzzle #${p.id} · Wertung ${p.rating}${learn ? ' · Lernmodus' : ''}${isReview ? ' · zählt nicht für die Wertung' : ''}`) : h('div', { class: 'muted small' }, `Puzzle #${p.id} · Wertung ${p.rating}`), btns, expl].filter(Boolean));
    if (mode === 'rated') {
      btns.append(
        h('button', { class: 'btn small', 'data-key': 'h', onclick: () => { countAttempt(false); solver.hint(); } }, icon('bulb', 16), 'Hinweis'),
        h('button', { class: 'btn small', 'data-key': 'l', onclick: () => { countAttempt(false); const s = solver.showSolution(); msg.innerHTML = `Lösung: <b>${s}</b>`; showNext(); showExplanation(); } }, icon('eye', 16), 'Lösung'),
        h('button', { class: 'btn small', 'data-key': 'n', onclick: next }, icon('next', 16), 'Überspringen'));
    }
    // Endstellung der Lösung (zum Weiterspielen)
    const solvedPos = () => {
      const c = new Chess(p.fen); let last = null;
      for (const u of p.moves) { const m = c.move(uciToMove(u)); last = [m.from, m.to]; }
      return { fen: c.fen(), last };
    };
    const showNext = () => {
      btns.innerHTML = '';
      btns.append(h('button', { class: 'btn primary', onclick: next }, 'Nächstes Puzzle', icon('next', 18)),
        h('button', { class: 'btn small', onclick: () => { const sp = solvedPos(); explore(sp.fen, sp.last, 'Nach der Lösung'); } }, icon('knight', 16), 'Weiterspielen'),
        h('button', { class: 'btn small', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(p.fen)}`; } }, icon('flask', 16), 'Analysieren'));
    };

    /**
     * Weiterspielen: freie Züge ab einer Stellung, Stockfish antwortet als Gegner
     * (abschaltbar) und bewertet jede Stellung – um die Lösung nachzuvollziehen.
     */
    const explore = (startFen, lastMove, label) => {
      solver.stop();
      const solverOnMove = board.opts.onMove;
      const prevBtns = [...btns.childNodes];
      const ex = { stack: [{ fen: startFen, last: lastMove, san: null }], auto: true, showBest: false, best: null, token: 0 };
      const evalLine = h('div', { class: 'explore-eval' });
      const lineEl = h('div', { class: 'muted small explore-line' });
      const bestBtn = h('button', { class: 'btn small', onclick: () => { ex.showBest = true; drawArrow(); } }, icon('bulb', 16), 'Bester Zug');
      const top = () => ex.stack[ex.stack.length - 1];
      const drawArrow = () => { board.setShapes(ex.showBest && ex.best ? [arrow(ex.best, 'green')] : []); };
      const draw = async () => {
        if (destroyed || current !== p) return;
        const cur = top();
        const c = new Chess(cur.fen);
        const over = c.isGameOver();
        const interactive = over ? null : ex.auto ? (c.turn() === userColor ? userColor : null) : c.turn();
        board.set(c, { lastMove: cur.last || undefined, interactive });
        const played = ex.stack.slice(1).map((x) => sanDe(x.san));
        lineEl.textContent = played.length ? `Gespielt: ${played.join(' ')}` : `${label} – ziehe frei weiter.`;
        ex.best = null;
        if (over) { evalLine.innerHTML = c.isCheckmate() ? '<b>Matt.</b>' : '<b>Remis.</b>'; return; }
        const tok = ++ex.token;
        const forMe = c.turn() === userColor;
        const replying = ex.auto && !forMe;
        evalLine.innerHTML = `<span class="muted">${replying ? 'Gegner überlegt …' : 'Stockfish rechnet …'}</span>`;
        // Kurze Bedenkzeit statt fester Tiefe (auf Handys sonst sekundenlang); ältere Anfragen abbrechen
        const eng = getEngine();
        eng.cancelAll();
        const slow = setTimeout(() => { if (tok === ex.token && !destroyed) evalLine.innerHTML = '<span class="muted">Stockfish antwortet nicht. Tippe auf „Zurück“ oder starte die App neu.</span>'; }, 10000);
        const res = await eng.analyse({ fen: cur.fen, movetime: replying ? 700 : 1500, depth: 18, multipv: 1 });
        clearTimeout(slow);
        if (destroyed || current !== p || tok !== ex.token || !res) return;
        const r = { score: res.lines[0]?.score || { cp: 0 }, best: res.bestmove && res.bestmove !== '(none)' ? res.bestmove : null };
        ex.best = r.best;
        let bestSan = '';
        try { bestSan = r.best ? sanDe(new Chess(cur.fen).move(uciToMove(r.best)).san) : ''; } catch { /* egal */ }
        evalLine.innerHTML = `Bewertung <b>${formatScore(r.score)}</b> <span class="muted">(${verdict(r.score)})</span>${bestSan ? ` · ${forMe ? 'dein bester Zug' : 'beste Antwort'}: <b>${bestSan}</b>` : ''}`;
        drawArrow();
        // Gegner antwortet automatisch mit dem besten Zug
        if (replying && r.best) {
          setTimeout(() => {
            if (destroyed || current !== p || tok !== ex.token) return;
            const c2 = new Chess(cur.fen); const m = c2.move(uciToMove(r.best));
            playMoveSound(m);
            ex.stack.push({ fen: c2.fen(), last: [m.from, m.to], san: m.san });
            ex.showBest = false;
            draw();
          }, 150);
        }
      };
      board.opts.onMove = ({ from, to, promotion }) => {
        const c = new Chess(top().fen);
        let m;
        try { m = c.move({ from, to, promotion }); } catch { draw(); return; }
        playMoveSound(m);
        ex.stack.push({ fen: c.fen(), last: [m.from, m.to], san: m.san });
        ex.showBest = false;
        draw();
      };
      const back = () => {
        ex.token++; // laufende Antwort abbrechen
        if (ex.stack.length > 1) ex.stack.pop();
        // mit automatischer Antwort bis zum eigenen Zug zurück
        while (ex.auto && ex.stack.length > 1 && new Chess(top().fen).turn() !== userColor) ex.stack.pop();
        ex.showBest = false;
        draw();
      };
      const reset = () => { ex.token++; ex.stack.length = 1; ex.showBest = false; draw(); };
      const leave = () => {
        ex.token++;
        getEngine().cancelAll();
        solver.resume();
        board.opts.onMove = solverOnMove;
        btns.replaceChildren(...prevBtns);
        const c = new Chess(startFen);
        board.set(c, { lastMove: lastMove || undefined });
        boardIntoView();
      };
      btns.replaceChildren(h('div', { class: 'explore' },
        h('div', { class: 'row-between' }, h('b', {}, 'Weiterspielen'),
          h('label', { class: 'learn-toggle' }, h('span', { class: 'small' }, 'Gegner antwortet'),
            h('input', { type: 'checkbox', class: 'toggle', checked: true, onchange: (e) => { ex.auto = e.target.checked; ex.token++; draw(); } }))),
        evalLine, lineEl,
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: back }, icon('undo', 16), 'Zurück'),
          bestBtn,
          h('button', { class: 'btn small', onclick: reset }, icon('first', 16), 'Ausgangsstellung')),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn primary', onclick: next }, 'Nächstes Puzzle', icon('next', 18)),
          h('button', { class: 'btn small', onclick: leave }, icon('x', 16), 'Beenden'))));
      boardIntoView();
      draw();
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
        const rn = reviewNote();
        if (rn) msg.append(h('div', { class: 'muted small' }, rn));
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
          countAttempt(false); // Wiederholung planen (Lernmodus ändert die Wertung nicht)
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
        const rn = reviewNote();
        if (rn) msg.append(h('div', { class: 'muted small' }, rn));
        btns.innerHTML = '';
        btns.append(h('button', { class: 'btn primary', onclick: () => { solver.retryFromCurrent(); msg.textContent = 'Versuch es nochmal!'; boardIntoView(); } }, 'Nochmal versuchen'),
          h('button', { class: 'btn small', onclick: () => { const s = solver.showSolution(); msg.innerHTML = `Lösung: <b>${s}</b>`; showNext(); showExplanation(); } }, 'Lösung zeigen'),
          h('button', { class: 'btn small', onclick: () => { const c = new Chess(failFen); c.move({ from: m.from, to: m.to, promotion: m.promotion }); explore(c.fen(), [m.from, m.to], `Nach deinem Zug ${sanDe(m.san)}`); } }, icon('knight', 16), 'Ab hier weiterspielen'),
          h('button', { class: 'btn small', 'data-key': 'n', onclick: next }, 'Nächstes'));
      },
    });
  }

  /** Text zur Wiederholung nach dem Puzzle. */
  function reviewNote() {
    if (reviewOutcome === 'mastered') return '↻ Gemeistert – dieses Puzzle kommt nicht mehr wieder.';
    if (reviewOutcome === 'next') return '↻ Richtig – nächste Wiederholung in ein paar Tagen.';
    if (reviewOutcome === 'again' || reviewOutcome === 'failed') return `↻ Kommt in ${REVIEW_DAYS[0]} Tag zur Wiederholung.`;
    return null;
  }

  function countAttempt(win) {
    if (attemptCounted || mode !== 'rated') return null;
    attemptCounted = true;
    // Wiederholungen: nur der Wiederholungsplan ändert sich, nicht die Wertung
    if (isReview) { reviewOutcome = reviewResult(current.id, win); return null; }
    if (!win) { reviewFailed(current.id); reviewOutcome = 'failed'; }
    if (learn) return null;
    recordThemeResult(current, win);
    const d = updateRating(state, current.rating, win);
    state.done[current.id] = win ? 1 : 0;
    state.history.push({ t: Date.now(), r: state.rating });
    state.history = state.history.slice(-500);
    store.savePuzzleState(state);
    return d;
  }

  // ----- Rush: 3 oder 5 Minuten gegen die Uhr, oder Survival (ohne Uhr) – jeweils 3 Fehler und Schluss -----
  let rushTimer = null;
  function drawRush() {
    rushBar.innerHTML = '';
    const v = RUSH[rush.variant];
    rushBar.append(h('span', { class: 'big-num' }, `${rush.solved} gelöst`), h('span', { class: 'lives' }, [0, 1, 2].map((i) => h('span', { class: i < rush.errors ? 'lost' : '' }))),
      h('span', { class: 'clock' + (v.ms ? ' running' : '') }, v.ms ? fmtTime(rush.left) : fmtTime(Date.now() - rush.start)));
  }
  function endRush() {
    clearInterval(rushTimer);
    const key = RUSH[rush.variant].key;
    const best = store.puzzleState()[key] || 0;
    const s = store.puzzleState();
    s[key] = Math.max(best, rush.solved);
    s.rushVariant = rush.variant;
    store.savePuzzleState(s);
    board.set(new Chess(current.fen), {});
    info.innerHTML = '';
    info.append(h('div', { class: 'result-ico g-gold' }, icon('trophy', 32)), h('h2', { class: 'center' }, `${rush.solved} gelöst`), h('p', { class: 'center' }, rush.solved > best ? 'Neuer Rekord!' : `Rekord: ${best}`),
      h('p', { class: 'center muted small' }, RUSH[rush.variant].label),
      h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', onclick: () => startRush(rush.variant) }, 'Nochmal'), h('button', { class: 'btn', onclick: rushIntro }, 'Andere Variante')));
  }
  function startRush(variant = '3') {
    const v = RUSH[variant] || RUSH['3'];
    rush = { variant: RUSH[variant] ? variant : '3', solved: 0, errors: 0, left: v.ms || 0, start: Date.now(), seen: new Set() };
    clearInterval(rushTimer);
    let last = Date.now();
    rushTimer = setInterval(() => {
      const now = Date.now(); rush.left -= now - last; last = now;
      if (v.ms && rush.left <= 0) { rush.left = 0; drawRush(); endRush(); return; }
      drawRush();
    }, 250);
    drawRush();
    next();
  }

  function rushIntro() {
    clearInterval(rushTimer);
    const s = store.puzzleState();
    rushBar.innerHTML = '';
    info.innerHTML = '';
    info.append(h('div', { class: 'result-ico g-gold' }, icon('zap', 32)), h('h2', { class: 'center' }, 'Puzzle-Rush'),
      h('p', {}, 'Löse so viele Puzzles wie möglich – sie werden immer schwerer. Nach 3 Fehlern ist Schluss.'),
      h('div', { class: 'rush-variants' }, Object.entries(RUSH).map(([k, v]) => h('button', { class: 'rush-variant' + (k === (s.rushVariant || '3') ? ' last' : ''), onclick: () => startRush(k) },
        h('b', {}, v.label), h('span', { class: 'muted small' }, v.desc), h('span', { class: 'small' }, `Rekord: ${s[v.key] || 0}`)))));
  }
  if (mode === 'rush') rushIntro();
  else { drawRating(); next(); }

  return () => { destroyed = true; clearInterval(rushTimer); board.destroy(); };
}

export { arrow };
