// Aufbau der Puzzle-Datenbank (DATA_DIR/puzzles.sqlite) – gemeinsam für den Server (Abfragen) und den
// Import-Thread (server/puzzle-import-worker.mjs).
//
// puzzles:   alle Puzzles; rk = Zufallszahl (fest beim Import) für eine zufällige Reihenfolge ohne Sortieren
// theme_idx: je Thema ein eigener, nach Zufallszahl sortierter Index – damit findet eine Abfrage „Gabel um
//            Wertung 1200“ nach wenigen tausend Einträgen 40 passende, egal wie selten Thema oder Wertung sind
// served:    welche Puzzles ein Konto schon bekommen oder (auch in der App) gespielt hat
export const THEMES = ['mate', 'mateIn1', 'mateIn2', 'mateIn3', 'backRank', 'fork', 'pin', 'skewer', 'discovered', 'hanging',
  'sacrifice', 'material', 'check', 'endgame', 'middlegame', 'opening', 'promotion'];
export const themeCode = (t) => THEMES.indexOf(t);

export const SCHEMA = `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 10000;
  CREATE TABLE IF NOT EXISTS puzzles (id INTEGER PRIMARY KEY, rating INTEGER NOT NULL, rk INTEGER NOT NULL, fen TEXT NOT NULL, moves TEXT NOT NULL, themes TEXT NOT NULL, pid TEXT, plays INTEGER);
  CREATE INDEX IF NOT EXISTS puzzles_rk ON puzzles(rk, rating);
  CREATE TABLE IF NOT EXISTS theme_idx (theme INTEGER NOT NULL, rk INTEGER NOT NULL, id INTEGER NOT NULL, rating INTEGER NOT NULL, PRIMARY KEY (theme, rk, id)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS served (user TEXT NOT NULL, id INTEGER NOT NULL, t INTEGER NOT NULL, PRIMARY KEY (user, id)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);`;

/** Datenbank öffnen und Tabellen anlegen */
export function openPuzzleDb(sqlite, file) {
  const db = new sqlite.DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}
