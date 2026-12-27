// Schachbrett: chessground (Darstellung, Drag & Drop, Pfeile) + chess.js (Regeln).
import { Chessground } from './vendor/chessground.min.js';
import { h, icon, toast } from './ui.js';
import { store } from './storage.js';

/** @type {Record<string, 'white'|'black'>} */
const COLOR = { w: 'white', b: 'black' };

export function destsOf(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}

import { patternSquares, onBoard, keyOf, FILES, findMove } from './boardhelp.js';

/** Rochade auch per „König auf den eigenen Turm ziehen“ erlauben (Zielfeld = Turmfeld). */
function withRookCastling(chess, dests) {
  for (const m of chess.moves({ verbose: true })) {
    if (m.piece !== 'k' || !/[kq]/.test(m.flags)) continue;
    const rookSq = (m.flags.includes('k') ? 'h' : 'a') + m.from[1];
    const r = chess.get(rookSq);
    if (r && r.type === 'r' && r.color === m.color) dests.get(m.from).push(rookSq);
  }
  return dests;
}

/** Figur auf einem Feld aus der chessground-Stellung lesen. */
function pieceAt(cg, key) {
  const p = cg.state.pieces.get(key);
  return p ? { type: { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }[p.role], color: p.color === 'white' ? 'w' : 'b' } : null;
}

/** @typedef {{ orig: string, dest?: string, brush?: string, [k: string]: any }} Shape  Pfeil (mit dest) oder Kreis */

let dragHintShown = false; // Hinweis zu „nur Ziehen“ einmal je Sitzung

export class Board {
  /**
   * @param {HTMLElement} container
   * @param {{ orientation?: string, onMove?: (m: { from: string, to: string, promotion?: string }) => void, premove?: boolean, confirm?: boolean|(() => boolean) }} [opts]
   *   confirm: Zug erst nach ✓ ausführen (Standard: Einstellung „Zugbestätigung: immer“; false = nie, z. B. Analysebrett)
   */
  constructor(container, opts = {}) {
    this.container = container;
    this.opts = opts;
    this.orientation = opts.orientation || 'w';
    const s = store.settings();
    this.wrap = h('div', { class: 'board-wrap theme-' + s.theme });
    this.el = h('div', { class: 'board' });
    this.wrap.append(this.el);
    container.append(this.wrap);
    this.cg = Chessground(this.el, {
      orientation: COLOR[this.orientation],
      coordinates: s.coords,
      animation: { enabled: true, duration: s.animation },
      highlight: { lastMove: true, check: true },
      movable: { free: false, color: undefined, showDests: s.showLegal, events: { after: (o, d, meta) => this._after(o, d, meta) } },
      premovable: { enabled: false },
      draggable: { enabled: (s.moveInput || 'both') !== 'click', showGhost: true }, // Figurenbewegung: nur Tippen = kein Ziehen
      disableContextMenu: true,
      drawable: {
        // Rechtsklick-Pfeile zeichnet Board selbst (nur entlang der Bewegungsmuster der Figur)
        enabled: false,
        visible: true,
        brushes: {
          green: { key: 'g', color: '#15781B', opacity: 0.8, lineWidth: 10 },
          red: { key: 'r', color: '#882020', opacity: 0.8, lineWidth: 10 },
          blue: { key: 'b', color: '#003088', opacity: 0.8, lineWidth: 10 },
          yellow: { key: 'y', color: '#e68f00', opacity: 0.8, lineWidth: 10 },
          paleBlue: { key: 'pb', color: '#003088', opacity: 0.4, lineWidth: 15 },
          paleGreen: { key: 'pg', color: '#15781B', opacity: 0.4, lineWidth: 15 },
          paleGrey: { key: 'pgr', color: '#4a4a4a', opacity: 0.35, lineWidth: 15 },
        },
      },
    });
    // Brettgröße kann sich ändern (Layout, Drehen des Handys) -> neu berechnen,
    // sonst werden Pfeile mit falschen Koordinaten gezeichnet.
    this.resizeObs = new ResizeObserver(() => { if (!this.wrap.offsetWidth) return; this.cg.state.dom.bounds.clear(); this.cg.redrawAll(); });
    this.resizeObs.observe(this.wrap);
    this.userShapes = [];
    this._preview = null;
    // eigene Ebene für Springer-Pfeile als „L“ (chessground kann nur gerade Pfeile)
    this.lLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.lLayer.setAttribute('class', 'knight-arrows');
    this.lLayer.setAttribute('viewBox', '0 0 8 8');
    this.wrap.append(this.lLayer);
    // Figurenbewegung „nur Ziehen“: merken, auf welchem Feld der Finger zuletzt aufgesetzt hat –
    // liegt es auf dem Zielfeld, war der Zug ein Antippen (nicht erlaubt), sonst ein Ziehen
    this.el.addEventListener('pointerdown', (e) => { try { this._downSq = this.cg.getKeyAtDomPos([e.clientX, e.clientY]); } catch { this._downSq = null; } }, true);
    this._bindDrawing();
    this._bindWheel();
    this._bindTyping();
    this._bindResize();
  }

  /** Rechtsklick: Kreis (Klick) oder Pfeil (Ziehen); von einer Figur aus rastet der Pfeil nur auf
   *  Feldern ihres Bewegungsmusters ein, die beim Ziehen hervorgehoben werden.
   *  Farben wie gewohnt: Shift/Strg = rot, Alt = blau, beides = gelb. Linksklick löscht alles. */
  _bindDrawing() {
    const BR = ['green', 'red', 'blue', 'yellow'];
    let cur = null;
    const bounds = () => this.cg.state.dom.bounds();
    const asWhite = () => this.cg.state.orientation === 'white';
    const keyAt = (x, y) => {
      const b = bounds();
      let f = Math.floor(((x - b.left) / b.width) * 8); let r = 7 - Math.floor(((y - b.top) / b.height) * 8);
      if (!asWhite()) { f = 7 - f; r = 7 - r; }
      return onBoard(f, r) ? keyOf(f, r) : null;
    };
    const center = (k) => {
      const b = bounds(); let f = FILES.indexOf(k[0]); let r = +k[1] - 1;
      if (!asWhite()) { f = 7 - f; r = 7 - r; }
      return [b.left + (f + 0.5) * b.width / 8, b.top + (7 - r + 0.5) * b.height / 8];
    };
    const snap = (x, y) => {
      const exact = keyAt(x, y);
      if (exact && (exact === cur.orig || cur.targets.has(exact))) return exact;
      // nächstes erlaubtes Feld (wie beim Einrasten auf Lichess)
      let best = cur.orig; let bd = Infinity;
      for (const k of [cur.orig, ...cur.targets]) { const [cx, cy] = center(k); const d = (cx - x) ** 2 + (cy - y) ** 2; if (d < bd) { bd = d; best = k; } }
      return best;
    };
    const shapeOf = () => (cur.dest && cur.dest !== cur.orig ? { orig: cur.orig, dest: cur.dest, brush: cur.brush } : { orig: cur.orig, brush: cur.brush });
    const show = () => { this._preview = shapeOf(); this._renderShapes(); };
    const highlight = (keys) => { this._pattern = new Map([...keys].map((k) => [k, 'pattern'])); this._applyMarks(); };
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && !e.shiftKey && this.userShapes.length) { this.clearUserShapes(); return; }
      if (e.button !== 2) return;
      this.cg.state.dom.bounds.clear(); // Lage des Bretts frisch messen (nach Scrollen/Animationen)
      const orig = keyAt(e.clientX, e.clientY);
      if (!orig) return;
      e.preventDefault(); e.stopPropagation();
      const piece = pieceAt(this.cg, orig);
      const modA = e.shiftKey || e.ctrlKey; const modB = e.altKey || e.metaKey;
      cur = { orig, dest: orig, brush: BR[(modA ? 1 : 0) + (modB ? 2 : 0)], targets: patternSquares(orig, piece), piece };
      if (piece) highlight(cur.targets);
      try { this.el.setPointerCapture(e.pointerId); } catch { /* egal */ }
      show();
    }, true);
    this.el.addEventListener('pointermove', (e) => {
      if (!cur) return;
      const d = snap(e.clientX, e.clientY);
      if (d !== cur.dest) { cur.dest = d; show(); }
    });
    const end = () => {
      if (!cur) return;
      const sh = shapeOf();
      const same = (x) => x.orig === sh.orig && x.dest === sh.dest;
      const prev = this.userShapes.find(same);
      this.userShapes = this.userShapes.filter((x) => !same(x));
      if (!prev || prev.brush !== sh.brush) this.userShapes.push(sh); // gleiche Form nochmal = entfernen
      cur = null;
      highlight([]);
      this._preview = null;
      this._renderShapes();
    };
    this.el.addEventListener('pointerup', end);
    this.el.addEventListener('pointercancel', () => { cur = null; highlight([]); this._preview = null; this._renderShapes(); });
  }

  /** Mausrad über dem Brett blättert durch die Züge (wie ← →), wo die Ansicht das anbietet. */
  _bindWheel() {
    let acc = 0;
    this.wrap.addEventListener('wheel', (e) => {
      const nav = document.onkeydown;
      if (!nav || e.ctrlKey) return; // ohne Zugnavigation scrollt die Seite ganz normal
      e.preventDefault();
      acc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(acc) < 40) return; // Touchpads liefern viele kleine Schritte: erst ab einer gewissen Strecke blättern
      const key = acc > 0 ? 'ArrowRight' : 'ArrowLeft';
      acc = 0;
      nav.call(document, /** @type {any} */ ({ key, target: document.body, preventDefault() {}, stopPropagation() {} }));
    }, { passive: false });
  }

  /** Enter öffnet ein Eingabefeld: Zug eintippen (Sf3, e4, 0-0, e2e4) und mit Enter ausführen. */
  _bindTyping() {
    const canMove = () => this.chess && this.cg.state.movable.color && this.cg.state.movable.dests?.size && this.wrap.isConnected && this.wrap.offsetParent !== null;
    /** @param {KeyboardEvent} e */
    this._onKey = (e) => {
      if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/** @type {Element} */ (e.target).closest?.('input, textarea, select, button, a, [contenteditable]') || document.querySelector('.modal-wrap, .pal-wrap, .xsel-menu') || !canMove()) return;
      e.preventDefault();
      this.openMoveInput();
    };
    document.addEventListener('keydown', this._onKey);
  }

  openMoveInput() {
    if (this._moveBox) { this._moveBox.querySelector('input').focus(); return; }
    const status = h('span', { class: 'mi-status' });
    const input = h('input', { class: 'mi-input', placeholder: 'Zug eintippen – z. B. Sf3, e4, 0-0', 'aria-label': 'Zug eintippen', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done' });
    const box = h('div', { class: 'move-input' }, input, status);
    const close = () => { box.remove(); this._moveBox = null; };
    const check = () => {
      if (!this.chess) return null;
      const r = findMove(this.chess, input.value);
      const mine = r?.move && COLOR[r.move.color] === this.cg.state.movable.color && this.chess.turn() === r.move.color;
      status.textContent = !input.value.trim() ? '' : r?.ambiguous ? `mehrdeutig: ${r.ambiguous.join(', ')}` : mine ? '✓' : '–';
      box.classList.toggle('ok', !!mine);
      return mine ? r.move : null;
    };
    input.addEventListener('input', check);
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keine Tastenkürzel, solange getippt wird
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const m = check();
      if (!m) { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); return; }
      close();
      this.cg.move(m.from, m.to);
      if (this.opts.onMove) this.opts.onMove({ from: m.from, to: m.to, promotion: m.promotion });
    });
    input.addEventListener('blur', () => setTimeout(() => { if (this._moveBox === box && document.activeElement !== input) close(); }, 150));
    this.wrap.append(box);
    this._moveBox = box;
    input.focus();
  }

  /** Computer: Brettgröße per Ziehen an der unteren rechten Ecke (Doppelklick = zurücksetzen). */
  _bindResize() {
    const grip = h('div', { class: 'board-grip', title: 'Ziehen: Brett größer/kleiner · Doppelklick: zurücksetzen' });
    this.wrap.append(grip);
    const root = document.documentElement;
    const apply = (v) => { root.style.setProperty('--board-scale', String(v)); };
    apply(store.settings().boardScale || 1);
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const startW = this.wrap.getBoundingClientRect().width;
      const start = parseFloat(getComputedStyle(root).getPropertyValue('--board-scale')) || 1;
      const x0 = e.clientX; const y0 = e.clientY;
      grip.setPointerCapture(e.pointerId);
      document.body.classList.add('resizing-board');
      const move = (ev) => {
        const d = Math.max(ev.clientX - x0, ev.clientY - y0);
        apply(Math.max(0.5, Math.min(1, start * (startW + d) / startW)).toFixed(3));
      };
      const up = () => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up);
        document.body.classList.remove('resizing-board');
        store.saveSettings({ ...store.settings(), boardScale: parseFloat(getComputedStyle(root).getPropertyValue('--board-scale')) || 1 });
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
    });
    grip.addEventListener('dblclick', () => { apply(1); store.saveSettings({ ...store.settings(), boardScale: 1 }); });
  }

  /** Felder dauerhaft markieren: Map Feld → CSS-Klasse (z. B. 'hanging'). */
  setMarks(marks = new Map()) { this._marks = marks; this._applyMarks(); }

  _applyMarks() {
    const custom = new Map(this._marks || []);
    for (const [k, v] of this._pattern || []) custom.set(k, custom.has(k) ? `${custom.get(k)} ${v}` : v);
    this.cg.set({ highlight: { custom } });
  }

  clearUserShapes() { this.userShapes = []; this._renderShapes(); }

  /** Alle Formen ausgeben: gerade Pfeile und Kreise über chessground, Springer-Pfeile als „L“ selbst. */
  _renderShapes() {
    const isL = (x) => { if (!x.dest) return false; const df = Math.abs(x.orig.charCodeAt(0) - x.dest.charCodeAt(0)); const dr = Math.abs(+x.orig[1] - +x.dest[1]); return (df === 1 && dr === 2) || (df === 2 && dr === 1); };
    const autos = this._shapes || [];
    const users = [...(this.userShapes || []), ...(this._preview ? [{ ...this._preview, preview: true }] : [])];
    this.cg.setAutoShapes(autos.filter((x) => !isL(x)));
    this.cg.setShapes(users.filter((x) => !isL(x)));
    this._drawL([...autos.filter(isL), ...users.filter(isL).map((x) => ({ ...x, user: true }))]);
  }

  _drawL(list) {
    const NS = 'http://www.w3.org/2000/svg';
    const brushes = this.cg.state.drawable.brushes;
    const white = this.cg.state.orientation === 'white';
    const pt = (k) => { let f = k.charCodeAt(0) - 97; let r = +k[1] - 1; if (!white) { f = 7 - f; r = 7 - r; } return [f + 0.5, 7 - r + 0.5]; };
    const defs = new Map();
    this.lLayer.replaceChildren();
    const g = document.createElementNS(NS, 'g');
    for (const sh of list) {
      const b = brushes[sh.brush] || brushes.green;
      const id = `lh-${(sh.brush || 'green')}`;
      if (!defs.has(id)) {
        const m = document.createElementNS(NS, 'marker');
        for (const [k, v] of Object.entries({ id, orient: 'auto', markerWidth: 4, markerHeight: 4, refX: 2.05, refY: 2 })) m.setAttribute(k, String(v));
        m.innerHTML = `<path d="M0,0 V4 L3,2 Z" fill="${b.color}"/>`;
        defs.set(id, m);
      }
      const [x1, y1] = pt(sh.orig); const [x2, y2] = pt(sh.dest);
      // erst der lange Schenkel (2 Felder), dann der kurze – wie man den Springer zieht
      const longX = Math.abs(x2 - x1) > Math.abs(y2 - y1);
      const cx = longX ? x2 : x1; const cy = longX ? y1 : y2;
      // Spitze etwas vor der Feldmitte enden lassen (wie bei chessground)
      const m = 0.25; const ex = x2 - Math.sign(x2 - cx) * m; const ey = y2 - Math.sign(y2 - cy) * m;
      const path = document.createElementNS(NS, 'path');
      const w = ((b.lineWidth || 10) / 64) * (sh.preview ? 0.85 : 1);
      for (const [k, v] of Object.entries({ d: `M${x1},${y1} L${cx},${cy} L${ex},${ey}`, stroke: b.color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', opacity: b.opacity ?? 1, 'marker-end': `url(#${id})` })) path.setAttribute(k, String(v));
      if (sh.user) path.setAttribute('class', 'user');
      g.append(path);
    }
    const d = document.createElementNS(NS, 'defs');
    d.append(...defs.values());
    this.lLayer.append(d, g);
  }

  /**
   * Stellung setzen.
   * @param {import('./vendor/chess.js').Chess} chess
   * @param {{ lastMove?: string[]|null, interactive?: 'w'|'b'|string|null, shapes?: Shape[] }} [opts] interactive: Farbe, die ziehen darf, oder null
   */
  set(chess, { lastMove, interactive = null, shapes } = {}) {
    if (this._pendingConfirm && !this._restoring) this._pendingConfirm.cancel(); // neue Stellung von außen: offenen Zug verwerfen
    this._lastSet = { lastMove, interactive, shapes };
    const boardFen = chess.fen().split(' ')[0];
    const fenChanged = this._boardFen !== undefined && boardFen !== this._boardFen;
    this._boardFen = boardFen;
    this.chess = chess;
    this.wrap.dataset.fen = chess.fen(); // gezeigte Stellung (Tests warten darauf statt auf feste Zeiten)
    const turn = chess.turn();
    // Vorzug (Premove): ist der Gegner am Zug, darf man schon den nächsten Zug vormerken
    const premove = !!(this.opts.premove && interactive && interactive !== turn && store.settings().premove !== false && !chess.isGameOver());
    this.cg.set({
      fen: chess.fen(),
      turnColor: COLOR[turn],
      lastMove: /** @type {any} */ (lastMove) || undefined,
      check: chess.inCheck() ? COLOR[turn] : false,
      ...(this.opts.premove ? { premovable: { enabled: premove } } : {}),
      movable: {
        color: interactive && (interactive === turn || premove) ? COLOR[interactive] : undefined,
        dests: interactive && interactive === turn ? withRookCastling(chess, destsOf(chess)) : new Map(),
      },
    });
    if (!lastMove) this.cg.set({ lastMove: undefined });
    if (this.opts.premove && !interactive) this.cg.cancelPremove();
    if (fenChanged && this.userShapes?.length) this.clearUserShapes();
    this.setShapes(shapes || []);
    // vorgemerkten Zug ausführen, sobald man am Zug ist (ungültig gewordene Vorzüge verfallen still)
    if (this.opts.premove && interactive === turn && this.cg.state.premovable.current) setTimeout(() => this.cg.playPremove(), 0);
  }

  /**
   * Stellungseditor: Figuren frei verschieben; vom Brett gezogen = entfernt; Klick auf ein Feld setzt das gewählte Werkzeug.
   * @param {{ placement: string, onChange: (placement: string) => void, tool: () => { role: string, color: string }|'delete'|null }} o
   */
  setEditor({ placement, onChange, tool }) {
    this.editing = true;
    this.chess = null;
    delete this.wrap.dataset.fen;
    // chessground meldet „select“ verzögert (setTimeout): das Werkzeug deshalb schon beim Antippen merken –
    // sonst setzt ein schneller Wechsel in der Leiste die falsche Figur
    if (!this._edDown) {
      this._edDown = () => { this._edTool = this._edToolFn?.() || null; };
      this.el.addEventListener('pointerdown', this._edDown, true);
    }
    this._edToolFn = tool;
    this.cg.set({
      fen: placement, lastMove: undefined, check: false, turnColor: 'white',
      movable: { free: true, color: 'both', dests: new Map(), showDests: false },
      draggable: { deleteOnDropOff: true },
      events: {
        change: () => onChange(this.cg.getFen()),
        select: (key) => {
          const t = this._edTool;
          this._edTool = null;
          if (!t) return;
          const cur = this.cg.state.pieces.get(key);
          if (t === 'delete') { if (cur) this.cg.setPieces(new Map([[key, undefined]])); }
          else if (cur && cur.role === t.role && cur.color === t.color) this.cg.setPieces(new Map([[key, undefined]])); // gleiche Figur: wegnehmen
          else this.cg.setPieces(new Map([[key, /** @type {any} */ (t)]]));
          this.cg.selectSquare(null);
          onChange(this.cg.getFen());
        },
      },
    });
    this.setShapes([]);
  }
  /** Figur aus der Leiste aufs Brett ziehen (Stellungseditor) */
  dragNew(piece, e) { this.cg.dragNewPiece(/** @type {any} */ (piece), e, true); }
  /** Editor verlassen; danach mit set() wieder eine Stellung zeigen */
  leaveEditor() {
    this.editing = false;
    if (this._edDown) { this.el.removeEventListener('pointerdown', this._edDown, true); this._edDown = null; }
    this._edTool = null;
    this.cg.set({
      movable: { free: false, showDests: store.settings().showLegal },
      draggable: { deleteOnDropOff: false },
      events: { change: undefined, select: undefined },
    });
  }

  /** Vorgemerkten Zug verwerfen (z. B. beim Zurücknehmen). */
  cancelPremove() { this.cg.cancelPremove(); }

  /**
   * Freies Brett ohne Schachregeln (Kurs „Schach von null“).
   * @param {{ fen?: string, dests?: Map<string, string[]>, lastMove?: string[]|null, shapes?: Shape[] }} [opts] fen = Brettteil, dests = Feld → Zielfelder für Weiß
   */
  setFree({ fen, dests = new Map(), lastMove, shapes } = {}) {
    this.chess = null;
    this.cg.set({
      fen, turnColor: 'white', check: false, lastMove: /** @type {any} */ (lastMove) || undefined,
      movable: { color: dests.size ? 'white' : undefined, dests: /** @type {any} */ (dests) },
    });
    if (!lastMove) this.cg.set({ lastMove: undefined });
    this.setShapes(shapes || []);
  }

  setShapes(shapes) {
    // ungültige Formen (fehlender Engine-Zug o. Ä.) würden SVG-Linien mit NaN erzeugen
    const sq = (k) => typeof k === 'string' && /^[a-h][1-8]$/.test(k);
    shapes = (shapes || []).filter((x) => x && sq(x.orig) && (x.dest === undefined || sq(x.dest)));
    this._shapes = shapes;
    // Erst zeichnen, wenn das Brett sichtbar ist und eine Größe hat
    if (!this.wrap.isConnected || !this.wrap.offsetWidth) {
      if (!this._pending) {
        this._pending = true;
        requestAnimationFrame(() => { this._pending = false; this.setShapes(this._shapes); });
      }
      return;
    }
    this.cg.state.dom.bounds.clear();
    this._renderShapes();
  }

  flip() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.cg.set({ orientation: COLOR[this.orientation] });
    this._renderShapes();
  }

  setOrientation(o) {
    this.orientation = o;
    this.cg.set({ orientation: COLOR[o] });
    this._renderShapes();
  }

  /** Stellung vor dem (abgelehnten oder zurückgenommenen) Zug wiederherstellen */
  _restore() {
    this._restoring = true;
    try { if (this.chess) this.set(this.chess, this._lastSet || {}); } finally { this._restoring = false; }
  }

  /** Zugbestätigung gewünscht? (Online-Partien geben ihre Regel als Funktion mit) */
  _wantsConfirm() {
    const c = this.opts.confirm;
    if (c === false) return false;
    if (typeof c === 'function') return c();
    return (store.settings().confirmMoves || 'never') === 'always';
  }

  /** ✓/✗ über dem Brett, weg vom Zielfeld; löst mit true (bestätigt) oder false auf */
  _askConfirm(dest) {
    return new Promise((resolve) => {
      const low = (this.orientation === 'w' ? +dest[1] <= 4 : +dest[1] >= 5); // Zielfeld in der unteren Hälfte -> Leiste oben
      const done = (ok) => { bar.remove(); this._pendingConfirm = null; document.removeEventListener('keydown', key); resolve(ok); };
      const key = (e) => { if (e.key === 'Enter') { e.preventDefault(); done(true); } else if (e.key === 'Escape') { e.preventDefault(); done(false); } };
      const bar = h('div', { class: 'confirm-bar ' + (low ? 'top' : 'bottom') },
        h('button', { class: 'btn confirm-no', type: 'button', 'aria-label': 'Zug zurücknehmen', onclick: () => done(false) }, icon('x', 22), 'Zurück'),
        h('button', { class: 'btn primary confirm-yes', type: 'button', 'aria-label': 'Zug bestätigen', onclick: () => done(true) }, icon('check', 22), 'Bestätigen'));
      this._pendingConfirm = { cancel: () => done(null) };
      document.addEventListener('keydown', key);
      this.cg.set({ movable: { color: undefined } }); // solange offen: keine weiteren Züge
      this.wrap.append(bar);
    });
  }

  async _after(orig, dest, meta = {}) {
    if (this.editing) return; // Stellungseditor: Verschieben ist kein Zug
    // Figurenbewegung „nur Ziehen“: ein angetippter Zug wird zurückgenommen (Vorzüge sind bewusst gesetzt)
    if (!meta.premove && (store.settings().moveInput || 'both') === 'drag' && this._downSq === dest && this.chess) {
      this._restore();
      if (!dragHintShown) { dragHintShown = true; toast('Nur Ziehen ist eingestellt: Figur mit dem Finger aufs Zielfeld schieben (Einstellungen → Figurenbewegung).'); }
      return;
    }
    if (!this.chess) { if (this.opts.onMove) this.opts.onMove({ from: orig, to: dest }); return; }
    const piece = this.chess.get(orig);
    // König auf den eigenen Turm gezogen = Rochade (e1→h1 wird e1→g1)
    const target = this.chess.get(dest);
    if (piece?.type === 'k' && target?.type === 'r' && target.color === piece.color) dest = (dest[0] === 'h' ? 'g' : 'c') + dest[1];
    let promotion;
    if (piece && piece.type === 'p' && (dest[1] === '8' || dest[1] === '1')) {
      promotion = store.settings().autoQueen ? 'q' : await this.pickPromotion(piece.color);
      if (!promotion) { this.set(this.chess, { interactive: piece.color }); return; }
    }
    if (!meta.premove && this.opts.onMove && this._wantsConfirm()) {
      const chessBefore = this.chess;
      const ok = await this._askConfirm(dest);
      if (ok === null || this.chess !== chessBefore) return; // inzwischen neue Stellung (z. B. Zeit abgelaufen)
      if (!ok) { this._restore(); return; }
    }
    if (this.opts.onMove) this.opts.onMove({ from: orig, to: dest, promotion });
  }

  pickPromotion(color) {
    return new Promise((resolve) => {
      const c = COLOR[color];
      const overlay = h('div', { class: 'promo-overlay', onclick: (e) => { if (e.target === overlay) { overlay.remove(); resolve(null); } } },
        h('div', { class: 'cg-wrap promo-box' },
          ['q', 'r', 'b', 'n'].map((p) => h('button', {
            class: 'promo-btn',
            onclick: () => { overlay.remove(); resolve(p); },
          }, h('piece', { class: `${c} ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p]}` }))),
        ));
      this.wrap.append(overlay);
    });
  }

  destroy() { document.removeEventListener('keydown', /** @type {any} */ (this._onKey)); this.resizeObs.disconnect(); this.cg.destroy(); this.wrap.remove(); }
}

/** Pfeil-Shape von einem UCI-Zug. */
/**
 * Zugbestätigung in Online-Partien laut Einstellung: nie, nur Fernschach, online außer Bullet, immer.
 * @param {{ tc?: { mode: string, base?: number, inc?: number } }|null} g
 */
export function onlineConfirm(g) {
  const s = store.settings().confirmMoves || 'never';
  if (s === 'always') return true;
  if (s === 'never' || !g?.tc) return false;
  if (g.tc.mode === 'corr') return true;
  const bullet = (g.tc.base || 0) + 40 * (g.tc.inc || 0) < 180000; // wie bei Lichess: geschätzte Dauer unter 3 Minuten
  return s === 'online' && !bullet;
}

export function arrow(uci, brush = 'green') {
  if (!uci) return null;
  return { orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush };
}
