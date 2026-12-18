// Woodpecker-Methode: ein fester Satz Puzzles in mehreren Durchgängen lösen, jedes Mal schneller.
// So werden taktische Muster zur Gewohnheit. Die Uhr läuft nur, während gelöst wird.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, sound, toast, modal } from '../ui.js';
import { header, progressBar } from '../components.js';
import { store, readJSON, safeSetItem } from '../storage.js';
import { solveSequence } from './puzzles.js';
import { loadPuzzleRange } from '../puzzles.js';
import { reviewFailed } from '../puzzlereview.js';

const KEY = 'sct.woodpecker';
const LEVELS = {
  easy: { label: 'Leicht', range: [-400, -100], desc: 'Unter deiner Wertung – für schnelle Mustererkennung' },
  fit: { label: 'Passend', range: [-150, 150], desc: 'Rund um deine Wertung' },
  hard: { label: 'Fordernd', range: [100, 400], desc: 'Über deiner Wertung' },
};
const SIZES = [50, 100, 200];

/** { sets: [{ id, created, size, level, minR, maxR, ids, cycles: [{ id, started, finished, elapsed, idx, ok, fail }] }], active } */
export const loadWoodpecker = () => { const w = readJSON(KEY, { sets: [] }); if (!Array.isArray(w.sets)) w.sets = []; return w; };
const saveW = (w) => safeSetItem(KEY, JSON.stringify(w));
const activeSet = (w = loadWoodpecker()) => w.sets.find((s) => s.id === w.active) || null;
const curCycle = (set) => set?.cycles?.[set.cycles.length - 1] || null;

function fmtDur(ms) {
  const s = Math.round(ms / 1000);
  const hh = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); const ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
}
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

async function createSet(size, level) {
  const rating = store.puzzleState().rating;
  const [lo, hi] = LEVELS[level].range;
  const all = await loadPuzzleRange(Math.max(400, rating + lo - 600), Math.min(2700, rating + hi + 600));
  let pool = [];
  // Bereich notfalls erweitern, bis genug Puzzles da sind
  for (let widen = 0; widen <= 600 && pool.length < size; widen += 100) {
    const min = Math.max(400, rating + lo - widen); const max = Math.min(2700, rating + hi + widen);
    pool = all.filter((p) => p.rating >= min && p.rating <= max);
  }
  const ids = pool.map((p) => [Math.random(), p.id]).sort((a, b) => a[0] - b[0]).slice(0, size).map((x) => x[1]);
  const rs = ids.map((id) => all.find((p) => p.id === id).rating);
  const set = { id: `w${Date.now()}`, created: Date.now(), size: ids.length, level, minR: Math.min(...rs), maxR: Math.max(...rs), ids, cycles: [] };
  const w = loadWoodpecker();
  w.sets = [...w.sets.filter((s) => s.id !== w.active), set].slice(-5);
  w.active = set.id;
  saveW(w);
  return set;
}

function startCycle(set) {
  const w = loadWoodpecker();
  const s = w.sets.find((x) => x.id === set.id);
  s.cycles.push({ id: s.cycles.length + 1, started: Date.now(), finished: null, elapsed: 0, idx: 0, ok: 0, fail: 0, order: s.ids.map((id) => [Math.random(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]) });
  saveW(w);
}

export function renderWoodpecker(root) {
  const main = h('main', { class: 'page narrow' });
  root.append(header('Woodpecker', { back: '#/train' }), main);
  const draw = () => {
    const set = activeSet();
    const intro = h('section', { class: 'card' },
      h('h3', {}, icon('zap', 18), 'Die Woodpecker-Methode'),
      h('p', { class: 'muted small' }, 'Ein fester Satz Puzzles wird mehrmals gelöst – jedes Mal schneller. Beim ersten Durchgang in Ruhe und gründlich, danach jeweils in etwa der halben Zeit. So werden taktische Muster zur Gewohnheit und du siehst sie in deinen Partien sofort.'));
    if (!set) {
      let size = 100; let level = 'fit';
      const segSize = h('div', { class: 'seg' }, SIZES.map((n) => h('button', { class: n === size ? 'active' : '', onclick: (e) => { size = n; [...segSize.children].forEach((b) => b.classList.toggle('active', b === e.currentTarget)); } }, `${n} Puzzles`)));
      const levelDesc = h('p', { class: 'muted small' }, LEVELS[level].desc);
      const segLevel = h('div', { class: 'seg' }, Object.entries(LEVELS).map(([k, v]) => h('button', { class: k === level ? 'active' : '', onclick: (e) => { level = k; levelDesc.textContent = v.desc; [...segLevel.children].forEach((b) => b.classList.toggle('active', b === e.currentTarget)); } }, v.label)));
      main.replaceChildren(intro, h('section', { class: 'card' }, h('h3', {}, 'Neuen Satz anlegen'),
        h('div', { class: 'section-title', style: 'margin-top:4px' }, 'Größe'), segSize,
        h('div', { class: 'section-title' }, 'Schwierigkeit'), segLevel, levelDesc,
        h('button', { class: 'btn primary big', onclick: async () => { await createSet(size, level); draw(); } }, icon('play', 18), 'Satz anlegen')));
      return;
    }
    const cyc = curCycle(set);
    const done = set.cycles.filter((c) => c.finished);
    const last = done[done.length - 1];
    const running = cyc && !cyc.finished;
    const bar = progressBar();
    if (running) bar.set(cyc.idx / set.size);
    const target = last ? Math.round(last.elapsed / 2) : null;
    main.replaceChildren(intro,
      h('section', { class: 'card' },
        h('h3', {}, `Satz: ${set.size} Puzzles · ${LEVELS[set.level]?.label || ''} (${set.minR}–${set.maxR})`),
        running ? [h('div', { class: 'muted small' }, `Durchgang ${cyc.id}: ${cyc.idx}/${set.size} gelöst · Zeit ${fmtDur(cyc.elapsed)}`), bar.el] : null,
        target ? h('p', { class: 'small' }, `Ziel für Durchgang ${done.length + 1}: unter ${fmtDur(target)} (die Hälfte von Durchgang ${last.id}).`) : null,
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn primary', onclick: () => { if (!running) startCycle(set); location.hash = '#/woodpecker/run'; } }, icon('play', 18), running ? `Weiter (${cyc.idx}/${set.size})` : `Durchgang ${set.cycles.length + 1} starten`))),
      done.length ? h('section', { class: 'card' }, h('h3', {}, 'Bisherige Durchgänge'),
        h('div', { class: 'wp-table' },
          h('div', { class: 'wp-row head' }, h('span', {}, 'Nr.'), h('span', {}, 'Zeit'), h('span', {}, 'Richtig'), h('span', {}, 'Tempo')),
          ...done.map((c, i) => h('div', { class: 'wp-row' }, h('b', {}, c.id), h('span', {}, fmtDur(c.elapsed)), h('span', {}, `${pct(c.ok, c.ok + c.fail)} %`),
            h('span', { class: 'muted small' }, i ? `${Math.round((1 - c.elapsed / done[i - 1].elapsed) * 100) >= 0 ? '−' : '+'}${Math.abs(Math.round((1 - c.elapsed / done[i - 1].elapsed) * 100))} %` : '–'))))) : null,
      h('section', { class: 'card' }, h('div', { class: 'row-btns' },
        h('button', { class: 'btn small', onclick: async () => {
          if (!(await modal('Neuen Satz anlegen?', 'Der aktuelle Satz und seine Durchgänge werden ersetzt.', [{ label: 'Abbrechen', value: false }, { label: 'Neuer Satz', value: true, class: 'primary' }]))) return;
          const w = loadWoodpecker(); w.sets = w.sets.filter((s) => s.id !== w.active); w.active = null; saveW(w); draw();
        } }, icon('refresh', 16), 'Neuen Satz anlegen'))));
  };
  draw();
}

export function renderWoodpeckerRun(root) {
  let destroyed = false;
  const set = activeSet();
  const cyc = curCycle(set);
  if (!set || !cyc || cyc.finished) { location.hash = '#/woodpecker'; return; }
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const bar = progressBar();
  const head = h('div', { class: 'wp-head' });
  const msg = h('div', { class: 'puzzle-msg' });
  const btns = h('div', { class: 'row-btns' });
  root.append(header(`Woodpecker · Durchgang ${cyc.id}`, { back: '#/woodpecker' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, head, bar.el, msg, btns))));

  const state = cyc; let all = []; let solver = null;
  // Uhr: zählt nur, solange die Seite sichtbar ist
  let tickAt = Date.now();
  const tick = () => { if (!state.finished && document.visibilityState === 'visible') state.elapsed += Date.now() - tickAt; tickAt = Date.now(); };
  const persist = () => {
    tick();
    const w = loadWoodpecker(); const s = w.sets.find((x) => x.id === set.id);
    if (s) { s.cycles[s.cycles.length - 1] = state; saveW(w); }
  };
  const drawHead = () => {
    head.replaceChildren(h('div', { class: 'wp-stats' },
      h('span', {}, h('b', {}, `${state.idx}/${set.size}`), ' Puzzles'),
      h('span', { class: 'wp-clock' }, icon('clock', 16), fmtDur(state.elapsed)),
      h('span', { class: 'muted small' }, `✓ ${state.ok} · ✗ ${state.fail}`)));
    bar.set(state.idx / set.size);
  };
  const clock = setInterval(() => { if (destroyed) return; tick(); drawHead(); }, 1000);
  const onVis = () => { tick(); if (document.visibilityState === 'hidden') persist(); };
  document.addEventListener('visibilitychange', onVis);

  function finishCycle() {
    tick();
    state.finished = Date.now();
    persist();
    const w = loadWoodpecker(); const s = w.sets.find((x) => x.id === set.id);
    const done = s.cycles.filter((c) => c.finished);
    const prev = done[done.length - 2];
    sound.good();
    msg.innerHTML = `<b style="color:var(--accent)">Durchgang ${state.id} geschafft!</b>`;
    btns.replaceChildren(
      h('div', { class: 'small', style: 'width:100%' },
        h('p', {}, `Zeit ${fmtDur(state.elapsed)} · ${pct(state.ok, state.ok + state.fail)} % richtig`),
        prev ? h('p', { class: 'muted' }, `Durchgang ${prev.id}: ${fmtDur(prev.elapsed)} · ${pct(prev.ok, prev.ok + prev.fail)} % richtig`) : null,
        h('p', { class: 'muted' }, `Ziel für den nächsten Durchgang: unter ${fmtDur(state.elapsed / 2)}. Mach vorher ein paar Tage Pause, damit sich die Muster setzen.`)),
      h('a', { class: 'btn primary', href: '#/woodpecker' }, 'Zur Übersicht'));
    drawHead();
  }

  function nextPuzzle() {
    if (destroyed) return;
    persist();
    drawHead();
    if (state.idx >= set.size) { finishCycle(); return; }
    const id = (state.order || set.ids)[state.idx];
    const pz = all.find((p) => p.id === id);
    if (!pz) { state.idx++; nextPuzzle(); return; } // Puzzle nicht mehr vorhanden
    const me = new Chess(pz.fen).turn() === 'w' ? 'b' : 'w';
    msg.innerHTML = `<span class="turn-dot ${me}"></span><b>${me === 'w' ? 'Weiß' : 'Schwarz'} am Zug</b>`;
    btns.replaceChildren(h('a', { class: 'btn small', href: '#/woodpecker' }, icon('x', 16), 'Pause'));
    let failed = false;
    solver = solveSequence({
      board, fen: pz.fen, moves: pz.moves,
      onSolved: (clean) => {
        if (failed) return;
        store.logActivity('puzzle');
        state.idx++; state.ok += clean ? 1 : 0; state.fail += clean ? 0 : 1;
        sound.good();
        setTimeout(nextPuzzle, 250); // zügig weiter: Tempo gehört zur Methode
      },
      onFail: () => {
        failed = true;
        store.logActivity('puzzle');
        reviewFailed(pz.id); // zusätzlich in die Puzzle-Wiederholung
        state.idx++; state.fail++;
        persist(); drawHead();
        const s = solver.showSolution();
        msg.innerHTML = `<b style="color:var(--danger)">Nicht ganz.</b> Lösung: <b>${s}</b>`;
        btns.replaceChildren(h('button', { class: 'btn primary', onclick: nextPuzzle }, 'Weiter', icon('next', 18)),
          h('a', { class: 'btn small', href: '#/woodpecker' }, icon('x', 16), 'Pause'));
      },
    });
  }

  loadPuzzleRange(set.minR ?? -Infinity, set.maxR ?? Infinity).then((p) => { if (destroyed) return; all = p; tickAt = Date.now(); nextPuzzle(); }).catch(() => toast('Puzzles konnten nicht geladen werden'));
  return () => { destroyed = true; clearInterval(clock); document.removeEventListener('visibilitychange', onVis); persist(); board.destroy(); };
}
