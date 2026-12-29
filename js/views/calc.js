// Rechentraining: Lösungen im Kopf berechnen (Brett bleibt stehen) und Züge im Kopf mitverfolgen.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, sanDe, sound, playMoveSound, haptic, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { store, safeSetItem, readJSON } from '../storage.js';
import { loadPuzzleRange } from '../puzzles.js';
import { uciToMove } from '../explain.js';
import { pickFresh, calcSeen, markCalcSeen } from '../calcpick.js';

const KEY = 'sct.calc';
const FILES = 'abcdefgh';
const loadState = () => { try { return { calc: { solved: 0, streak: 0, best: 0 }, visual: { level: 2, solved: 0, streak: 0, best: 0 }, ...readJSON(KEY, {}) }; } catch { return { calc: { solved: 0, streak: 0, best: 0 }, visual: { level: 2, solved: 0, streak: 0, best: 0 } }; } };
const saveState = (s) => safeSetItem(KEY, JSON.stringify(s));
const ART = { p: 'der Bauer', n: 'der Springer', b: 'der Läufer', r: 'der Turm', q: 'die Dame', k: 'der König' };

export function renderCalc(root) {
  let destroyed = false;
  const st = loadState();
  let mode = 'calc';
  let job = null; // aktuelle Aufgabe
  let sel = null; // gewähltes Startfeld beim Tippen
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  board.cg.set({ movable: { color: undefined }, draggable: { enabled: false }, selectable: { enabled: false } });
  const info = h('div', { class: 'card' });
  const seg = h('div', { class: 'seg' });
  const statsEl = h('div', { class: 'muted small' });

  root.append(header('Rechnen & Visualisieren', { back: '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, seg, statsEl), info)));

  // Eigene Tipp-Erkennung: Felder antippen, ohne dass sich Figuren bewegen
  board.el.addEventListener('pointerdown', (e) => {
    if (!job?.taps) return;
    const r = board.el.getBoundingClientRect();
    const fx = Math.floor(((e.clientX - r.left) / r.width) * 8); const fy = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return;
    const sq = board.orientation === 'w' ? FILES[fx] + (8 - fy) : FILES[7 - fx] + (fy + 1);
    job.taps(sq);
  });

  function drawSeg() {
    seg.replaceChildren(...[['calc', 'Lösung im Kopf'], ['visual', 'Züge im Kopf']].map(([v, l]) => h('button', { class: mode === v ? 'active' : '', onclick: () => { mode = v; drawSeg(); next(); } }, l)));
    const s = st[mode];
    statsEl.textContent = mode === 'calc' ? `Gelöst: ${s.solved} · Serie: ${s.streak} (Rekord ${s.best})` : `Stufe: ${s.level} Züge · Serie: ${s.streak} (Rekord ${s.best})`;
  }

  const shapesSel = () => (sel ? [{ orig: sel, brush: 'yellow' }] : []);

  async function next() {
    sel = null; job = null;
    const r = store.puzzleState().rating;
    const all = await loadPuzzleRange(r - 450, r + 450);
    if (destroyed) return;
    if (mode === 'calc') startCalc(all); else startVisual(all);
  }

  // ---------- Lösung im Kopf ----------
  function startCalc(all) {
    const r = store.puzzleState().rating;
    const pz = pickFresh(all, { rating: r, minMoves: 4, seen: calcSeen('calc') });
    markCalcSeen('calc', pz.id);
    const start = new Chess(pz.fen); start.move(uciToMove(pz.moves[0]));
    const me = start.turn();
    const hidden = new Chess(start.fen());
    let k = 1; let failed = false;
    const line = [];
    board.setOrientation(me);
    board.set(start, { lastMove: [pz.moves[0].slice(0, 2), pz.moves[0].slice(2, 4)] });
    const lineEl = h('div', { class: 'calc-line' });
    const msg = h('div', { class: 'task-msg' });
    const solveLen = Math.ceil((pz.moves.length - 1) / 2);
    info.replaceChildren(
      h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + me }), h('b', {}, `${COLOR_NAME[me]} am Zug. Berechne die ganze Lösung (${solveLen} ${solveLen > 1 ? 'Züge' : 'Zug'}) im Kopf.`)),
      h('p', { class: 'small muted' }, 'Tippe für jeden deiner Züge Start- und Zielfeld an. Die Figuren bleiben stehen – die Antworten des Gegners werden nur angesagt. Stell dir die Stellung vor!'),
      lineEl, msg,
      h('div', { class: 'row-btns calc-help' },
        h('button', { class: 'btn small', onclick: () => { failed = true; board.set(hidden, {}); setTimeout(() => !destroyed && job && board.set(start, {}), 2500); } }, icon('eye', 16), 'Stellung kurz zeigen'),
        h('button', { class: 'btn small', onclick: () => finish(false) }, 'Lösung zeigen')));
    const renderLine = () => {
      lineEl.replaceChildren(...line.map((x) => h('span', { class: 'calc-mv ' + x.who }, x.text)));
    };
    let finished = false;
    const finish = (ok) => {
      if (finished) return; // schon aufgelöst (z. B. doppelt auf „Lösung zeigen“ getippt)
      finished = true;
      job = null; sel = null;
      info.querySelector('.calc-help')?.remove(); // Hilfe-Knöpfe nach dem Lösen weg
      const s = st.calc;
      if (ok && !failed) { s.solved++; s.streak++; s.best = Math.max(s.best, s.streak); sound.good(); } else { s.streak = 0; if (!ok) sound.bad(); }
      saveState(st); drawSeg();
      store.logActivity('calc');
      msg.innerHTML = ok ? `<b style="color:var(--accent)">${failed ? 'Gelöst (mit Hilfe).' : 'Richtig gerechnet!'}</b> So sieht die Lösung aus:` : '<b>Lösung:</b>';
      // Lösung auf dem Brett abspielen
      const c = new Chess(start.fen()); let i = 1;
      const tick = () => { if (destroyed || i >= pz.moves.length) return; const m = c.move(uciToMove(pz.moves[i])); playMoveSound(m); board.set(c, { lastMove: [m.from, m.to] }); i++; setTimeout(tick, 800); };
      setTimeout(tick, 300);
      if (!ok) { const c2 = new Chess(start.fen()); line.length = 0; let mn = +c2.fen().split(' ')[5]; for (let j = 1; j < pz.moves.length; j++) { const t = c2.turn(); const m = c2.move(uciToMove(pz.moves[j])); line.push({ who: t === me ? 'me' : 'opp', text: `${mn}${t === 'w' ? '.' : '…'} ${sanDe(m.san)}` }); if (t === 'b') mn++; } renderLine(); }
      info.append(h('button', { class: 'btn primary', onclick: next }, 'Nächste Aufgabe', icon('next', 18)));
    };
    job = {
      taps: (sq) => {
        if (!sel) { sel = sq; board.setShapes(shapesSel()); return; }
        const from = sel; sel = null; board.setShapes([]);
        if (from === sq) return;
        let m;
        const test = new Chess(hidden.fen());
        try { m = test.move({ from, to: sq, promotion: 'q' }); } catch { m = null; }
        if (!m) { msg.innerHTML = `<p class="muted">${from}–${sq} ist in der gedachten Stellung nicht möglich. Stell dir die Stellung nach den bisherigen Zügen vor.</p>`; return; }
        const uci = m.from + m.to + (m.promotion || '');
        const expected = pz.moves[k];
        const ok = uci === expected || uci.slice(0, 4) === expected.slice(0, 4) || (k >= pz.moves.length - 1 && test.isCheckmate());
        const mn = Math.floor((+hidden.fen().split(' ')[5]));
        line.push({ who: 'me', text: `${mn}${me === 'w' ? '.' : '…'} ${sanDe(m.san)}` });
        if (!ok) { line[line.length - 1].who = 'bad'; renderLine(); msg.innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> ist nicht die Lösung.</p>`; finish(false); return; }
        haptic(8);
        hidden.move(uciToMove(expected));
        k++;
        if (k >= pz.moves.length || hidden.isGameOver()) { renderLine(); finish(true); return; }
        const t = hidden.turn(); const r2 = hidden.move(uciToMove(pz.moves[k])); k++;
        line.push({ who: 'opp', text: `${+hidden.fen().split(' ')[5] - (t === 'b' ? 1 : 0)}${t === 'w' ? '.' : '…'} ${sanDe(r2.san)}` });
        renderLine();
        msg.innerHTML = `<p>Richtig! Der Gegner antwortet <b>${sanDe(r2.san)}</b> – die Figuren bleiben stehen. Wie geht es weiter?</p>`;
      },
    };
  }

  // ---------- Züge im Kopf ----------
  function startVisual(all) {
    const s = st.visual;
    const need = Math.max(2, Math.min(8, s.level));
    // Zugfolge: Puzzle-Züge, bei Bedarf mit Engine-freier Fortsetzung aus anderen Puzzles nicht mischen – nur lange genug nehmen
    const pz = pickFresh(all, { rating: store.puzzleState().rating, minMoves: Math.min(need, 5), seen: calcSeen('visual') });
    markCalcSeen('visual', pz.id);
    const start = new Chess(pz.fen);
    const seq = pz.moves.slice(0, need);
    // bei kurzen Puzzles mit legalen, „natürlichen“ Zügen auffüllen (Schlagzüge/Schachs bevorzugt)
    const c = new Chess(pz.fen); for (const u of seq) c.move(uciToMove(u));
    while (seq.length < need && !c.isGameOver()) {
      const ms = c.moves({ verbose: true });
      const pref = ms.filter((m) => m.captured || m.san.includes('+'));
      const m = (pref.length ? pref : ms)[Math.floor(Math.random() * (pref.length || ms.length))];
      c.move(m); seq.push(m.from + m.to + (m.promotion || ''));
    }
    // Figuren verfolgen (Startfeld -> aktuelles Feld)
    const track = new Map(); // aktuelles Feld -> Ursprungsfeld
    for (const row of start.board()) for (const p of row) if (p) track.set(p.square, p.square);
    const moved = new Set();
    const play = new Chess(pz.fen);
    const sans = [];
    for (const u of seq) {
      const m = play.move(uciToMove(u));
      sans.push({ san: m.san, color: m.color });
      const origin = track.get(m.from);
      track.delete(m.to); track.delete(m.from);
      track.set(m.to, origin); moved.add(origin);
      if (m.flags.includes('k') || m.flags.includes('q')) { // Rochade: Turm mitziehen
        const rank = m.color === 'w' ? '1' : '8';
        const [rf, rt] = m.flags.includes('k') ? ['h' + rank, 'f' + rank] : ['a' + rank, 'd' + rank];
        const ro = track.get(rf); track.delete(rf); track.set(rt, ro); moved.add(ro);
      }
      if (m.flags.includes('e')) track.delete(m.to[0] + m.from[1]);
    }
    const candidates = [...track.entries()].filter(([, o]) => moved.has(o));
    const [targetSq, origin] = candidates[Math.floor(Math.random() * candidates.length)] || [seq.at(-1).slice(2, 4), seq.at(-1).slice(0, 2)];
    const piece = start.get(origin);
    board.setOrientation(start.turn());
    board.set(start, {});
    const listEl = h('div', { class: 'calc-line' });
    const msg = h('div', { class: 'task-msg' });
    info.replaceChildren(
      h('div', { class: 'lesson-q' }, icon('eye', 18), h('b', {}, `Verfolge ${need} Züge im Kopf.`)),
      h('p', { class: 'small muted' }, 'Die Züge werden nacheinander angesagt, das Brett bleibt stehen.'), listEl, msg);
    let i = 0;
    let mn = +pz.fen.split(' ')[5];
    const announce = () => {
      if (destroyed || mode !== 'visual') return;
      if (i >= sans.length) { ask(); return; }
      const x = sans[i];
      listEl.append(h('span', { class: 'calc-mv ' + (x.color === start.turn() ? 'me' : 'opp') }, `${mn}${x.color === 'w' ? '.' : '…'} ${sanDe(x.san)}`));
      if (x.color === 'b') mn++;
      sound.move();
      i++;
      setTimeout(announce, Math.max(900, 1700 - s.level * 80));
    };
    const ask = () => {
      msg.innerHTML = `<p><b>Wo steht jetzt ${ART[piece.type]} (${piece.color === 'w' ? 'weiß' : 'schwarz'}), ${piece.type === 'q' ? 'die' : 'der'} am Anfang auf ${origin} stand?</b> Tippe das Feld an.</p>`;
      board.setShapes([{ orig: origin, brush: 'paleBlue' }]);
      job = {
        taps: (sq) => {
          job = null;
          const ok = sq === targetSq;
          const vs = st.visual;
          if (ok) { vs.solved++; vs.streak++; vs.best = Math.max(vs.best, vs.streak); if (vs.streak % 3 === 0) vs.level = Math.min(8, vs.level + 1); sound.good(); }
          else { vs.streak = 0; vs.level = Math.max(2, vs.level - 1); sound.bad(); }
          saveState(st); drawSeg();
          store.logActivity('calc');
          board.set(play, { shapes: [{ orig: targetSq, brush: 'green' }, ...(ok ? [] : [{ orig: sq, brush: 'red' }])] });
          msg.innerHTML = ok ? `<p><b style="color:var(--accent)">Richtig – ${targetSq}!</b>${st.visual.streak % 3 === 0 ? ' Nächste Stufe: ein Zug mehr.' : ''}</p>` : `<p><b style="color:var(--danger)">Nicht ganz:</b> ${ART[piece.type].replace(/^./, (x) => x.toUpperCase())} steht auf <b>${targetSq}</b>. Hier siehst du die Endstellung.</p>`;
          info.append(h('button', { class: 'btn primary', onclick: next }, 'Nächste Aufgabe', icon('next', 18)));
        },
      };
    };
    setTimeout(announce, 800);
  }

  drawSeg();
  next();
  return () => { destroyed = true; board.destroy(); };
}
