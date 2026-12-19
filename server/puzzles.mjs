// Puzzle-Vorrat auf dem Server: Millionen Aufgaben aus der Lichess-Datenbank in DATA_DIR/puzzles.sqlite.
// Angemeldete Konten bekommen daraus Puzzles nach Wertung und Thema, die sie noch nicht gesehen haben.
// Die Puzzles in der App bleiben der Vorrat für unterwegs (gleiche IDs, also passt der Fortschritt überall).
//
// API (angemeldet):
//   GET  /api/puzzles/status                     -> { enabled, count, themes, updated, importing }
//   GET  /api/puzzles/next?rating=1200&theme=fork&n=40 -> { puzzles: [...] } (noch nie an dieses Konto gegeben)
//   POST /api/puzzles/played { ids: [...] }      -> gespielte Puzzles merken (auch die aus der App)
//   GET  /api/puzzles/byid?ids=1,2,3             -> { puzzles: [...] } (für Wiederholungen)
//   POST /api/admin/puzzles/import               -> Vorrat laden oder ergänzen (nur Administrator; eigener Thread)
//   POST /api/admin/puzzles/auto { enabled }     -> monatlich automatisch neue Puzzles ergänzen (an/aus)
// Einstellungen: PUZZLE_MIN_PLAYS=200 (so oft auf Lichess gespielt), PUZZLE_MIN_POP=80 (Beliebtheit, -100…100)
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { openPuzzleDb, THEMES, themeCode } from './puzzle-db.mjs';

const WINDOWS = [40, 100, 200, 350, 500, 5000];
const AUTO_DAYS = 30;          // automatisch ergänzen, wenn der letzte Import so lange her ist
const AUTO_CHECK_MS = 6 * 3600000;
const MAX_N = 60;
const int = (v, lo, hi, d) => { const n = Number.parseInt(String(v ?? ''), 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/**
 * @param {{ dataDir: string, publicDir: string, sqlite: any, send: Function, readBody: Function, isAdmin: (u: any) => boolean,
 *   sourceFile?: string, minPlays?: number, minPop?: number }} deps  sourceFile: lokale lichess_db_puzzle.csv.zst statt Download
 */
export function createPuzzleService({ dataDir, publicDir, sqlite, send, readBody, isAdmin, sourceFile, minPlays = int(process.env.PUZZLE_MIN_PLAYS, 0, 1e7, 200), minPop = int(process.env.PUZZLE_MIN_POP, -100, 100, 80) }) {
  const dbFile = join(dataDir, 'puzzles.sqlite');
  const db = openPuzzleDb(sqlite, dbFile);
  const NOT_SERVED = 'NOT EXISTS (SELECT 1 FROM served s WHERE s.user = ? AND s.id = x.id)';
  const q = {
    count: db.prepare('SELECT COUNT(*) AS n FROM puzzles'),
    getMeta: db.prepare('SELECT v FROM meta WHERE k = ?'),
    served: db.prepare('INSERT OR IGNORE INTO served (user, id, t) VALUES (?, ?, ?)'),
    forget: db.prepare('DELETE FROM served WHERE user = ?'),
    servedCount: db.prepare('SELECT COUNT(*) AS n FROM served WHERE user = ?'),
    // zufällige Reihenfolge über die feste Zufallszahl rk: ab einem zufälligen Startpunkt, danach von vorn
    allFrom: db.prepare(`SELECT id FROM puzzles AS x INDEXED BY puzzles_rk WHERE rk >= ? AND rating BETWEEN ? AND ? AND ${NOT_SERVED} ORDER BY rk LIMIT ?`),
    allTo: db.prepare(`SELECT id FROM puzzles AS x INDEXED BY puzzles_rk WHERE rk < ? AND rating BETWEEN ? AND ? AND ${NOT_SERVED} ORDER BY rk LIMIT ?`),
    themeFrom: db.prepare(`SELECT id FROM theme_idx AS x WHERE theme = ? AND rk >= ? AND rating BETWEEN ? AND ? AND ${NOT_SERVED} ORDER BY rk LIMIT ?`),
    themeTo: db.prepare(`SELECT id FROM theme_idx AS x WHERE theme = ? AND rk < ? AND rating BETWEEN ? AND ? AND ${NOT_SERVED} ORDER BY rk LIMIT ?`),
    byId: db.prepare('SELECT id, rating, fen, moves, themes, pid FROM puzzles WHERE id = ?'),
    setMeta: db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v'),
  };
  const meta = (k, d) => { const r = /** @type {any} */ (q.getMeta.get(k)); return r ? JSON.parse(r.v) : d; };
  const transaction = (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const row = (r) => ({ id: r.id, rating: r.rating, fen: r.fen, moves: r.moves.split(' '), themes: r.themes.trim().split(' ').filter(Boolean), src: r.pid ? { lichess: `https://lichess.org/training/${r.pid}` } : undefined, server: true });
  /** @type {null | { started: number, read: number, added: number, error?: string, finished?: number }} */
  let importing = null;
  let worker = null;

  /** Vorrat laden oder ergänzen (vorhandene bleiben, neue kommen dazu) – in einem eigenen Thread */
  function runImport() {
    if (importing && !importing.finished) return importing;
    const state = { started: Date.now(), read: 0, added: 0 };
    importing = state;
    worker = new Worker(new URL('./puzzle-import-worker.mjs', import.meta.url), { workerData: { dbFile, publicDir, sourceFile, minPlays, minPop } });
    worker.on('message', (m) => {
      if (m.type === 'progress') Object.assign(state, { read: m.read, added: m.added });
      else if (m.type === 'done') { Object.assign(state, { read: m.read, added: m.added, finished: Date.now() }); console.log(`Puzzle-Vorrat: ${m.added} neu, insgesamt ${m.counts.all}`); }
      else if (m.type === 'error') { Object.assign(state, { error: m.error, finished: Date.now() }); console.error('Puzzle-Vorrat:', m.error); }
    });
    worker.on('error', (e) => { Object.assign(state, { error: e.message, finished: Date.now() }); });
    worker.on('exit', () => { worker = null; if (!state.finished) Object.assign(state, { error: 'abgebrochen', finished: Date.now() }); });
    return state;
  }

  /** Bis zu n noch nie an das Konto gegebene Puzzles im Wertungsfenster, zufällig gewählt */
  function pick(uid, theme, lo, hi, n) {
    const pivot = Math.floor(Math.random() * 2147483647);
    if (theme === 'all') {
      const a = /** @type {any[]} */ (q.allFrom.all(pivot, lo, hi, uid, n));
      return a.length >= n ? a : [...a, .../** @type {any[]} */ (q.allTo.all(pivot, lo, hi, uid, n - a.length))];
    }
    const c = themeCode(theme);
    const a = /** @type {any[]} */ (q.themeFrom.all(c, pivot, lo, hi, uid, n));
    return a.length >= n ? a : [...a, .../** @type {any[]} */ (q.themeTo.all(c, pivot, lo, hi, uid, n - a.length))];
  }
  /** Puzzles so nah an der Wertung wie möglich; werden als „gegeben“ gemerkt */
  function next(uid, rating, theme, n) {
    const out = []; const have = new Set();
    for (const w of WINDOWS) {
      for (const r of pick(uid, theme, rating - w, rating + w, n - out.length)) if (!have.has(r.id)) { have.add(r.id); out.push(r.id); }
      if (out.length >= n) break;
    }
    const now = Date.now();
    transaction(() => { for (const id of out) q.served.run(uid, id, now); });
    return out.map((id) => row(q.byId.get(id)));
  }
  const status = () => {
    const count = Number(/** @type {any} */ (q.count.get()).n);
    const last = meta('lastImport', null);
    return { enabled: count > 0, count, themes: meta('themes', {}), updated: last?.finished || null, auto: meta('auto', false), importing: importing && (!importing.finished || importing.error) ? importing : null };
  };
  /** Monatlich ergänzen (wenn eingeschaltet und ein Vorrat da ist): neue Puzzles aus der Lichess-Datenbank */
  function checkAuto(now = Date.now()) {
    if (!meta('auto', false) || (importing && !importing.finished)) return false;
    if (!Number(/** @type {any} */ (q.count.get()).n)) return false;
    const last = meta('lastImport', null)?.finished || 0;
    if (now - last < AUTO_DAYS * 86400000) return false;
    console.log('Puzzle-Vorrat: monatliche Ergänzung startet');
    runImport();
    return true;
  }
  const autoTimer = setInterval(() => { try { checkAuto(); } catch (e) { console.error('Puzzle-Vorrat:', e.message); } }, AUTO_CHECK_MS);
  autoTimer.unref();
  setTimeout(() => { try { checkAuto(); } catch { /* egal */ } }, 60000).unref();

  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/puzzles') && !path.startsWith('/api/admin/puzzles/')) return false;
    const url = new URL(req.url, 'http://x');
    if (path === '/api/puzzles/status' && req.method === 'GET') return send(res, 200, status()), true;
    if (path === '/api/puzzles/next' && req.method === 'GET') {
      const rating = int(url.searchParams.get('rating'), 400, 3000, 1200);
      const theme = String(url.searchParams.get('theme') || 'all');
      if (theme !== 'all' && !THEMES.includes(theme)) return send(res, 400, { error: 'Unbekanntes Thema.' }), true;
      return send(res, 200, { puzzles: next(user.id, rating, theme, int(url.searchParams.get('n'), 1, MAX_N, 30)) }), true;
    }
    if (path === '/api/puzzles/played' && req.method === 'POST') {
      const b = await readBody(req, 512 * 1024);
      const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x) => Number.isInteger(x) && x > 0).slice(0, 50000);
      const now = Date.now();
      transaction(() => { for (const id of ids) q.served.run(user.id, id, now); });
      return send(res, 200, { ok: true, count: ids.length }), true;
    }
    if (path === '/api/puzzles/byid' && req.method === 'GET') {
      const ids = String(url.searchParams.get('ids') || '').split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0).slice(0, 200);
      return send(res, 200, { puzzles: ids.map((id) => q.byId.get(id)).filter(Boolean).map(row) }), true;
    }
    if (path === '/api/admin/puzzles/auto' && req.method === 'POST') {
      if (!isAdmin(user)) return send(res, 403, { error: 'Nur für den Administrator.' }), true;
      const b = await readBody(req, 1024);
      q.setMeta.run('auto', JSON.stringify(!!b.enabled));
      return send(res, 200, status()), true;
    }
    if (path === '/api/admin/puzzles/import' && req.method === 'POST') {
      if (!isAdmin(user)) return send(res, 403, { error: 'Nur für den Administrator.' }), true;
      runImport();
      return send(res, 200, status()), true;
    }
    return send(res, 404, { error: 'Unbekannt' }), true;
  }

  return {
    handle, status, runImport, checkAuto,
    /** Konto gelöscht: gemerkte Puzzles vergessen */
    forget: (uid) => { q.forget.run(uid); },
    /** Datenexport: nur die Anzahl (die Puzzles selbst sind öffentlich) */
    exportFor: (uid) => ({ servedPuzzles: Number(/** @type {any} */ (q.servedCount.get(uid)).n) }),
    close: () => { clearInterval(autoTimer); worker?.terminate(); try { db.close(); } catch { /* schon zu */ } },
  };
}
