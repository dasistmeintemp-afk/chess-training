// Server-Engine: natives Stockfish als Prozess-Pool für angemeldete Nutzer.
//
// Umgebungsvariablen:
//   ENGINE_THREADS=…     Kerne für die Engine insgesamt (Standard: die Hälfte der Kerne, mindestens 1; 0 = aus)
//   ENGINE_HASH_MB=256   Arbeitsspeicher (Hash) für alle Engine-Prozesse zusammen
//   ENGINE_MAX_DEPTH=22  höchste erlaubte Suchtiefe pro Anfrage
//   ENGINE_MAX_MS=3000   höchste Rechenzeit pro Anfrage
//   STOCKFISH_PATH=…     eigenes Programm (Standard: passende Variante aus /usr/local/bin, siehe Dockerfile)
//   STOCKFISH_ARGS=…     Argumente dafür (durch Leerzeichen getrennt)
//   Endspiel-Datenbank: siehe tablebase.mjs (SyzygyPath wird gesetzt, sobald sie vollständig ist)
//
// API (Authorization: Bearer <token>):
//   GET  /api/engine                                  -> { available, name, threads, processes, maxDepth, maxMs, tablebase }
//   POST /api/engine/eval { fen, depth, multipv, movetime } -> { bestmove, tbhits, lines: [{ multipv, depth, scoreStm, pv }] }
//   POST /api/engine/tb { fen }                       -> { result, moves: [{ uci, result }] } laut Endspiel-Datenbank
//        (result aus Sicht der Seite am Zug: win/draw/loss; Züge bestes zuerst; 409, wenn die Stellung nicht drin ist)
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';

const int = (v, min, max, def) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };

/** Ab hier meldet Stockfish einen Datenbank-Gewinn (20000, je nach Version minus Halbzüge) */
const TB_CP = 19000;
/**
 * Ergebnis eines Zugs laut Endspiel-Datenbank aus Sicht der ziehenden Seite (null: unklar).
 * @param {{ cp?: number, mate?: number }|null} sc
 */
export function tbClass(sc) {
  if (!sc) return null;
  if (sc.mate !== undefined) return sc.mate > 0 ? 'win' : 'loss';
  const cp = sc.cp || 0;
  if (cp >= TB_CP) return 'win';
  if (cp <= -TB_CP) return 'loss';
  if (Math.abs(cp) <= 2) return 'draw'; // auch „verfluchter“ Gewinn (50-Züge-Regel) zählt als Remis
  return null;
}
/** Steine auf dem Brett und Rochaderechte (die Datenbank kennt keine Rochade) */
export const tbEligible = (fen) => (fen.split(' ')[0].match(/[a-z]/gi) || []).length <= 5 && fen.split(' ')[2] === '-';

/** Strenge FEN-Prüfung: nur gültige Zeichen und Aufbau – verhindert auch eingeschleuste UCI-Befehle. */
export function validFen(fen) {
  if (typeof fen !== 'string' || fen.length > 100) return false;
  const m = /^([pnbrqkPNBRQK1-8]+(?:\/[pnbrqkPNBRQK1-8]+){7}) ([wb]) (-|K?Q?k?q?) (-|[a-h][36]) (\d{1,3}) (\d{1,4})$/.exec(fen);
  if (!m || m[3] === '') return false;
  const rows = m[1].split('/');
  for (const r of rows) {
    let n = 0;
    for (const ch of r) n += /\d/.test(ch) ? +ch : 1;
    if (n !== 8) return false;
  }
  const count = (p) => (m[1].match(new RegExp(p, 'g')) || []).length;
  if (count('K') !== 1 || count('k') !== 1) return false;
  if (/[pP]/.test(rows[0]) || /[pP]/.test(rows[7])) return false; // Bauern auf der Grundreihe
  if (count('[PNBRQ]') > 15 || count('[pnbrq]') > 15) return false;
  return true;
}

/** Passendes Stockfish-Programm für diesen Prozessor (AVX2 oder SSE4.1). */
function findBinary() {
  if (process.env.STOCKFISH_PATH) return { cmd: process.env.STOCKFISH_PATH, args: (process.env.STOCKFISH_ARGS || '').split(' ').filter(Boolean) };
  let flags = '';
  try { flags = readFileSync('/proc/cpuinfo', 'utf8'); } catch { /* kein Linux */ }
  const candidates = [];
  if (/\bavx2\b/.test(flags) && /\bbmi\b|\bbmi1\b/.test(flags)) candidates.push('/usr/local/bin/stockfish-avx2');
  candidates.push('/usr/local/bin/stockfish-sse41', '/usr/local/bin/stockfish', '/usr/bin/stockfish', '/usr/games/stockfish');
  const cmd = candidates.find((p) => existsSync(p));
  return cmd ? { cmd, args: [] } : null;
}

/** Ein Stockfish-Prozess: nimmt nacheinander Aufgaben an. */
class Proc {
  /** @param {any} bin @param {number} threads @param {number} hash @param {Function} onDead @param {() => string|null} [syzygyPath] */
  constructor(bin, threads, hash, onDead, syzygyPath = () => null) {
    this.syzygyPath = syzygyPath; this.sp = '';
    this.bin = bin; this.threads = threads; this.hash = hash; this.onDead = onDead;
    this.busy = false; this.listeners = new Set(); this.buf = '';
    this.child = spawn(bin.cmd, bin.args, { stdio: ['pipe', 'pipe', 'ignore'] });
    this.child.on('error', () => this.die());
    this.child.on('exit', () => this.die());
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1);
        for (const f of [...this.listeners]) f(line);
      }
    });
    this.ready = this.init();
  }
  send(cmd) { if (!this.dead) this.child.stdin.write(cmd + '\n'); }
  wait(pred, ms) {
    return new Promise((ok, fail) => {
      const t = setTimeout(() => { this.listeners.delete(f); fail(new Error('Zeitüberschreitung')); }, ms);
      const f = (l) => { if (pred(l)) { clearTimeout(t); this.listeners.delete(f); ok(l); } };
      this.listeners.add(f);
    });
  }
  async init() {
    const ok = this.wait((l) => l === 'uciok', 15000); this.send('uci'); await ok;
    this.send(`setoption name Threads value ${this.threads}`);
    this.send(`setoption name Hash value ${this.hash}`);
    const r = this.wait((l) => l === 'readyok', 15000); this.send('isready'); await r;
  }
  die() {
    if (this.dead) return;
    this.dead = true;
    try { this.child.kill('SIGKILL'); } catch { /* egal */ }
    this.onDead(this);
  }
  /** Eine Stellung rechnen. cancel(): Suche vorzeitig beenden (Anfrage abgebrochen). */
  async run({ fen, moves = [], depth, multipv, movetime }, job) {
    await this.ready;
    this.send(`setoption name MultiPV value ${multipv}`);
    // Endspiel-Datenbank: Pfad setzen, sobald sie da ist (oder wieder weg)
    const sp = this.syzygyPath() || '';
    if (sp !== this.sp) { this.send(`setoption name SyzygyPath value ${sp || '<empty>'}`); this.sp = sp; }
    const r = this.wait((l) => l === 'readyok', 10000); this.send('isready'); await r;
    const lines = [];
    let tbhits = 0;
    const onInfo = (l) => {
      if (!l.startsWith('info ')) return;
      const tb = / tbhits (\d+)/.exec(l);
      if (tb) tbhits = Math.max(tbhits, +tb[1]);
      if (!l.includes(' pv ') || l.includes('bound')) return;
      const t = l.split(' ');
      /** @type {{ multipv: number, depth: number, scoreStm: { cp?: number, mate?: number }|null, pv: string[] }} */
      const x = { multipv: 1, depth: 0, scoreStm: null, pv: [] };
      for (let i = 1; i < t.length; i++) {
        if (t[i] === 'depth') x.depth = +t[++i];
        else if (t[i] === 'multipv') x.multipv = +t[++i];
        else if (t[i] === 'score') { const k = t[++i]; const v = +t[++i]; x.scoreStm = k === 'mate' ? { mate: v } : { cp: v }; }
        else if (t[i] === 'pv') { x.pv = t.slice(i + 1, i + 31); break; }
      }
      if (x.scoreStm && x.pv.length && x.multipv >= 1 && x.multipv <= multipv) lines[x.multipv - 1] = x;
    };
    this.listeners.add(onInfo);
    job.stop = () => this.send('stop');
    try {
      const done = this.wait((l) => l.startsWith('bestmove'), movetime + 20000);
      this.send(`position fen ${fen}${moves.length ? ` moves ${moves.join(' ')}` : ''}`);
      this.send(`go depth ${depth} movetime ${movetime}`);
      const bm = await done;
      return { bestmove: bm.split(' ')[1] || null, tbhits, lines: lines.filter(Boolean) };
    } finally {
      this.listeners.delete(onInfo);
      job.stop = null;
    }
  }
}

/** @param {{ send: Function, readBody: Function, syzygyPath?: () => string|null }} deps */
export function createEngineService({ send, readBody, syzygyPath = () => null }) {
  const cores = os.availableParallelism?.() || os.cpus().length || 1;
  const THREADS = int(process.env.ENGINE_THREADS, 0, 256, Math.max(1, Math.floor(cores / 2)));
  const HASH = int(process.env.ENGINE_HASH_MB, 16, 16384, 256);
  const MAX_DEPTH = int(process.env.ENGINE_MAX_DEPTH, 8, 40, 22);
  const MAX_MS = int(process.env.ENGINE_MAX_MS, 200, 30000, 3000);
  const bin = THREADS > 0 ? findBinary() : null;
  // Wenige Kerne: ein Prozess mit allen Threads. Viele: mehrere Prozesse, damit mehrere Nutzer bzw. die
  // Partieanalyse (viele Stellungen) parallel rechnen.
  const N = THREADS <= 2 ? 1 : Math.min(4, Math.floor(THREADS / 2));
  const perThreads = Math.max(1, Math.floor(THREADS / Math.max(1, N)));
  const perHash = Math.max(16, Math.floor(HASH / Math.max(1, N)));
  const procs = [];
  let restarts = 0;
  const queue = [];        // wartende Aufgaben (interaktiv: Coach, Analysebrett)
  const background = [];   // Hintergrund (Partieanalysen auf dem Server) – nur, wenn nichts Interaktives wartet
  const stats = { jobs: 0, ms: 0, background: 0 };
  const perUser = new Map(); // Nutzer -> laufende + wartende Aufgaben
  const MAX_PER_USER = Math.max(4, N * 3);
  const MAX_QUEUE = 200;

  const spawnProc = () => {
    const p = new Proc(bin, perThreads, perHash, (dead) => {
      const i = procs.indexOf(dead); if (i >= 0) procs.splice(i, 1);
      if (dead.job) { dead.job.fail(new Error('Engine abgestürzt')); dead.job = null; }
      if (++restarts <= 20) setTimeout(() => { spawnProc(); pump(); }, 500); else console.error('Server-Engine: zu viele Abstürze, abgeschaltet');
    }, syzygyPath);
    p.ready.catch((e) => { console.error('Server-Engine startet nicht:', e.message); p.die(); });
    procs.push(p);
  };
  /** Prozesse starten – erst nachdem der Server die Root-Rechte abgegeben hat. */
  function start() {
    if (bin) {
      for (let i = 0; i < N; i++) spawnProc();
      console.log(`Server-Engine: ${bin.cmd} · ${THREADS} Threads in ${N} Prozess(en) · Hash ${HASH} MB`);
    } else console.log(THREADS > 0 ? 'Server-Engine: kein Stockfish gefunden – Analysen laufen auf den Geräten' : 'Server-Engine: ausgeschaltet (ENGINE_THREADS=0)');
  }

  const available = () => procs.length > 0;

  function pump() {
    for (const p of procs) {
      if (p.busy || p.dead || (!queue.length && !background.length)) continue;
      const job = queue.length ? queue.shift() : background.shift();
      if (job.cancelled) { pump(); return; }
      p.busy = true; p.job = job;
      const t0 = Date.now();
      p.run(job.params, job).then((r) => { stats.jobs++; stats.ms += Date.now() - t0; if (job.bg) stats.background++; job.ok(r); }, (e) => { job.fail(e); if (!p.dead && /Zeitüberschreitung/.test(e.message)) p.die(); })
        .finally(() => { p.busy = false; p.job = null; pump(); });
    }
  }

  function submit(user, params, res) {
    return new Promise((ok, fail) => {
      const n = perUser.get(user.id) || 0;
      if (n >= MAX_PER_USER || queue.length >= MAX_QUEUE) { fail(Object.assign(new Error('Server-Engine ausgelastet'), { status: 429 })); return; }
      perUser.set(user.id, n + 1);
      const release = () => { const m = (perUser.get(user.id) || 1) - 1; if (m > 0) perUser.set(user.id, m); else perUser.delete(user.id); };
      /** @type {{ params: any, cancelled: boolean, stop: (() => void)|null, ok: Function, fail: Function }} */
      const job = { params, cancelled: false, stop: null, ok: (r) => { release(); ok(r); }, fail: (e) => { release(); fail(e); } };
      // Anfrage abgebrochen (Nutzer hat weitergezogen): aus der Warteschlange nehmen bzw. Suche beenden
      // Verbindung vorzeitig zu (Nutzer hat weitergezogen): aus der Warteschlange nehmen bzw. Suche beenden
      res.once('close', () => { if (!res.writableEnded) { job.cancelled = true; job.stop?.(); } });
      queue.push(job);
      pump();
    });
  }

  /** true, wenn die Anfrage behandelt wurde */
  async function handle(req, res, path, user) {
    if (path === '/api/engine' && req.method === 'GET') {
      return send(res, 200, { available: available(), name: 'Stockfish 19', threads: available() ? THREADS : 0, processes: procs.length, maxDepth: MAX_DEPTH, maxMs: MAX_MS, tablebase: !!syzygyPath() }), true;
    }
    if (path === '/api/engine/eval' && req.method === 'POST') {
      if (!available()) return send(res, 503, { error: 'Keine Server-Engine verfügbar' }), true;
      const b = await readBody(req, 4096);
      const fen = String(b.fen || '').trim();
      if (!validFen(fen)) return send(res, 400, { error: 'Ungültige Stellung' }), true;
      const params = {
        fen,
        depth: int(b.depth, 1, MAX_DEPTH, Math.min(18, MAX_DEPTH)),
        multipv: int(b.multipv, 1, 5, 1),
        movetime: int(b.movetime, 50, MAX_MS, MAX_MS),
      };
      try {
        const r = await submit(user, params, res);
        if (!res.writableEnded && !res.destroyed) send(res, 200, r);
      } catch (e) {
        if (!res.headersSent && !res.destroyed) send(res, e.status || 503, { error: e.message });
      }
      return true;
    }
    if (path === '/api/engine/tb' && req.method === 'POST') {
      if (!available() || !syzygyPath()) return send(res, 503, { error: 'Keine Endspiel-Datenbank auf dem Server' }), true;
      const b = await readBody(req, 2048);
      const fen = String(b.fen || '').trim();
      if (!validFen(fen)) return send(res, 400, { error: 'Ungültige Stellung' }), true;
      if (!tbEligible(fen)) return send(res, 409, { error: 'Mehr als 5 Steine oder Rochade möglich' }), true;
      try {
        // Tiefe 1 reicht: Stockfish bewertet die Züge an der Wurzel direkt aus der Datenbank
        const r = await submit(user, { fen, depth: 1, multipv: 100, movetime: 2000 }, res);
        if (res.writableEnded || res.destroyed) return true;
        const moves = r.lines.map((l) => ({ uci: l.pv[0], result: tbClass(l.scoreStm) }));
        if (!r.tbhits || !moves.length || moves.some((m) => !m.result)) return send(res, 409, { error: 'Stellung nicht in der Datenbank' }), true;
        const order = { win: 0, draw: 1, loss: 2 };
        // stabil nach Ergebnis sortieren; innerhalb gleicher Ergebnisse bleibt Stockfishs Reihenfolge (kürzester Gewinn, zähester Widerstand)
        moves.sort((a, b2) => order[a.result] - order[b2.result]);
        send(res, 200, { result: moves[0].result, moves });
      } catch (e) {
        if (!res.headersSent && !res.destroyed) send(res, e.status || 503, { error: e.message });
      }
      return true;
    }
    return false;
  }

  const MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
  /**
   * Hintergrund-Analyse einer Partie (für server/analysis.mjs): jede Stellung nach 0…n Zügen.
   * Liefert pro Stellung { bestmove, lines } (Wertung aus Sicht der Seite am Zug) oder wirft bei Fehlern.
   */
  function analysePositions({ startFen, moves, depth, movetime, multipv = 2 }, onProgress) {
    if (!available()) return Promise.reject(new Error('Keine Server-Engine'));
    if (!validFen(startFen) || !Array.isArray(moves) || moves.length > 600 || !moves.every((m) => MOVE_RE.test(m))) return Promise.reject(new Error('Ungültige Partie'));
    let done = 0;
    const one = (i) => new Promise((ok, fail) => {
      const job = { bg: true, params: { fen: startFen, moves: moves.slice(0, i), depth: Math.min(depth, MAX_DEPTH), multipv, movetime: Math.min(movetime || MAX_MS, MAX_MS) }, cancelled: false, stop: null,
        ok: (r) => { done++; onProgress?.(done, moves.length + 1); ok(r); }, fail };
      background.push(job);
    });
    const all = Array.from({ length: moves.length + 1 }, (_, i) => one(i));
    pump();
    return Promise.all(all);
  }
  const statsView = () => ({ available: available(), threads: available() ? THREADS : 0, processes: procs.length, busy: procs.filter((p) => p.busy).length,
    queue: queue.length, background: background.length, jobs: stats.jobs, backgroundJobs: stats.background, avgMs: stats.jobs ? Math.round(stats.ms / stats.jobs) : null, restarts });

  return { start, handle, available, analysePositions, stats: statsView, close: () => { for (const p of [...procs]) { p.onDead = () => {}; p.die(); } } };
}
