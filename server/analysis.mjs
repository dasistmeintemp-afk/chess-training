// Partieanalysen auf dem Server: rechnet fertige Partien im Hintergrund mit der Server-Engine durch –
// auch wenn die App geschlossen ist. Online-Partien werden nach dem Ende automatisch für beide Spieler analysiert.
// Gespeichert werden nur die Engine-Bewertungen je Stellung; Einordnung und Erklärungen erzeugt die App.
//
// Umgebungsvariablen: ANALYSIS_DEPTH=20 (Tiefe je Stellung), ANALYSIS_MS=4000 (höchstens so lange je Stellung)
//
// API (angemeldet):
//   GET  /api/analysis                      -> [{ id, status, depth, progress, updated }]  (eigene + Online-Partien)
//   GET  /api/analysis/<id>                 -> { id, status, depth, startFen, moves, evals: [{ best, lines: [{ scoreStm, pv, depth }] }] }
//   POST /api/analysis { id, startFen, moves } -> { id, status }   (id einer Online-Partie: „online-<id>“, Züge kommen vom Server)
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const int = (v, min, max, def) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ID_RE = /^[\w-]{1,64}$/;
const MOVE_RE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const MAX_PER_USER = 300;   // gespeicherte Analysen pro Konto (älteste fallen weg)
const MAX_QUEUED = 30;      // wartende Analysen pro Konto

export function createAnalysisService({ dataDir, writeJson, send, readBody, engine, onlineGame }) {
  const DEPTH = int(process.env.ANALYSIS_DEPTH, 8, 30, 20);
  const MS = int(process.env.ANALYSIS_MS, 200, 30000, 4000);
  const dir = join(dataDir, 'analysis');
  mkdirSync(dir, { recursive: true });
  const fileOf = (key) => join(dir, `${createHash('sha256').update(key).digest('hex').slice(0, 32)}.json`);
  const ownKey = (uid, id) => `u:${uid}:${id}`;
  const onlineKey = (gid) => `o:${gid}`;

  /** Übersicht im Speicher (ohne Bewertungen): key -> { key, id, owners, status, depth, progress, created, updated, plies } */
  const meta = new Map();
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    try {
      const d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
      if (d?.key) meta.set(d.key, { key: d.key, id: d.id, owners: d.owners, status: d.status === 'running' ? 'queued' : d.status, depth: d.depth, progress: d.status === 'done' ? 1 : 0, created: d.created, updated: d.updated, plies: d.moves?.length || 0 });
    } catch { /* beschädigt: ignorieren */ }
  }
  const load = (key) => { try { return JSON.parse(readFileSync(fileOf(key), 'utf8')); } catch { return null; } };
  const store = (doc) => {
    writeJson(fileOf(doc.key), doc);
    meta.set(doc.key, { key: doc.key, id: doc.id, owners: doc.owners, status: doc.status, depth: doc.depth, progress: doc.status === 'done' ? 1 : doc.progress || 0, created: doc.created, updated: doc.updated, plies: doc.moves.length });
  };
  const remove = (key) => { meta.delete(key); try { unlinkSync(fileOf(key)); } catch { /* weg */ } };

  /** Analyse anstoßen (bereits vorhandene mit gleicher Zugfolge und Tiefe bleiben). */
  function enqueue({ key, id, owners, startFen = START, moves }) {
    const old = meta.get(key);
    if (old && (old.status === 'queued' || old.status === 'running')) return old;
    if (old && old.status === 'done' && old.depth >= DEPTH) {
      const d = load(key);
      if (d && d.moves.join() === moves.join() && d.startFen === startFen) return old;
    }
    const now = Date.now();
    const doc = { key, id, owners, startFen, moves, status: 'queued', depth: DEPTH, progress: 0, evals: null, created: old?.created || now, updated: now };
    store(doc);
    for (const uid of owners) trim(uid);
    setImmediate(runNext);
    return meta.get(key);
  }
  /** pro Konto höchstens MAX_PER_USER eigene Analysen behalten */
  function trim(uid) {
    const mine = [...meta.values()].filter((m) => m.owners.length === 1 && m.owners[0] === uid).sort((a, b) => a.updated - b.updated);
    while (mine.length > MAX_PER_USER) remove(mine.shift().key);
  }

  let running = null;
  async function runNext() {
    if (running || !engine.available()) return;
    const next = [...meta.values()].filter((m) => m.status === 'queued').sort((a, b) => a.created - b.created)[0];
    if (!next) return;
    const doc = load(next.key);
    if (!doc) { remove(next.key); setImmediate(runNext); return; }
    running = doc.key;
    doc.status = 'running'; doc.updated = Date.now(); store(doc);
    try {
      const res = await engine.analysePositions({ startFen: doc.startFen, moves: doc.moves, depth: doc.depth, movetime: MS }, (n, total) => {
        const m = meta.get(doc.key); if (m) m.progress = n / total;
      });
      doc.evals = res.map((r) => ({ best: r.bestmove && r.bestmove !== '(none)' ? r.bestmove : null, lines: r.lines.slice(0, 2).map((l) => ({ scoreStm: l.scoreStm, pv: l.pv.slice(0, 12), depth: l.depth })) }));
      doc.status = 'done';
    } catch (e) {
      doc.status = engine.available() ? 'failed' : 'queued'; // Engine weg (Neustart): später erneut
      doc.error = e.message;
    }
    doc.updated = Date.now();
    if (meta.has(doc.key)) store(doc); // in der Zwischenzeit gelöscht? dann nicht wieder anlegen
    running = null;
    setImmediate(runNext);
  }
  // Engine startet erst nach dem Server; wartende Analysen regelmäßig anstoßen
  setInterval(runNext, 10000).unref();

  const visible = (m, uid) => m.owners.includes(uid);
  const keyFor = (uid, id) => (id.startsWith('online-') ? onlineKey(id.slice(7)) : ownKey(uid, id));

  /** Online-Partie beendet: für beide Spieler analysieren */
  function onlineFinished(g) {
    if (!g || g.status !== 'finished' || !Array.isArray(g.moves) || g.moves.length < 4) return;
    enqueue({ key: onlineKey(g.id), id: `online-${g.id}`, owners: [g.white, g.black].filter(Boolean), moves: g.moves.slice() });
  }

  async function handle(req, res, path, user) {
    if (path === '/api/analysis' && req.method === 'GET') {
      const list = [...meta.values()].filter((m) => visible(m, user.id)).sort((a, b) => b.updated - a.updated).slice(0, 400)
        .map((m) => ({ id: m.id, status: m.status, depth: m.depth, progress: Math.round((m.progress || 0) * 100) / 100, updated: m.updated }));
      return send(res, 200, list), true;
    }
    if (path === '/api/analysis' && req.method === 'POST') {
      if (!engine.available()) return send(res, 503, { error: 'Keine Server-Engine' }), true;
      const b = await readBody(req, 64 * 1024);
      const id = String(b.id || '');
      if (!ID_RE.test(id)) return send(res, 400, { error: 'Ungültige Partie' }), true;
      const queued = [...meta.values()].filter((m) => visible(m, user.id) && (m.status === 'queued' || m.status === 'running')).length;
      if (queued >= MAX_QUEUED) return send(res, 429, { error: 'Zu viele Analysen in der Warteschlange' }), true;
      if (id.startsWith('online-')) {
        const g = onlineGame(id.slice(7));
        if (!g || (g.white !== user.id && g.black !== user.id)) return send(res, 404, { error: 'Partie nicht gefunden' }), true;
        if (g.status !== 'finished') return send(res, 409, { error: 'Partie läuft noch' }), true;
        onlineFinished(g);
        const m = meta.get(onlineKey(g.id));
        return send(res, 200, { id, status: m?.status || 'queued' }), true;
      }
      const startFen = typeof b.startFen === 'string' && b.startFen.length < 100 ? b.startFen : START;
      const moves = Array.isArray(b.moves) ? b.moves.map(String) : [];
      if (!moves.length || moves.length > 600 || !moves.every((m) => MOVE_RE.test(m))) return send(res, 400, { error: 'Ungültige Partie' }), true;
      const m = enqueue({ key: ownKey(user.id, id), id, owners: [user.id], startFen, moves });
      return send(res, 200, { id, status: m.status }), true;
    }
    const mm = /^\/api\/analysis\/([\w-]{1,64})$/.exec(path);
    if (mm && req.method === 'GET') {
      const m = meta.get(keyFor(user.id, mm[1]));
      if (!m || !visible(m, user.id)) return send(res, 404, { error: 'Keine Analyse' }), true;
      const d = m.status === 'done' ? load(m.key) : null;
      return send(res, 200, { id: m.id, status: m.status, depth: m.depth, progress: m.progress || 0, ...(d ? { startFen: d.startFen, moves: d.moves, evals: d.evals } : {}) }), true;
    }
    return false;
  }

  /** Konto gelöscht: eigene Analysen weg, aus geteilten austragen */
  function forget(uid) {
    for (const m of [...meta.values()]) {
      if (!m.owners.includes(uid)) continue;
      if (m.owners.length === 1) { remove(m.key); continue; }
      const d = load(m.key); if (!d) continue;
      d.owners = d.owners.filter((x) => x !== uid); store(d);
    }
  }
  const stats = () => {
    const all = [...meta.values()];
    return { stored: all.length, queued: all.filter((m) => m.status === 'queued').length, running: running ? 1 : 0, failed: all.filter((m) => m.status === 'failed').length, depth: DEPTH };
  };
  return { handle, onlineFinished, forget, stats, runNext };
}
