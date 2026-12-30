// Freies Analysebrett: Variantenbaum, Live-Engine (3 Varianten), Meisterpartien-Statistik, Stellungseditor, FEN/PGN.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, toast, modal, sanDe, playMoveSound, keyed, moveText } from '../ui.js';
import { header, EvalBar, wdlBar } from '../components.js';
import { loadExplorer, explorerMoves } from '../explorer.js';
import { castlingPossible, buildFen, positionProblems, START_PLACEMENT, EMPTY } from '../editor.js';
import { getEngine, formatScore, tablebaseVerdict } from '../engine.js';
import { pvToSan, uciToSan, describeMove, sentence, uciToMove } from '../explain.js';
import { detectOpening } from '../openings.js';
import { sendTaskDialog } from './tasks.js';
import { store, uid, readJSON } from '../storage.js';
import { playFromPosition } from './play.js';
import { nullMoveFen, threatFrom, offlineAnswer, positionContext, QUESTIONS } from '../positioncoach.js';
import { aiCoachApi } from '../sync.js';

const START = new Chess().fen();
const SAVE_KEY = 'sct.board';

// ---------- Variantenbaum ----------
let nid = 0;
const node = (parent, uci, san, fen) => ({ id: ++nid, parent, uci, san, fen, children: [] });

function child(parent, uci) {
  const ex = parent.children.find((c) => c.uci === uci);
  if (ex) return ex;
  const c = new Chess(parent.fen);
  let m;
  try { m = c.move(uciToMove(uci)); } catch { return null; }
  const n = node(parent, m.from + m.to + (m.promotion || ''), m.san, c.fen());
  parent.children.push(n);
  return n;
}

const pathTo = (n) => { const p = []; for (let x = n; x && x.parent; x = x.parent) p.unshift(x); return p; };
const mainEnd = (n) => { let x = n; while (x.children.length) [x] = x.children; return x; };

/** Züge als Token-Liste (Hauptlinie mit eingeschobenen Varianten), für Anzeige und PGN. */
function tokens(root) {
  const out = [];
  const line = (parent, first, depth) => {
    let p = parent; let n = first; let needNum = true;
    while (n) {
      const [, turn, , , , no] = p.fen.split(' ');
      out.push({ type: 'move', node: n, num: turn === 'w' ? `${no}.` : needNum ? `${no}…` : '', depth });
      needNum = false;
      if (p.children[0] === n) {
        for (const v of p.children.slice(1)) {
          out.push({ type: 'open', depth: depth + 1 });
          line(p, v, depth + 1);
          out.push({ type: 'close', depth: depth + 1 });
          needNum = true;
        }
      }
      p = n; [n] = n.children;
    }
  };
  if (root.children.length) line(root, root.children[0], 0);
  return out;
}

function toPgn(root, headers = {}) {
  const hdr = { Event: 'Analyse', Site: 'CoaChess', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: '?', Black: '?', Result: '*', ...headers };
  if (root.fen !== START) Object.assign(hdr, { SetUp: '1', FEN: root.fen });
  const head = Object.entries(hdr).map(([k, v]) => `[${k} "${v}"]`).join('\n');
  const body = tokens(root).map((t) => (t.type === 'open' ? '(' : t.type === 'close' ? ')' : (t.num ? t.num.replace('…', '...') + ' ' : '') + t.node.san))
    .join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
  return `${head}\n\n${body} ${hdr.Result}\n`;
}

const ser = (n) => ({ u: n.uci, c: n.children.map(ser) });
function deser(fen, data) {
  const root = node(null, null, null, fen);
  const add = (parent, list) => { for (const d of list) { const n = child(parent, d.u); if (n) add(n, d.c); } };
  add(root, data.c || []);
  return root;
}

export function renderAnalysisBoard(root, fenParam) {
  const engine = getEngine('analysis'); // nutzt die starke Engine, wenn sie geladen ist
  let destroyed = false;
  let engineOn = true;
  let tree; let cur;
  // Zustand wiederherstellen (wenn keine Stellung übergeben wurde)
  // „Mit dir selbst spielen“ (#/analysis/neu): von der Grundstellung – vorher fragen, falls schon analysiert wurde
  const fresh = fenParam === 'neu';
  if (fresh) fenParam = null;
  const saved = !fenParam && (() => { return readJSON(SAVE_KEY, null); })();
  if (fenParam) {
    let f = START;
    try { f = new Chess(fenParam).fen(); } catch { toast('Ungültige FEN'); }
    tree = node(null, null, null, f); cur = tree;
  } else if (saved) {
    tree = deser(saved.fen, saved.tree);
    cur = tree;
    for (const u of saved.path || []) { const n = cur.children.find((c) => c.uci === u); if (!n) break; cur = n; }
  } else { tree = node(null, null, null, START); cur = tree; }

  const evalBar = new EvalBar();
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove, confirm: false });
  const linesEl = h('div', { class: 'card engine-lines' });
  // Stellungs-Coach: Was droht? Wie verteidige ich mich? … (offline aus der Engine, mit KI ausführlich)
  let lastLines = []; let lastThreat = null; let threatReady = false; let showThreat = localStorage.getItem('sct.board.threat') === '1';
  const coachOut = h('div', { class: 'ask-out' });
  const coachInput = h('input', { class: 'select ask-input', placeholder: 'Eigene Frage, z. B. Warum ist Lxf7 schlecht?', enterkeyhint: 'send', maxlength: 400 });
  const coachBadge = h('span', { class: 'muted small' });
  const threatToggle = h('input', { type: 'checkbox', checked: showThreat, onchange: (e) => { showThreat = e.target.checked; localStorage.setItem('sct.board.threat', showThreat ? '1' : '0'); drawArrows(); } });
  let aiOn = null; aiCoachApi.status().then((s) => { aiOn = !!s?.available; coachBadge.textContent = aiOn ? 'mit KI' : 'ohne KI – Antworten aus der Engine'; }).catch(() => { aiOn = false; coachBadge.textContent = 'ohne KI – Antworten aus der Engine'; });
  const coachHistory = [];
  const playedSans = () => pathTo(cur).map((n) => n.san);
  async function askCoach(id, text) {
    const q = text || QUESTIONS.find(([k]) => k === id)?.[1] || '';
    if (!q.trim()) return;
    coachInput.value = '';
    const ans = h('div', { class: 'ask-a' }, h('span', { class: 'spinner-inline' }), ' Einen Moment …');
    coachOut.append(h('div', { class: 'ask-q' }, q), ans);
    ans.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (!engineOn && !aiOn) { ans.replaceChildren('Schalte die Engine ein (Knopf „Engine“ unter dem Brett) – ohne KI-Coach antworte ich mit ihren Berechnungen.'); return; }
    if (!threatReady && engineOn && !new Chess(cur.fen).isGameOver()) { ans.replaceChildren('Die Engine prüft die Stellung noch – frag gleich nochmal.'); return; }
    const d = { fen: cur.fen, lines: lastLines, threat: lastThreat, played: playedSans() };
    if (aiOn) {
      try {
        const r = await aiCoachApi.ask(q, positionContext(d), coachHistory.slice(-6));
        coachHistory.push({ role: 'user', content: q }, { role: 'assistant', content: r.answer });
        ans.replaceChildren(...String(r.answer || '').split(/\n{2,}/).filter(Boolean).map((t) => h('p', {}, t.replace(/\*\*/g, ''))));
        return;
      } catch { /* zurück zur Offline-Antwort */ }
    }
    const kind = id || (/droh|gefahr|angriff/i.test(q) ? 'threat' : /verteid|deck|schütz|retten/i.test(q) ? 'defend' : /besser|bewert|steh/i.test(q) ? 'eval' : 'plan');
    ans.replaceChildren(...offlineAnswer(kind, d).map((t) => h('p', {}, t)),
      !id ? h('p', { class: 'muted small' }, 'Ohne KI beantworte ich freie Fragen mit der passenden Engine-Auskunft. Mit KI-Coach (Einstellungen → KI-Coach) erkläre ich ausführlich.') : null);
  }
  coachInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') askCoach(null, coachInput.value); });
  const coachCard = h('details', { class: 'card ask-card board-coach', open: localStorage.getItem('sct.board.coach') !== '0', ontoggle: (e) => localStorage.setItem('sct.board.coach', e.target.open ? '1' : '0') },
    h('summary', {}, icon('sparkles', 18), h('b', {}, 'Frag den Coach'), coachBadge),
    h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Drohung zeigen'), h('div', { class: 'muted small' }, 'Roter Pfeil: was die Gegenseite spielen würde, wenn sie jetzt dran wäre')), threatToggle),
    h('div', { class: 'ask-chips' }, QUESTIONS.map(([id, label]) => h('button', { class: 'chip ct-chip', type: 'button', onclick: () => askCoach(id) }, label))),
    h('div', { class: 'ask-row' }, coachInput, h('button', { class: 'btn small primary', type: 'button', 'aria-label': 'Fragen', onclick: () => askCoach(null, coachInput.value) }, icon('next', 16))),
    coachOut,
    h('p', { class: 'muted small' }, 'Fair bleiben: In laufenden Online-Partien nicht nutzen – nach der Partie nachspielen und fragen.'));
  function drawArrows() {
    const engineArrows = engineOn ? lastLines.slice(0, 3).map((l, i) => arrow(l.pv[0], i === 0 ? 'green' : 'paleGreen')) : [];
    board.setShapes([...engineArrows, ...(showThreat && lastThreat ? [arrow(lastThreat.uci, 'red')] : [])]);
  }
  const treeEl = h('div', { class: 'var-tree' });
  const nodeActions = h('div', { class: 'row-btns' });
  const openingEl = h('div', { class: 'opening-name' });
  const btn = (ic, label, fn) => h('button', { class: 'btn', onclick: fn }, icon(ic, 20), h('span', {}, label));
  // Meisterpartien: welche Züge spielen starke Spieler hier? (klappbar, Zustand wird gemerkt)
  const statsBody = h('div', { class: 'explorer-table' });
  const statsEl = h('details', { class: 'card stats-card', open: localStorage.getItem('sct.board.stats') !== '0', hidden: true,
    ontoggle: (e) => { localStorage.setItem('sct.board.stats', e.target.open ? '1' : '0'); if (e.target.open) renderStats(); } },
  h('summary', {}, icon('library', 18), h('span', {}, 'Meisterpartien'), h('span', { class: 'muted small stats-total' })), statsBody);
  // Stellungseditor
  const paletteEl = h('div', { class: 'editor-palette cg-wrap', hidden: true });
  const editCard = h('div', { class: 'card editor-card', hidden: true });
  /** @type {null | { placement: string, turn: 'w'|'b', castling: { K: boolean, Q: boolean, k: boolean, q: boolean }, tool: any }} */
  let editor = null;

  root.append(header('Analysebrett', { back: '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, evalBar.el, boardHost), paletteEl,
        h('div', { class: 'controls' },
          btn('first', 'Anfang', () => go(tree)),
          btn('back', 'Zurück', () => go(cur.parent || tree)),
          btn('next', 'Weiter', () => go(cur.children[0] || cur)),
          btn('last', 'Ende', () => go(mainEnd(cur))),
          keyed(btn('flip', 'Drehen', () => { board.flip(); evalBar.setOrientation(board.orientation); }), 'f'),
          btn('zap', 'Engine', () => { engineOn = !engineOn; update(); }))),
      h('div', { class: 'side-col' }, editCard, openingEl, linesEl, statsEl,
        coachCard,
        h('div', { class: 'card' }, h('h3', {}, 'Züge & Varianten'), treeEl, nodeActions),
        h('div', { class: 'card row-btns' },
          h('button', { class: 'btn small primary', onclick: openEditor }, icon('plus', 16), 'Stellung aufbauen'),
          h('button', { class: 'btn small', onclick: importDialog }, icon('upload', 16), 'FEN / PGN laden'),
          h('button', { class: 'btn small', onclick: sharePgn }, icon('copy', 16), 'PGN teilen'),
          h('button', { class: 'btn small', onclick: downloadPgn }, icon('download', 16), 'PGN speichern'),
          h('button', { class: 'btn small', onclick: () => { navigator.clipboard?.writeText(cur.fen); toast('FEN kopiert'); } }, icon('copy', 16), 'FEN kopieren'),
          h('button', { class: 'btn small', onclick: saveForReview }, icon('search', 16), 'Hauptlinie analysieren'),
          h('button', { class: 'btn small', onclick: () => playFromPosition(cur.fen) }, icon('knight', 16), 'Gegen Computer ausspielen'),
          h('button', { class: 'btn small', onclick: () => sendTaskDialog(cur.fen) }, icon('target', 16), 'Als Aufgabe schicken'),
          h('button', { class: 'btn small danger', onclick: resetBoard }, icon('trash', 16), 'Neu beginnen')))));

  document.onkeydown = (e) => {
    if (/** @type {Element} */ (e.target).tagName === 'TEXTAREA' || editor) return;
    if (e.key === 'ArrowLeft') go(cur.parent || tree);
    else if (e.key === 'ArrowRight') go(cur.children[0] || cur);
    else if (e.key === 'ArrowUp') go(tree);
    else if (e.key === 'ArrowDown') go(mainEnd(cur));
  };

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ fen: tree.fen, tree: ser(tree), path: pathTo(cur).map((n) => n.uci) })); } catch { /* egal */ }
  }

  function go(n, withSound = false) {
    cur = n;
    if (withSound && n.parent) { const c = new Chess(n.parent.fen); playMoveSound(c.move(uciToMove(n.uci))); }
    update();
  }

  function onMove({ from, to, promotion }) {
    const n = child(cur, from + to + (promotion || ''));
    if (!n) { update(); return; }
    go(n, true);
  }

  function update() {
    const c = new Chess(cur.fen);
    board.set(c, { lastMove: cur.uci ? [cur.uci.slice(0, 2), cur.uci.slice(2, 4)] : undefined, interactive: c.turn() });
    renderTree();
    const name = tree.fen === START ? detectOpening(pathTo(cur).map((n) => n.san)) : null;
    openingEl.replaceChildren(...(name ? [icon('book', 16), name] : []));
    persist();
    runEngine();
    renderStats();
  }

  // ---------- Meisterpartien ----------
  let explorerReady = false;
  async function renderStats() {
    const f = cur.fen;
    if (!explorerReady) {
      if (tree.fen !== START) { statsEl.hidden = true; return; } // eigene Stellung: nur zeigen, wenn sie in den Partien vorkommt (unten)
      statsEl.hidden = false;
      if (!statsEl.open) return; // zugeklappt: erst beim Aufklappen laden
      statsBody.replaceChildren(h('p', { class: 'muted small' }, 'Lädt Meisterpartien …'));
      await loadExplorer();
      explorerReady = true;
      if (destroyed || cur.fen !== f) return;
    }
    const info = explorerMoves(f);
    statsEl.hidden = !info.total && tree.fen !== START;
    statsEl.querySelector('.stats-total').textContent = info.total ? ` · ${info.total.toLocaleString('de-DE')} Partien` : '';
    if (!statsEl.open) return;
    if (!info.total) { statsBody.replaceChildren(h('p', { class: 'muted small' }, 'Diese Stellung kommt in den Meisterpartien nicht vor.')); return; }
    const turn = f.split(' ')[1];
    const pct = (x) => `${Math.round(x * 100)} %`;
    statsBody.replaceChildren(
      h('div', { class: 'explorer-row head' }, h('span', {}, 'Zug'), h('span', {}, 'Partien'), h('span', {}, 'Weiß / Remis / Schwarz'), h('span', {}, 'Elo')),
      ...info.moves.slice(0, 8).map((m) => h('button', {
        class: 'explorer-row', title: `Erfolg für ${turn === 'w' ? 'Weiß' : 'Schwarz'}: ${pct(m.score)} – antippen zum Ziehen`,
        onclick: () => playSan(m.san),
      }, h('b', {}, sanDe(m.san)), h('span', {}, h('span', {}, m.n.toLocaleString('de-DE')), h('span', { class: 'muted small' }, ` ${pct(m.share)}`)), wdlBar(m), h('span', { class: 'muted small' }, m.elo))));
  }
  /** Zug aus der Statistik auf dem Brett spielen (als Variante, falls schon andere Züge folgen) */
  function playSan(san) {
    let m;
    try { m = new Chess(cur.fen).move(san); } catch { return; }
    const n = child(cur, m.from + m.to + (m.promotion || ''));
    if (n) go(n, true);
  }

  // ---------- Stellungseditor ----------
  /** @type {[string, string, string][]} */
  const ROLES = [['k', 'king', 'König'], ['q', 'queen', 'Dame'], ['r', 'rook', 'Turm'], ['b', 'bishop', 'Läufer'], ['n', 'knight', 'Springer'], ['p', 'pawn', 'Bauer']];
  const toolKey = (t) => (t === 'delete' ? 'delete' : t ? `${t.color}-${t.role}` : 'move');
  function openEditor() {
    engine.cancelAll();
    const [placement, turn, cast] = cur.fen.split(' ');
    editor = { placement, turn: /** @type {'w'|'b'} */ (turn), castling: { K: cast.includes('K'), Q: cast.includes('Q'), k: cast.includes('k'), q: cast.includes('q') }, tool: null };
    for (const el of [openingEl, linesEl, statsEl, ...[...root.querySelectorAll('.side-col > .card:not(.editor-card)')]]) el.hidden = true;
    root.querySelector('.board-col .controls').hidden = true;
    evalBar.el.hidden = true;
    paletteEl.hidden = false; editCard.hidden = false;
    board.setEditor({ placement, onChange: (p) => { editor.placement = p; renderEditor(); }, tool: () => editor?.tool || null });
    renderEditor();
  }
  function closeEditor() {
    editor = null;
    board.leaveEditor();
    for (const el of root.querySelectorAll('.side-col > *, .board-col .controls')) el.hidden = false;
    evalBar.el.hidden = false;
    paletteEl.hidden = true; editCard.hidden = true;
    update();
  }
  function setPlacement(p) { editor.placement = p; board.setEditor({ placement: p, onChange: (x) => { editor.placement = x; renderEditor(); }, tool: () => editor?.tool || null }); renderEditor(); }
  /** Figurenleiste einmal aufbauen; danach nur die Markierung des gewählten Werkzeugs ändern */
  function renderPalette() {
    const ed = editor;
    if (!ed) return;
    if (!paletteEl.childElementCount) {
      const choose = (t) => { if (editor) { editor.tool = t; renderPalette(); } };
      // antippen = Werkzeug wählen (dann Felder antippen), ziehen = Figur aufs Brett
      const piece = (color, [, role, name]) => h('button', {
        class: 'pal-piece', type: 'button', 'data-tool': `${color}-${role}`, title: `${color === 'white' ? 'Weiß' : 'Schwarz'}: ${name}`, 'aria-label': `${color === 'white' ? (role === 'queen' ? 'Weiße' : 'Weißer') : (role === 'queen' ? 'Schwarze' : 'Schwarzer')} ${name}`,
        onpointerdown: (e) => { choose({ role, color }); board.dragNew({ role, color }, e); },
      }, h('piece', { class: `${role} ${color}` }));
      paletteEl.append(
        h('div', { class: 'pal-row' }, ROLES.map((r) => piece('white', r))),
        h('div', { class: 'pal-row' }, ROLES.map((r) => piece('black', r))),
        h('div', { class: 'pal-row pal-tools' },
          h('button', { class: 'btn small', type: 'button', 'data-tool': 'move', onclick: () => choose(null) }, 'Verschieben'),
          h('button', { class: 'btn small', type: 'button', 'data-tool': 'delete', onclick: () => choose('delete') }, icon('trash', 16), 'Entfernen')));
    }
    const key = toolKey(ed.tool);
    for (const b of paletteEl.querySelectorAll('[data-tool]')) {
      const on = /** @type {HTMLElement} */ (b).dataset.tool === key;
      b.classList.toggle(b.classList.contains('btn') ? 'primary' : 'on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }
  function renderEditor() {
    if (!editor) return;
    const ed = editor;
    const fen = buildFen(ed);
    const problems = positionProblems(fen);
    const can = castlingPossible(ed.placement);
    renderPalette();
    const seg = (val, label) => h('button', { class: ed.turn === val ? 'active' : '', type: 'button', 'aria-pressed': String(ed.turn === val), onclick: () => { ed.turn = val; renderEditor(); } }, label);
    const castle = (k, label) => h('label', { class: 'small' + (can[k] ? '' : ' muted') },
      h('input', { type: 'checkbox', checked: can[k] && ed.castling[k], disabled: !can[k], onchange: (e) => { ed.castling[k] = e.target.checked; renderEditor(); } }), ` ${label}`);
    editCard.replaceChildren(
      h('h3', {}, icon('plus', 18), 'Stellung aufbauen'),
      h('p', { class: 'muted small' }, 'Figur antippen und dann Felder antippen – oder aus der Leiste aufs Brett ziehen. Figuren auf dem Brett lassen sich verschieben; vom Brett gezogen sind sie weg.'),
      h('div', { class: 'editor-row' }, h('span', { class: 'small' }, 'Am Zug'), h('div', { class: 'seg' }, seg('w', 'Weiß'), seg('b', 'Schwarz'))),
      h('div', { class: 'editor-row' }, h('span', { class: 'small' }, 'Rochade'), h('div', { class: 'editor-castling' }, castle('K', 'Weiß O-O'), castle('Q', 'Weiß O-O-O'), castle('k', 'Schwarz O-O'), castle('q', 'Schwarz O-O-O'))),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn small', onclick: () => { ed.castling = { K: true, Q: true, k: true, q: true }; ed.turn = 'w'; setPlacement(START_PLACEMENT); } }, 'Grundstellung'),
        h('button', { class: 'btn small', onclick: () => setPlacement(EMPTY) }, 'Leeres Brett'),
        h('button', { class: 'btn small', onclick: () => { board.flip(); evalBar.setOrientation(board.orientation); } }, icon('flip', 16), 'Drehen')),
      h('div', { class: 'editor-fen' }, h('code', {}, fen), h('button', { class: 'icon-btn', title: 'FEN kopieren', onclick: () => { navigator.clipboard?.writeText(fen); toast('FEN kopiert'); } }, icon('copy', 16))),
      problems.length ? h('ul', { class: 'editor-problems' }, problems.map((p) => h('li', {}, p))) : h('p', { class: 'editor-ok' }, icon('check', 16), ' Spielbare Stellung'),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary', disabled: problems.length > 0, onclick: () => finishEditor(fen) }, icon('check', 18), 'Fertig – analysieren'),
        h('button', { class: 'btn', onclick: closeEditor }, 'Abbrechen')));
  }
  async function finishEditor(fen) {
    if (tree.children.length && !(await modal('Neue Stellung analysieren?', 'Die bisherigen Züge und Varianten auf dem Analysebrett werden ersetzt.', [{ label: 'Ersetzen', value: true, class: 'primary' }, { label: 'Abbrechen', value: false }]))) return;
    tree = node(null, null, null, new Chess(fen).fen()); cur = tree;
    closeEditor();
  }

  function renderTree() {
    const stack = [treeEl];
    treeEl.replaceChildren();
    const toks = tokens(tree);
    if (!toks.length) treeEl.append(h('span', { class: 'muted small' }, 'Ziehe eine Figur, um zu beginnen. Neue Züge an früherer Stelle werden als Variante gespeichert.'));
    for (const t of toks) {
      const top = stack[stack.length - 1];
      if (t.type === 'open') { const v = h('div', { class: 'var' }); top.append(v); stack.push(v); continue; }
      if (t.type === 'close') { stack.pop(); continue; }
      if (t.num) top.append(h('span', { class: 'mno' }, t.num));
      top.append(h('span', { class: 'mv' + (t.node === cur ? ' current' : ''), onclick: () => go(t.node) }, moveText(t.node.san)));
    }
    const curEl = treeEl.querySelector('.current'); // nur die Liste scrollen, nicht die Seite
    if (curEl) { const top = curEl.offsetTop - treeEl.offsetTop; if (top < treeEl.scrollTop || top > treeEl.scrollTop + treeEl.clientHeight - 30) treeEl.scrollTop = top - 40; }
    // Aktionen für die aktuelle Variante
    nodeActions.replaceChildren();
    const branch = pathTo(cur).find((n) => n.parent.children[0] !== n);
    if (branch) {
      nodeActions.append(
        h('button', { class: 'btn small', onclick: () => { const p = branch.parent; p.children = [branch, ...p.children.filter((x) => x !== branch)]; update(); toast('Zur Hauptlinie gemacht'); } }, icon('check', 16), 'Zur Hauptlinie machen'),
        h('button', { class: 'btn small danger', onclick: () => { const p = branch.parent; p.children = p.children.filter((x) => x !== branch); go(p); toast('Variante gelöscht'); } }, icon('trash', 16), 'Variante löschen'));
    } else if (cur.parent) {
      nodeActions.append(h('button', { class: 'btn small', onclick: () => { cur.children = []; update(); } }, icon('x', 16), 'Folgezüge löschen'));
    }
  }

  async function runEngine() {
    engine.cancelAll();
    linesEl.replaceChildren();
    lastLines = []; lastThreat = null; threatReady = false;
    const c = new Chess(cur.fen);
    if (c.isGameOver()) { linesEl.append(h('p', {}, c.isCheckmate() ? 'Schachmatt.' : 'Remis.')); evalBar.set(c.isCheckmate() ? { cp: c.turn() === 'w' ? -10000 : 10000 } : { cp: 0 }); board.setShapes([]); return; }
    if (!engineOn) { linesEl.append(h('p', { class: 'muted' }, 'Engine ausgeschaltet.')); board.setShapes([]); return; }
    const f = cur.fen;
    const depthEl = h('div', { class: 'muted small' }, `${engine.label} · rechnet …`);
    const list = h('div');
    linesEl.append(depthEl, list, h('div', { class: 'muted small' }, 'Tippe auf eine Linie, um sie als Variante einzufügen.'));
    const draw = (lines, depth) => {
      if (destroyed || cur.fen !== f) return;
      depthEl.textContent = `${engine.label} · Tiefe ${depth}`;
      list.replaceChildren(...lines.map((l) => h('div', { class: 'eline', onclick: () => addLine(l.pv) },
        h('span', { class: 'escore' + (l.score.mate !== undefined ? ' mate' : '') }, formatScore(l.score)),
        h('span', { class: 'epv' }, pvToSan(f, l.pv, 10)))));
      if (lines[0]) {
        evalBar.set(lines[0].score);
        lastLines = lines;
        drawArrows();
      }
    };
    // Was droht? (Gegenseite wäre am Zug) – zuerst kurz rechnen, damit der Coach es gleich weiß
    const nf = nullMoveFen(f);
    let threatLine = null;
    if (nf) {
      const t = await engine.analyse({ fen: nf, depth: 12, multipv: 1 });
      if (!t || destroyed || cur.fen !== f) return;
      threatLine = t.lines[0] || null;
    }
    const quick = await engine.analyse({ fen: f, depth: 12, multipv: 1 });
    if (!quick || destroyed || cur.fen !== f) return;
    lastThreat = threatFrom(f, quick.lines[0] || null, threatLine);
    if (!lastLines.length) lastLines = quick.lines;
    threatReady = true;
    const threatEl = lastThreat ? h('p', { class: 'small threat-note' }, icon('alert', 14), ' ', lastThreat.text) : null;
    if (threatEl) linesEl.prepend(threatEl);
    drawArrows();
    const r = await engine.analyse({ fen: f, depth: 22, multipv: 3, onInfo: draw });
    if (!r || destroyed || cur.fen !== f) return;
    draw(r.lines, r.lines[0]?.depth || 22);
    const tbv = tablebaseVerdict(f, r);
    if (tbv) list.prepend(h('p', { class: 'tb-verdict small' }, icon('crown', 14), h('b', {}, ` Endspiel-Datenbank: ${tbv}`), ' – das steht bei bestem Spiel sicher fest.'));
    const best = r.lines[0];
    if (best) {
      const reasons = describeMove(f, best.pv[0]);
      if (reasons.length) list.append(h('p', { class: 'small', html: `<b>${sanDe(uciToSan(f, best.pv[0]))}</b>: ${sentence(reasons)}` }));
    }
  }

  /** Engine-Linie als Variante einfügen und zum ersten Zug springen. */
  function addLine(pv) {
    let n = cur; let first = null;
    for (const u of pv.slice(0, 10)) { n = child(n, u); if (!n) break; first = first || n; }
    if (first) go(first, true);
  }

  async function importDialog() {
    const ta = h('textarea', { class: 'textarea', rows: 6, placeholder: 'FEN oder PGN hier einfügen' });
    const v = await modal('Stellung / Partie laden', ta, [{ label: 'Laden', value: true, class: 'primary' }, { label: 'Abbrechen', value: false }]);
    if (!v) return;
    const text = ta.value.trim();
    if (!text) return;
    try {
      const c = new Chess(text);
      tree = node(null, null, null, c.fen()); cur = tree; update(); return;
    } catch { /* keine FEN */ }
    try {
      const c = new Chess();
      c.loadPgn(text);
      const hist = c.history({ verbose: true });
      tree = node(null, null, null, c.header().FEN || START);
      let n = tree;
      for (const m of hist) n = child(n, m.from + m.to + (m.promotion || ''));
      cur = tree; update();
      toast(`${hist.length} Halbzüge geladen (Hauptlinie)`);
    } catch { toast('Konnte weder FEN noch PGN lesen.'); }
  }

  async function sharePgn() {
    const pgn = toPgn(tree);
    if (navigator.share) { try { await navigator.share({ title: 'Schach-Analyse', text: pgn }); return; } catch { /* abgebrochen */ } }
    navigator.clipboard?.writeText(pgn);
    toast('PGN kopiert');
  }

  function downloadPgn() {
    const blob = new Blob([toPgn(tree)], { type: 'application/x-chess-pgn' });
    const a = h('a', { href: URL.createObjectURL(blob), download: `analyse-${new Date().toISOString().slice(0, 10)}.pgn` });
    document.body.append(a); a.click(); a.remove();
  }

  async function resetBoard() {
    if (tree.children.length && !(await modal('Neu beginnen?', 'Alle Züge und Varianten auf dem Analysebrett werden gelöscht.', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }]))) return;
    tree = node(null, null, null, START); cur = tree; update();
  }

  function saveForReview() {
    const line = pathTo(mainEnd(tree));
    if (!line.length) { toast('Keine Züge zum Analysieren.'); return; }
    const g = { id: uid(), startFen: tree.fen, moves: line.map((n) => n.uci), sans: line.map((n) => n.san), userColor: board.orientation, botId: null, startedAt: Date.now(), result: '*', reason: 'Analysebrett', imported: true, opening: tree.fen === START ? detectOpening(line.map((n) => n.san)) : null };
    store.saveGame(g);
    location.hash = `#/review/${g.id}`;
  }

  update();
  if (fresh) {
    if (!tree.children.length && tree.fen === START) toast('Du spielst beide Seiten. Tipp: „Frag den Coach“ und „Drohung zeigen“ erklären die Stellung.', 5000);
    else modal('Mit dir selbst spielen', 'Auf dem Analysebrett liegt noch deine letzte Analyse.', [{ label: 'Neue Partie', value: 'new', class: 'primary' }, { label: 'Weitermachen', value: null }])
      .then((v) => { if (v === 'new' && !destroyed) { tree = node(null, null, null, START); cur = tree; board.setOrientation('w'); update(); } });
  }
  return () => { destroyed = true; editor = null; document.onkeydown = null; engine.cancelAll(); board.destroy(); };
}

export { toPgn as treeToPgn };
