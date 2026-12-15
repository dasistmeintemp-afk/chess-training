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
      drawable: {
        enabled: true,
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
  }

  /** Stellung setzen. interactive: Farbe ('w'|'b'), die ziehen darf, oder null. */
  set(chess, { lastMove, interactive = null, shapes } = {}) {
    this.chess = chess;
    const turn = chess.turn();
    this.cg.set({
      fen: chess.fen(),
      turnColor: COLOR[turn],
      lastMove: lastMove || undefined,
      check: chess.inCheck() ? COLOR[turn] : false,
      movable: {
        color: interactive && interactive === turn ? COLOR[turn] : undefined,
        dests: interactive && interactive === turn ? destsOf(chess) : new Map(),
      },
    });
    if (!lastMove) this.cg.set({ lastMove: undefined });
    this.setShapes(shapes || []);
  }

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
    this.cg.setAutoShapes(shapes);
  }

  flip() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.cg.set({ orientation: COLOR[this.orientation] });
  }

  setOrientation(o) {
    this.orientation = o;
    this.cg.set({ orientation: COLOR[o] });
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
