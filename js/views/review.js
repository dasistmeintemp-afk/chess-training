// Partie-Analyse (Review): Genauigkeit, Klassifizierung jedes Zuges, bessere Züge, Nochmal-versuchen-Modus.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, toast, sanDe, playMoveSound, sound, CLS, CLS_ORDER, clsBadge, clsSvg, COLOR_NAME, icon, btn, keyed } from '../ui.js';
import { header, MoveList, EvalBar, evalGraph, progressBar, accuracyRing, accColor } from '../components.js';
import { store } from '../storage.js';
import { getEngine, formatScore, quickEngines, cancelQuick, autoAnalysisDepth } from '../engine.js';
import { serverUsable } from '../serverengine.js';
import { fetchServerAnalysis } from '../serveranalysis.js';
import { analyseGame, countClasses, evalPosition, unpackAnalysis, gameInsights, PHASE_NAME } from '../analysis.js';
import { pvToSan, uciToSan, uciToMove, describeMove, sentence } from '../explain.js';
import { addMistakesFromGame } from './mistakes.js';
import { gameDebrief, debriefContext } from '../debrief.js';
import { principleViolations } from '../principlecheck.js';
import { PRINCIPLES } from '../principles.js';
import { aiCoachApi } from '../sync.js';
import { playFromPosition } from './play.js';
import { counterForGame } from '../counters.js';
import { getBot } from '../bots.js';
import { isError, nextMistake as findNextMistake, judgeAttempt, guideMoments, retryMoments, pliesOf, performanceText, GUIDE_PROMPT, guideVerdict, variationOf, playerName, toPgn, extendVariation, startVariation, variationBoardState } from '../reviewlogic.js';

const CLEAN_REVIEWED = new Set();

export function renderReview(root, idParam) {
  // „…?besprechen“: nach der Analyse gleich die geführte Besprechung starten
  const autoGuide = /\?besprechen$/.test(idParam);
  const id = idParam.replace(/\?.*$/, '');
  let guideOffered = false;
  const stored = store.game(id);
  // Kopie mit entpackter Analyse (FENs, Erklärungen werden neu erzeugt)
  const game = stored && { ...stored, analysis: stored.analysis ? unpackAnalysis(stored.analysis, stored.startFen, stored.moves) : null };
  if (!game) { root.append(header('Analyse'), h('main', { class: 'page' }, h('p', {}, 'Partie nicht gefunden.'))); return () => {}; }
  getEngine(); // Engine früh starten, damit die Analyse sofort rechnen kann
  let destroyed = false;
  let ply = -1; // -1 = Startstellung, i = nach Zug i
  let variation = null; // { fen, pv, idx }
  let retry = null; // { index }
  let guide = null; // geführte Besprechung: { list, idx, tries, results, revealed }
  /** @type {(mode?: string) => void} */
  let startGuide = () => {};
  const userColor = game.userColor || 'w';
  /** @type {(ply: number) => void} */
  let goTo = () => {};
  let currentBoard = null;

  const main = h('main', { class: 'game-layout' });
  const wide = matchMedia('(min-width: 1024px)'); // großer Bildschirm: Zugliste neben dem Brett
  root.append(header('Partieanalyse', { back: '#/games' }), main);

  const target = store.settings().analysisDepth || autoAnalysisDepth();
  const QUICK = Math.min(serverUsable() ? 14 : 10, target); // Server: schon die Übersicht recht genau
  let deep = null; // { banner, pending }
  if (!game.analysis) runAnalysis();
  else { build(); if (game.analysis.depth < target) deepPass(); }

  /** Schnelle Übersicht (blockierend, mit Fortschritt), danach Tiefenanalyse im Hintergrund. */
  async function runAnalysis() {
    const prog = progressBar();
    const label = h('p', { class: 'muted' }, 'Schnelle Übersicht wird berechnet …');
    main.replaceChildren();
    main.append(h('div', { class: 'page analysing' }, h('div', { class: 'big-ico g-blue' }, icon('search', 34)), h('h2', {}, 'Analyse läuft'), label, prog.el,
      h('p', { class: 'muted small' }, QUICK < target ? `Zuerst eine schnelle Übersicht, danach rechnet Stockfish im Hintergrund genauer nach (Tiefe ${target}).` : 'Tipp: Die Analysetiefe kannst du in den Einstellungen ändern.')));
    // Hat der Server die Partie schon durchgerechnet? Dann sofort fertig.
    if (serverUsable()) {
      label.textContent = 'Frage beim Server nach …';
      const sv = await fetchServerAnalysis(game).catch(() => null);
      if (destroyed) return;
      if (sv?.analysis) { game.analysis = sv.analysis; store.saveGame(game); build(); collectMistakes(); return; }
    }
    const res = await analyseGame(game.startFen, game.moves, {
      depth: QUICK, engines: quickEngines(), quick: true,
      onProgress: (i, n) => { prog.set(i / n); label.textContent = `Stellung ${Math.min(i + 1, n)} von ${n} …`; },
    });
    if (destroyed || !res) return;
    game.analysis = res;
    store.saveGame(game);
    build();
    if (QUICK < target) deepPass(); else collectMistakes();
  }

  function collectMistakes() {
    const added = addMistakesFromGame(game);
    if (added) toast(`${added} deiner Fehler wurden ins Fehler-Training übernommen.`, 3500);
  }

  /** Genauere Analyse in einer eigenen Engine; das Ergebnis ersetzt die Übersicht ohne Unterbrechung. */
  async function deepPass() {
    const fill = h('div', { class: 'progress-fill' });
    const txt = h('span', {}, `Genauere Analyse (Tiefe ${target}) läuft …`);
    deep = { banner: h('div', { class: 'deep-banner' }, h('span', { class: 'spinner' }), txt, h('div', { class: 'progress' }, fill)), pending: null };
    mountBanner();
    const res = await analyseGame(game.startFen, game.moves, {
      depth: target,
      engines: serverUsable() ? quickEngines() : [getEngine('analysis')],
      onProgress: (i, n) => { fill.style.width = `${Math.round((i / n) * 100)}%`; txt.textContent = `Genauere Analyse (Tiefe ${target}): ${Math.round((i / n) * 100)} %`; },
    });
    if (destroyed || !res) return;
    deep.pending = res;
    applyDeep();
  }

  function applyDeep() {
    if (!deep?.pending || retry || variation || guide) return; // erst nach „Nochmal versuchen“/Variante übernehmen
    game.analysis = deep.pending;
    deep = null;
    store.saveGame(game);
    collectMistakes();
    const y = window.scrollY;
    build();
    window.scrollTo(0, y);
    toast('Genaue Analyse fertig');
  }

  function mountBanner() {
    if (!deep?.banner) return;
    const side = main.querySelector('.side-col');
    if (side && deep.banner.parentNode !== side) side.prepend(deep.banner);
  }

  function build() {
    const A = game.analysis;
    const moves = A.moves;
    main.innerHTML = '';
    const evalBar = new EvalBar();
    evalBar.setOrientation(userColor);
    const boardHost = h('div', { class: 'board-host' });
    currentBoard?.destroy();
    const board = new Board(boardHost, { orientation: userColor, onMove: onBoardMove });
    currentBoard = board;
    const moveList = new MoveList({ onSelect: (i) => go(i) });
    const explainEl = h('div', { class: 'explain card' });
    const guideEl = h('div', { class: 'explain card guide-panel', hidden: true }); // unter dem Brett (Handy: sofort sichtbar)
    const graphHost = h('div');
    const summary = summaryCard(A);
    const insights = insightsCard(A);
    // Gegen dich selbst: Nachbesprechung für beide Seiten
    const debrief = game.self ? h('div', {}, debriefCard(A, (i) => go(i), 'w'), debriefCard(A, (i) => go(i), 'b')) : debriefCard(A, (i) => go(i));

    const nav = h('div', { class: 'controls' },
      btn('first', 'Anfang', () => go(-1)),
      btn('back', 'Zurück', () => step(-1)),
      btn('next', 'Weiter', () => step(1)),
      btn('last', 'Ende', () => go(moves.length - 1)),
      keyed(btn('flip', 'Drehen', () => { board.flip(); evalBar.setOrientation(board.orientation); }), 'f'),
      btn('alert', 'Fehler', nextMistake));

    // Zugliste direkt am Brett (wie bei chess.com): am Computer oben rechts neben dem Brett, am Handy als Leiste über
    // dem Brett – ein Klick springt zum Zug. Die Erklärung zum Zug steht gleich darunter bzw. unter dem Brett.
    const moveStrip = h('div', { class: 'move-strip' });
    const movesCard = h('div', { class: 'card moves-card review-moves' });
    const boardCol = h('div', { class: 'board-col' }, moveStrip, h('div', { class: 'board-row' }, evalBar.el, boardHost), guideEl, nav, graphHost);
    const sideCol = h('div', { class: 'side-col' }, movesCard, debrief, insights, summary);
    const arrange = () => {
      const w = wide.matches;
      moveList.horizontal = !w;
      moveList.el.classList.toggle('strip', !w);
      if (w) { movesCard.append(moveList.el); movesCard.after(explainEl); } else { moveStrip.append(moveList.el); nav.after(explainEl); }
      movesCard.hidden = !w; moveStrip.hidden = w;
    };
    wide.onchange = () => { arrange(); if (!destroyed) render(); };
    main.append(boardCol, sideCol);
    sideCol.append(
      h('div', { class: 'card row-btns' },
        h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(toPgn(game)); toast('PGN kopiert'); } }, icon('copy', 16), 'PGN kopieren'),
        h('button', { class: 'btn small', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(currentFen())}`; } }, icon('flask', 16), 'Analysebrett'),
        h('button', { class: 'btn small', onclick: () => playFromPosition(ply >= 0 && moves[ply] && isError(moves[ply].cls) ? moves[ply].fenBefore : currentFen()) }, icon('knight', 16), 'Ab hier ausspielen'),
        h('button', { class: 'btn small', onclick: () => { getEngine('analysis').cancelAll(); deep = null; game.analysis = null; runAnalysis(); } }, icon('refresh', 16), 'Neu analysieren')));
    arrange();

    document.onkeydown = (e) => {
      if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
    };

    function currentFen() {
      if (variation) return variation.fens[variation.idx];
      return ply < 0 ? game.startFen : moves[ply].fenAfter;
    }

    function step(d) {
      if (variation) {
        variation.idx = Math.max(0, Math.min(variation.fens.length - 1, variation.idx + d));
        renderVariation();
        return;
      }
      go(Math.max(-1, Math.min(moves.length - 1, ply + d)), true);
    }

    goTo = (i) => { go(i); boardHost.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    function go(i, sound_ = false) {
      variation = null; retry = null; guide = null; guideEl.hidden = true;
      if (deep?.pending) { ply = i; applyDeep(); return; }
      ply = i;
      if (sound_ && i >= 0) {
        const c = new Chess(moves[i].fenBefore);
        playMoveSound(c.move(uciToMove(moves[i].uci)));
      }
      render();
    }

    function nextMistake() {
      const i = findNextMistake(moves, ply, userColor);
      if (i >= 0) go(i); else toast('Keine weiteren Fehler 🎉');
    }

    function render() {
      const fen = currentFen();
      const c = new Chess(fen);
      const mv = ply >= 0 ? moves[ply] : null;
      const shapes = [];
      if (mv) {
        const svg = clsSvg(mv.cls);
        if (svg) shapes.push({ orig: mv.uci.slice(2, 4), customSvg: { html: svg } });
        if (mv.before.best && mv.before.best !== mv.uci && !['book', 'forced'].includes(mv.cls)) shapes.push(arrow(mv.before.best, 'green'));
      }
      // frei ziehen: jeder Zug startet eine eigene Variante (die Partie bleibt, wie sie war)
      const interactive = guide ? null : c.turn();
      board.set(c, { lastMove: mv && !retry ? [mv.uci.slice(0, 2), mv.uci.slice(2, 4)] : undefined, interactive, shapes: retry ? [] : shapes });
      evalBar.set(mv ? mv.after.score : A.startEval.score);
      moveList.render(moves.map((m) => ({ san: m.san, cls: m.cls })), ply);
      graphHost.innerHTML = '';
      graphHost.append(evalGraph([A.startEval.score, ...moves.map((m) => m.after.score)], moves, ply, (i) => go(i)));
      renderExplain();
    }

    function renderExplain() {
      explainEl.innerHTML = '';
      if (ply < 0) {
        explainEl.append(h('p', {}, 'Startstellung. Tippe auf einen Zug oder nutze „Weiter“, um die Partie Zug für Zug durchzugehen.'));
        const next = moves[0];
        if (next) explainEl.append(h('p', { class: 'muted small' }, `Erster Zug: ${sanDe(next.san)}`));
        return;
      }
      const mv = moves[ply];
      const moveNo = Math.floor(ply / 2) + 1;
      const who = playerName(game, mv.color, true);
      explainEl.append(
        h('div', { class: 'explain-head' }, clsBadge(mv.cls),
          h('b', {}, ` ${moveNo}${mv.color === 'w' ? '.' : '…'} ${sanDe(mv.san)} `),
          h('span', { style: { color: CLS[mv.cls]?.color } }, CLS[mv.cls]?.label || ''),
          h('span', { class: 'muted small' }, ` · ${who} · Bewertung ${formatScore(mv.after.score)}`)),
        h('p', { html: mv.explanation }));
      const btns = h('div', { class: 'row-btns' });
      if (mv.before.lines[0]) {
        btns.append(h('button', { class: 'btn small', onclick: () => showLine(mv.fenBefore, mv.before.lines[0].pv) }, icon('play', 16), 'Beste Variante'));
      }
      if (mv.after.lines[0] && isError(mv.cls)) {
        btns.append(h('button', { class: 'btn small', onclick: () => showLine(mv.fenAfter, mv.after.lines[0].pv) }, icon('eye', 16), 'Warum schlecht?'));
      }
      if (isError(mv.cls) && mv.color === userColor) {
        btns.append(h('button', { class: 'btn small primary', onclick: () => startRetry(ply) }, icon('refresh', 16), 'Nochmal versuchen'));
      }
      explainEl.append(btns, h('p', { class: 'muted small explore-hint' }, icon('flask', 14), ' Tipp: Zieh einfach auf dem Brett – so probierst du eine eigene Variante aus, die Engine bewertet mit.'));
    }

    function showLine(fen, pv) {
      variation = { ...variationOf(fen, pv, 12), fromPly: ply };
      renderVariation();
    }

    // ---------- Eigene Variante: frei ziehen, Engine bewertet mit ----------
    function explore(mv) {
      const base = variation || startVariation(currentFen(), ply);
      const next = extendVariation(base, mv);
      if (!next) { if (variation) renderVariation(); else render(); return; }
      playMoveSound(next.move);
      variation = next;
      renderVariation();
    }
    let varEval = null; // { fen, e } – letzte Bewertung der gezeigten Varianten-Stellung
    /** Engine-Zug für die Seite am Zug spielen (z. B. die beste Antwort des Gegners) */
    async function playBest() {
      const v = variation;
      const fen = v.fens[v.idx];
      const e = varEval?.fen === fen ? varEval.e : await evalPosition(fen, { depth: Math.min(A.depth, 16), multipv: 1 });
      if (destroyed || variation !== v || !e?.best) return;
      explore(uciToMove(e.best));
    }
    function renderExplore() {
      const v = variation;
      const fen = v.fens[v.idx];
      const c = new Chess(fen);
      const lm = v.idx > 0 ? [v.ucis[v.idx - 1].slice(0, 2), v.ucis[v.idx - 1].slice(2, 4)] : undefined;
      board.set(c, { lastMove: lm, interactive: c.turn(), shapes: [] });
      const evalEl = h('p', { class: 'small var-eval' }, h('span', { class: 'spinner' }), ' Engine bewertet …');
      const whyEl = h('p', { class: 'small' });
      // Vergleich mit der Partie: was dort an dieser Stelle geschah
      const gameMove = moves[(v.fromPly ?? -1) + 1];
      const inGame = gameMove && gameMove.fenBefore === v.start
        ? h('p', { class: 'muted small' }, `In der Partie: ${sanDe(gameMove.san)} (${formatScore(gameMove.after.score)})`) : null;
      const no = (v.fromPly ?? -1) + 1;
      explainEl.replaceChildren(
        h('div', { class: 'explain-head' }, icon('flask', 18), h('b', {}, ` Eigene Variante ab Zug ${Math.floor(no / 2) + 1}${no % 2 ? '…' : '.'}`)),
        h('p', {}, v.ucis.length ? pvToSan(v.start, v.ucis.slice(0, v.idx), 40) || '–' : 'Zieh auf dem Brett, um eine andere Fortsetzung auszuprobieren.'),
        v.idx < v.ucis.length ? h('p', { class: 'muted small' }, `Danach in deiner Variante: ${pvToSan(v.fens[v.idx], v.ucis.slice(v.idx), 6)}`) : null,
        inGame, evalEl, whyEl,
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', 'aria-label': 'Zug zurück', disabled: v.idx === 0, onclick: () => { v.idx--; renderVariation(); } }, icon('back', 16)),
          h('button', { class: 'btn small', 'aria-label': 'Zug vor', disabled: v.idx >= v.ucis.length, onclick: () => { v.idx++; renderVariation(); } }, icon('next', 16)),
          h('button', { class: 'btn small primary', onclick: playBest }, icon('zap', 16), 'Bester Zug'),
          h('button', { class: 'btn small', onclick: () => go(v.fromPly ?? ply) }, icon('x', 16), 'Zurück zur Partie')),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => { try { localStorage.setItem('sct.board', JSON.stringify(variationBoardState(v))); } catch { /* voll */ } location.hash = '#/analysis'; } }, icon('flask', 16), 'Im Analysebrett weiter'),
          h('button', { class: 'btn small', onclick: () => playFromPosition(fen) }, icon('knight', 16), 'Gegen Computer ausspielen')));
      if (v.idx > 0) {
        const r = describeMove(v.fens[v.idx - 1], v.ucis[v.idx - 1]);
        if (r.length) whyEl.append(h('b', {}, `${sanDe(v.sans[v.idx - 1])}: `), sentence(r, 3));
      }
      if (c.isGameOver()) { evalEl.replaceChildren(c.isCheckmate() ? 'Schachmatt.' : 'Remis.'); evalBar.set(c.isCheckmate() ? { cp: c.turn() === 'w' ? -10000 : 10000 } : { cp: 0 }); return; }
      const show = (e) => {
        if (destroyed || variation !== v || v.fens[v.idx] !== fen || !e) return;
        varEval = { fen, e };
        evalBar.set(e.score);
        evalEl.replaceChildren(h('b', {}, `Bewertung ${formatScore(e.score)}`), e.best ? ` · bester Zug für ${COLOR_NAME[c.turn()]}: ${sanDe(uciToSan(fen, e.best))}` : '');
        if (e.best) board.setShapes([arrow(e.best, 'green')]);
      };
      if (varEval?.fen === fen) show(varEval.e);
      else evalPosition(fen, { depth: Math.min(A.depth, 16), multipv: 1 }).then(show).catch(() => {});
    }

    function renderVariation() {
      const v = variation;
      if (v.explore && !guide) { renderExplore(); return; }
      const c = new Chess(v.fens[v.idx]);
      const lm = v.idx > 0 ? [v.ucis[v.idx - 1].slice(0, 2), v.ucis[v.idx - 1].slice(2, 4)] : undefined;
      board.set(c, { lastMove: lm, interactive: guide ? null : c.turn(), shapes: v.idx < v.ucis.length ? [arrow(v.ucis[v.idx], 'paleBlue')] : [] });
      const panel = guide ? guideEl : explainEl;
      panel.innerHTML = '';
      panel.append(h('p', {}, h('b', {}, 'Variante: '), pvToSan(v.start, v.ucis, 12)),
        h('p', { class: 'muted small' }, `Halbzug ${v.idx} von ${v.ucis.length}. Mit den Pfeilen blättern${guide ? '' : ' – oder selbst ziehen und eine eigene Variante probieren'}.`),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => { v.idx = Math.max(0, v.idx - 1); renderVariation(); } }, icon('back', 16)),
          h('button', { class: 'btn small', onclick: () => { v.idx = Math.min(v.ucis.length, v.idx + 1); renderVariation(); } }, icon('next', 16)),
          guide ? h('button', { class: 'btn small primary', onclick: () => { variation = null; revealGuide(); } }, icon('x', 16), 'Zurück zur Besprechung')
            : h('button', { class: 'btn small', onclick: () => go(ply) }, icon('x', 16), 'Zurück zur Partie')));
    }

    /** Zug sofort aufs Brett (mit Ton), bevor die Engine urteilt; false bei illegalem Zug */
    function tryMove(fen, from, to, promotion) {
      const c = new Chess(fen);
      let m;
      try { m = c.move({ from, to, promotion }); } catch { return false; }
      playMoveSound(m);
      board.set(c, { lastMove: [from, to] });
      return true;
    }
    const evaluate = (fen) => evalPosition(fen, { depth: Math.min(A.depth, 14), multipv: 1 });

    // ---------- Geführte Besprechung ----------
    // Die Schlüsselmomente der Reihe nach: erst selbst den Zug suchen, dann die Auflösung.
    const quiz = guideMoments(A, userColor);
    const retries = retryMoments(A, userColor);
    // fehlerfreie Partie: es gibt nichts nachzuholen – das Ansehen zählt als Auswertung (einmal je Partie)
    if (!retries.length && !quiz.length && !CLEAN_REVIEWED.has(game.id)) { CLEAN_REVIEWED.add(game.id); store.logActivity('gamereview'); }
    startGuide = (mode = 'guide') => {
      const list = mode === 'retry' ? retries : quiz;
      if (!list.length) { toast(mode === 'retry' ? 'Keine Fehler in dieser Partie – stark!' : 'Keine kritischen Momente – sehr sauber gespielt!'); return; }
      guide = { list, idx: 0, tries: 0, results: [], revealed: false, mode };
      showGuide();
    };
    const gMove = () => moves[guide.list[guide.idx].quizPly];
    function guideHead() {
      return h('div', { class: 'guide-head' },
        h('b', {}, guide.mode === 'retry' ? `Fehler nochmal versuchen · ${guide.idx + 1} von ${guide.list.length}` : `Besprechung · Moment ${guide.idx + 1} von ${guide.list.length}`),
        h('div', { class: 'guide-dots' }, guide.list.map((_, i) => h('span', { class: 'gdot' + (i === guide.idx ? ' cur' : '') + (guide.results[i] === true ? ' ok' : guide.results[i] === false ? ' fail' : '') }))),
        h('button', { class: 'icon-btn', title: 'Besprechung beenden', onclick: () => go(guide.list[guide.idx].quizPly) }, icon('x', 18)));
    }
    function showGuide() {
      variation = null; retry = null; guideEl.hidden = false;
      const k = guide.list[guide.idx]; const mv = gMove();
      guide.tries = 0; guide.revealed = false;
      ply = k.quizPly - 1;
      const c = new Chess(mv.fenBefore);
      const prev = moves[k.quizPly - 1];
      board.set(c, { interactive: c.turn(), lastMove: prev ? [prev.uci.slice(0, 2), prev.uci.slice(2, 4)] : undefined, shapes: [] });
      evalBar.set(null); // Bewertung nicht verraten
      moveList.render(moves.map((m) => ({ san: m.san, cls: m.cls })), ply);
      boardHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const moveNo = Math.floor(k.quizPly / 2) + 1;
      guideEl.replaceChildren(guideHead(),
        h('p', {}, h('b', {}, `${moveNo}${mv.color === 'w' ? '.' : '…'} – ${COLOR_NAME[mv.color]} am Zug. `), GUIDE_PROMPT[k.kind]),
        prev && k.kind === 'chance' ? h('p', { class: 'muted small' }, `Zuletzt gespielt: ${sanDe(prev.san)}`) : null,
        h('p', { class: 'muted small guide-status' }, 'Spiele deinen Zug auf dem Brett.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => board.setShapes([{ orig: mv.before.best.slice(0, 2), brush: 'yellow' }]) }, icon('bulb', 16), 'Hinweis'),
          h('button', { class: 'btn small', onclick: () => { guide.results[guide.idx] = false; revealGuide(); } }, 'Lösung zeigen')));
    }
    async function guideMoveMade(from, to, promotion) {
      const mv = gMove();
      const legal = tryMove(mv.fenBefore, from, to, promotion);
      if (!legal) return;
      const r = await judgeAttempt(mv, { from, to, promotion }, evaluate);
      if (!r || destroyed || !guide) return;
      const m = r.move;
      if (r.ok) {
        sound.good(); store.logActivity('retry');
        guide.results[guide.idx] = guide.results[guide.idx] ?? true;
        guide.found = { san: m.san, best: r.best };
        revealGuide();
        return;
      }
      sound.bad();
      guide.tries++;
      if (guide.tries >= 2) { guide.results[guide.idx] = false; guide.tried = m.san; revealGuide(); return; }
      const st = guideEl.querySelector('.guide-status');
      if (st) st.replaceChildren(h('b', { style: { color: 'var(--danger)' } }, 'Nicht ganz. '), `${sanDe(m.san)} ist nicht besser. Noch ein Versuch!`);
      setTimeout(() => { if (guide && !guide.revealed) board.set(new Chess(mv.fenBefore), { interactive: new Chess(mv.fenBefore).turn() }); }, 700);
    }
    function revealGuide() {
      guide.revealed = true;
      const k = guide.list[guide.idx]; const mv = gMove();
      const ok = guide.results[guide.idx] === true;
      const c = new Chess(mv.fenBefore);
      const shapes = [arrow(mv.before.best, 'green')];
      if (mv.uci !== mv.before.best) shapes.push(arrow(mv.uci, k.kind === 'good' ? 'blue' : 'red'));
      board.set(c, { shapes });
      evalBar.set(mv.before.score);
      const best = uciToSan(mv.fenBefore, mv.before.best);
      const last = guide.idx === guide.list.length - 1;
      guideEl.replaceChildren(guideHead(),
        ok ? h('p', {}, h('b', { style: { color: 'var(--accent)' } }, 'Richtig! '), guide.found && !guide.found.best ? `${sanDe(guide.found.san)} ist ebenfalls stark.` : `${sanDe(best)} ist der beste Zug.`)
          : h('p', {}, h('b', { style: { color: 'var(--danger)' } }, 'Auflösung: '), `Am besten war ${sanDe(best)}.`),
        h('p', {}, 'Grüner Pfeil: bester Zug', mv.uci !== mv.before.best ? ` · ${k.kind === 'good' ? 'blauer' : 'roter'} Pfeil: in der Partie gespielt (${sanDe(mv.san)}, ${CLS[mv.cls]?.label || ''})` : ` – so hast du auch in der Partie gespielt (${CLS[mv.cls]?.label || ''}).`),
        h('p', { class: 'guide-expl', html: mv.explanation }),
        h('div', { class: 'row-btns' },
          mv.before.lines[0] ? h('button', { class: 'btn small', onclick: () => showLine(mv.fenBefore, mv.before.lines[0].pv) }, icon('play', 16), 'Beste Variante') : null,
          h('button', { class: 'btn small primary', onclick: () => { if (last) finishGuide(); else { guide.idx++; guide.found = null; showGuide(); } } }, last ? 'Abschluss' : 'Nächster Moment', icon('next', 16))));
      guide.found = guide.found || null;
    }
    function finishGuide() {
      const n = guide.list.length; const got = guide.results.filter((x) => x === true).length;
      store.logActivity('gamereview'); // Partie ausgewertet (zählt für die Wochenpartie im Leitplan, auch ohne Treffer)
      const g = guide;
      const again = g.mode;
      guideEl.replaceChildren(
        h('div', { class: 'guide-head' }, h('b', {}, g.mode === 'retry' ? 'Alle Fehler durchgegangen' : 'Besprechung abgeschlossen'),
          h('div', { class: 'guide-dots' }, g.list.map((_, i) => h('span', { class: 'gdot' + (g.results[i] === true ? ' ok' : ' fail') })))),
        h('p', {}, h('b', {}, `${got} von ${n}`), g.mode === 'retry' ? ` Fehlern selbst korrigiert. ${guideVerdict(got, n)}` : ` Momenten selbst gefunden. ${guideVerdict(got, n)}`),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => startGuide(again) }, icon('refresh', 16), 'Nochmal'),
          h('a', { class: 'btn small', href: '#/mistakes' }, icon('target', 16), 'Fehler-Training'),
          h('button', { class: 'btn small primary', onclick: () => go(-1) }, 'Ganze Partie ansehen')));
      guide = null;
    }

    function startRetry(i) {
      retry = { index: i, tries: 0 };
      boardHost.scrollIntoView({ behavior: 'smooth', block: 'start' });
      ply = i - 1;
      const fen = moves[i].fenBefore;
      const c = new Chess(fen);
      board.set(c, { interactive: c.turn(), shapes: [] });
      evalBar.set(moves[i].before.score);
      explainEl.innerHTML = '';
      explainEl.append(h('p', {}, h('b', {}, 'Nochmal versuchen: '), `Finde einen besseren Zug als ${sanDe(moves[i].san)}.`),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => { board.setShapes([{ orig: moves[i].before.best.slice(0, 2), brush: 'yellow' }]); } }, icon('bulb', 16), 'Hinweis'),
          h('button', { class: 'btn small', onclick: () => go(i) }, 'Lösung zeigen')));
    }

    async function onBoardMove({ from, to, promotion }) {
      if (guide && !guide.revealed) { guideMoveMade(from, to, promotion); return; }
      if (!retry) { explore({ from, to, promotion }); return; }
      const i = retry.index;
      const mv = moves[i];
      if (!tryMove(mv.fenBefore, from, to, promotion)) return;
      const r = await judgeAttempt(mv, { from, to, promotion }, evaluate);
      if (!r || destroyed) return;
      const m = r.move;
      const scoreTxt = r.score ? ` (${formatScore(r.score)})` : '';
      explainEl.innerHTML = '';
      if (r.ok) {
        sound.good();
        store.logActivity('retry');
        explainEl.append(h('p', {}, h('b', { style: { color: 'var(--accent)' } }, 'Sehr gut! '), `${sanDe(m.san)} ist ${r.best ? 'der beste Zug' : 'ebenfalls ein starker Zug'}${scoreTxt}.`),
          h('p', { html: `Engine-Variante: ${pvToSan(mv.fenBefore, mv.before.lines[0]?.pv || [], 8)}` }),
          h('button', { class: 'btn small', onclick: () => go(i) }, 'Weiter'));
      } else {
        sound.bad();
        retry.tries++;
        explainEl.append(h('p', {}, h('b', { style: { color: 'var(--danger)' } }, 'Nicht ganz. '), `${sanDe(m.san)}${scoreTxt} ist nicht besser. Versuch es noch einmal!`),
          h('div', { class: 'row-btns' },
            h('button', { class: 'btn small primary', onclick: () => startRetry(i) }, 'Nochmal'),
            h('button', { class: 'btn small', onclick: () => go(i) }, 'Lösung zeigen')));
      }
    }

    render();
    mountBanner();
    if (autoGuide && !guideOffered) { guideOffered = true; setTimeout(() => { if (!destroyed) startGuide(); }, 300); }
  }

  /** Nachbesprechung in drei Punkten (größter Fehler, was gut war, Tipp); optional vom KI-Coach formuliert */
  function debriefCard(A, go, side = userColor) {
    const d = gameDebrief(A, side);
    const ICON = { bad: ['alert', 'g-red'], good: ['check', 'g-green'], tip: ['bulb', 'g-gold'] };
    const aiOut = h('div', { class: 'db-ai', hidden: true });
    const aiBtn = h('button', { class: 'btn small', hidden: true, onclick: async () => {
      aiBtn.disabled = true; aiOut.hidden = false;
      aiOut.replaceChildren(h('span', { class: 'spinner-inline' }), ' Der KI-Coach schaut sich die Partie an …');
      try {
        const r = await aiCoachApi.ask('Bespreche diese Partie kurz mit mir: Was war der entscheidende Fehler und warum, was habe ich gut gemacht, und worauf soll ich in der nächsten Partie achten? Höchstens 3 kurze Absätze.', debriefContext(A, game, side), []);
        aiOut.replaceChildren(...String(r.answer || '').split(/\n{2,}/).filter(Boolean).map((t) => h('p', { class: 'small' }, t.replace(/\*\*/g, ''))));
        aiBtn.hidden = true;
      } catch (e) { aiOut.replaceChildren(h('p', { class: 'small muted' }, `Der KI-Coach antwortet gerade nicht (${e.message}).`)); aiBtn.disabled = false; }
    } }, icon('sparkles', 16), 'Ausführlich mit dem KI-Coach');
    aiCoachApi.status().then((s) => { if (s?.available) aiBtn.hidden = false; }).catch(() => {});
    // Prinzipien-Check der Eröffnung: Verstöße mit Link zum Prinzip (antippen springt zum Zug)
    function principlesPart() {
      const vs = principleViolations(game, side);
      if (!vs.length) return [];
      return [h('div', { class: 'db-principles' }, h('b', { class: 'small' }, icon('book', 14), ' Prinzipien-Check der Eröffnung'),
        ...vs.map((v) => { const p = PRINCIPLES.find((x) => x.id === v.id);
          return h('div', { class: 'db-point clickable db-pr', onclick: () => go(v.ply) },
            h('span', { class: 'db-ic g-orange' }, icon('book', 16)),
            h('div', {}, h('b', {}, p?.title || v.id), h('div', { class: 'small muted' }, v.text),
              h('a', { class: 'small', href: `#/prinzipien?p=${v.id}`, onclick: (e) => e.stopPropagation() }, 'Warum? →'))); }))];
    }
    return h('section', { class: 'card debrief-card' },
      h('h3', {}, icon('cap', 18), game.self ? `Nachbesprechung ${side === 'w' ? 'Weiß' : 'Schwarz'}` : 'Nachbesprechung'),
      ...d.points.map((p) => h('div', { class: 'db-point' + (p.ply != null ? ' clickable' : ''), onclick: p.ply != null ? () => go(p.ply) : null },
        h('span', { class: `db-ic ${ICON[p.kind][1]}` }, icon(ICON[p.kind][0], 16)),
        h('div', {}, h('b', {}, p.title), h('div', { class: 'small muted' }, p.text),
          p.link ? h('a', { class: 'small', href: p.link.href, onclick: (e) => e.stopPropagation() }, `${p.link.label} →`) : null))),
      ...principlesPart(),
      h('div', { class: 'row-btns' }, aiBtn, h('a', { class: 'btn small ghost', href: `#/coach?f=lastgame&id=${game.id}` }, 'Coach fragen')),
      aiOut);
  }

  function insightsCard(A) {
    const ins = gameInsights(A, userColor);
    const phaseEls = ['opening', 'middlegame', 'endgame'].map((k) => {
      const p = ins.phases[k];
      return h('div', { class: 'phase' + (p ? '' : ' empty') },
        h('span', { class: 'muted small' }, PHASE_NAME[k]),
        h('b', { style: { color: p ? accColor(p.acc) : 'var(--muted)' } }, p ? `${p.acc.toFixed(0)} %` : '–'),
        h('div', { class: 'phase-bar' }, h('div', { style: { width: p ? `${p.acc}%` : '0', background: p ? accColor(p.acc) : 'transparent' } })));
    });
    return h('div', { class: 'card insights' },
      h('h3', {}, icon('sparkles', 18), 'Zusammenfassung'),
      h('div', { class: 'insight-text' }, ins.summary.map((t) => h('p', {}, t))),
      h('div', { class: 'phases' }, phaseEls),
      ins.moments.some((k) => (k.kind === 'chance' ? A.moves[k.ply + 1]?.color === userColor : true))
        ? h('button', { class: 'btn primary guide-btn', onclick: () => startGuide() }, icon('cap', 18), 'Partie besprechen – die wichtigsten Momente selbst finden') : null,
      (() => { const n = A.moves.filter((m) => m.color === userColor && ['mistake', 'blunder', 'miss'].includes(m.cls) && m.before?.best).length;
        return n ? h('button', { class: 'btn retry-all-btn', onclick: () => startGuide('retry') }, icon('refresh', 18), `Fehler nochmal versuchen (${n})`) : null; })(),
      game.local ? null : h('a', { class: 'btn small coach-ask', href: `#/coach?f=lastgame&id=${encodeURIComponent(game.id)}` }, icon('sparkles', 16), 'Coach: Was war mein größter Fehler?'),
      (() => { // Partie begann mit einer Eröffnung aus dem Konter-Training
        const k = counterForGame(game);
        if (!k) return null;
        const lost = game.result && game.result !== '1/2-1/2' && (game.result === '1-0') !== (game.userColor === 'w');
        return h('a', { class: 'list-item counter-hint', href: `#/konter/${k.id}` }, h('div', { class: 'lead g-red' }, icon('flag', 18)),
          h('div', { class: 'grow' }, h('b', {}, `Gegner spielte: ${k.name}`), h('div', { class: 'muted small' }, lost ? 'So bestrafst du diese Eröffnung beim nächsten Mal – im Konter-Training.' : 'Stärken, Schwachstellen und die beste Antwort – im Konter-Training.')),
          icon('next', 18, 'chev'));
      })(),
      ins.keyMoments.length ? h('div', { class: 'key-moments' }, h('div', { class: 'section-title', style: { margin: '12px 0 6px' } }, 'Schlüsselmomente'),
        ins.keyMoments.map((k) => h('button', { class: 'key-moment ' + k.kind, onclick: () => { goTo(k.ply); } },
          icon(k.kind === 'bad' ? 'alert' : k.kind === 'good' ? 'sparkles' : 'target', 16), h('span', {}, k.text), icon('next', 16, 'chev')))) : null);
  }

  function summaryCard(A) {
    const names = { w: playerName(game, 'w'), b: playerName(game, 'b') };
    // Klick auf eine Bewertung springt zum Zug; weitere Klicks zum nächsten Zug dieser Art
    const seen = new Map();
    const jump = (c, k) => {
      const list = pliesOf(A.moves, c, k);
      if (!list.length) return;
      const key = c + k; const n = ((seen.get(key) ?? -1) + 1) % list.length;
      seen.set(key, n);
      goTo(list[n]);
      if (list.length > 1) toast(`${CLS[k].label} ${n + 1} von ${list.length}`, 1500);
    };
    const col = (c) => {
      const counts = countClasses(A.moves, c);
      return h('div', { class: 'sum-col' },
        h('div', { class: 'sum-name' }, h('span', { class: 'turn-dot ' + c }), names[c]),
        accuracyRing(A.accuracy[c], accColor(A.accuracy[c])),
        h('div', { class: 'muted small' }, 'Genauigkeit'),
        A.rating[c] ? h('div', { class: 'muted small' }, `≈ ${A.rating[c]} Elo (Partie)`) : null,
        h('div', { class: 'cls-table' }, CLS_ORDER.map((k) => (counts[k]
          ? h('button', { class: 'cls-row cls-jump', title: `Zu ${counts[k] === 1 ? 'diesem Zug' : 'diesen Zügen'} springen`, onclick: () => jump(c, k) }, clsBadge(k), h('span', {}, CLS[k].label), h('b', {}, counts[k]), icon('next', 14, 'chev'))
          : h('div', { class: 'cls-row zero' }, clsBadge(k), h('span', {}, CLS[k].label), h('b', {}, 0))))));
    };
    const res = game.result ? `${game.result} · ${game.reason}` : '';
    // Gespielte Stärke: groß, mit Vergleich zur eigenen Wertung (bzw. zum Computergegner)
    const pr = store.playerRating();
    const bot = game.botId && !game.local && !game.external && !game.imported ? getBot(game.botId) : null;
    const perf = game.local ? null : performanceText(A.rating?.[userColor], { myElo: pr.games ? pr.r : null, oppElo: bot?.elo || null });
    return h('div', { class: 'card summary' },
      perf ? h('div', { class: 'perf-banner' + (perf.up === true ? ' up' : perf.up === false ? ' down' : '') }, h('b', {}, perf.title), perf.sub ? h('span', { class: 'muted small' }, perf.sub) : null) : null,
      h('div', { class: 'muted small' }, `${game.opening || ''} ${res ? '· ' + res : ''}`),
      h('div', { class: 'sum-grid' }, col('w'), col('b')));
  }

  return () => { destroyed = true; wide.onchange = null; document.onkeydown = null; cancelQuick(); getEngine('analysis').cancelAll(); currentBoard?.destroy(); };
}

export { uciToSan };
