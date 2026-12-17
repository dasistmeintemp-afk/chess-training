// Schachbrett: chessground (Darstellung, Drag & Drop, Pfeile) + chess.js (Regeln).
import { Chessground } from './vendor/chessground.min.js';
import { h } from './ui.js';
import { store } from './storage.js';

const COLOR = { w: 'white', b: 'black' };

export function destsOf(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}

const FILES = 'abcdefgh';
const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const keyOf = (f, r) => FILES[f] + (r + 1);

/** Bewegungsmuster einer Figur (rein geometrisch, ohne Rücksicht auf andere Figuren). */
export function patternSquares(key, piece) {
  const f0 = FILES.indexOf(key[0]); const r0 = +key[1] - 1;
  const out = new Set();
  const ray = (df, dr, max = 7) => { for (let i = 1; i <= max; i++) { const f = f0 + df * i; const r = r0 + dr * i; if (!onBoard(f, r)) break; out.add(keyOf(f, r)); } };
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]]; const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  switch (piece?.type) {
    case 'n': for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) if (onBoard(f0 + df, r0 + dr)) out.add(keyOf(f0 + df, r0 + dr)); break;
    case 'b': DIAG.forEach(([a, b]) => ray(a, b)); break;
    case 'r': ORTHO.forEach(([a, b]) => ray(a, b)); break;
    case 'q': [...DIAG, ...ORTHO].forEach(([a, b]) => ray(a, b)); break;
    case 'k':
      [...DIAG, ...ORTHO].forEach(([a, b]) => ray(a, b, 1));
      if (f0 === 4 && r0 === (piece.color === 'w' ? 0 : 7)) { out.add(keyOf(2, r0)); out.add(keyOf(6, r0)); } // Rochade
      break;
    case 'p': {
      const d = piece.color === 'w' ? 1 : -1;
      if (onBoard(f0, r0 + d)) out.add(keyOf(f0, r0 + d));
      if (r0 === (piece.color === 'w' ? 1 : 6)) out.add(keyOf(f0, r0 + 2 * d));
      for (const df of [-1, 1]) if (onBoard(f0 + df, r0 + d)) out.add(keyOf(f0 + df, r0 + d)); // Schlagen
      break;
    }
    default: // leeres Feld: Linien und Springerzüge wie bisher
      [...DIAG, ...ORTHO].forEach(([a, b]) => ray(a, b));
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) if (onBoard(f0 + df, r0 + dr)) out.add(keyOf(f0 + df, r0 + dr));
  }
  return out;
}

/** Figur auf einem Feld aus der chessground-Stellung lesen. */
function pieceAt(cg, key) {
  const p = cg.state.pieces.get(key);
  return p ? { type: { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' }[p.role], color: p.color === 'white' ? 'w' : 'b' } : null;
}

export class Board {
  /**
   * @param {HTMLElement} container
   * @param {object} opts { orientation:'w'|'b', onMove: ({from,to,promotion}) => void }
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
      movable: { free: false, color: undefined, showDests: s.showLegal, events: { after: (o, d) => this._after(o, d) } },
      premovable: { enabled: false },
      draggable: { enabled: true, showGhost: true },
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
    this._bindDrawing();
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
    const highlight = (keys) => this.cg.set({ highlight: { custom: new Map([...keys].map((k) => [k, 'pattern'])) } });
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
        for (const [k, v] of Object.entries({ id, orient: 'auto', markerWidth: 4, markerHeight: 4, refX: 2.05, refY: 2 })) m.setAttribute(k, v);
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
      for (const [k, v] of Object.entries({ d: `M${x1},${y1} L${cx},${cy} L${ex},${ey}`, stroke: b.color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none', opacity: b.opacity ?? 1, 'marker-end': `url(#${id})` })) path.setAttribute(k, v);
      if (sh.user) path.setAttribute('class', 'user');
      g.append(path);
    }
    const d = document.createElementNS(NS, 'defs');
    d.append(...defs.values());
    this.lLayer.append(d, g);
  }

  /** Stellung setzen. interactive: Farbe ('w'|'b'), die ziehen darf, oder null. */
  set(chess, { lastMove, interactive = null, shapes } = {}) {
    const boardFen = chess.fen().split(' ')[0];
    const fenChanged = this._boardFen !== undefined && boardFen !== this._boardFen;
    this._boardFen = boardFen;
    this.chess = chess;
    const turn = chess.turn();
    // Vorzug (Premove): ist der Gegner am Zug, darf man schon den nächsten Zug vormerken
    const premove = !!(this.opts.premove && interactive && interactive !== turn && store.settings().premove !== false && !chess.isGameOver());
    this.cg.set({
      fen: chess.fen(),
      turnColor: COLOR[turn],
      lastMove: lastMove || undefined,
      check: chess.inCheck() ? COLOR[turn] : false,
      ...(this.opts.premove ? { premovable: { enabled: premove } } : {}),
      movable: {
        color: interactive && (interactive === turn || premove) ? COLOR[interactive] : undefined,
        dests: interactive && interactive === turn ? destsOf(chess) : new Map(),
      },
    });
    if (!lastMove) this.cg.set({ lastMove: undefined });
    if (this.opts.premove && !interactive) this.cg.cancelPremove();
    if (fenChanged && this.userShapes?.length) this.clearUserShapes();
    this.setShapes(shapes || []);
    // vorgemerkten Zug ausführen, sobald man am Zug ist (ungültig gewordene Vorzüge verfallen still)
    if (this.opts.premove && interactive === turn && this.cg.state.premovable.current) setTimeout(() => this.cg.playPremove(), 0);
  }

  /** Vorgemerkten Zug verwerfen (z. B. beim Zurücknehmen). */
  cancelPremove() { this.cg.cancelPremove(); }

  /** Freies Brett ohne Schachregeln (Kurs „Schach von null“): fen = Brettteil, dests = Map Feld -> Zielfelder für Weiß. */
  setFree({ fen, dests = new Map(), lastMove, shapes } = {}) {
    this.chess = null;
    this.cg.set({
      fen, turnColor: 'white', check: false, lastMove: lastMove || undefined,
      movable: { color: dests.size ? 'white' : undefined, dests },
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

  async _after(orig, dest) {
    if (!this.chess) { if (this.opts.onMove) this.opts.onMove({ from: orig, to: dest }); return; }
    const piece = this.chess.get(orig);
    let promotion;
    if (piece && piece.type === 'p' && (dest[1] === '8' || dest[1] === '1')) {
      promotion = store.settings().autoQueen ? 'q' : await this.pickPromotion(piece.color);
      if (!promotion) { this.set(this.chess, { interactive: piece.color }); return; }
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

  destroy() { this.resizeObs.disconnect(); this.cg.destroy(); this.wrap.remove(); }
}

/** Pfeil-Shape von einem UCI-Zug. */
export function arrow(uci, brush = 'green') {
  if (!uci) return null;
  return { orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush };
}
