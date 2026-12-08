// Meisterpartien: kommentiert durchspielen oder „Zug erraten“.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, COLOR_NAME } from '../ui.js';
import { header, MoveList, EvalBar } from '../components.js';
import { CLASSICS, getClassic, noteKey } from '../classics.js';
import { store } from '../storage.js';
import { evalPosition } from '../analysis.js';
import { winPctFor, getEngine } from '../engine.js';
import { describeMove, sentence, uciToMove } from '../explain.js';

const KEY = 'sct.classics';
const loadState = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const saveState = (s) => localStorage.setItem(KEY, JSON.stringify(s));

export function renderClassicsList(root) {
  const st = loadState();
  root.append(header('Meisterpartien', { back: '#/train' }),
    h('main', { class: 'page' },
      h('p', { class: 'muted' }, 'Lerne von den Großen der Schachgeschichte: Spiele berühmte Partien mit Kommentaren durch – oder errate die Züge des Meisters und vergleiche dein Denken mit seinem.'),
      h('div', { class: 'list' }, CLASSICS.map((g) => {
        const s = st[g.id];
        return h('a', { class: 'list-item', href: `#/classic/${g.id}` },
          h('div', { class: 'lead g-gold' }, h('span', { class: 'small' }, String(g.year))),
          h('div', { class: 'grow' }, h('b', {}, g.title),
            h('div', { class: 'muted small' }, `${g.white} – ${g.black}, ${g.event} ${g.year} · ${'●'.repeat(g.level)}${'○'.repeat(3 - g.level)}`),
            s?.best != null ? h('div', { class: 'small', style: { color: 'var(--accent)' } }, `Bestes Ergebnis beim Erraten: ${s.best} %`) : null),
          icon('next', 20, 'chev'));
      }))));
}

export function renderClassic(root, id) {
  const g = getClassic(id);
  if (!g) { location.hash = '#/classics'; return () => {}; }
  const sans = g.moves.split(' ');
  const fens = [new Chess().fen()];
  const ucis = [];
  { const c = new Chess(); for (const s of sans) { const m = c.move(s); ucis.push(m.from + m.to + (m.promotion || '')); fens.push(c.fen()); } }
  let mode = 'replay';
  let ply = 0; // Anzahl gespielter Halbzüge
  let destroyed = false;
  let guess = null; // { score, max, waiting }

  const evalBar = new EvalBar();
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: g.side, onMove });
  const ml = new MoveList({ onSelect: (i) => { if (mode === 'replay') { ply = i + 1; render(); } } });
  const info = h('div', { class: 'card' });
  const modeSeg = h('div', { class: 'seg' });
  const controls = h('div', { class: 'controls' });

  root.append(header(g.title, { back: '#/classics' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, evalBar.el, boardHost), controls),
      h('div', { class: 'side-col' },
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, `${g.white} – ${g.black} · ${g.event} ${g.year} · ${g.result}`), h('p', { class: 'small' }, g.intro), modeSeg),
        info, h('div', { class: 'card' }, ml.el))));

  function drawMode() {
    modeSeg.replaceChildren(...[['replay', 'Durchspielen'], ['guess', `Zug erraten (als ${COLOR_NAME[g.side]})`]].map(([v, l]) => h('button', { class: mode === v ? 'active' : '', onclick: () => { mode = v; start(); } }, l)));
  }

  function start() {
    drawMode();
    ply = 0;
    guess = mode === 'guess' ? { score: 0, max: 0, waiting: false } : null;
    controls.replaceChildren(...(mode === 'replay' ? [
      h('button', { class: 'btn', onclick: () => { ply = 0; render(); } }, icon('first', 20), h('span', {}, 'Anfang')),
      h('button', { class: 'btn', onclick: () => { ply = Math.max(0, ply - 1); render(); } }, icon('back', 20), h('span', {}, 'Zurück')),
      h('button', { class: 'btn', onclick: () => { ply = Math.min(sans.length, ply + 1); render(true); } }, icon('next', 20), h('span', {}, 'Weiter')),
      h('button', { class: 'btn', onclick: () => { ply = sans.length; render(); } }, icon('last', 20), h('span', {}, 'Ende')),
    ] : [h('button', { class: 'btn', onclick: () => board.flip() }, icon('flip', 20), h('span', {}, 'Drehen'))]));
    document.onkeydown = mode === 'replay' ? (e) => { if (e.key === 'ArrowRight') { ply = Math.min(sans.length, ply + 1); render(true); } else if (e.key === 'ArrowLeft') { ply = Math.max(0, ply - 1); render(); } } : null;
    render();
    if (mode === 'guess') advanceToUser();
  }

  function noteHtml(i) {
    const n = g.notes[noteKey(i)];
    return n ? `<p class="note">${n}</p>` : '';
  }

  function moveLabel(i) { return `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '…'} ${sanDe(sans[i])}`; }

  function render(withSound = false) {
    const c = new Chess(fens[ply]);
    const last = ply > 0 ? ucis[ply - 1] : null;
    if (withSound && last) playMoveSound(new Chess(fens[ply - 1]).move(uciToMove(last)));
    const interactive = mode === 'guess' && guess && !guess.waiting && ply < sans.length && c.turn() === g.side ? g.side : null;
    board.set(c, { lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : undefined, interactive });
    ml.render(sans.slice(0, ply).map((s) => ({ san: s })), ply - 1);
    if (mode === 'replay') {
      info.replaceChildren();
      if (ply === 0) info.append(h('p', {}, 'Ausgangsstellung. Klicke auf „Weiter“, um Zug für Zug durch die Partie zu gehen.'));
      else info.append(h('div', { class: 'explain-head' }, h('b', {}, moveLabel(ply - 1))), h('div', { html: noteHtml(ply - 1) || '<p class="muted">Kein Kommentar zu diesem Zug.</p>' }));
      if (ply === sans.length) info.append(h('p', {}, h('b', {}, `Ergebnis: ${g.result}`)));
    }
    updateEval(c.fen());
  }

  async function updateEval(fen) {
    const e = await evalPosition(fen, { depth: 12, multipv: 1 });
    if (!destroyed && e && fens[ply] === fen) evalBar.set(e.score);
  }

  // ---------- Zug erraten ----------
  function advanceToUser() {
    // Gegnerzüge automatisch spielen, bis der Nutzer dran ist
    const step = () => {
      if (destroyed || mode !== 'guess') return;
      if (ply >= sans.length) { finishGuess(); return; }
      const c = new Chess(fens[ply]);
      if (c.turn() === g.side) {
        guess.waiting = false;
        render();
        info.replaceChildren(h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + g.side }), h('b', {}, `Zug ${Math.floor(ply / 2) + 1}: Was spielt ${g.side === 'w' ? g.white : g.black}?`)),
          h('div', { class: 'guess-score' }, `Punkte: ${guess.score} / ${guess.max}`),
          h('div', { class: 'guess-fb' }));
        return;
      }
      ply++;
      render(true);
      setTimeout(step, 700);
    };
    guess.waiting = true;
    setTimeout(step, 400);
  }

  async function onMove({ from, to, promotion }) {
    if (mode !== 'guess' || !guess || guess.waiting) return;
    const fen = fens[ply];
    const c = new Chess(fen);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { render(); return; }
    guess.waiting = true;
    const uci = m.from + m.to + (m.promotion || '');
    const master = ucis[ply];
    const fb = info.querySelector('.guess-fb');
    board.set(c, { lastMove: [from, to] });
    playMoveSound(m);
    let pts = 0; let verdict;
    if (uci === master) { pts = 3; verdict = '<b style="color:var(--accent)">Genau wie der Meister! +3</b>'; }
    else {
      fb.innerHTML = '<p class="muted">Vergleiche mit dem Meisterzug …</p>';
      const mc = new Chess(fen); mc.move(uciToMove(master));
      const [a, b] = await Promise.all([evalPosition(c.fen(), { depth: 13, multipv: 1 }), evalPosition(mc.fen(), { depth: 13, multipv: 1 })]);
      if (destroyed || mode !== 'guess') return;
      const diff = (a && b) ? winPctFor(b.score, g.side) - winPctFor(a.score, g.side) : 99;
      if (diff <= 3) { pts = 2; verdict = '<b style="color:var(--accent)">Auch sehr stark! +2</b>'; }
      else if (diff <= 10) { pts = 1; verdict = '<b style="color:var(--gold)">Brauchbar. +1</b>'; }
      else { verdict = '<b style="color:var(--danger)">Der Meister fand Besseres.</b>'; sound.bad(); }
    }
    if (pts >= 2) sound.good();
    guess.score += pts; guess.max += 3;
    const reasons = describeMove(fen, master);
    fb.innerHTML = `<p>${verdict}</p>${uci !== master ? `<p>Dein Zug: <b>${sanDe(m.san)}</b>. ` : '<p>'}Der Meister spielte <b>${moveLabel(ply)}</b>${reasons.length && !g.notes[noteKey(ply)] ? ' – ' + sentence(reasons, 2).replace(/^./, (x) => x.toLowerCase()) : ''}</p>${noteHtml(ply)}`;
    info.querySelector('.guess-score').textContent = `Punkte: ${guess.score} / ${guess.max}`;
    // Meisterzug zeigen und weiter
    setTimeout(() => {
      if (destroyed || mode !== 'guess') return;
      ply++;
      board.set(new Chess(fens[ply]), { lastMove: [master.slice(0, 2), master.slice(2, 4)], shapes: uci !== master ? [arrow(master, 'green')] : [] });
      ml.render(sans.slice(0, ply).map((s) => ({ san: s })), ply - 1);
      updateEval(fens[ply]);
      info.append(h('button', { class: 'btn primary', onclick: (e) => { e.currentTarget.remove(); advanceToUser(); } }, ply >= sans.length ? 'Ergebnis' : 'Weiter', icon('next', 18)));
    }, uci === master ? 300 : 900);
  }

  function finishGuess() {
    const pct = guess.max ? Math.round((guess.score / guess.max) * 100) : 0;
    const st = loadState();
    st[g.id] = { best: Math.max(st[g.id]?.best || 0, pct), last: pct, at: Date.now() };
    saveState(st);
    store.logActivity('classic');
    sound.good();
    info.replaceChildren(
      h('div', { class: 'result-ico g-gold' }, icon('trophy', 32)),
      h('h2', { class: 'center' }, `${pct} % Übereinstimmung`),
      h('p', { class: 'center' }, `${guess.score} von ${guess.max} Punkten · Ergebnis der Partie: ${g.result}`),
      h('p', { class: 'center muted small' }, pct >= 80 ? 'Du denkst wie ein Meister!' : pct >= 50 ? 'Starke Leistung – viele Züge hast du gefunden.' : 'Spiele die Partie mit Kommentaren durch, um die Ideen zu verstehen.'),
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } },
        h('button', { class: 'btn', onclick: () => { mode = 'replay'; start(); } }, 'Mit Kommentaren durchspielen'),
        h('a', { class: 'btn primary', href: '#/classics' }, 'Weitere Partien')));
  }

  start();
  return () => { destroyed = true; document.onkeydown = null; getEngine().cancelAll(); board.destroy(); };
}
