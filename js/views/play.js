// Spiel gegen den Computer – mit optionalem Coach (Eröffnungswahl, Tipps, Erklärungen).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { hangingSquares } from '../boardhelp.js';
import { h, modal, toast, sanDe, playMoveSound, sound, fmtTime, clsBadge, COLOR_NAME, icon, avatar, userAvatar, haptic } from '../ui.js';
import { header, MoveList, playerBar, EvalBar, renderCaptured } from '../components.js';
import { BOTS, getBot, botMove, adaptiveBot, STYLES, SELF_BOT, usesMaia } from '../bots.js';
import { fen960, random960 } from '../chess960.js';
import { sanToSpeech, speak, canSpeak } from '../speak.js';
import { LINES, getLine, detectOpening } from '../openings.js';
import { onlinePending } from '../online.js';
import { loadRep, loadDeviations, repertoireMove, repertoireReady } from '../repertoire.js';
import { store, uid } from '../storage.js';
import { getEngine, coachDepth } from '../engine.js';
import { submitGame } from '../serveranalysis.js';
import { evalPosition } from '../analysis.js';
import { uciToSan } from '../explain.js';
import { BotGame, shownGame, START_FEN, inLine, lineMove, scoreFor, botDrawAnswer } from '../game.js';
import { offlineAnswer, positionContext, QUESTIONS } from '../positioncoach.js';
import { aiCoachApi } from '../sync.js';
import { BAD, bookHint, engineHint, findThreat, gradeCandidates, bookFeedback, rateMove, botMoveNote, guideTip, guideSummary } from '../coach.js';

const TIMES = {
  none: { label: 'Ohne Uhr', base: 0, inc: 0 },
  '3+2': { label: '3 + 2', base: 180, inc: 2 },
  '5+0': { label: '5 Min', base: 300, inc: 0 },
  '10+0': { label: '10 Min', base: 600, inc: 0 },
  '15+10': { label: '15 + 10', base: 900, inc: 10 },
  '30+0': { label: '30 Min', base: 1800, inc: 0 },
};

/**
 * Startet eine Partie gegen den Computer aus einer beliebigen Stellung.
 * Fragt kurz nach der Gegnerstärke. Der Nutzer spielt die Seite am Zug.
 */
export async function playFromPosition(fen) {
  let c;
  try { c = new Chess(fen); } catch { toast('Ungültige Stellung'); return; }
  if (c.isGameOver()) { toast('Die Stellung ist bereits beendet.'); return; }
  const s = store.settings();
  const last = getBot(s.lastBot === 'adaptive' ? 'b5' : s.lastBot);
  const choice = await modal('Stellung ausspielen', `<p>Du spielst <b>${COLOR_NAME[c.turn()]}</b> (am Zug) gegen den Computer. Wie stark soll er sein?</p>`, [
    { label: `${last.name} (${last.elo})`, value: last.id },
    { label: `Mitwachsend (${store.playerRating().r})`, value: 'adaptive' },
    { label: 'Volle Stärke', value: 'b12', class: 'primary' },
  ]);
  if (!choice) return;
  const botId = choice === 'adaptive' ? adaptiveBot(store.playerRating().r).id : choice;
  store.saveCurrentGame({
    id: uid(), startFen: c.fen(), moves: [], sans: [], userColor: c.turn(), botId, rated: false,
    time: null, clocks: null, help: true, openingId: null, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null, fromPosition: true,
  });
  location.hash = '#/game';
}

export function renderSetup(root) {
  const s = store.settings();
  let blind = !!s.lastBlind; let variant = s.lastVariant === '960' ? '960' : 'std'; let bot = s.lastBot; let color = s.lastColor; let time = s.lastTime; let help = s.lastHelp; let opening = s.lastOpening; let rated = s.lastRated; let style = s.lastStyle || 'balanced';
  const myRating = store.playerRating();
  const adaptive = adaptiveBot(myRating.r);
  // #/play?bot=b1 (z. B. aus dem Regelkurs): Gegner vorwählen, mit Coach, ohne Uhr
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const beginner = !!s.beginner;
  const preset = BOTS.some((b) => b.id === q.get('bot')) ? q.get('bot') : beginner && !store.games().some((g) => !g.imported) ? 'b1' : null;
  if (preset) { bot = preset; help = true; rated = false; time = 'none'; opening = ''; }
  if (beginner) { rated = false; opening = ''; }

  const botGrid = h('div', { class: 'bot-grid' });
  const drawBots = () => {
    const isSel = (b) => (b.adaptive ? String(bot).startsWith('adaptive') : b.id === bot);
    botGrid.replaceChildren(...[adaptive, SELF_BOT, ...BOTS].map((b) => h('button', { class: 'bot-card' + (isSel(b) ? ' active' : '') + (b.adaptive ? ' adaptive' : ''), onclick: () => { bot = b.adaptive ? 'adaptive' : b.id; haptic(6); drawBots(); } },
      avatar(b, true), h('div', { class: 'bot-name' }, b.name), h('div', { class: 'bot-elo' }, b.eloLabel || b.elo))));
    const b = bot === 'adaptive' || String(bot).startsWith('adaptive') ? adaptive : getBot(bot);
    botDesc.replaceChildren(h('div', { class: 'bot-detail' }, avatar(b), h('div', {}, h('b', {}, b.self ? `${b.name} · ${b.eloLabel}` : `${b.name} · ${b.elo} Elo`), h('div', { class: 'muted small' }, b.desc), usesMaia(b) ? h('div', { class: 'muted small maia-note' }, '🧑 Spielt menschenähnlich (Maia): Züge wie echte Spieler dieser Stärke – inklusive ihrer typischen Fehler.') : null)));
  };
  const botDesc = h('div');

  const seg = (opts, get, set) => {
    const el = h('div', { class: 'seg' });
    const draw = () => {
      el.replaceChildren(...opts.map(([v, label, ic]) => h('button', { class: get() === v ? 'active' : '', onclick: () => { set(v); haptic(6); draw(); } }, ic || null, label)));
    };
    draw();
    return el;
  };

  const openingSel = h('select', { class: 'select', onchange: (e) => { opening = e.target.value; drawOpeningInfo(); } },
    h('option', { value: '' }, '— Freie Partie (keine Vorgabe) —'),
    repertoireReady(loadRep()) ? h('option', { value: 'rep', selected: opening === 'rep' }, '★ Mein Repertoire (mit Nebenvarianten)') : null,
    LINES.map((l) => h('option', { value: l.id, selected: l.id === opening }, `${l.name} (${l.eco})`)));
  const openingInfo = h('p', { class: 'muted small' });
  const drawOpeningInfo = () => {
    const l = getLine(opening);
    if (opening === 'rep') { openingInfo.textContent = 'Der Computer spielt Linien und Abweichungen aus deinem Repertoire – du übst genau das, was du spielen willst.'; return; }
    openingInfo.textContent = l ? `${l.summary} Typisch gespielt von: ${COLOR_NAME[l.side]}. Der Computer folgt dieser Eröffnung, solange du im Buch bleibst.` : 'Der Computer wählt seine Züge frei.';
  };

  const cur = store.currentGame();
  let coachRow; let coachBox;
  const v960Info = h('p', { class: 'muted small', hidden: variant !== '960' }, 'Chess960 (Fischer-Zufallsschach): Die Figuren der Grundreihe stehen zufällig – Eröffnungswissen hilft nicht, nur Verständnis. In CoaChess ohne Rochade.');
  const styleDesc = h('p', { class: 'muted small' }, STYLES[style]?.desc || '');
  root.append(
    header('Neue Partie', { back: null }),
    h('main', { class: 'page setup-page' },
      cur && !cur.result ? h('a', { class: 'list-item', href: '#/game', style: { marginBottom: '12px' } }, avatar(getBot(cur.botId), true),
        h('div', { class: 'grow' }, h('b', {}, 'Laufende Partie fortsetzen'), h('div', { class: 'muted small' }, `${cur.self ? 'gegen dich selbst' : `gegen ${getBot(cur.botId).name}`} · ${Math.ceil(cur.moves.length / 2)} Züge`)), icon('next', 20, 'chev')) : null,
      (() => {
        const n = onlinePending();
        return h('a', { class: 'list-item online-cta' + (n ? ' attention' : ''), href: '#/online', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-blue' }, icon('globe', 20)),
          h('div', { class: 'grow' }, h('b', {}, 'Online gegen Familie & Freunde'), h('div', { class: 'muted small' }, n ? `${n} ${n === 1 ? 'Partie wartet' : 'Partien warten'} auf dich` : 'Mit Uhr (Bullet bis Klassisch) oder Fernschach – danach lokal analysieren')),
          n ? h('span', { class: 'chip g-red' }, n) : null, icon('next', 20, 'chev'));
      })(),
      h('a', { class: 'list-item', href: '#/zuzweit', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-gold' }, icon('users', 20)),
        h('div', { class: 'grow' }, h('b', {}, 'Zu zweit an einem Gerät'), h('div', { class: 'muted small' }, 'Gegeneinander am selben Handy oder Tablet – mit oder ohne Uhr')), icon('next', 20, 'chev')),
      h('a', { class: 'list-item', href: '#/analysis/neu', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-purple' }, icon('flask', 20)),
        h('div', { class: 'grow' }, h('b', {}, 'Mit dir selbst spielen'), h('div', { class: 'muted small' }, 'Beide Seiten selbst ziehen – Engine, „Was droht?“ und Coach erklären, wie du verteidigst')), icon('next', 20, 'chev')),
      h('div', { class: 'setup-left' },
      h('section', { class: 'card' }, h('h3', {}, icon('user', 18), 'Gegner'), botGrid, botDesc),
      beginner ? null : h('section', { class: 'card' }, h('h3', {}, icon('zap', 18), 'Spielstil des Gegners'),
        seg(Object.entries(STYLES).map(([k, v]) => [k, v.label]), () => style, (v) => { style = v; styleDesc.textContent = STYLES[v].desc; }), styleDesc)),
      h('div', { class: 'setup-right' },
      h('section', { class: 'card' }, h('h3', {}, 'Deine Farbe'),
        seg([['w', 'Weiß', h('span', { class: 'turn-dot w' })], ['r', 'Zufall', icon('dice', 16)], ['b', 'Schwarz', h('span', { class: 'turn-dot b' })]], () => color, (v) => { color = v; })),
      beginner ? null : h('section', { class: 'card' }, h('h3', {}, icon('dice', 18), 'Startstellung'),
        seg([['std', 'Normal'], ['960', 'Chess960']], () => variant, (v) => { variant = v; v960Info.hidden = v !== '960'; }),
        v960Info),
      h('section', { class: 'card' }, h('h3', {}, icon('clock', 18), 'Bedenkzeit'),
        seg(Object.entries(TIMES).map(([k, v]) => [k, v.label]), () => time, (v) => { time = v; })),
      beginner ? null : h('section', { class: 'card' }, h('h3', {}, icon('book', 18), 'Eröffnung üben (optional)'), openingSel, openingInfo),
      h('section', { class: 'card' },
        coachRow = h('label', { class: 'switch-row' + (rated ? ' disabled' : '') },
          h('div', {}, h('b', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, icon('cap', 18), 'Mit Coach spielen'), h('div', { class: 'muted small' }, 'Zeigt dir den besten Zug mit Erklärung, bewertet jeden deiner Züge sofort und erlaubt Zurücknehmen.')),
          coachBox = h('input', { type: 'checkbox', checked: help && !rated, disabled: rated, onchange: (e) => { help = e.target.checked; } })),
        beginner ? null : h('label', { class: 'switch-row' },
          h('div', {}, h('b', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, icon('eye', 18), 'Blindschach'),
            h('div', { class: 'muted small' }, `Die Figuren sind unsichtbar – nur die Zugliste${canSpeak() ? ' und die Ansage der Züge' : ''} hilft. Mit „Zeigen“ kurz spicken. Bestes Training fürs Visualisieren.`)),
          h('input', { type: 'checkbox', checked: blind, onchange: (e) => { blind = e.target.checked; } })),
        beginner ? null : h('label', { class: 'switch-row' },
          h('div', {}, h('b', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, icon('trophy', 18), 'Gewertete Partie'),
            h('div', { class: 'muted small' }, `Ohne Tipps und Zurücknehmen – zählt für deine Elo (aktuell ${myRating.r}${myRating.games < 10 ? ', vorläufig' : ''}).`)),
          h('input', { type: 'checkbox', checked: rated, onchange: (e) => { rated = e.target.checked; coachBox.disabled = rated; coachBox.checked = help && !rated; coachRow.classList.toggle('disabled', rated); } }))),
      h('button', {
        class: 'btn primary big',
        onclick: () => {
          store.saveSettings({ ...store.settings(), lastBlind: blind, lastVariant: variant, lastBot: bot === 'adaptive' || String(bot).startsWith('adaptive') ? 'adaptive' : bot, lastColor: color, lastTime: time, lastHelp: help, lastOpening: opening, lastRated: rated, lastStyle: style });
          const userColor = color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
          const t = TIMES[time];
          const self = bot === 'self'; // gegen dich selbst: ungewertet, zählt nicht in Statistik und Leitplan (wie Zu-zweit-Partien)
          const game = {
            ...(() => { const n = variant === '960' ? random960() : null; return n === null ? { startFen: START_FEN } : { startFen: fen960(n), variant: '960', variantNo: n }; })(),
            id: uid(), moves: [], sans: [], userColor, botId: bot === 'adaptive' || String(bot).startsWith('adaptive') ? adaptive.id : bot, rated, style,
            time: t.base ? { base: t.base * 1000, inc: t.inc * 1000 } : null,
            clocks: t.base ? { w: t.base * 1000, b: t.base * 1000 } : null,
            help: help && !(rated && !self), openingId: self || variant === '960' ? null : opening || null, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null,
            ...(blind ? { blind: true, peeks: 0 } : {}),
            ...(self ? { self: true, local: true, rated: false, players: { w: 'Du (Weiß)', b: 'Du (Schwarz)' } } : {}),
            // Lernpartie: Coach leitet die Eröffnung aktiv an (Regelkurs, Anfänger-Modus, erste Partien)
            guided: help && !rated && (!!preset || (beginner && store.games().filter((g) => !g.imported).length < 3)),
          };
          store.saveCurrentGame(game);
          location.hash = '#/game';
        },
      }, icon('play', 18), 'Partie starten')),
    ));
  drawBots();
  drawOpeningInfo();
}

// ---------------- Laufende Partie ----------------
/** Gerade angezeigte Partie (damit eine auf einem anderen Gerät weitergespielte Partie neu geladen wird) */
export function renderGame(root) {
  const game = store.currentGame();
  if (!game) { location.hash = '#/play'; return () => {}; }
  const bot = getBot(game.botId);
  const line = game.openingId && game.openingId !== 'rep' ? getLine(game.openingId) : null;
  const useRep = game.openingId === 'rep';
  const rep = useRep ? loadRep() : null;
  let repDevs = {};
  if (useRep) loadDeviations().then((d) => { repDevs = d; });
  // Gegen dich selbst: „du“ bist immer die Seite am Zug – Coach, Tipps, Drohungen gelten für sie
  /** @type {'w'|'b'} */
  let userColor = game.userColor;
  /** @type {'w'|'b'} */
  let botColor = userColor === 'w' ? 'b' : 'w';
  const bottomColor = game.userColor; const topColor = bottomColor === 'w' ? 'b' : 'w';
  const sideSync = () => { if (game.self) { userColor = /** @type {'w'|'b'} */ (model.turn()); botColor = userColor === 'w' ? 'b' : 'w'; } };
  const engine = getEngine();
  const coachEngine = game.help ? getEngine('coach') : engine;
  const stopEngines = () => { engine.cancelAll(); if (coachEngine !== engine) coachEngine.cancelAll(); };
  const evalCache = new Map();
  let destroyed = false;
  let thinking = false;
  let clockTimer = null;
  let autoHint = !game.blind; // Blindschach: keine Tipp-Pfeile von selbst (sie würden die Figuren verraten)
  let showThreat = store.settings().coachThreats !== false;
  let threatInfo = null; // { fen, uci, html }
  // Kandidatenzüge: erst 1–3 Kandidaten nennen, dann mit der Engine vergleichen
  let candMode = store.settings().coachCandidates === true;
  let cand = { fen: null, list: [], done: false, html: '' };
  let lastFeedback = null; // { html, cls, canUndo }
  let botNote = null;
  let hintState = null; // { fen, ucis, html, shapes }
  let hintLevel = 0;
  let viewPly = null; // Zurückblättern: gezeigter Halbzug (null = aktuelle Stellung)
  let showHanging = store.settings().coachHanging !== false;

  // Regeln, Uhr, Ende und Zurücknehmen stecken im Spielmodell; hier nur Darstellung, Coach und Computerzüge
  const model = new BotGame(game);
  const chess = () => model.chess();
  sideSync();
  /** Stellung nach Halbzug n (−1 = Startstellung). */
  const chessAt = (n) => model.chessAt(n);

  // ---- Layout ----
  const evalBar = new EvalBar();
  evalBar.setOrientation(userColor);
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: userColor, onMove: onUserMove, premove: true });
  const clockTop = h('div', { class: 'clock' }); const clockBottom = h('div', { class: 'clock' });
  const moveList = new MoveList({ horizontal: true, onSelect: (i) => browse(i) });
  const coachEl = h('div', { class: 'coach' });
  const statusEl = h('div', { class: 'status' });
  const openingEl = h('div', { class: 'opening-name' });

  const btn = (ic, label, fn, cls = '', key = null, tip = null) => h('button', { class: 'btn ' + cls, onclick: fn, 'data-key': key, 'data-tip': tip }, icon(ic, 20), h('span', {}, label));
  const controls = h('div', { class: 'controls' },
    game.rated ? null : btn('bulb', 'Tipp', () => showHint(true), '', 'h', 'Tipp vom Coach'),
    game.rated ? null : btn('undo', 'Zurück', takeback, '', 'u', 'Zug zurücknehmen'),
    btn('flip', 'Drehen', () => { board.flip(); evalBar.setOrientation(board.orientation); }, '', 'f', 'Brett drehen'),
    game.blind ? btn('eye', 'Zeigen', peek, '', 'z', 'Figuren kurz zeigen (3 Sekunden)') : null,
    btn('handshake', 'Remis', offerDraw, '', null, 'Remis anbieten'),
    btn('flag', 'Aufgeben', resign, 'danger', null, 'Partie aufgeben'));
  const topBar = game.self ? playerBar(userAvatar(true), 'Du', COLOR_NAME[topColor], game.time ? clockTop : null) : playerBar(avatar(bot, true), bot.name, `(${bot.elo})`, game.time ? clockTop : null);
  const bottomBar = playerBar(userAvatar(true), 'Du', COLOR_NAME[bottomColor], game.time ? clockBottom : null);

  const moveStrip = h('div', { class: 'move-strip' }, moveList.el);
  const browseEl = h('div', { class: 'browse-bar', hidden: true });
  const movesCard = h('div', { class: 'card moves-card' });
  const boardCol = h('div', { class: 'board-col' },
    moveStrip,
    topBar,
    h('div', { class: 'board-row' }, game.help ? evalBar.el : null, boardHost),
    browseEl,
    bottomBar,
    controls);
  const sideCol = h('div', { class: 'side-col' }, game.help ? coachEl : h('div', { class: 'card' }, openingEl, statusEl), game.self ? selfAskCard() : null, movesCard);
  root.append(
    header(`${game.self ? 'Gegen dich selbst' : `${game.rated ? 'Gewertet · ' : ''}Partie gegen ${bot.name}`}${game.variant === '960' ? ' · Chess960' : ''}`, { back: '#/' }),
    h('main', { class: 'game-layout fit fit-game' }, boardCol, sideCol));
  // Großer Bildschirm: Zugliste (als Tabelle) und Steuerung im rechten Panel wie bei chess.com;
  // Handy: Zugliste als Leiste über dem Brett, Steuerung darunter.
  const wide = matchMedia('(min-width: 1024px)');
  const arrange = () => {
    const w = wide.matches;
    moveList.horizontal = !w;
    moveList.el.classList.toggle('strip', !w);
    if (w) { movesCard.append(moveList.el); sideCol.append(movesCard, controls); } else { moveStrip.append(moveList.el); boardCol.append(controls); }
    movesCard.hidden = !w; moveStrip.hidden = w;
  };
  arrange();
  wide.onchange = () => { arrange(); if (!destroyed) redraw(); };

  // ← → blättern durch die Partie (Ende = aktuelle Stellung)
  document.onkeydown = (e) => {
    if (/** @type {Element} */ (e.target).closest?.('input, textarea, select') || document.querySelector('.modal-wrap')) return;
    const cur = viewPly ?? game.moves.length - 1;
    if (e.key === 'ArrowLeft') { e.preventDefault(); browse(cur - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); browse(cur + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); browse(-1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); browse(Infinity); }
  };
  // Züge im Coach-Text: Darüberfahren (oder Antippen) zeigt den Zug als Pfeil
  let refBase = null;
  const showRef = (el) => { if (refBase === null) refBase = (board._shapes || []).slice(); board.setShapes([...refBase.filter((x) => x.brush !== 'blue' || !x.ref), { ...arrow(el.dataset.uci, 'blue'), ref: true }]); el.classList.add('on'); };
  const hideRef = () => { if (refBase !== null) { board.setShapes(refBase); refBase = null; } coachEl.querySelectorAll('.mv-ref.on').forEach((x) => x.classList.remove('on')); };
  coachEl.addEventListener('pointerover', (e) => { const el = e.target.closest('.mv-ref'); if (el && e.pointerType === 'mouse') showRef(el); });
  coachEl.addEventListener('pointerout', (e) => { if (e.target.closest('.mv-ref') && !e.relatedTarget?.closest?.('.mv-ref')) hideRef(); });
  coachEl.addEventListener('click', (e) => { const el = e.target.closest('.mv-ref'); if (!el) return; if (el.classList.contains('on')) hideRef(); else { hideRef(); showRef(el); } });

  function updateClocks() {
    if (!game.time) return;
    const top = botColor; const bottom = userColor;
    clockTop.textContent = fmtTime(game.clocks[top]);
    clockBottom.textContent = fmtTime(game.clocks[bottom]);
    const turn = chess().turn();
    clockTop.classList.toggle('running', turn === top && !game.result);
    clockBottom.classList.toggle('running', turn === bottom && !game.result);
    clockTop.classList.toggle('low', game.clocks[top] < 20000);
    clockBottom.classList.toggle('low', game.clocks[bottom] < 20000);
  }

  function startClock() {
    if (!game.time || clockTimer) return;
    model.lastTick = Date.now();
    clockTimer = setInterval(() => {
      if (game.result || destroyed) return;
      const timeout = model.tick();
      if (timeout) finish(timeout.result, timeout.reason);
      updateClocks();
    }, 200);
  }

  const inBook = () => inLine(line, game.sans);
  function bookMove() {
    if (useRep) {
      if (game.startFen !== START_FEN) return null;
      const rm = repertoireMove(rep, repDevs, game.sans, userColor);
      if (!rm) return null;
      return { uci: rm.uci, san: rm.san, expl: rm.expl || (rm.dev ? (chess().turn() === userColor ? 'Antwort aus deinem Repertoire auf die Abweichung des Gegners.' : 'Eine Abweichung, die dein Repertoire abdeckt.') : 'Zug aus deinem Repertoire.') };
    }
    return lineMove(line, game.startFen, game.sans);
  }

  function browse(n) {
    const last = game.moves.length - 1;
    viewPly = n >= last ? null : Math.max(-1, n);
    redraw();
  }

  function redraw(shapes) {
    shownGame.id = game.id; shownGame.n = game.moves.length;
    if (viewPly !== null && viewPly >= game.moves.length - 1) viewPly = null;
    if (viewPly !== null) {
      // Zurückgeblättert: nur ansehen, nicht ziehen
      const vc = chessAt(viewPly);
      const mv = viewPly >= 0 ? game.moves[viewPly] : null;
      board.set(vc, { lastMove: mv ? [mv.slice(0, 2), mv.slice(2, 4)] : null, interactive: null });
      board.setMarks();
      moveList.render(game.sans.map((s, i) => ({ san: s, cls: game.cls?.[i] })), viewPly);
      browseEl.hidden = false;
      browseEl.replaceChildren(h('span', {}, viewPly < 0 ? 'Startstellung' : `Du siehst Zug ${Math.floor(viewPly / 2) + 1}${viewPly % 2 ? '…' : '.'} ${sanDe(game.sans[viewPly])}`),
        h('button', { class: 'btn small', 'aria-label': 'Zug zurück', onclick: () => browse(viewPly - 1) }, icon('back', 16)),
        h('button', { class: 'btn small', 'aria-label': 'Zug vor', onclick: () => browse(viewPly + 1) }, icon('next', 16)),
        h('button', { class: 'btn small primary', onclick: () => browse(Infinity) }, 'Zur aktuellen Stellung'));
      return;
    }
    browseEl.hidden = true;
    const c = chess();
    const last = game.moves.length ? [game.moves.at(-1).slice(0, 2), game.moves.at(-1).slice(2, 4)] : null;
    board.set(c, { lastMove: last, interactive: game.result ? null : userColor, shapes: shapes || [...(candCollecting(c) ? cand.list.map((u) => arrow(u, 'blue')) : []), ...(hintState && hintState.fen === c.fen() && hintLevel > 0 && !candCollecting(c) ? (hintState.arrows || []).map((a) => arrow(a.uci, a.brush)) : []), ...(showThreat && threatInfo?.uci && threatInfo.fen === c.fen() ? [arrow(threatInfo.uci, 'red')] : [])] });
    moveList.render(game.sans.map((s, i) => ({ san: s, cls: game.cls?.[i] })));
    // hängende eigene Figuren markieren (nur mit Coach)
    board.setMarks(new Map(game.help && showHanging && !game.result && !game.blind ? hangingSquares(c, userColor).map((sq) => [sq, 'hanging']) : []));
    if (game.blind && game.result) board.wrap.classList.remove('blind'); // nach der Partie: Stellung zeigen
    renderCaptured(topBar.captured, c, topColor);
    renderCaptured(bottomBar.captured, c, bottomColor);
    topBar.classList.toggle('thinking', thinking);
    const name = game.startFen === START_FEN ? detectOpening(game.sans) : null;
    openingEl.replaceChildren();
    if (name) openingEl.append(icon('book', 16), h('span', {}, name));
    if (line) openingEl.append(h('span', { class: 'muted small' }, inBook() ? ` · Linie „${line.name}“: Zug ${game.sans.length + 1}/${line.moves.length}` : game.sans.length >= line.moves.length ? ' · Eröffnungslinie abgeschlossen ✔' : ' · Linie verlassen'));
    statusEl.replaceChildren(...(game.result ? [resultText()] : thinking ? [h('span', { class: 'spinner' }), `${bot.name} denkt nach …`]
      : c.turn() === userColor ? [h('span', { class: 'turn-dot ' + userColor }), (game.self ? `${COLOR_NAME[userColor]} am Zug` : 'Du bist am Zug') + (c.inCheck() ? ' – Schach!' : '')] : []));
    updateClocks();
    renderCoach();
  }

  function resultText() {
    const r = game.result;
    if (game.self) return `${r === '1/2-1/2' ? 'Remis' : r === '1-0' ? 'Weiß gewinnt' : 'Schwarz gewinnt'} (${game.reason})`;
    const won = (r === '1-0' && userColor === 'w') || (r === '0-1' && userColor === 'b');
    return `${r === '1/2-1/2' ? 'Remis' : won ? 'Du hast gewonnen' : 'Du hast verloren'} (${game.reason})`;
  }

  // ---- Coach ----
  let prevMsgs = new Set();
  function renderCoach() {
    renderCoachInner();
    // Nur neue Nachrichten animieren – unveränderte bleiben ruhig stehen
    const now = new Set();
    coachEl.querySelectorAll('.coach-msg').forEach((el) => {
      const k = el.textContent;
      if (prevMsgs.has(k)) el.style.animation = 'none';
      now.add(k);
    });
    prevMsgs = now;
  }
  // Der Coach zeigt immer nur einen Hinweis (den wichtigsten); weitere per ‹ › blättern.
  let coachIdx = 0; let coachFen = null; let coachSettings = false;
  function renderCoachInner() {
    if (!game.help) return;
    coachEl.innerHTML = '';
    const c = chess();
    if (coachFen !== c.fen()) { coachFen = c.fen(); coachIdx = 0; }
    const toggles = h('div', { class: 'coach-toggles' + (coachSettings ? '' : ' hidden') },
      h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: autoHint, onchange: (e) => { autoHint = e.target.checked; hintLevel = autoHint ? 2 : 0; redraw(); if (autoHint) showHint(false); } }), ' Tipps'),
      h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: showThreat, onchange: (e) => { showThreat = e.target.checked; store.saveSettings({ ...store.settings(), coachThreats: showThreat }); if (showThreat) detectThreat(); else redraw(); } }), ' Drohungen'),
      h('label', { class: 'small', title: 'Eigene Figuren markieren, die angegriffen und nicht gedeckt sind' }, h('input', { type: 'checkbox', checked: showHanging, onchange: (e) => { showHanging = e.target.checked; store.saveSettings({ ...store.settings(), coachHanging: showHanging }); redraw(); } }), ' Hängende Figuren'),
      h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: candMode, onchange: (e) => { candMode = e.target.checked; store.saveSettings({ ...store.settings(), coachCandidates: candMode }); cand = { fen: null, list: [], done: false, html: '' }; redraw(); } }), ' Kandidaten'));
    const head = h('div', { class: 'coach-head' }, h('div', { class: 'title' }, icon('cap', 18), openingEl.childNodes.length ? openingEl : 'Coach'), statusEl,
      h('button', { class: 'icon-btn coach-gear' + (coachSettings ? ' on' : ''), title: 'Coach-Einstellungen', onclick: () => { coachSettings = !coachSettings; redraw(); } }, icon('settings', 18)));
    coachEl.append(head, toggles);

    // Kandidaten-Modus ist interaktiv und hat Vorrang
    if (candMode && !game.result && c.turn() === userColor && !thinking) {
      if (cand.fen !== c.fen()) cand = { fen: c.fen(), list: [], done: false, html: '' };
      if (!cand.done) {
        coachEl.append(h('div', { class: 'coach-msg cand' },
          h('div', { class: 'msg-head' }, icon('target', 16), 'Kandidatenzüge'),
          h('div', {}, cand.list.length ? `Deine Kandidaten: ${cand.list.map((u) => sanDe(uciToSan(c.fen(), u))).join(', ')}` : 'Bevor du ziehst: Spiele 2–3 Züge, die du ernsthaft in Betracht ziehst. Sie werden nur notiert – das Brett bleibt stehen.'),
          h('div', { class: 'row-btns' },
            h('button', { class: 'btn small primary', disabled: !cand.list.length, onclick: evaluateCandidates }, 'Auswerten'),
            cand.list.length ? h('button', { class: 'btn small', onclick: () => { cand.list = []; redraw(); } }, 'Neu wählen') : null,
            h('button', { class: 'btn small ghost', onclick: () => { cand.done = true; cand.html = ''; redraw(); } }, 'Überspringen'))));
        return; // Tipps erst nach der Auswertung
      }
    }

    // Hinweise sammeln: [Priorität, Element] – kleinere Zahl = wichtiger
    const msgs = [];
    if (game.guided && !game.result && c.turn() === userColor && !thinking) {
      const tip = guideTip(c, userColor, game.sans.length);
      if (tip) msgs.push([1.5, h('div', { class: 'coach-msg guide', html: `<div class="msg-head">🧭 Lernpartie</div>${tip}` })]);
    }
    if (game.guided && game.result) msgs.push([0.5, h('div', { class: 'coach-msg guide', html: guideSummary(game, userColor) })]);
    if (lastFeedback) {
      const fb = h('div', { class: 'coach-msg fb' }, lastFeedback.cls ? clsBadge(lastFeedback.cls) : null, ' ', h('span', { html: lastFeedback.html }));
      if (lastFeedback.canUndo && !game.result) fb.append(h('div', {}, h('button', { class: 'btn small', onclick: takeback }, icon('undo', 16), 'Zurücknehmen und besser spielen')));
      const bad = BAD.includes(lastFeedback.cls);
      msgs.push([bad ? 0 : 2, fb]); // dein letzter Zug zuerst, dann Tipps
    }
    if (botNote) msgs.push([5, h('div', { class: 'coach-msg opp', html: botNote })]);
    if (game.result) msgs.push([1, h('div', { class: 'coach-msg' }, 'Die Partie ist beendet. Lass sie analysieren, um alle Fehler und bessere Züge zu sehen.')]);
    const myTurn = !game.result && c.turn() === userColor && !thinking;
    if (myTurn) {
      if (candMode && cand.html) msgs.push([-1, h('div', { class: 'coach-msg cand', html: cand.html })]); // gerade angefordert: zuerst zeigen
      if (showThreat && threatInfo && threatInfo.fen === c.fen()) msgs.push([threatInfo.uci ? 1 : 6, h('div', { class: 'coach-msg threat' + (threatInfo.uci ? ' danger' : ''), html: threatInfo.html })]);
      if (hintState && !hintState.loading && hintState.fen === c.fen() && hintLevel > 0) {
        const defends = hintLevel === 2 && showThreat && threatInfo?.uci && threatInfo.fen === c.fen() ? '<br><span class="muted">Dieser Zug wehrt auch die Drohung ab.</span>' : '';
        const el = h('div', { class: 'coach-msg hint', html: (hintLevel === 1 ? hintState.html1 : hintState.html) + defends });
        if (hintLevel === 1) el.append(h('div', {}, h('button', { class: 'btn small', onclick: () => { hintLevel = 2; redraw(); } }, 'Ganzen Zug zeigen')));
        msgs.push([3, el]);
      } else if (hintState?.loading && hintState.fen === c.fen()) {
        msgs.push([3, h('div', { class: 'coach-msg hint muted' }, 'Coach analysiert die Stellung …')]);
      } else if (!autoHint) {
        msgs.push([7, h('div', { class: 'coach-msg hint' }, h('button', { class: 'btn small', onclick: () => showHint(true) }, icon('bulb', 16), 'Tipp anzeigen'))]);
      }
    }
    if (!msgs.length) return;
    msgs.sort((x, y) => x[0] - y[0]);
    coachIdx = Math.min(coachIdx, msgs.length - 1);
    coachEl.append(msgs[coachIdx][1]);
    if (msgs.length > 1) {
      const go = (d) => { coachIdx = (coachIdx + d + msgs.length) % msgs.length; renderCoach(); };
      coachEl.append(h('div', { class: 'coach-pager' },
        h('button', { class: 'icon-btn', 'aria-label': 'Vorheriger Hinweis', onclick: () => go(-1) }, icon('back', 16)),
        h('span', {}, msgs.map((_, i) => h('span', { class: 'dot' + (i === coachIdx ? ' on' : ''), onclick: () => { coachIdx = i; renderCoach(); } }))),
        h('span', { class: 'muted small' }, `${coachIdx + 1}/${msgs.length}`),
        h('button', { class: 'icon-btn', 'aria-label': 'Nächster Hinweis', onclick: () => go(1) }, icon('next', 16))));
    }
  }

  // Ergebnis als Promise merken: Tipp, Drohung und Zugbewertung brauchen oft dieselbe Stellung –
  // so wird sie nur einmal gerechnet. movetime begrenzt die Rechenzeit auf langsamen Geräten.
  function cachedEval(fen, depth = coachDepth(), multipv = 3, movetime = 2500) {
    const k = fen + '|' + depth + '|' + multipv;
    if (evalCache.has(k)) return evalCache.get(k);
    const p = evalPosition(fen, { depth, multipv, movetime, engine: coachEngine }).then((e) => { if (!e) evalCache.delete(k); return e; });
    evalCache.set(k, p);
    return p;
  }
  /** Während du nachdenkst: die Stellung schon bewerten, damit die Zugbewertung danach sofort da ist. */
  function prefetch() {
    const c = chess();
    if (game.help && !game.result && c.turn() === userColor) cachedEval(c.fen());
  }

  function candCollecting(c) {
    return candMode && game.help && !game.result && c.turn() === userColor && !thinking && !(cand.fen === c.fen() && cand.done);
  }

  /** Kandidaten mit den besten Engine-Zügen vergleichen. */
  async function evaluateCandidates() {
    const fen = chess().fen();
    if (!cand.list.length || cand.fen !== fen) return;
    cand.done = true;
    cand.html = '<span class="muted">Vergleiche mit der Engine …</span>';
    redraw();
    const r = await gradeCandidates(fen, cand.list, cachedEval);
    if (destroyed || chess().fen() !== fen || !r) return;
    cand.html = r.html;
    store.logActivity('candidates');
    redraw();
  }

  /** Was droht der Gegner? (Nullzug: Gegner dürfte noch einmal ziehen) */
  async function detectThreat() {
    const fen = chess().fen();
    if (!game.help || !showThreat || game.result || chess().turn() !== userColor) return;
    const t = await findThreat(fen, game.self ? 'Die Gegenseite' : bot.name, cachedEval);
    if (destroyed || !t || chess().fen() !== fen) return;
    threatInfo = t;
    redraw();
  }

  async function showHint(manual) {
    const c = chess();
    if (game.result || c.turn() !== userColor) return;
    if (manual) { game.hintsUsed++; hintLevel = game.help ? (hintLevel >= 1 ? 2 : 1) : 2; }
    const fen = c.fen();
    const bm = bookMove();
    if (bm) {
      hintState = bookHint(fen, bm);
      if (!game.help) toast(`Buchzug: ${hintState.san}`);
      redraw();
      return;
    }
    hintState = { fen, loading: true };
    renderCoach();
    const e = await cachedEval(fen);
    if (destroyed || !e || chess().fen() !== fen) return;
    if (game.help) evalBar.set(e.score);
    hintState = engineHint(fen, e);
    if (!hintState) return;
    if (!game.help) toast(`Tipp: ${hintState.san}`);
    redraw();
  }

  // ---- Züge ----
  function applyMove(uci) {
    const { c, m } = model.play(uci);
    playMoveSound(m);
    if (game.blind || store.settings().speakMoves) speak(sanToSpeech(m.san)); // Blindschach: jeden Zug ansagen
    store.saveCurrentGame(game);
    return { c, m };
  }

  async function onUserMove({ from, to, promotion }) {
    const c = chess();
    if (candCollecting(c)) {
      let cm;
      try { cm = new Chess(c.fen()).move({ from, to, promotion }); } catch { redraw(); return; }
      const u = cm.from + cm.to + (cm.promotion || '');
      if (!cand.list.includes(u)) cand.list.push(u);
      haptic(6);
      if (cand.list.length >= 3) evaluateCandidates(); else redraw();
      return;
    }
    let m;
    try { m = c.move({ from, to, promotion }); } catch { redraw(); return; }
    const uci = m.from + m.to + (m.promotion || '');
    const fenBefore = chess().fen();
    const wasBook = bookMove();
    applyMove(uci);
    sideSync(); // gegen dich selbst: jetzt bist du die andere Seite
    startClock();
    hintState = null;
    hintLevel = autoHint ? 2 : 0;
    botNote = null;
    lastFeedback = null;
    if (checkEnd()) return;
    if (game.help) {
      lastFeedback = bookFeedback(wasBook, uci, m.san);
      if (!lastFeedback) lastFeedback = { cls: null, pending: true, html: '<span class="muted">Coach bewertet deinen Zug …</span>' };
      redraw();
      evaluateUserMove(fenBefore, uci, wasBook, game.moves.length - 1);
    }
    if (game.self) { redraw(); prefetch(); detectThreat(); if (game.help && autoHint) showHint(false); return; }
    botTurn();
  }

  async function evaluateUserMove(fenBefore, uci, wasBook, idx) {
    const r = await rateMove({ fenBefore, uci, san: game.sans[idx], sans: game.sans, idx, wasBook }, cachedEval);
    if (destroyed || !r || game.moves[idx] !== uci) { // abgebrochen oder zurückgenommen
      if (lastFeedback?.pending && game.moves[idx] === uci) { lastFeedback = null; if (!destroyed) renderCoach(); }
      return;
    }
    game.cls = game.cls || [];
    game.cls[idx] = r.cls;
    evalBar.set(r.after.score);
    if (r.feedback) {
      lastFeedback = r.feedback;
      if (r.feedback.canUndo) sound.bad();
    }
    store.saveCurrentGame(game);
    renderCoach();
  }

  async function botTurn() {
    const c = chess();
    if (game.result || c.turn() !== botColor) return;
    thinking = true;
    redraw();
    const t0 = Date.now();
    const bm = bookMove();
    let uci;
    if (bm) {
      uci = bm.uci;
      await new Promise((r) => setTimeout(r, 500));
    } else {
      uci = await botMove(bot, game.startFen, game.moves, game.style);
      const minDelay = 350 + Math.random() * 400;
      if (Date.now() - t0 < minDelay) await new Promise((r) => setTimeout(r, minDelay - (Date.now() - t0)));
    }
    if (destroyed || !uci) { thinking = false; return; }
    if (chess().fen() !== c.fen()) { thinking = false; return; } // zwischenzeitlich zurückgenommen
    const fenBefore = c.fen();
    const { m } = applyMove(uci);
    thinking = false;
    if (game.help) botNote = botMoveNote(bot.name, fenBefore, uci, m.san, bm);
    if (checkEnd()) return;
    redraw();
    prefetch();
    detectThreat();
    if (game.help && autoHint) showHint(false);
  }

  function checkEnd() {
    const end = model.end();
    if (!end) return false;
    finish(end.result, end.reason);
    return true;
  }

  async function finish(result, reason) {
    if (!model.finish(result, reason)) return;
    thinking = false;
    clearInterval(clockTimer);
    stopEngines();
    const score = scoreFor(result, game.self ? 'w' : userColor);
    const won = score === 1; const draw = score === 0.5;
    // Gewertete Partie: eigene Elo anpassen (Partien mit weniger als 2 eigenen Zügen zählen nicht)
    let ratingHtml = '';
    if (game.rated && game.moves.length >= 3) {
      const rc = store.updatePlayerRating(bot.elo, score, game.id);
      game.ratingChange = rc.delta; game.ratingAfter = rc.rating;
      ratingHtml = `<p class="center rating-change ${rc.delta >= 0 ? 'up' : 'down'}"><b>${rc.delta >= 0 ? '+' : ''}${rc.delta}</b> Elo · jetzt <b>${rc.rating}</b></p>`;
    }
    store.saveGame({ ...game, opening: game.variant === '960' ? `Chess960 Nr. ${game.variantNo}` : game.startFen === START_FEN ? detectOpening(game.sans) : 'Eigene Stellung' });
    submitGame({ ...game, endedAt: Date.now() }).catch(() => {}); // Server analysiert im Hintergrund (falls verfügbar)
    store.clearCurrentGame();
    store.logActivity('game');
    sound.end(draw ? 'draw' : won ? 'win' : 'loss');
    redraw();
    const v = await modal(game.self ? (draw ? 'Remis' : result === '1-0' ? 'Weiß gewinnt' : 'Schwarz gewinnt') : draw ? 'Remis' : won ? 'Gewonnen!' : 'Verloren', `<p class="center muted">${reason}</p>${ratingHtml}<p class="center">Besprich die wichtigsten Momente – erst selbst den besseren Zug suchen, dann die Auflösung. Oder sieh dir die ganze Analyse an.</p>`,
      [{ label: 'Partie besprechen', value: 'guide', class: 'primary' }, { label: 'Analysieren', value: 'review' }, { label: 'Neue Partie', value: 'new' }, { label: 'Schließen', value: null }],
      { icon: draw ? 'handshake' : won ? 'trophy' : 'flag', iconClass: draw ? 'g-grey' : won ? 'g-gold' : 'g-red' });
    if (v === 'review') location.hash = `#/review/${game.id}`;
    else if (v === 'guide') location.hash = `#/review/${game.id}?besprechen`;
    else if (v === 'new') location.hash = '#/play';
  }

  function takeback() {
    if (game.result) return;
    board.cancelPremove();
    viewPly = null;
    stopEngines();
    thinking = false;
    if (!model.takeback()) return; // bis vor den letzten eigenen Zug (gegen dich selbst: ein Halbzug)
    sideSync();
    lastFeedback = null; botNote = null; hintState = null;
    store.saveCurrentGame(game);
    redraw();
    if (chess().turn() !== userColor) botTurn();
    else { prefetch(); detectThreat(); if (game.help && autoHint) showHint(false); }
  }

  async function offerDraw() {
    if (game.result) return;
    if (game.self) { if (await modal('Remis?', 'Die Partie als Remis beenden?', [{ label: 'Remis', value: true, class: 'primary' }, { label: 'Weiterspielen', value: false }])) finish('1/2-1/2', 'Remis vereinbart'); return; }
    if (botDrawAnswer({ cp: 0 }, botColor, game.moves.length) === 'early') { toast(`${bot.name} lehnt ab – die Partie hat gerade erst begonnen.`); return; }
    const e = await cachedEval(chess().fen(), 12, 1);
    if (!e) return;
    if (botDrawAnswer(e.score, botColor, game.moves.length) === 'yes') finish('1/2-1/2', 'Remis vereinbart');
    else toast(`${bot.name} lehnt das Remis ab.`);
  }

  async function resign() {
    if (game.result) return;
    const v = await modal('Aufgeben?', game.self ? `${COLOR_NAME[userColor]} gibt auf?` : 'Möchtest du die Partie wirklich aufgeben?', [{ label: 'Aufgeben', value: true, class: 'danger' }, { label: 'Weiterspielen', value: false }]);
    if (v) finish(userColor === 'w' ? '0-1' : '1-0', 'Aufgabe');
  }

  /** Gegen dich selbst: „Frag den Coach“ zur aktuellen Stellung (ohne KI aus der Engine, mit KI ausführlich) */
  function selfAskCard() {
    const out = h('div', { class: 'ask-out' });
    const input = h('input', { class: 'select ask-input', placeholder: 'Eigene Frage zur Stellung …', enterkeyhint: 'send', maxlength: 400 });
    const badge = h('span', { class: 'muted small' });
    let ai = false; aiCoachApi.status().then((s) => { ai = !!s?.available; badge.textContent = ai ? 'mit KI' : 'ohne KI – Antworten aus der Engine'; }).catch(() => { badge.textContent = 'ohne KI – Antworten aus der Engine'; });
    const history = [];
    async function ask(id, text) {
      const q = text || QUESTIONS.find(([k]) => k === id)?.[1] || '';
      if (!q.trim()) return;
      input.value = '';
      const ans = h('div', { class: 'ask-a' }, h('span', { class: 'spinner-inline' }), ' Einen Moment …');
      out.append(h('div', { class: 'ask-q' }, q), ans);
      ans.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      const fen = chess().fen();
      const e = await cachedEval(fen);
      if (destroyed) return;
      const tInfo = threatInfo?.fen === fen && threatInfo.uci ? { uci: threatInfo.uci, san: '', text: String(threatInfo.html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() } : null;
      const d = { fen, lines: e?.lines || [], threat: tInfo, played: game.sans };
      if (ai) {
        try {
          const r = await aiCoachApi.ask(q, positionContext(d), history.slice(-6));
          history.push({ role: 'user', content: q }, { role: 'assistant', content: r.answer });
          ans.replaceChildren(...String(r.answer || '').split(/\n{2,}/).filter(Boolean).map((t) => h('p', {}, t.replace(/\*\*/g, ''))));
          return;
        } catch { /* zurück zur Offline-Antwort */ }
      }
      const kind = id || (/droh|gefahr|angriff/i.test(q) ? 'threat' : /verteid|deck|schütz|retten/i.test(q) ? 'defend' : /besser|bewert|steh/i.test(q) ? 'eval' : 'plan');
      ans.replaceChildren(...offlineAnswer(kind, d).map((t) => h('p', {}, t)));
    }
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ask(null, input.value); });
    return h('details', { class: 'card ask-card', open: true },
      h('summary', {}, icon('sparkles', 18), h('b', {}, 'Frag den Coach'), badge),
      h('div', { class: 'ask-chips' }, QUESTIONS.map(([id, label]) => h('button', { class: 'chip ct-chip', type: 'button', onclick: () => ask(id) }, label))),
      h('div', { class: 'ask-row' }, input, h('button', { class: 'btn small primary', type: 'button', 'aria-label': 'Fragen', onclick: () => ask(null, input.value) }, icon('next', 16))),
      out);
  }

  // Blindschach: Figuren unsichtbar, keine Zielfelder; „Zeigen“ blendet sie kurz ein
  let peekTimer = null;
  function peek() {
    if (!game.blind) return;
    game.peeks = (game.peeks || 0) + 1; store.saveCurrentGame(game);
    board.wrap.classList.remove('blind'); clearTimeout(peekTimer);
    peekTimer = setTimeout(() => { if (!destroyed && !game.result) board.wrap.classList.add('blind'); }, 3000);
  }
  if (game.blind) {
    board.wrap.classList.add('blind');
    board.cg.set({ movable: { showDests: false } });
    if (game.sans.length) speak(`Letzter Zug: ${sanToSpeech(game.sans.at(-1))}`);
  }

  // Start
  hintLevel = autoHint ? 2 : 0;
  redraw();
  if (game.time && game.moves.length) startClock();
  if (chess().turn() === botColor) botTurn();
  else { prefetch(); detectThreat(); if (game.help && autoHint) showHint(false); }

  return () => { destroyed = true; wide.onchange = null; clearInterval(clockTimer); stopEngines(); board.destroy(); };
}
