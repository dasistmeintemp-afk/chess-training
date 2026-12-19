// Stockfish-Anbindung im Web Worker (UCI-Protokoll) mit Job-Warteschlange.
import { Chess } from './vendor/chess.js';
import { serverAnalyse, serverUsable } from './serverengine.js';

export function parseInfo(line) {
  const t = line.split(' ');
  /** @type {{ multipv: number, depth: number, score: { cp?: number, mate?: number }|null, scoreStm?: any, pv: string[], nodes: number }} */
  const r = { multipv: 1, depth: 0, score: null, pv: [], nodes: 0 };
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') r.depth = +t[++i];
    else if (k === 'multipv') r.multipv = +t[++i];
    else if (k === 'nodes') r.nodes = +t[++i];
    else if (k === 'score') {
      const type = t[++i];
      const v = +t[++i];
      r.score = type === 'mate' ? { mate: v } : { cp: v };
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') return null;
    } else if (k === 'pv') { r.pv = t.slice(i + 1); break; }
  }
  return r.score && r.pv.length ? r : null;
}

/** Score von "Seite am Zug" in Weiß-Sicht umrechnen. */
export function toWhite(score, turn) {
  if (!score) return null;
  if (turn === 'w') return { ...score };
  if (score.mate !== undefined) return { mate: -score.mate };
  return { cp: -score.cp };
}

export class Engine {
  /**
   * @param {string} [url]
   * @param {number} [hash]  MB
   * @param {number} [threads]
   * @param {string|null} [fallbackUrl]
   */
  constructor(url = SINGLE_URL, hash = 32, threads = 1, fallbackUrl = null) {
    this.url = url;
    this.hash = hash;
    this.threads = threads;
    this.fallbackUrl = fallbackUrl; // falls die Mehrkern-Engine nicht startet
    /** @type {Worker} */
    this.worker = /** @type {any} */ (null); // wird in start() angelegt
    this.listeners = new Set();
    this.queue = Promise.resolve();
    this.current = null;
    this.options = {};
    this.generation = 0;
    this.lastOut = Date.now(); // letzte Ausgabe der Engine (Wächter)
    this.dead = false;         // Worker abgestürzt
    this.restarts = 0;
    this.broken = false;       // startet auch nach mehreren Versuchen nicht
    this.ready = this._start();
    this.ready.catch((e) => this._problem(`Die Engine konnte nicht starten (${e.message}).`));
  }

  /** Hinweis an die App (app.js zeigt ihn als Meldung an). */
  _problem(msg) {
    console.error('Engine:', msg);
    try { self.dispatchEvent(new CustomEvent('engine-problem', { detail: msg })); } catch { /* egal */ }
  }

  /** Abgestürzte oder hängende Engine neu starten (höchstens 3-mal). */
  _restart(reason) {
    try { this.worker.terminate(); } catch { /* egal */ }
    this.listeners.clear();
    this.options = {};
    this.current = null;
    this.dead = false;
    if (++this.restarts > 3) {
      this.broken = true;
      this._problem('Die Engine stürzt wiederholt ab. Bitte die App neu starten.');
      return;
    }
    console.warn('Engine-Neustart:', reason);
    this.ready = this._start();
    this.ready.catch((e) => this._problem(`Die Engine konnte nicht neu starten (${e.message}).`));
  }

  /** Wie waitFor, bricht aber ab, wenn die Engine abstürzt oder zu lange schweigt. */
  waitLive(pred, silenceMs = 30000) {
    return new Promise((resolve, reject) => {
      const f = (l) => { if (pred(l)) { done(); resolve(l); } };
      const iv = setInterval(() => {
        if (this.dead || Date.now() - this.lastOut > silenceMs) { done(); reject(new Error(this.dead ? 'abgestürzt' : 'antwortet nicht')); }
      }, 1000);
      const done = () => { this.listeners.delete(f); clearInterval(iv); };
      this.listeners.add(f);
    });
  }

  _start() {
    const boot = (url) => new Promise((resolve, reject) => {
      this.worker = new Worker(url);
      this.worker.onmessage = (e) => {
        this.lastOut = Date.now();
        const line = typeof e.data === 'string' ? e.data : String(e.data);
        for (const l of [...this.listeners]) l(line);
      };
      this.worker.onerror = (e) => { console.error('Engine-Fehler', e); reject(new Error('Engine-Fehler')); };
      const timer = setTimeout(() => reject(new Error('Engine startet nicht')), this.fallbackUrl ? 10000 : 60000);
      this.waitFor((l) => l === 'uciok').then(() => { clearTimeout(timer); resolve(undefined); });
      this.send('uci');
    });
    return (async () => {
      try { await boot(this.url); } catch (e) {
        if (!this.fallbackUrl) throw e;
        // Mehrkern-Engine geht hier nicht: auf die bewährte Einkern-Engine zurückfallen
        try { this.worker.terminate(); } catch { /* egal */ }
        this.listeners.clear();
        console.warn('Engine-Rückfall auf', this.fallbackUrl, e.message);
        if (this.url === MT_URL) try { localStorage.setItem(MT_FAIL_KEY, '1'); } catch { /* egal */ }
        this.url = this.fallbackUrl; this.threads = 1; this.fallbackUrl = null;
        await boot(this.url);
      }
      // ab jetzt: Absturz merken (der Wächter startet die Engine dann neu)
      this.worker.onerror = (e) => { console.error('Engine-Absturz', e); this.dead = true; };
      if (this.threads > 1) this.send(`setoption name Threads value ${this.threads}`);
      this.send(`setoption name Hash value ${this.hash}`);
      await this.isready();
    })();
  }

  /** Beschreibung für die Anzeige, z. B. „Stockfish 19 lite · 4 Kerne“. */
  get label() {
    const full = this.url.includes('engine-full');
    return `Stockfish 19${full ? '' : ' lite'}${this.threads > 1 ? ` · ${this.threads} Kerne` : ''}`;
  }

  send(cmd) { this.lastOut = Date.now(); this.worker.postMessage(cmd); }

  waitFor(pred) {
    return new Promise((res) => {
      const f = (l) => { if (pred(l)) { this.listeners.delete(f); res(l); } };
      this.listeners.add(f);
    });
  }

  async isready() { const w = this.waitLive((l) => l === 'readyok', 20000); this.send('isready'); await w; }

  setOption(name, value) {
    if (this.options[name] === value) return;
    this.options[name] = value;
    this.send(`setoption name ${name} value ${value}`);
  }

  /** Bricht laufende und wartende Suchen ab. */
  cancelAll() {
    this.generation++;
    if (this.current) this.send('stop');
  }

  stop() { if (this.current) this.send('stop'); }

  /**
   * Analysiert eine Stellung.
   * opts: fen, moves (UCI, optional), depth | movetime | infinite, multipv,
   *       options (UCI-Optionen), onInfo(lines, depth)
   * Rückgabe: { bestmove, lines:[{multipv, depth, score (Weiß-Sicht), scoreStm, pv}] } oder null bei Abbruch
   */
  analyse(opts) {
    const gen = this.generation;
    const job = async () => {
      if (this.broken) return null;
      try { await this.ready; } catch { return null; }
      if (gen !== this.generation) return null;
      try { return await run(); } catch (e) {
        // Absturz oder Hänger: Aufgabe sauber beenden, Engine neu starten, Warteschlange läuft weiter
        this._restart(e.message);
        return null;
      }
    };
    const run = async () => {
      const { fen, moves = [], depth, movetime, infinite, multipv = 1, options = {}, onInfo } = opts;
      // Seite am Zug in der Zielstellung bestimmen
      let turn = fen.split(' ')[1];
      if (moves.length) {
        const c = new Chess(fen);
        for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
        turn = c.turn();
      }
      // Standardwerte wiederherstellen, falls ein Bot sie verändert hat
      const defaults = { 'Skill Level': 20, UCI_LimitStrength: 'false' };
      for (const [k, v] of Object.entries({ ...defaults, ...options })) this.setOption(k, v);
      this.setOption('MultiPV', multipv);
      await this.isready();
      if (gen !== this.generation) return null;
      const lines = [];
      let lastEmit = 0;
      const onLine = (l) => {
        if (!l.startsWith('info') || !l.includes(' pv ')) return;
        const info = parseInfo(l);
        if (!info) return;
        info.scoreStm = info.score;
        info.score = toWhite(info.score, turn);
        lines[info.multipv - 1] = info;
        if (onInfo && gen === this.generation) {
          const now = performance.now();
          if (now - lastEmit > 120 || info.multipv === multipv) {
            lastEmit = now;
            onInfo(lines.filter(Boolean), info.depth);
          }
        }
      };
      this.listeners.add(onLine);
      this.current = job;
      this.send(moves.length ? `position fen ${fen} moves ${moves.join(' ')}` : `position fen ${fen}`);
      if (infinite) this.send('go infinite');
      else if (movetime && depth) this.send(`go depth ${depth} movetime ${movetime}`);
      else if (movetime) this.send(`go movetime ${movetime}`);
      else this.send(`go depth ${depth || 14}`);
      const bm = await this.waitLive((l) => l.startsWith('bestmove'));
      this.listeners.delete(onLine);
      this.current = null;
      const result = { bestmove: bm.split(' ')[1], lines: lines.filter(Boolean), turn };
      if (gen !== this.generation) return null;
      return result;
    };
    const p = this.queue.then(job, job);
    this.queue = p.then(() => {}, () => {});
    return p;
  }
}

// ---------- Engine-Auswahl ----------
// lite single-threaded läuft überall. Ist die Seite „cross-origin isolated“ (Server sendet COOP/COEP),
// gibt es SharedArrayBuffer und damit die Mehrkern-Engine (gleich groß, deutlich schneller).
// Die starke Engine (großes Netz, ca. 100 MB) wird nur auf Wunsch geladen und nur für Analysen genutzt.
export const SINGLE_URL = 'engine/stockfish.js';
export const MT_URL = 'engine/stockfish-mt.js';
export const FULL_URL = 'engine-full/stockfish-19.js';           // Mehrkern
export const FULL_SINGLE_URL = 'engine-full/stockfish-19-single.js'; // Einkern (z. B. Android-App)
// Merker pro Gerät (nicht synchronisiert): Mehrkern-Engine ist hier schon einmal gescheitert
const MT_FAIL_KEY = 'local.mtFailed';
const mtFailed = () => { try { return localStorage.getItem(MT_FAIL_KEY) === '1'; } catch { return false; } };
export const canMultiThread = () => typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated === true && !mtFailed();
const cores = () => Math.max(1, Math.min(navigator.hardwareConcurrency || 1, 16));
/** Gerät mit Mehrkern-Engine und mindestens 4 Kernen: Coach und Analyse rechnen tiefer. */
export const strongDevice = () => canMultiThread() && cores() >= 4;
/** Analysetiefe „Automatisch“: so tief, wie das Gerät in vertretbarer Zeit schafft. */
export const autoAnalysisDepth = () => (serverUsable() ? 20 : strongDevice() ? 18 : 15);
/** Tiefe für die Coach-Bewertungen */
export const coachDepth = () => (serverUsable() ? 18 : strongDevice() ? 16 : 13);
const bigDevice = () => cores() >= 8 && (navigator.deviceMemory || 8) >= 8;
let fullReady = false;
/** Wird gesetzt, sobald die starke Engine auf dem Gerät verfügbar ist (siehe js/fullengine.js). */
export function setFullEngineReady(ok) {
  if (fullReady === ok) return;
  fullReady = ok;
  // laufende Analyse-Engine neu erzeugen, damit sie die passende Variante nutzt
  if (pool.analysis) { pool.analysis.terminate(); delete pool.analysis; }
}
export const fullEngineActive = () => fullReady;

/**
 * Rechnet über die Server-Engine, wenn sie erreichbar ist, sonst mit der Engine im Gerät
 * (die erst bei Bedarf gestartet wird). Gegner-Züge (Spielstärke-Optionen) bleiben immer im Gerät.
 */
class HybridEngine {
  constructor(makeLocal) { this.makeLocal = makeLocal; this._local = null; this.ctrls = new Set(); }
  get local() { return this._local || (this._local = this.makeLocal()); }
  get label() { return serverUsable() ? 'Stockfish 19 · Server' : this.local.label; }
  async analyse(opts) {
    if (serverUsable() && !opts.infinite && !opts.moves?.length && !opts.options) {
      const ctrl = new AbortController();
      this.ctrls.add(ctrl);
      try {
        // Analysebrett: erst eine schnelle Antwort zeigen, dann die tiefe
        if (opts.onInfo && (opts.depth || 0) > 14) {
          const quick = await serverAnalyse({ ...opts, depth: 14, movetime: 400 }, ctrl.signal);
          if (quick === null) return null;
          if (quick) opts.onInfo(quick.lines, quick.lines[0]?.depth || 14);
        }
        const r = await serverAnalyse(opts, ctrl.signal);
        if (r !== undefined) return r;
      } finally { this.ctrls.delete(ctrl); }
      if (ctrl.signal.aborted) return null;
    }
    return this.local.analyse(opts);
  }
  cancelAll() { for (const c of this.ctrls) c.abort(); this.ctrls.clear(); this._local?.cancelAll(); }
  stop() { this._local?.stop(); }
  terminate() { try { this._local?.cancelAll(); this._local?.worker?.terminate(); } catch { /* egal */ } this._local = null; }
}

// Mehrere unabhängige Engines (je ein Web Worker):
// 'main' für Gegner und Analysebrett, 'coach' für die Bewertungen im Coach-Modus, 'analysis' für Partieanalysen.
const pool = {};
export function getEngine(name = 'main') {
  if (pool[name]) return pool[name];
  // Coach, Analysen und Übersicht dürfen den Server nutzen; 'main' (Gegner, Puzzles …) bleibt im Gerät
  if (name === 'coach' || name === 'analysis' || name.startsWith('quick')) return (pool[name] = new HybridEngine(() => localEngine(name)));
  return (pool[name] = localEngine(name));
}

function localEngine(name) {
  const mt = canMultiThread() && cores() > 1;
  const threads = !mt ? 1 : name === 'coach' ? Math.min(4, Math.max(1, cores() - 2)) : Math.min(name === 'analysis' ? 6 : 4, Math.max(1, cores() - 1));
  if (name === 'analysis' && fullEngineActive()) {
    return mt
      ? new Engine(FULL_URL, bigDevice() ? 128 : 64, Math.max(1, threads), MT_URL)
      : new Engine(FULL_SINGLE_URL, 64, 1, SINGLE_URL);
  }
  const hash = name === 'coach' || name.startsWith('quick') ? 16 : bigDevice() ? 64 : 32;
  return mt ? new Engine(MT_URL, hash, threads, SINGLE_URL) : new Engine(SINGLE_URL, hash, 1);
}

/**
 * Engines für die schnelle Partie-Übersicht: mit Mehrkern-Engine eine (sie nutzt die Kerne selbst),
 * sonst bis zu drei Einkern-Engines parallel (z. B. Android-App, Browser ohne Isolation).
 */
export function quickEngines() {
  // Server: mehrere Anfragen gleichzeitig (er verteilt sie auf seine Prozesse)
  if (serverUsable()) { const e = getEngine('quick0'); return [e, e, e, e]; }
  if (canMultiThread() && cores() > 1) return [getEngine('main')];
  const n = Math.max(1, Math.min(3, cores() - 1));
  return Array.from({ length: n }, (_, i) => getEngine(i ? `quick${i}` : 'main'));
}

/** Laufende Übersichts-Analysen abbrechen (nur vorhandene Engines, startet keine neuen). */
export function cancelQuick() {
  for (const [name, e] of Object.entries(pool)) if (name === 'main' || name.startsWith('quick')) e.cancelAll();
}

// ---------- Bewertungs-Hilfen ----------

/** Gewinnwahrscheinlichkeit für Weiß in % (Lichess-Formel). */
export function winPctWhite(score) {
  if (!score) return 50;
  if (score.mate !== undefined) {
    if (score.mate === 0) return 50;
    return score.mate > 0 ? 100 : 0;
  }
  const cp = Math.max(-1500, Math.min(1500, score.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function winPctFor(score, color) {
  const w = winPctWhite(score);
  return color === 'w' ? w : 100 - w;
}

/** Score als Text in Weiß-Sicht, z.B. "+1.25" oder "#3" / "#-2". */
/** Ab dieser Wertung meldet Stockfish einen Gewinn laut Endspiel-Datenbank (20000 minus Halbzüge) */
export const TB_CP = 19000;

/**
 * Ergebnis laut Endspiel-Datenbank (nur Server-Engine mit Syzygy, höchstens 5 Steine), sonst null.
 * @param {string} fen
 * @param {{ tb?: boolean, lines?: { score: { cp?: number, mate?: number } }[] }|null|undefined} r
 */
export function tablebaseVerdict(fen, r) {
  if (!r?.tb || !r.lines?.[0]) return null;
  if ((fen.split(' ')[0].match(/[a-z]/gi) || []).length > 5) return null;
  const s = r.lines[0].score;
  const win = (w) => (w ? 'Weiß gewinnt' : 'Schwarz gewinnt');
  if (s.mate !== undefined) return s.mate === 0 ? null : win(s.mate > 0);
  if (Math.abs(s.cp || 0) >= TB_CP) return win((s.cp || 0) > 0);
  if (Math.abs(s.cp || 0) <= 2) return 'Remis';
  return null;
}

export function formatScore(score) {
  if (!score) return '–';
  if (score.mate !== undefined) return score.mate === 0 ? '#' : (score.mate > 0 ? '#' : '#-') + Math.abs(score.mate);
  if (Math.abs(score.cp) >= TB_CP) return score.cp > 0 ? '+TB' : '−TB'; // Gewinn laut Endspiel-Datenbank
  const v = score.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(2);
}

/** Score für den Bewertungsbalken in Bauerneinheiten (gekappt). */
export function scoreToBar(score) {
  if (!score) return 50;
  return winPctWhite(score);
}
