// Brettvision: Koordinaten-Training (Feld finden / Feld benennen) auf Zeit.
import { Board } from '../board.js';
import { h, icon, sound, haptic, fmtTime } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';

const KEY = 'sct.vision';
const FILES = 'abcdefgh';
const randSq = () => FILES[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8));

export function renderVision(root) {
  let mode = 'find'; let color = 'w'; let coords = false;
  let running = false; let target = null; let score = 0; let errors = 0; let left = 30000; let timer = null;
  const best = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  board.cg.set({ fen: '8/8/8/8/8/8/8/8', movable: { color: undefined }, draggable: { enabled: false }, selectable: { enabled: false }, drawable: { enabled: false }, coordinates: false });
  // eigene Tipp-Erkennung (chessground meldet Klicks auf leere Felder nicht zuverlässig)
  board.el.addEventListener('pointerdown', (e) => {
    const r = board.el.getBoundingClientRect();
    const fx = Math.floor(((e.clientX - r.left) / r.width) * 8); const fy = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (fx < 0 || fx > 7 || fy < 0 || fy > 7) return;
    const sq = board.orientation === 'w' ? FILES[fx] + (8 - fy) : FILES[7 - fx] + (fy + 1);
    onSelect(sq);
  });
  board.cg.redrawAll();
  const bigTarget = h('div', { class: 'vision-target' });
  const opts = h('div', { class: 'vision-opts' });
  const status = h('div', { class: 'vision-status' });
  const ctrl = h('div', { class: 'card' });

  root.append(header('Brettvision', { back: '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, status, h('div', { class: 'board-row' }, boardHost), bigTarget, opts),
      h('div', { class: 'side-col' }, ctrl)));

  const seg = (list, get, set) => h('div', { class: 'seg' }, list.map(([v, l]) => h('button', { class: get() === v ? 'active' : '', onclick: () => { if (running) return; set(v); drawCtrl(); } }, l)));
  function drawCtrl() {
    const b = best();
    const k = `${mode}-${color}-${coords ? 'c' : 'n'}`;
    ctrl.replaceChildren(
      h('h3', {}, icon('target', 18), 'Koordinaten-Training'),
      h('p', { class: 'small' }, 'Wer die Felder blind kennt, rechnet schneller und liest Notation mühelos. 30 Sekunden pro Runde – so viele Treffer wie möglich.'),
      seg([['find', 'Feld finden'], ['name', 'Feld benennen']], () => mode, (v) => { mode = v; }),
      seg([['w', 'Weiß unten'], ['b', 'Schwarz unten']], () => color, (v) => { color = v; board.setOrientation(v); }),
      seg([[false, 'Ohne Koordinaten'], [true, 'Mit Koordinaten']], () => coords, (v) => { coords = v; board.cg.set({ coordinates: v }); board.cg.redrawAll(); }),
      h('p', { class: 'muted small' }, `Rekord in diesem Modus: ${b[k] ?? '–'}`),
      h('button', { class: 'btn primary big', onclick: start, disabled: running }, icon('play', 18), running ? 'Läuft …' : 'Start'));
  }

  function next() {
    let t; do { t = randSq(); } while (t === target);
    target = t;
    board.cg.setAutoShapes(mode === 'name' ? [{ orig: target, brush: 'green' }] : []);
    bigTarget.textContent = mode === 'find' ? target : '';
    opts.replaceChildren();
    if (mode === 'name') {
      const set = new Set([target]);
      while (set.size < 4) set.add(randSq());
      const arr = [...set].sort(() => Math.random() - 0.5);
      opts.append(...arr.map((sq) => h('button', { class: 'btn', onclick: () => answer(sq) }, sq)));
    }
  }

  function onSelect(key) { if (running && mode === 'find') answer(key); }

  function answer(sq) {
    if (!running) return;
    if (sq === target) { score++; haptic(8); sound.move(); flash(true); }
    else { errors++; left -= 2000; sound.bad(); flash(false); board.cg.setAutoShapes([{ orig: target, brush: 'red' }]); }
    drawStatus();
    setTimeout(() => { if (running) next(); }, sq === target ? 0 : 450);
  }

  function flash(ok) { board.wrap.classList.remove('flash-good', 'flash-bad'); void board.wrap.offsetWidth; board.wrap.classList.add(ok ? 'flash-good' : 'flash-bad'); }

  function drawStatus() { status.replaceChildren(h('b', {}, `${score} Treffer`), h('span', { class: 'muted' }, errors ? ` · ${errors} Fehler (−2 s)` : ''), h('span', { class: 'clock running' }, fmtTime(Math.max(0, left)))); }

  function start() {
    running = true; score = 0; errors = 0; left = 30000; target = null;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    drawCtrl(); drawStatus(); next();
    let last = Date.now();
    clearInterval(timer);
    timer = setInterval(() => {
      const now = Date.now(); left -= now - last; last = now;
      if (left <= 0) end(); else drawStatus();
    }, 100);
  }

  function end() {
    running = false; clearInterval(timer); left = 0; drawStatus();
    board.cg.setAutoShapes([]); bigTarget.textContent = ''; opts.replaceChildren();
    const b = best(); const k = `${mode}-${color}-${coords ? 'c' : 'n'}`;
    const rec = score > (b[k] || 0);
    if (rec) { b[k] = score; localStorage.setItem(KEY, JSON.stringify(b)); }
    store.logActivity('vision');
    sound.end();
    drawCtrl();
    ctrl.prepend(h('div', { class: 'vision-result' }, h('b', {}, `${score} Treffer${errors ? `, ${errors} Fehler` : ''}`), rec ? h('span', { style: { color: 'var(--accent)' } }, ' · Neuer Rekord!') : null));
  }

  drawCtrl(); drawStatus();
  return () => { clearInterval(timer); board.destroy(); };
}
