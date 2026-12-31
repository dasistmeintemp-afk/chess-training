// Speicher-Adapter: SQLite (node:sqlite, ohne Fremdpakete). Eine Tabelle Schlüssel -> JSON, wie beim Datei-Adapter.
// Vorteile gegenüber vielen JSON-Dateien: Schreiben ist transaktional (kein halber Stand nach Stromausfall),
// tausende Online-Partien und Analysen liegen in einer Datei, Auflisten und Größe gehen über Abfragen.
// Beim ersten Start werden vorhandene JSON-Dateien übernommen (siehe importJsonFiles) und danach archiviert.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** Schlüssel wie beim Datei-Adapter: relativ, ohne „..“ und ohne leere Teile */
function checkKey(key) {
  if (typeof key !== 'string' || !key || key.startsWith('/') || key.split('/').some((p) => p === '..' || p === '')) throw new Error(`ungültiger Schlüssel: ${key}`);
  return key;
}

/** node:sqlite laden; die Hinweis-Meldung „experimentell“ nicht bei jedem Start ausgeben */
export async function loadSqlite() {
  const emit = process.emitWarning;
  process.emitWarning = /** @type {any} */ ((w, ...rest) => { if (!/SQLite/.test(String(w?.message ?? w))) emit.call(process, w, ...rest); });
  try { return await import('node:sqlite'); } finally { process.emitWarning = emit; }
}

/**
 * @param {string} file  Pfad der Datenbank (z. B. DATA_DIR/coachess.sqlite)
 * @param {any} sqlite  Modul node:sqlite (von loadSqlite)
 * @returns {import('./storage.mjs').Storage & { kind: string, close: () => void, isEmpty: () => boolean, transaction: (fn: () => void) => void }}
 */
export function createSqliteStorage(file, sqlite) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new sqlite.DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL)`);
  const q = {
    get: db.prepare('SELECT value FROM kv WHERE key = ?'),
    put: db.prepare('INSERT INTO kv (key, value, updated) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated'),
    del: db.prepare('DELETE FROM kv WHERE key = ?'),
    // „ordner/…“ ohne LIKE-Sonderzeichen: alle Schlüssel zwischen „ordner/“ und „ordner0“ („0“ folgt auf „/“)
    range: db.prepare('SELECT key FROM kv WHERE key > ? AND key < ? ORDER BY key'),
    sizeAll: db.prepare('SELECT COALESCE(SUM(LENGTH(key) + LENGTH(value)), 0) AS n FROM kv'),
    sizeRange: db.prepare('SELECT COALESCE(SUM(LENGTH(key) + LENGTH(value)), 0) AS n FROM kv WHERE key > ? AND key < ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM kv'),
  };
  let depth = 0;
  /** Mehrere Schreibvorgänge als eine Einheit (verschachtelt erlaubt) */
  const transaction = (fn) => {
    if (depth) { fn(); return; }
    depth++;
    db.exec('BEGIN IMMEDIATE');
    try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } finally { depth--; }
  };
  const raw = (key) => /** @type {{ value: string }|undefined} */ (q.get.get(checkKey(key)))?.value;
  const read = (key, fallback) => { const v = raw(key); return v === undefined ? fallback : JSON.parse(v); };
  const between = (folder) => [`${checkKey(folder)}/`, `${folder}0`];
  return {
    kind: 'sqlite',
    read,
    readSafe(key, fallback) {
      try { return read(key, fallback); } catch (e) { console.error(`${key} beschädigt: ${e.message}`); return fallback; }
    },
    write(key, value, { backup = false } = {}) {
      const text = JSON.stringify(value);
      transaction(() => {
        if (backup) { const old = raw(key); if (old !== undefined) q.put.run(`${key}.bak`, old, Date.now()); }
        q.put.run(checkKey(key), text, Date.now());
      });
    },
    has: (key) => raw(key) !== undefined,
    remove(key) { q.del.run(checkKey(key)); },
    rename(key, to) {
      const v = raw(key);
      if (v === undefined) return;
      transaction(() => { q.put.run(checkKey(to), v, Date.now()); q.del.run(key); });
    },
    list: (folder) => /** @type {{ key: string }[]} */ (q.range.all(...between(folder))).map((r) => r.key).filter((k) => !k.slice(folder.length + 1).includes('/')),
    size: (folder) => Number(/** @type {{ n: number }} */ (folder ? q.sizeRange.get(...between(folder)) : q.sizeAll.get()).n),
    isEmpty: () => Number(/** @type {{ n: number }} */ (q.count.get()).n) === 0,
    transaction,
    close: () => { try { db.close(); } catch { /* schon zu */ } },
  };
}

// Dateien der bisherigen Ablage, die übernommen werden (Sicherungen .bak eingeschlossen)
const TOP = ['accounts.json', 'settings.json', 'tournaments.json', 'tasks.json', 'daily.json', 'duels.json', 'aicoach.json', 'studies.json', 'vapid.json', 'push.json'];
const FOLDERS = ['users', 'online', 'analysis'];
const DATA_FILE = /^[\w-]+\.json(\.bak)?$/;

/**
 * Vorhandene JSON-Dateien in die (leere) Datenbank übernehmen und danach nach DATA_DIR/json-archiv verschieben.
 * Ist accounts.json beschädigt, bricht die Übernahme ab und nichts wird verändert (der Server startet dann nicht).
 * Andere beschädigte Dateien werden übersprungen, gemeldet und bleiben liegen.
 * @param {string} dir  Datenordner
 * @param {ReturnType<typeof createSqliteStorage>} storage
 * @returns {{ imported: number, skipped: string[] }|null}  null: nichts zu übernehmen
 */
export function importJsonFiles(dir, storage) {
  if (!storage.isEmpty()) return null;
  const files = [];
  for (const f of TOP) for (const name of [f, `${f}.bak`]) if (existsSync(join(dir, name))) files.push(name);
  for (const sub of FOLDERS) {
    if (!existsSync(join(dir, sub)) || !statSync(join(dir, sub)).isDirectory()) continue;
    for (const f of readdirSync(join(dir, sub))) if (DATA_FILE.test(f)) files.push(`${sub}/${f}`);
  }
  if (!files.length) return null;
  const parsed = [];
  const skipped = [];
  for (const rel of files) {
    const text = readFileSync(join(dir, rel), 'utf8');
    try { JSON.parse(text); parsed.push([rel, text]); } catch (e) {
      if (rel === 'accounts.json') throw new Error(`accounts.json ist beschädigt (${e.message})`);
      skipped.push(rel);
    }
  }
  storage.transaction(() => { for (const [rel, text] of parsed) storage.write(rel, JSON.parse(text)); });
  // übernommene Dateien beiseitelegen (nicht löschen): DATA_DIR/json-archiv/…
  const archive = join(dir, 'json-archiv');
  for (const [rel] of parsed) {
    mkdirSync(dirname(join(archive, rel)), { recursive: true });
    try { renameSync(join(dir, rel), join(archive, rel)); } catch (e) { console.error(`Konnte ${rel} nicht archivieren: ${e.message}`); }
  }
  return { imported: parsed.length, skipped };
}
