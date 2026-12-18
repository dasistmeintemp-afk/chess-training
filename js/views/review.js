// Partie-Analyse (Review): Genauigkeit, Klassifizierung jedes Zuges, bessere Züge, Nochmal-versuchen-Modus.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, toast, sanDe, playMoveSound, sound, CLS, CLS_ORDER, clsBadge, clsSvg, COLOR_NAME, icon, btn, keyed } from '../ui.js';
import { header, MoveList, EvalBar, evalGraph, progressBar, accuracyRing, accColor } from '../components.js';
import { store } from '../storage.js';
import { getEngine, formatScore, winPctFor, quickEngines, cancelQuick, autoAnalysisDepth } from '../engine.js';
import { serverUsable } from '../serverengine.js';
import { fetchServerAnalysis } from '../serveranalysis.js';
import { analyseGame, countClasses, evalPosition, unpackAnalysis, gameInsights, PHASE_NAME } from '../analysis.js';
import { pvToSan, uciToSan, uciToMove } from '../explain.js';
import { getBot } from '../bots.js';
import { addMistakesFromGame } from './mistakes.js';
import { playFromPosition } from './play.js';
import { counterForGame } from '../counters.js';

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
  let startGuide = () => {};
  const userColor = game.userColor || 'w';
  /** @type {(ply: number) => void} */
  let goTo = () => {};
  let currentBoard = null;

  const main = h('main', { class: 'game-layout' });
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

    const nav = h('div', { class: 'controls' },
      btn('first', 'Anfang', () => go(-1)),
      btn('back', 'Zurück', () => step(-1)),
      btn('next', 'Weiter', () => step(1)),
      btn('last', 'Ende', () => go(moves.length - 1)),
      keyed(btn('flip', 'Drehen', () => { board.flip(); evalBar.setOrientation(board.orientation); }), 'f'),
      btn('alert', 'Fehler', nextMistake));

    main.append(
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, evalBar.el, boardHost), guideEl, nav, graphHost),
      h('div', { class: 'side-col' }, insights, summary, explainEl, h('div', { class: 'card' }, moveList.el),
        h('div', { class: 'card row-btns' },
          h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(toPgn(game)); toast('PGN kopiert'); } }, icon('copy', 16), 'PGN kopieren'),
          h('button', { class: 'btn small', onclick: () => { location.hash = `#/analysis/${encodeURIComponent(currentFen())}`; } }, icon('flask', 16), 'Analysebrett'),
          h('button', { class: 'btn small', onclick: () => playFromPosition(ply >= 0 && moves[ply] && ['mistake', 'blunder', 'miss', 'inaccuracy'].includes(moves[ply].cls) ? moves[ply].fenBefore : currentFen()) }, icon('knight', 16), 'Ab hier ausspielen'),
          h('button', { class: 'btn small', onclick: () => { getEngine('analysis').cancelAll(); deep = null; game.analysis = null; runAnalysis(); } }, icon('refresh', 16), 'Neu analysieren'))));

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
      for (let i = ply + 1; i < moves.length; i++) {
        if (moves[i].color === userColor && ['mistake', 'blunder', 'miss', 'inaccuracy'].includes(moves[i].cls)) { go(i); return; }
      }
      toast('Keine weiteren Fehler 🎉');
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
      const interactive = retry ? c.turn() : null;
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
      if (mv.after.lines[0] && ['mistake', 'blunder', 'miss', 'inaccuracy'].includes(mv.cls)) {
        btns.append(h('button', { class: 'btn small', onclick: () => showLine(mv.fenAfter, mv.after.lines[0].pv) }, icon('eye', 16), 'Warum schlecht?'));
      }
      if (['mistake', 'blunder', 'miss', 'inaccuracy'].includes(mv.cls) && mv.color === userColor) {
        btns.append(h('button', { class: 'btn small primary', onclick: () => startRetry(ply) }, icon('refresh', 16), 'Nochmal versuchen'));
      }
      explainEl.append(btns);
    }

    function showLine(fen, pv) {
      const c = new Chess(fen);
      const fens = [fen]; const sans = []; const ucis = [];
      for (const u of pv.slice(0, 12)) { try { const m = c.move(uciToMove(u)); sans.push(m.san); ucis.push(u); fens.push(c.fen()); } catch { break; } }
      variation = { fens, sans, ucis, idx: 1, start: fen };
      renderVariation();
    }

    function renderVariation() {
      const v = variation;
      const c = new Chess(v.fens[v.idx]);
      const lm = v.idx > 0 ? [v.ucis[v.idx - 1].slice(0, 2), v.ucis[v.idx - 1].slice(2, 4)] : undefined;
      board.set(c, { lastMove: lm, shapes: v.idx < v.ucis.length ? [arrow(v.ucis[v.idx], 'paleBlue')] : [] });
      const panel = guide ? guideEl : explainEl;
      panel.innerHTML = '';
      panel.append(h('p', {}, h('b', {}, 'Variante: '), pvToSan(v.start, v.ucis, 12)),
        h('p', { class: 'muted small' }, `Halbzug ${v.idx} von ${v.ucis.length}. Mit den Pfeilen blättern.`),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => { v.idx = Math.max(0, v.idx - 1); renderVariation(); } }, icon('back', 16)),
          h('button', { class: 'btn small', onclick: () => { v.idx = Math.min(v.ucis.length, v.idx + 1); renderVariation(); } }, icon('next', 16)),
          guide ? h('button', { class: 'btn small primary', onclick: () => { variation = null; revealGuide(); } }, icon('x', 16), 'Zurück zur Besprechung')
            : h('button', { class: 'btn small', onclick: () => go(ply) }, icon('x', 16), 'Zurück zur Partie')));
    }

    // ---------- Geführte Besprechung ----------
    // Die Schlüsselmomente der Reihe nach: erst selbst den Zug suchen, dann die Auflösung.
    const quiz = gameInsights(A, userColor).moments
      .map((k) => ({ ...k, quizPly: k.kind === 'chance' ? k.ply + 1 : k.ply }))
      .filter((k) => moves[k.quizPly]?.color === userColor && moves[k.quizPly].before?.best);
    const PROMPT = {
      bad: 'Hier ist dir in der Partie ein Fehler passiert. Welcher Zug ist besser?',
      chance: 'Dein Gegner hat gerade danebengegriffen. Wie nutzt du das am besten?',
      good: 'Hier hast du stark gespielt. Findest du den Zug wieder?',
    };
    startGuide = () => {
      if (!quiz.length) { toast('Keine kritischen Momente – sehr sauber gespielt!'); return; }
      guide = { list: quiz, idx: 0, tries: 0, results: [], revealed: false };
      showGuide();
    };
    const gMove = () => moves[guide.list[guide.idx].quizPly];
    function guideHead() {
      return h('div', { class: 'guide-head' },
        h('b', {}, `Besprechung · Moment ${guide.idx + 1} von ${guide.list.length}`),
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
        h('p', {}, h('b', {}, `${moveNo}${mv.color === 'w' ? '.' : '…'} – ${COLOR_NAME[mv.color]} am Zug. `), PROMPT[k.kind]),
        prev && k.kind === 'chance' ? h('p', { class: 'muted small' }, `Zuletzt gespielt: ${sanDe(prev.san)}`) : null,
        h('p', { class: 'muted small guide-status' }, 'Spiele deinen Zug auf dem Brett.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => board.setShapes([{ orig: mv.before.best.slice(0, 2), brush: 'yellow' }]) }, icon('bulb', 16), 'Hinweis'),
          h('button', { class: 'btn small', onclick: () => { guide.results[guide.idx] = false; revealGuide(); } }, 'Lösung zeigen')));
    }
    async function guideMoveMade(from, to, promotion) {
      const mv = gMove();
      const c = new Chess(mv.fenBefore);
      let m;
      try { m = c.move({ from, to, promotion }); } catch { return; }
      const uci = m.from + m.to + (m.promotion || '');
      playMoveSound(m);
      board.set(c, { lastMove: [from, to] });
      let ok = uci === mv.before.best;
      if (!ok) {
        const e = await evalPosition(c.fen(), { depth: Math.min(A.depth, 14), multipv: 1 });
        if (!e || destroyed || !guide) return;
        ok = winPctFor(mv.before.score, mv.color) - winPctFor(e.score, mv.color) < 4 || c.isCheckmate();
      }
      if (ok) {
        sound.good(); store.logActivity('retry');
        guide.results[guide.idx] = guide.results[guide.idx] ?? true;
        guide.found = { san: m.san, best: uci === mv.before.best };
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
      const g = guide;
      guideEl.replaceChildren(
        h('div', { class: 'guide-head' }, h('b', {}, 'Besprechung abgeschlossen'),
          h('div', { class: 'guide-dots' }, g.list.map((_, i) => h('span', { class: 'gdot' + (g.results[i] === true ? ' ok' : ' fail') })))),
        h('p', {}, h('b', {}, `${got} von ${n}`), ` Momenten selbst gefunden. ${got === n ? 'Stark – du hättest die Partie im Griff gehabt!' : got >= n / 2 ? 'Gut! Die übrigen Stellungen übst du im Fehler-Training wieder.' : 'Diese Stellungen kommen im Fehler-Training wieder, bis sie sitzen.'}`),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: () => startGuide() }, icon('refresh', 16), 'Nochmal'),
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
      if (!retry) return;
      const i = retry.index;
      const mv = moves[i];
      const c = new Chess(mv.fenBefore);
      let m;
      try { m = c.move({ from, to, promotion }); } catch { return; }
      const uci = m.from + m.to + (m.promotion || '');
      playMoveSound(m);
      board.set(c, { lastMove: [from, to] });
      let ok = uci === mv.before.best;
      let scoreTxt = '';
      if (!ok) {
        const e = await evalPosition(c.fen(), { depth: Math.min(A.depth, 14), multipv: 1 });
        if (!e || destroyed) return;
        const lossVsBest = winPctFor(mv.before.score, mv.color) - winPctFor(e.score, mv.color);
        ok = lossVsBest < 4 || c.isCheckmate();
        scoreTxt = ` (${formatScore(e.score)})`;
      }
      explainEl.innerHTML = '';
      if (ok) {
        sound.good();
        store.logActivity('retry');
        explainEl.append(h('p', {}, h('b', { style: { color: 'var(--accent)' } }, 'Sehr gut! '), `${sanDe(m.san)} ist ${uci === mv.before.best ? 'der beste Zug' : 'ebenfalls ein starker Zug'}${scoreTxt}.`),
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
    const col = (c) => {
      const counts = countClasses(A.moves, c);
      return h('div', { class: 'sum-col' },
        h('div', { class: 'sum-name' }, h('span', { class: 'turn-dot ' + c }), names[c]),
        accuracyRing(A.accuracy[c], accColor(A.accuracy[c])),
        h('div', { class: 'muted small' }, 'Genauigkeit'),
        A.rating[c] ? h('div', { class: 'muted small' }, `≈ ${A.rating[c]} Elo (Partie)`) : null,
        h('div', { class: 'cls-table' }, CLS_ORDER.map((k) => h('div', { class: 'cls-row' + (counts[k] ? '' : ' zero') }, clsBadge(k), h('span', {}, CLS[k].label), h('b', {}, counts[k] || 0)))));
    };
    const res = game.result ? `${game.result} · ${game.reason}` : '';
    return h('div', { class: 'card summary' },
      h('div', { class: 'muted small' }, `${game.opening || ''} ${res ? '· ' + res : ''}`),
      h('div', { class: 'sum-grid' }, col('w'), col('b')));
  }

  return () => { destroyed = true; document.onkeydown = null; cancelQuick(); getEngine('analysis').cancelAll(); currentBoard?.destroy(); };
}

/** Name einer Seite: Zu-zweit-Partien mit beiden Namen, importierte mit Gegnernamen, sonst Computergegner. */
export function playerName(game, color, short = false) {
  if (game.players?.[color]) return game.players[color];
  if (color === game.userColor) return 'Du';
  if (game.opponent) return short ? game.opponent.replace(/ \(\d+\)$/, '') : game.opponent;
  if (game.imported) return COLOR_NAME[color];
  const bot = getBot(game.botId);
  return short ? bot.name : `${bot.name} (${bot.elo})`;
}

export function toPgn(game) {
  const c = new Chess(game.startFen);
  for (const u of game.moves) c.move(uciToMove(u));
  const d = new Date(game.startedAt || Date.now());
  const name = (col) => (game.players ? game.players[col] : col === game.userColor ? 'Ich' : playerName(game, col));
  c.header('Event', game.external ? (game.external === 'lichess' ? 'Lichess' : 'chess.com') : 'CoaChess', 'Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`,
    'White', name('w'), 'Black', name('b'), 'Result', game.result || '*');
  return c.pgn();
}

export { uciToSan };
