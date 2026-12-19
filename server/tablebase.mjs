// Endspiel-Datenbank (Syzygy, bis 5 Steine, etwa 1 GB): auf Knopfdruck in der Verwaltung herunterladen.
// Danach rechnet die Server-Engine Endspiele mit höchstens 5 Steinen exakt (Gewinn, Remis oder Verlust).
//
// Umgebungsvariablen:
//   SYZYGY_URL=…   Quelle(n), durch Komma getrennt (Verzeichnisse mit *.rtbw/*.rtbz),
//                  Standard: tablebase.lichess.ovh, 3-4-5 Steine (WDL ~400 MB und DTZ ~590 MB in zwei Ordnern)
//   SYZYGY_PATH=…  vorhandenes Verzeichnis mit Syzygy-Dateien statt Download (z. B. ein eigenes Share)
//
// API:
//   GET    /api/admin/tablebase           -> { files, bytes, complete, downloading, done, total, error, path }
//   POST   /api/admin/tablebase/download  -> Download starten (fehlende Dateien; setzt abgebrochene fort)
//   DELETE /api/admin/tablebase           -> Dateien löschen
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const SYZYGY_URL = 'https://tablebase.lichess.ovh/tables/standard/3-4-5-wdl/,https://tablebase.lichess.ovh/tables/standard/3-4-5-dtz/';
const FILE_RE = /^[KQRBNP]{1,4}v[KQRBNP]{1,4}\.rtb[wz]$/;

/** Dateinamen aus einer Verzeichnisseite (nginx/Apache-Liste) */
export function parseListing(html) {
  const out = new Set();
  for (const m of String(html).matchAll(/href="([^"?#]+)"/g)) {
    const name = decodeURIComponent(m[1].split('/').pop() || '');
    if (FILE_RE.test(name)) out.add(name);
  }
  return [...out].sort();
}

/**
 * @param {{ dataDir: string, send: Function, isAdmin: (u: any) => boolean, url?: string, ownPath?: string, fetchImpl?: typeof fetch, log?: Function }} deps
 */
export function createTablebase({ dataDir, send, isAdmin, url = SYZYGY_URL, ownPath = '', fetchImpl = fetch, log = console.log }) {
  const dir = ownPath || join(dataDir, 'syzygy');
  const marker = join(dir, '.complete');
  const job = { downloading: false, done: 0, total: 0, error: '' };
  const bases = url.split(',').map((u) => u.trim()).filter(Boolean).map((u) => (u.endsWith('/') ? u : `${u}/`));

  const files = () => { try { return readdirSync(dir).filter((f) => FILE_RE.test(f)); } catch { return []; } };
  const complete = () => (ownPath ? files().length > 0 : existsSync(marker));
  /** Pfad für Stockfish (SyzygyPath) – erst, wenn vollständig, damit die Engine keine halben Sätze nutzt */
  const path = () => (complete() ? dir : null);
  function status() {
    const list = files();
    let bytes = 0;
    for (const f of list) { try { bytes += statSync(join(dir, f)).size; } catch { /* weg */ } }
    let expected = 0;
    try { expected = JSON.parse(readFileSync(marker, 'utf8')).files || 0; } catch { /* nicht fertig */ }
    return { files: list.length, bytes, complete: complete(), expected, own: !!ownPath, downloading: job.downloading, done: job.done, total: job.total, error: job.error };
  }

  async function download() {
    if (job.downloading || ownPath) return;
    Object.assign(job, { downloading: true, done: 0, total: 0, error: '' });
    try {
      mkdirSync(dir, { recursive: true });
      /** @type {Map<string, string>} Datei -> Quelle */
      const from = new Map();
      for (const base of bases) {
        const r = await fetchImpl(base, { signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error(`Liste nicht abrufbar (${r.status}): ${base}`);
        for (const n of parseListing(await r.text())) if (!from.has(n)) from.set(n, base);
      }
      const names = [...from.keys()];
      if (names.length < 2) throw new Error('Keine Syzygy-Dateien gefunden');
      job.total = names.length;
      const todo = names.filter((n) => existsSync(join(dir, n)) ? (job.done++, false) : true);
      const one = async (name) => {
        const res = await fetchImpl(from.get(name) + encodeURIComponent(name));
        if (!res.ok || !res.body) throw new Error(`${name}: ${res.status}`);
        const tmp = join(dir, `${name}.part`);
        await pipeline(Readable.fromWeb(/** @type {any} */ (res.body)), createWriteStream(tmp));
        renameSync(tmp, join(dir, name));
        job.done++;
      };
      // vier Dateien gleichzeitig; eine fehlerhafte hält die anderen nicht auf (beim nächsten Mal nur noch die fehlenden)
      let i = 0; const errors = [];
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (i < todo.length) { const n = todo[i++]; try { await one(n); } catch (e) { errors.push(e); } }
      }));
      if (errors.length) throw new Error(`${errors.length} Datei(en) fehlgeschlagen, z. B. ${errors[0].message} – bitte erneut starten`);
      writeFileSync(marker, JSON.stringify({ files: names.length, at: Date.now(), source: bases.join(',') }));
      log(`Endspiel-Datenbank: ${names.length} Dateien bereit`);
    } catch (e) {
      job.error = e.message || String(e);
      log('Endspiel-Datenbank: Download fehlgeschlagen –', job.error);
    } finally { job.downloading = false; }
  }

  function remove() {
    if (ownPath || job.downloading) return false;
    rmSync(dir, { recursive: true, force: true });
    return true;
  }

  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/admin/tablebase')) return false;
    if (!isAdmin(user)) return send(res, 403, { error: 'Nur für den Administrator.' }), true;
    if (path === '/api/admin/tablebase' && req.method === 'GET') return send(res, 200, status()), true;
    if (path === '/api/admin/tablebase/download' && req.method === 'POST') {
      if (ownPath) return send(res, 409, { error: 'Eigenes Verzeichnis (SYZYGY_PATH) – kein Download nötig.' }), true;
      download();
      return send(res, 200, status()), true;
    }
    if (path === '/api/admin/tablebase' && req.method === 'DELETE') {
      if (!remove()) return send(res, 409, { error: 'Gerade nicht möglich.' }), true;
      return send(res, 200, status()), true;
    }
    return send(res, 404, { error: 'Unbekannt' }), true;
  }

  return { handle, path, status, download, remove };
}
