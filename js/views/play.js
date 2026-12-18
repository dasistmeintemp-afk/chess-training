// Spiel gegen den Computer – mit optionalem Coach (Eröffnungswahl, Tipps, Erklärungen).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { hangingSquares } from '../boardhelp.js';
import { h, modal, toast, sanDe, playMoveSound, sound, fmtTime, CLS, clsBadge, PIECE_ACC, COLOR_NAME, icon, avatar, userAvatar, haptic } from '../ui.js';
import { header, MoveList, playerBar, EvalBar, renderCaptured } from '../components.js';
import { BOTS, getBot, botMove, adaptiveBot, STYLES } from '../bots.js';
import { LINES, getLine, detectOpening, strip } from '../openings.js';
import { onlinePending } from '../online.js';
import { loadRep, loadDeviations, repertoireMove, repertoireReady } from '../repertoire.js';
import { store, uid } from '../storage.js';
import { getEngine, formatScore, winPctFor, coachDepth } from '../engine.js';
import { submitGame } from '../serveranalysis.js';
import { evalPosition, classifyMove, explainMove, rememberEval } from '../analysis.js';
import { describeMove, sentence, pvToSan, uciToSan, isHanging } from '../explain.js';

const TIMES = {
  none: { label: 'Ohne Uhr', base: 0, inc: 0 },
  '3+2': { label: '3 + 2', base: 180, inc: 2 },
  '5+0': { label: '5 Min', base: 300, inc: 0 },
  '10+0': { label: '10 Min', base: 600, inc: 0 },
  '15+10': { label: '15 + 10', base: 900, inc: 10 },
  '30+0': { label: '30 Min', base: 1800, inc: 0 },
};

/** Hat `color` noch genug Material, um theoretisch mattzusetzen? */
function canMate(chess, color) {
  let minors = 0;
  for (const row of chess.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === 'k') continue;
    if (p.type === 'p' || p.type === 'r' || p.type === 'q') return true;
    minors++;
  }
  return minors >= 2;
}

const START_FEN = new Chess().fen();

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

// ---------------- Lernpartie ----------------
/** Ein konkreter Tipp für die Eröffnung nach den Grundprinzipien (Zentrum, Figuren raus, Rochade). */
export function guideTip(c, me, plies) {
  if (plies > 24) return null;
  const r1 = me === 'w' ? '1' : '8'; const r2 = me === 'w' ? '2' : '7';
  const legal = c.moves({ verbose: true });
  const can = (from, tos) => legal.find((m) => m.from === from && tos.includes(m.to) && !m.captured);
  const name = (m) => m.san.replace(/^N/, 'S').replace(/^B/, 'L').replace(/^Q/, 'D').replace(/^R/, 'T').replace(/^K/, 'K');
  const at = (sq, t) => { const p = c.get(sq); return p && p.color === me && p.type === t; };
  // 1. Zentrum
  if (at(`e${r2}`, 'p') && at(`d${r2}`, 'p')) {
    const m = can(`e${r2}`, [me === 'w' ? 'e4' : 'e5']) || can(`d${r2}`, [me === 'w' ? 'd4' : 'd5']);
    if (m) return `Ziehe einen <b>Mittelbauern</b> zwei Felder vor, z. B. <b>${name(m)}</b>. Er besetzt das Zentrum und macht Platz für Dame und Läufer.`;
  }
  // 2. Springer
  for (const [from, tos] of [[`g${r1}`, [me === 'w' ? 'f3' : 'f6']], [`b${r1}`, [me === 'w' ? 'c3' : 'c6']]]) {
    const m = at(from, 'n') && can(from, tos);
    if (m) return `Bring einen <b>Springer</b> heraus: <b>${name(m)}</b>. Springer gehören Richtung Mitte – „Springer am Rand bringt Kummer und Schand“.`;
  }
  // 3. Läufer
  for (const from of [`f${r1}`, `c${r1}`]) {
    if (!at(from, 'b')) continue;
    const m = legal.filter((x) => x.from === from && !x.captured).sort((a, b) => Math.abs(3.5 - (a.to.charCodeAt(0) - 97)) - Math.abs(3.5 - (b.to.charCodeAt(0) - 97)))[0];
    if (m) return `Entwickle einen <b>Läufer</b>, z. B. <b>${name(m)}</b>. Prüfe vorher: Kann er dort geschlagen werden?`;
  }
  // 4. Rochade
  const castle = legal.find((m) => m.san === 'O-O') || legal.find((m) => m.san === 'O-O-O');
  if (castle) return `Jetzt <b>rochieren</b> (${castle.san === 'O-O' ? 'kurz' : 'lang'}): Ziehe den König zwei Felder zur Seite – dann steht er sicher und dein Turm kommt ins Spiel.`;
  if (plies < 20) return 'Deine Figuren sind draußen. Jetzt: <b>Was greift der Gegner an?</b> Und: Gibt es eine gegnerische Figur, die <b>ungedeckt</b> ist?';
  return null;
}

/** Kurze Rückmeldung nach der Lernpartie */
function guideSummary(game, me) {
  const first = (game.startFen || '').split(' ')[1] === 'b' ? 'b' : 'w';
  const isMine = (_, i) => ((i % 2 === 0) ? first : first === 'w' ? 'b' : 'w') === me;
  const castled = (game.sans || []).filter(isMine).some((x) => x.startsWith('O-O'));
  const cls = (game.cls || []).filter(isMine);
  const bad = cls.filter((x) => x === 'blunder' || x === 'mistake').length;
  const good = cls.filter((x) => ['best', 'excellent', 'great', 'brilliant', 'book'].includes(x)).length;
  const won = game.result !== '1/2-1/2' && (game.result === '1-0') === (me === 'w');
  const points = [
    won ? '🎉 <b>Gewonnen!</b>' : game.result === '1/2-1/2' ? 'Remis – gar nicht schlecht!' : 'Diesmal verloren – das gehört dazu, jede Partie macht dich besser.',
    good ? `${good} richtig starke Züge.` : null,
    castled ? '✓ Du hast rochiert – dein König stand sicher.' : 'Tipp fürs nächste Mal: früh rochieren.',
    bad ? `${bad} Fehler – schau sie dir mit „Partie besprechen“ an.` : '✓ Keine groben Fehler!',
  ].filter(Boolean);
  return `<div class="msg-head">🧭 Deine Lernpartie</div>${points.join('<br>')}`;
}

// ---------------- Spiel-Einstellungen ----------------
export function renderSetup(root) {
  const s = store.settings();
  let bot = s.lastBot; let color = s.lastColor; let time = s.lastTime; let help = s.lastHelp; let opening = s.lastOpening; let rated = s.lastRated; let style = s.lastStyle || 'balanced';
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
    botGrid.replaceChildren(...[adaptive, ...BOTS].map((b) => h('button', { class: 'bot-card' + (isSel(b) ? ' active' : '') + (b.adaptive ? ' adaptive' : ''), onclick: () => { bot = b.adaptive ? 'adaptive' : b.id; haptic(6); drawBots(); } },
      avatar(b, true), h('div', { class: 'bot-name' }, b.name), h('div', { class: 'bot-elo' }, b.elo))));
    const b = bot === 'adaptive' || String(bot).startsWith('adaptive') ? adaptive : getBot(bot);
    botDesc.replaceChildren(h('div', { class: 'bot-detail' }, avatar(b), h('div', {}, h('b', {}, `${b.name} · ${b.elo} Elo`), h('div', { class: 'muted small' }, b.desc))));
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
  const styleDesc = h('p', { class: 'muted small' }, STYLES[style]?.desc || '');
  root.append(
    header('Neue Partie', { back: null }),
    h('main', { class: 'page setup-page' },
      cur && !cur.result ? h('a', { class: 'list-item', href: '#/game', style: { marginBottom: '12px' } }, avatar(getBot(cur.botId), true),
        h('div', { class: 'grow' }, h('b', {}, 'Laufende Partie fortsetzen'), h('div', { class: 'muted small' }, `gegen ${getBot(cur.botId).name} · ${Math.ceil(cur.moves.length / 2)} Züge`)), icon('next', 20, 'chev')) : null,
      (() => {
        const n = onlinePending();
        return h('a', { class: 'list-item online-cta' + (n ? ' attention' : ''), href: '#/online', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-blue' }, icon('globe', 20)),
          h('div', { class: 'grow' }, h('b', {}, 'Online gegen Familie & Freunde'), h('div', { class: 'muted small' }, n ? `${n} ${n === 1 ? 'Partie wartet' : 'Partien warten'} auf dich` : 'Mit Uhr (Bullet bis Klassisch) oder Fernschach – danach lokal analysieren')),
          n ? h('span', { class: 'chip g-red' }, n) : null, icon('next', 20, 'chev'));
      })(),
      h('a', { class: 'list-item', href: '#/zuzweit', style: { marginBottom: '12px' } }, h('div', { class: 'lead g-gold' }, icon('users', 20)),
        h('div', { class: 'grow' }, h('b', {}, 'Zu zweit an einem Gerät'), h('div', { class: 'muted small' }, 'Gegeneinander am selben Handy oder Tablet – mit oder ohne Uhr')), icon('next', 20, 'chev')),
      h('div', { class: 'setup-left' },
      h('section', { class: 'card' }, h('h3', {}, icon('user', 18), 'Gegner'), botGrid, botDesc),
      beginner ? null : h('section', { class: 'card' }, h('h3', {}, icon('zap', 18), 'Spielstil des Gegners'),
        seg(Object.entries(STYLES).map(([k, v]) => [k, v.label]), () => style, (v) => { style = v; styleDesc.textContent = STYLES[v].desc; }), styleDesc)),
      h('div', { class: 'setup-right' },
      h('section', { class: 'card' }, h('h3', {}, 'Deine Farbe'),
        seg([['w', 'Weiß', h('span', { class: 'turn-dot w' })], ['r', 'Zufall', icon('dice', 16)], ['b', 'Schwarz', h('span', { class: 'turn-dot b' })]], () => color, (v) => { color = v; })),
      h('section', { class: 'card' }, h('h3', {}, icon('clock', 18), 'Bedenkzeit'),
        seg(Object.entries(TIMES).map(([k, v]) => [k, v.label]), () => time, (v) => { time = v; })),
      beginner ? null : h('section', { class: 'card' }, h('h3', {}, icon('book', 18), 'Eröffnung üben (optional)'), openingSel, openingInfo),
      h('section', { class: 'card' },
        coachRow = h('label', { class: 'switch-row' + (rated ? ' disabled' : '') },
          h('div', {}, h('b', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, icon('cap', 18), 'Mit Coach spielen'), h('div', { class: 'muted small' }, 'Zeigt dir den besten Zug mit Erklärung, bewertet jeden deiner Züge sofort und erlaubt Zurücknehmen.')),
          coachBox = h('input', { type: 'checkbox', checked: help && !rated, disabled: rated, onchange: (e) => { help = e.target.checked; } })),
        beginner ? null : h('label', { class: 'switch-row' },
          h('div', {}, h('b', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, icon('trophy', 18), 'Gewertete Partie'),
            h('div', { class: 'muted small' }, `Ohne Tipps und Zurücknehmen – zählt für deine Elo (aktuell ${myRating.r}${myRating.games < 10 ? ', vorläufig' : ''}).`)),
          h('input', { type: 'checkbox', checked: rated, onchange: (e) => { rated = e.target.checked; coachBox.disabled = rated; coachBox.checked = help && !rated; coachRow.classList.toggle('disabled', rated); } }))),
      h('button', {
        class: 'btn primary big',
        onclick: () => {
          store.saveSettings({ ...store.settings(), lastBot: bot === 'adaptive' || String(bot).startsWith('adaptive') ? 'adaptive' : bot, lastColor: color, lastTime: time, lastHelp: help, lastOpening: opening, lastRated: rated, lastStyle: style });
          const userColor = color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : color;
          const t = TIMES[time];
          const game = {
            id: uid(), startFen: new Chess().fen(), moves: [], sans: [], userColor, botId: bot === 'adaptive' || String(bot).startsWith('adaptive') ? adaptive.id : bot, rated, style,
            time: t.base ? { base: t.base * 1000, inc: t.inc * 1000 } : null,
            clocks: t.base ? { w: t.base * 1000, b: t.base * 1000 } : null,
            help: help && !rated, openingId: opening || null, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null,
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
export const shownGame = { id: null, n: 0 };
export function renderGame(root) {
  const game = store.currentGame();
  if (!game) { location.hash = '#/play'; return () => {}; }
  const bot = getBot(game.botId);
  const line = game.openingId && game.openingId !== 'rep' ? getLine(game.openingId) : null;
  const useRep = game.openingId === 'rep';
  const rep = useRep ? loadRep() : null;
  let repDevs = {};
  if (useRep) loadDeviations().then((d) => { repDevs = d; });
  const userColor = game.userColor;
  const botColor = userColor === 'w' ? 'b' : 'w';
  const engine = getEngine();
  const coachEngine = game.help ? getEngine('coach') : engine;
  const stopEngines = () => { engine.cancelAll(); if (coachEngine !== engine) coachEngine.cancelAll(); };
  const evalCache = new Map();
  let destroyed = false;
  let thinking = false;
  let clockTimer = null;
  let lastTick = Date.now();
  let autoHint = true;
  let turnStart = Date.now(); // für die Bedenkzeit pro Zug (Einblicke)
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

  const chess = () => {
    const c = new Chess(game.startFen);
    for (const u of game.moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return c;
  };
  /** Stellung nach Halbzug n (−1 = Startstellung). */
  const chessAt = (n) => {
    const c = new Chess(game.startFen);
    for (const u of game.moves.slice(0, n + 1)) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return c;
  };
  /** Zug im Coach-Text, der beim Darüberfahren als Pfeil aufs Brett kommt. */
  const ref = (uci, label) => `<span class="mv-ref" data-uci="${uci}">${label}</span>`;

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
    btn('handshake', 'Remis', offerDraw, '', null, 'Remis anbieten'),
    btn('flag', 'Aufgeben', resign, 'danger', null, 'Partie aufgeben'));
  const topBar = playerBar(avatar(bot, true), bot.name, `(${bot.elo})`, game.time ? clockTop : null);
  const bottomBar = playerBar(userAvatar(true), 'Du', COLOR_NAME[userColor], game.time ? clockBottom : null);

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
  const sideCol = h('div', { class: 'side-col' }, game.help ? coachEl : h('div', { class: 'card' }, openingEl, statusEl), movesCard);
  root.append(
    header(`${game.rated ? 'Gewertet · ' : ''}Partie gegen ${bot.name}`, { back: '#/' }),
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
    lastTick = Date.now();
    clockTimer = setInterval(() => {
      if (game.result || destroyed) return;
      const now = Date.now();
      const turn = chess().turn();
      if (game.moves.length >= 1 || turn !== 'w') game.clocks[turn] -= now - lastTick;
      lastTick = now;
      if (game.clocks[turn] <= 0) {
        game.clocks[turn] = 0;
        // Zeitüberschreitung: Remis, wenn die andere Seite gar nicht mehr mattsetzen kann
        const other = turn === 'w' ? 'b' : 'w';
        if (!canMate(chess(), other)) finish('1/2-1/2', 'Zeit abgelaufen, aber kein Mattmaterial');
        else finish(other === 'w' ? '1-0' : '0-1', 'Zeit abgelaufen');
      }
      updateClocks();
    }, 200);
  }

  function inBook() {
    if (!line) return false;
    if (game.moves.length >= line.moves.length) return false;
    for (let i = 0; i < game.sans.length; i++) if (strip(game.sans[i]) !== strip(line.moves[i][0])) return false;
    return true;
  }
  function bookMove() {
    if (useRep) {
      if (game.startFen !== START_FEN) return null;
      const rm = repertoireMove(rep, repDevs, game.sans, userColor);
      if (!rm) return null;
      return { uci: rm.uci, san: rm.san, expl: rm.expl || (rm.dev ? (chess().turn() === userColor ? 'Antwort aus deinem Repertoire auf die Abweichung des Gegners.' : 'Eine Abweichung, die dein Repertoire abdeckt.') : 'Zug aus deinem Repertoire.') };
    }
    if (!inBook()) return null;
    const [san, expl] = line.moves[game.sans.length];
    const c = chess();
    let m;
    try { m = c.move(san); } catch { return null; }
    return { uci: m.from + m.to + (m.promotion || ''), san: m.san, expl };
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
    board.set(c, { lastMove: last, interactive: game.result ? null : userColor, shapes: shapes || [...(candCollecting(c) ? cand.list.map((u) => arrow(u, 'blue')) : []), ...(hintState && hintState.fen === c.fen() && hintLevel > 0 && !candCollecting(c) ? hintState.shapes || [] : []), ...(showThreat && threatInfo?.uci && threatInfo.fen === c.fen() ? [arrow(threatInfo.uci, 'red')] : [])] });
    moveList.render(game.sans.map((s, i) => ({ san: s, cls: game.cls?.[i] })));
    // hängende eigene Figuren markieren (nur mit Coach)
    board.setMarks(new Map(game.help && showHanging && !game.result ? hangingSquares(c, userColor).map((sq) => [sq, 'hanging']) : []));
    renderCaptured(topBar.captured, c, botColor);
    renderCaptured(bottomBar.captured, c, userColor);
    topBar.classList.toggle('thinking', thinking);
    const name = game.startFen === START_FEN ? detectOpening(game.sans) : null;
    openingEl.replaceChildren();
    if (name) openingEl.append(icon('book', 16), h('span', {}, name));
    if (line) openingEl.append(h('span', { class: 'muted small' }, inBook() ? ` · Linie „${line.name}“: Zug ${game.sans.length + 1}/${line.moves.length}` : game.sans.length >= line.moves.length ? ' · Eröffnungslinie abgeschlossen ✔' : ' · Linie verlassen'));
    statusEl.replaceChildren(...(game.result ? [resultText()] : thinking ? [h('span', { class: 'spinner' }), `${bot.name} denkt nach …`]
      : c.turn() === userColor ? [h('span', { class: 'turn-dot ' + userColor }), 'Du bist am Zug' + (c.inCheck() ? ' – Schach!' : '')] : []));
    updateClocks();
    renderCoach();
  }

  function resultText() {
    const r = game.result;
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
      const bad = ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(lastFeedback.cls);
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
    const c = chess();
    const fen = c.fen();
    if (!cand.list.length || cand.fen !== fen) return;
    cand.done = true;
    cand.html = '<span class="muted">Vergleiche mit der Engine …</span>';
    redraw();
    const e = await cachedEval(fen);
    if (destroyed || chess().fen() !== fen || !e?.lines?.length) return;
    const me = c.turn();
    const bestWin = winPctFor(e.lines[0].score, me);
    const grades = await Promise.all(cand.list.map(async (u) => {
      const t = new Chess(fen); t.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      const r = await cachedEval(t.fen(), 11, 1);
      const loss = r ? bestWin - winPctFor(r.score, me) : 99;
      return { u, loss };
    }));
    if (destroyed || chess().fen() !== fen) return;
    const best = e.lines[0].pv[0];
    const label = (l) => (l < 2 ? '<b style="color:var(--accent)">bester Zug</b>' : l < 6 ? '<b style="color:var(--accent)">gut</b>' : l < 15 ? '<b style="color:var(--gold)">ungenau</b>' : '<b style="color:var(--danger)">schlecht</b>');
    const found = grades.some((g) => g.u === best || g.loss < 2);
    const reasons = describeMove(fen, best);
    cand.html = `<div class="msg-head">Auswertung deiner Kandidaten</div><ul class="cand-list">${grades.map((g) => `<li>${sanDe(uciToSan(fen, g.u))}: ${label(g.loss)}</li>`).join('')}</ul>`
      + (found ? '<p>Du hattest den besten Zug unter deinen Kandidaten – genau so denken starke Spieler.</p>'
        : `<p>Der beste Zug <b>${sanDe(uciToSan(fen, best))}</b> war nicht dabei${reasons.length ? ': ' + sentence(reasons, 2).replace(/^./, (x) => x.toLowerCase()) : '.'} Frage dich beim nächsten Mal zuerst nach Schachs, Schlagzügen und Drohungen.</p>`)
      + '<p class="muted small">Jetzt spiele deinen Zug.</p>';
    store.logActivity('candidates');
    redraw();
  }

  /** Was droht der Gegner? (Nullzug: Gegner dürfte noch einmal ziehen) */
  async function detectThreat() {
    const c = chess();
    if (!game.help || !showThreat || game.result || c.turn() !== userColor) return;
    const fen = c.fen();
    if (c.inCheck()) { threatInfo = { fen, uci: null, html: '⚠️ <b>Du stehst im Schach!</b> Zuerst das Schach abwehren.' }; renderCoach(); return; }
    const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-';
    const nfen = p.join(' ');
    let nm;
    try { nm = new Chess(nfen); } catch { return; }
    if (nm.inCheck()) return;
    const [cur, nul] = await Promise.all([cachedEval(fen), cachedEval(nfen, 11, 1)]);
    if (destroyed || !cur || !nul || chess().fen() !== fen || !nul.best) return;
    const opp = userColor === 'w' ? 'b' : 'w';
    const gain = winPctFor(nul.score, opp) - winPctFor(cur.score, opp);
    if (gain >= 15) {
      const reasons = describeMove(nfen, nul.best);
      const mate = nul.score.mate !== undefined && ((opp === 'w' && nul.score.mate > 0) || (opp === 'b' && nul.score.mate < 0));
      threatInfo = { fen, uci: nul.best, html: `⚠️ <b>Drohung:</b> ${bot.name} will <b>${ref(nul.best, sanDe(uciToSan(nfen, nul.best)))}</b> spielen${mate ? ' – mit Matt!' : reasons.length ? ' – ' + sentence(reasons, 2).replace(/^./, (x) => x.toLowerCase()) : '.'}` };
    } else threatInfo = { fen, uci: null, html: '✓ Keine akute Drohung – du kannst deinen eigenen Plan verfolgen.' };
    redraw();
  }

  async function showHint(manual) {
    const c = chess();
    if (game.result || c.turn() !== userColor) return;
    if (manual) { game.hintsUsed++; hintLevel = game.help ? (hintLevel >= 1 ? 2 : 1) : 2; if (!game.help) hintLevel = 2; }
    const fen = c.fen();
    const bm = bookMove();
    if (bm) {
      hintState = {
        fen,
        html1: `Buchzug der Eröffnung: Ziehe mit ${PIECE_ACC[c.get(bm.uci.slice(0, 2)).type]} von ${bm.uci.slice(0, 2)}.`,
        html: `<div class="msg-head">📖 Buchzug: ${ref(bm.uci, sanDe(bm.san))}</div>${bm.expl}`,
        shapes: [arrow(bm.uci, 'blue')],
      };
      if (!game.help) toast(`Buchzug: ${sanDe(bm.san)}`);
      redraw();
      return;
    }
    hintState = { fen, loading: true };
    renderCoach();
    const e = await cachedEval(fen);
    if (destroyed || !e || chess().fen() !== fen) return;
    if (game.help) evalBar.set(e.score);
    const best = e.lines[0];
    if (!best) return;
    const san = sanDe(uciToSan(fen, best.pv[0]));
    const reasons = describeMove(fen, best.pv[0]);
    const alt = e.lines.slice(1).filter((l) => Math.abs(winDiff(l.score, best.score)) < 8).map((l) => ref(l.pv[0], sanDe(uciToSan(fen, l.pv[0]))));
    const piece = c.get(best.pv[0].slice(0, 2));
    hintState = {
      fen,
      html1: `Tipp: Schau dir ${PIECE_ACC[piece.type]} auf ${best.pv[0].slice(0, 2)} an.${threatText(c)}`,
      html: `<div class="msg-head">★ Bester Zug: ${ref(best.pv[0], san)} <span class="muted small">${formatScore(best.score)}</span></div>${reasons.length ? 'Warum? ' + sentence(reasons) : 'Verbessert die Stellung laut Engine am meisten.'}`
        + `<br><span class="muted">Plan: ${pvToSan(fen, best.pv, 6)}</span>`
        + (alt.length ? `<br><span class="muted">Ebenfalls gut: ${alt.join(', ')}</span>` : '')
        + threatText(c),
      shapes: [arrow(best.pv[0], 'green'), ...e.lines.slice(1, 2).map((l) => arrow(l.pv[0], 'paleGreen'))],
    };
    if (!game.help) toast(`Tipp: ${san}`);
    redraw();
  }

  function winDiff(a, b) {
    const f = (s) => (s.mate !== undefined ? (s.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * s.cp)) - 1));
    return f(a) - f(b);
  }

  function threatText(c) {
    const hang = [];
    for (const row of c.board()) for (const p of row) if (p && p.color === userColor && p.type !== 'p' && isHanging(c, p.square)) hang.push(p);
    if (!hang.length) return '';
    return `<br>⚠️ Achtung: ${hang.map((p) => `${PIECE_ACC[p.type]} auf ${p.square}`).join(', ')} ${hang.length > 1 ? 'sind' : 'ist'} bedroht!`;
  }

  // ---- Züge ----
  function applyMove(uci) {
    const c = chess();
    const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const mover = m.color;
    game.moves.push(uci);
    game.sans.push(m.san);
    game.times = game.times || [];
    game.times[game.moves.length - 1] = Math.min(600000, Date.now() - turnStart);
    turnStart = Date.now();
    if (game.time) game.clocks[mover] += game.time.inc;
    playMoveSound(m);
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
    startClock();
    hintState = null;
    hintLevel = autoHint ? 2 : 0;
    botNote = null;
    lastFeedback = null;
    if (checkEnd()) return;
    if (game.help) {
      if (wasBook) {
        if (wasBook.uci === uci) lastFeedback = { cls: 'book', html: `Richtig, <b>${sanDe(m.san)}</b> ist der Buchzug. ${wasBook.expl}` };
        else lastFeedback = { cls: null, html: `Du hast die Eröffnungslinie verlassen. Buchzug wäre <b>${sanDe(wasBook.san)}</b> gewesen: ${wasBook.expl}`, canUndo: true };
      }
      if (!lastFeedback) lastFeedback = { cls: null, pending: true, html: '<span class="muted">Coach bewertet deinen Zug …</span>' };
      redraw();
      evaluateUserMove(fenBefore, uci, wasBook, game.moves.length - 1);
    }
    botTurn();
  }

  async function evaluateUserMove(fenBefore, uci, wasBook, idx) {
    const before = await cachedEval(fenBefore);
    const c = new Chess(fenBefore); c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    // Steht dein Zug unter den besten Varianten, ist die Bewertung danach schon bekannt – keine neue Rechnung nötig.
    const line = before?.lines?.find((l) => l.pv[0] === uci && l.pv.length > 1);
    const after = line ? { score: line.score, best: line.pv[1], lines: [{ score: line.score, pv: line.pv.slice(1) }], terminal: false }
      : before ? await cachedEval(c.fen(), 12, 1, 1500) : null;
    if (line && line.depth > 1) rememberEval(c.fen(), line.depth - 1, 1, after); // für die Partieanalyse danach
    if (destroyed || !before || !after) {
      if (lastFeedback?.pending && game.moves[idx] === uci) { lastFeedback = null; if (!destroyed) renderCoach(); }
      return;
    }
    const sansSoFar = game.sans.slice(0, idx + 1);
    if (game.moves[idx] !== uci) return; // wurde zurückgenommen
    const cl = classifyMove({ fenBefore, uci, before, after, sans: sansSoFar, index: idx });
    game.cls = game.cls || [];
    game.cls[idx] = cl.cls;
    evalBar.set(after.score);
    if (!(wasBook && wasBook.uci === uci)) {
      const mv = { ...cl, fenBefore, fenAfter: c.fen(), uci, san: game.sans[idx], before, after };
      const bad = ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(cl.cls);
      const prefix = wasBook && !bad ? `Du hast die Eröffnungslinie verlassen (Buchzug: <b>${sanDe(wasBook.san)}</b>). Dein Zug ist aber in Ordnung. ` : wasBook ? `Buchzug wäre <b>${sanDe(wasBook.san)}</b> gewesen. ` : '';
      lastFeedback = { cls: cl.cls, html: `<b>${CLS[cl.cls].label}.</b> ` + prefix + explainMove(mv), canUndo: bad };
      if (bad) sound.bad();
    }
    store.saveCurrentGame(game);
    if (!destroyed) renderCoach();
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
    if (game.help) {
      if (bm) botNote = `🤖 ${bot.name} spielt den Buchzug <b>${sanDe(m.san)}</b>: ${bm.expl}`;
      else {
        const r = describeMove(fenBefore, uci);
        botNote = `🤖 ${bot.name} spielt <b>${sanDe(m.san)}</b>${r.length ? ': ' + sentence(r, 2).replace(/^./, (x) => x.toLowerCase()) : '.'}`;
      }
    }
    if (checkEnd()) return;
    redraw();
    prefetch();
    detectThreat();
    if (game.help && autoHint) showHint(false);
  }

  function checkEnd() {
    const c = chess();
    if (!c.isGameOver()) return false;
    if (c.isCheckmate()) finish(c.turn() === 'w' ? '0-1' : '1-0', 'Schachmatt');
    else if (c.isStalemate()) finish('1/2-1/2', 'Patt');
    else if (c.isThreefoldRepetition()) finish('1/2-1/2', 'dreifache Stellungswiederholung');
    else if (c.isInsufficientMaterial()) finish('1/2-1/2', 'ungenügendes Material');
    else finish('1/2-1/2', '50-Züge-Regel');
    return true;
  }

  async function finish(result, reason) {
    if (game.result) return;
    game.result = result; game.reason = reason; game.endedAt = Date.now();
    thinking = false;
    clearInterval(clockTimer);
    stopEngines();
    const won = (result === '1-0' && userColor === 'w') || (result === '0-1' && userColor === 'b');
    const draw = result === '1/2-1/2';
    // Gewertete Partie: eigene Elo anpassen (Partien mit weniger als 2 eigenen Zügen zählen nicht)
    let ratingHtml = '';
    if (game.rated && game.moves.length >= 3) {
      const rc = store.updatePlayerRating(bot.elo, won ? 1 : draw ? 0.5 : 0, game.id);
      game.ratingChange = rc.delta; game.ratingAfter = rc.rating;
      ratingHtml = `<p class="center rating-change ${rc.delta >= 0 ? 'up' : 'down'}"><b>${rc.delta >= 0 ? '+' : ''}${rc.delta}</b> Elo · jetzt <b>${rc.rating}</b></p>`;
    }
    store.saveGame({ ...game, opening: game.startFen === START_FEN ? detectOpening(game.sans) : 'Eigene Stellung' });
    submitGame({ ...game, endedAt: Date.now() }).catch(() => {}); // Server analysiert im Hintergrund (falls verfügbar)
    store.clearCurrentGame();
    store.logActivity('game');
    sound.end(draw ? 'draw' : won ? 'win' : 'loss');
    redraw();
    const v = await modal(draw ? 'Remis' : won ? 'Gewonnen!' : 'Verloren', `<p class="center muted">${reason}</p>${ratingHtml}<p class="center">Besprich die wichtigsten Momente – erst selbst den besseren Zug suchen, dann die Auflösung. Oder sieh dir die ganze Analyse an.</p>`,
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
    // bis zum letzten eigenen Zug zurück
    let n = 0;
    const c = chess();
    if (c.turn() === userColor && game.moves.length >= 2) n = 2;
    else if (c.turn() !== userColor && game.moves.length >= 1) n = 1;
    if (!n) return;
    game.moves.splice(-n); game.sans.splice(-n);
    if (game.times) game.times.length = Math.min(game.times.length, game.moves.length);
    turnStart = Date.now();
    if (game.cls) game.cls.length = Math.min(game.cls.length, game.moves.length);
    game.takebacks++;
    lastFeedback = null; botNote = null; hintState = null;
    store.saveCurrentGame(game);
    redraw();
    if (chess().turn() !== userColor) botTurn();
    else { prefetch(); detectThreat(); if (game.help && autoHint) showHint(false); }
  }

  async function offerDraw() {
    if (game.result) return;
    if (game.moves.length < 20) { toast(`${bot.name} lehnt ab – die Partie hat gerade erst begonnen.`); return; }
    const e = await cachedEval(chess().fen(), 12, 1);
    if (!e) return;
    const botWin = botColor === 'w' ? e.score : { ...e.score, cp: -(e.score.cp ?? 0), mate: e.score.mate !== undefined ? -e.score.mate : undefined };
    const cp = botWin.mate !== undefined ? (botWin.mate > 0 ? 9999 : -9999) : botWin.cp;
    if (cp <= 30) finish('1/2-1/2', 'Remis vereinbart');
    else toast(`${bot.name} lehnt das Remis ab.`);
  }

  async function resign() {
    if (game.result) return;
    const v = await modal('Aufgeben?', 'Möchtest du die Partie wirklich aufgeben?', [{ label: 'Aufgeben', value: true, class: 'danger' }, { label: 'Weiterspielen', value: false }]);
    if (v) finish(userColor === 'w' ? '0-1' : '1-0', 'Aufgabe');
  }

  // Start
  hintLevel = autoHint ? 2 : 0;
  redraw();
  if (game.time && game.moves.length) startClock();
  if (chess().turn() === botColor) botTurn();
  else { prefetch(); detectThreat(); if (game.help && autoHint) showHint(false); }

  return () => { destroyed = true; wide.onchange = null; clearInterval(clockTimer); stopEngines(); board.destroy(); };
}
