// Import des Puzzle-Vorrats in einem eigenen Thread: Download (oder lokale Datei), Prüfen, Schreiben in
// DATA_DIR/puzzles.sqlite. Der Server bleibt dabei voll ansprechbar; Fortschritt kommt als Nachricht.
// workerData: { dbFile, publicDir, sourceFile?, minPlays, minPop }
import { parentPort, workerData } from 'node:worker_threads';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LICHESS_PUZZLE_URL, idOf, appThemes, withCheck, lichessRows } from './lichess-puzzles.mjs';
import { openPuzzleDb, THEMES, themeCode } from './puzzle-db.mjs';
import { loadSqlite } from './storage-sqlite.mjs';

const { dbFile, publicDir, sourceFile, minPlays, minPop } = workerData;
const post = (m) => parentPort?.postMessage(m);
try {
  const sqlite = await loadSqlite();
  const { Chess } = await import(pathToFileURL(join(publicDir, 'js', 'vendor', 'chess.js')).href);
  const db = openPuzzleDb(sqlite, dbFile);
  const ins = db.prepare('INSERT OR IGNORE INTO puzzles (id, rating, rk, fen, moves, themes, pid, plays) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const insTheme = db.prepare('INSERT OR IGNORE INTO theme_idx (theme, rk, id, rating) VALUES (?, ?, ?, ?)');
  const body = sourceFile ? createReadStream(sourceFile) : await (async () => {
    const r = await fetch(LICHESS_PUZZLE_URL);
    if (!r.ok || !r.body) throw new Error(`Download fehlgeschlagen (${r.status})`);
    return r.body;
  })();
  let read = 0; let added = 0; let batch = [];
  const flush = () => {
    if (!batch.length) return;
    db.exec('BEGIN');
    try {
      for (const p of batch) {
        if (Number(ins.run(p.id, p.rating, p.rk, p.fen, p.moves, ` ${p.themes.join(' ')} `, p.pid, p.plays).changes) !== 1) continue;
        added++;
        for (const t of p.themes) { const c = themeCode(t); if (c >= 0) insTheme.run(c, p.rk, p.id, p.rating); }
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    batch = [];
  };
  for await (const p of lichessRows(body)) {
    read++;
    if (read % 100000 === 0) post({ type: 'progress', read, added });
    if (p.plays < minPlays || p.pop < minPop || p.rd > 100 || p.rating < 400 || p.rating > 3200 || p.moves.length < 2 || p.moves.length > 12) continue;
    const themes = withCheck(appThemes(p.themes), p.fen, p.moves, Chess);
    if (!themes) continue;
    if (themes.some((t) => t === 'mateIn4' || t === 'mateIn5')) themes.push('mateIn3'); // „Matt in 3+“ wie in der App
    batch.push({ id: idOf(p.pid), rating: p.rating, rk: Math.floor(Math.random() * 2147483647), fen: p.fen, moves: p.moves.join(' '), themes, pid: p.pid, plays: p.plays });
    if (batch.length >= 5000) flush();
  }
  flush();
  // Anzahl je Thema (für die Auswahl in der App)
  const counts = Object.fromEntries(THEMES.map((t) => [t, 0]));
  for (const r of /** @type {any[]} */ (db.prepare('SELECT theme, COUNT(*) AS n FROM theme_idx GROUP BY theme').all())) counts[THEMES[r.theme]] = Number(r.n);
  counts.all = Number(/** @type {any} */ (db.prepare('SELECT COUNT(*) AS n FROM puzzles').get()).n);
  const setMeta = db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
  const last = { finished: Date.now(), read, added };
  setMeta.run('themes', JSON.stringify(counts));
  setMeta.run('lastImport', JSON.stringify(last));
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
  post({ type: 'done', read, added, counts });
} catch (e) {
  post({ type: 'error', error: e.message });
}
