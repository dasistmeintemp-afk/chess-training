// CoaChess-Server: liefert die Web-App aus und synchronisiert den Fortschritt (/api).
// Ohne Fremdpakete (nur Node.js). Daten in DATA_DIR: SQLite-Datenbank (Standard) oder JSON-Dateien (STORAGE=json).
//
// Umgebungsvariablen:
//   PORT=8080            Port im Container
//   DATA_DIR=/data       Ablage für Konten und Fortschritt (als Volume einbinden!)
//   PUBLIC_DIR=…         Ordner mit der Web-App (Standard: ../ relativ zu dieser Datei bzw. /app/public)
//   INVITE_CODE=…        Einladungscode für neue Konten (leer = keine Registrierung möglich)
//   EXTRA_ORIGINS=…      weitere erlaubte Origins (Komma-getrennt); die Android-App ist immer erlaubt
//   ADMIN_NAMES=…        Kontonamen mit Verwaltungsrechten (Komma-getrennt); sonst das älteste Konto
//   PUID=99 / PGID=100   startet der Server als root, läuft er danach als dieser Benutzer (Unraid: nobody/users)
//   MAX_ACCOUNTS=200     höchstens so viele Konten
//   MAX_SYNC_MB=20       höchstens so viel Fortschritt pro Konto
//   TRUST_PROXY=auto     Client-Adresse aus CF-Connecting-IP/X-Forwarded-For nur von Proxys im lokalen Netz (auto),
//                        immer (1) oder nie (0)
//
// API (JSON):
//   GET  /api/health                         -> { ok, registration }
//   POST /api/register { name, password, invite } -> { token, name }
//   POST /api/login    { name, password }    -> { token, name }
//   POST /api/logout                          (Authorization: Bearer <token>)
//   GET  /api/me                              -> { name }
//   GET  /api/me/export                       -> alle eigenen Daten (Konto, Fortschritt, Online-Partien)
//   POST /api/me/delete { password }          -> Konto und Fortschritt endgültig löschen
//   POST /api/password { old, password }      -> { ok }
//   GET  /api/sync                            -> { rev, data, updated }   (If-None-Match: "<rev>" -> 304)
//   PUT  /api/sync     { baseRev, data }      -> { rev }   (409, wenn baseRev veraltet ist; data.summary -> Rangliste)
//   GET/POST /api/profile                     -> { name, displayName, showInRanking, admin }
//   GET  /api/leaderboard?today=JJJJ-MM-TT&week=JJJJ-MM-TT -> [{ displayName, puzzleRating, streak, … }]
//   Verwaltung (nur Administrator = ältestes Konto oder admin-Flag):
//   GET  /api/admin/users · DELETE /api/admin/users/<id> · GET/POST /api/admin/invite
//   POST /api/admin/users/<id>/password -> { password } (vorläufiges Passwort) · POST /api/admin/users/<id>/block { blocked }
//   Gruppen (jede mit eigenem Einladungscode; man sieht nur, wer mit einem in einer Gruppe ist):
//   GET /api/groups · POST /api/groups { name } (Administrator) · POST /api/groups/join { code }
//   GET/POST/DELETE /api/groups/<id> · POST /api/groups/<id>/leave · POST/DELETE /api/groups/<id>/members/<uid>
//   Online-Partien: /api/online/… (siehe online.mjs)
//   Server-Engine: GET /api/engine · POST /api/engine/eval (siehe engine.mjs; ENGINE_THREADS, ENGINE_HASH_MB …)
//   Server-Analysen: /api/analysis… (siehe analysis.mjs) · Turniere: /api/tournaments… (siehe tournaments.mjs)
//   Aufgaben: /api/tasks… (siehe tasks.mjs) · Eltern-Ansicht: GET /api/groups/<id>/progress (Gruppen-Admins)
//   Benachrichtigungen (Web Push): /api/push/… (siehe push.mjs; PUSH_SUBJECT=mailto:… als Kontakt für die Push-Dienste)
//   Verwaltung: GET /api/admin/stats · GET/POST /api/admin/backups · GET /api/admin/backups/<name> · POST …/<name>/restore
//   BACKUP_KEEP=14  so viele tägliche Backups in DATA_DIR/backups behalten (0 = keine automatischen)
//   STORAGE=sqlite  Ablage in DATA_DIR/coachess.sqlite (Standard; übernimmt beim ersten Start die JSON-Dateien)
//                   oder STORAGE=json für einzelne JSON-Dateien wie früher
import http from 'node:http';
import { chownSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { createFileStorage } from './storage.mjs';
import { createSqliteStorage, importJsonFiles, loadSqlite } from './storage-sqlite.mjs';
import { createCors, createClientIp, createRateLimiter, createRouter, send, readBody } from './http.mjs';
import { createAccounts } from './accounts.mjs';
import { createStatic } from './static.mjs';
import { accountRoutes } from './routes/account.mjs';
import { adminRoutes } from './routes/admin.mjs';
import { groupRoutes } from './routes/groups.mjs';
import { createOnline } from './online.mjs';
import { createEngineService } from './engine.mjs';
import { createTablebase } from './tablebase.mjs';
import { createAnalysisService } from './analysis.mjs';
import { createTournaments } from './tournaments.mjs';
import { createTasks } from './tasks.mjs';
import { createAiCoach } from './aicoach.mjs';
import { createStudies } from './studies.mjs';
import { createPush } from './push.mjs';
import { createBackups } from './backup.mjs';
import { createPuzzleService } from './puzzles.mjs';
import { createCompetitions } from './competitions.mjs';

// ---------- Einstellungen ----------
const here = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const PORT = +(env.PORT || 8080);
const DATA_DIR = resolve(env.DATA_DIR || join(here, '..', 'data-sync'));
const PUBLIC_DIR = resolve(env.PUBLIC_DIR || (existsSync('/app/public') ? '/app/public' : join(here, '..')));
const ORIGINS = new Set(['https://appassets.androidplatform.net', ...(env.EXTRA_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)]);
const LIMITS = {
  authBytes: 16 * 1024,
  syncBytes: Math.max(1, +(env.MAX_SYNC_MB || 20)) * 1024 * 1024,
  maxAccounts: Math.max(1, +(env.MAX_ACCOUNTS || 200)),
  // Anmelde-/Registrierversuche pro Adresse in 15 Minuten (für Tests höher einstellbar)
  authPerIp: Math.max(5, +(env.AUTH_LIMIT || 20)),
};

// ---------- Speicher und Konten ----------
// Standard: SQLite (DATA_DIR/coachess.sqlite). STORAGE=json: wie früher einzelne JSON-Dateien.
const STORAGE = (env.STORAGE || 'sqlite').toLowerCase() === 'json' ? 'json' : 'sqlite';
/** @type {(import('./storage.mjs').Storage & { close?: () => void })|null} */
let chosen = null;
/** node:sqlite (auch für den Puzzle-Vorrat), falls verfügbar */
let sqlite = null;
try { sqlite = await loadSqlite(); } catch (e) { console.error(`SQLite nicht verfügbar (${e.message})`); }
if (STORAGE === 'sqlite') {
  if (!sqlite) console.error('SQLite nicht verfügbar – verwende JSON-Dateien.');
  if (sqlite) {
    const db = createSqliteStorage(join(DATA_DIR, 'coachess.sqlite'), sqlite);
    try {
      const r = importJsonFiles(DATA_DIR, db);
      if (r) console.log(`Bisherige Daten in die Datenbank übernommen: ${r.imported} Dateien (Originale in ${join(DATA_DIR, 'json-archiv')})${r.skipped.length ? ` · übersprungen (beschädigt): ${r.skipped.join(', ')}` : ''}`);
    } catch (e) {
      db.close();
      console.error(`FEHLER: ${e.message}. Der Server startet nicht, damit keine Konten verloren gehen.`);
      console.error(`Sicherung prüfen (z. B. ${join(DATA_DIR, 'accounts.json.bak')}) oder die Datei reparieren.`);
      process.exit(1);
    }
    chosen = db;
  }
}
/** @type {import('./storage.mjs').Storage & { close?: () => void }} */
const storage = chosen || createFileStorage(DATA_DIR);
let accounts;
try {
  accounts = createAccounts({
    storage, inviteFallback: (env.INVITE_CODE || '').trim(), tokenDays: 365,
    adminNames: (env.ADMIN_NAMES || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean),
  });
} catch (e) {
  const file = storage.kind === 'sqlite' ? `accounts.json in ${join(DATA_DIR, 'coachess.sqlite')}` : join(DATA_DIR, 'accounts.json');
  console.error(`FEHLER: ${file} ist beschädigt (${e.message}). Der Server startet nicht, damit keine Konten verloren gehen.`);
  console.error(`Sicherung prüfen (z. B. ${file}.bak) oder die Datei reparieren.`);
  process.exit(1);
}
const getAccounts = () => accounts.data;
const { groupsOf, groupById, shareGroup, isGroupAdmin } = accounts;

// ---------- Fachmodule ----------
// Endspiel-Datenbank (Syzygy bis 5 Steine): Download auf Knopfdruck nach DATA_DIR/syzygy, oder SYZYGY_PATH
const tablebase = createTablebase({ dataDir: DATA_DIR, send, isAdmin: accounts.isAdmin, url: env.SYZYGY_URL || undefined, ownPath: env.SYZYGY_PATH || '' });
const engineService = createEngineService({ send, readBody, syzygyPath: tablebase.path });
let analysis = null; let tournaments = null;
const push = createPush({ storage, send, readBody });
const notify = (uid, msg) => { push.notify(uid, msg).catch(() => {}); };
const online = await createOnline({
  storage, publicDir: PUBLIC_DIR, getAccounts, saveAccounts: accounts.save, send, readBody, shareGroup, groupsOf, groupById, notify,
  listening: (uid) => push.isWaiting(uid),
  onFinish: (g) => { analysis?.onlineFinished(g); tournaments?.gameFinished(g); },
});
push.setActiveCount((uid) => online.activeCount(uid)); // Android-Dauerverbindung läuft nur bei aktiven Partien
analysis = createAnalysisService({ storage, send, readBody, engine: engineService, onlineGame: (id) => online.getGame(id) });
tournaments = createTournaments({ storage, send, readBody, online, getAccounts, groupsOf, groupById, isGroupAdmin });
const tasks = createTasks({ storage, send, readBody, getAccounts, shareGroup, notify });
const competitions = createCompetitions({ storage, publicDir: PUBLIC_DIR, send, readBody, getAccounts, groupsOf, groupById, shareGroup, notify });
const backups = createBackups({ dataDir: DATA_DIR, storage });
// Puzzle-Vorrat (eigene Datenbank DATA_DIR/puzzles.sqlite; braucht SQLite). Geladen wird er erst auf Knopfdruck in der Verwaltung.
// PUZZLE_SOURCE_FILE: statt des Downloads eine lokale lichess_db_puzzle.csv.zst lesen (Tests, Server ohne Internet)
const puzzles = sqlite ? createPuzzleService({
  dataDir: DATA_DIR, publicDir: PUBLIC_DIR, sqlite, send, readBody, isAdmin: accounts.isAdmin, sourceFile: env.PUZZLE_SOURCE_FILE || undefined,
}) : null;

/** Alles, was andere Module über ein Konto wissen, vergessen (Konto löschen) */
const forgetUser = (uid) => { online.forget(uid); analysis.forget(uid); tasks.forget(uid); push.forget(uid); puzzles?.forget(uid); competitions.forget(uid); studies.forget(uid); };

const STARTED = Date.now();
let APP_VERSION = '?';
try { APP_VERSION = /APP_VERSION = '([^']+)'/.exec(readFileSync(join(PUBLIC_DIR, 'js', 'version.js'), 'utf8'))?.[1] || '?'; } catch { /* egal */ }
/** Serverzustand für die Verwaltungsseite */
function stats() {
  const now = Date.now();
  const users = accounts.data.users;
  const seen = (u) => Math.max(u.lastSync || 0, online.lastSeen(u.id));
  // Backups liegen immer als Dateien in DATA_DIR/backups; bei SQLite zählt die Datenbankdatei selbst
  const backupBytes = dirSize(join(DATA_DIR, 'backups'));
  const parts = Object.fromEntries(['users', 'online', 'analysis'].map((d) => [d, storage.size(d)]));
  const total = storage.kind === 'sqlite' ? dirSize(join(DATA_DIR, 'coachess.sqlite')) + dirSize(join(DATA_DIR, 'coachess.sqlite-wal')) + backupBytes : storage.size();
  const dataUsage = { total, ...parts, backups: backupBytes, storage: storage.kind };
  return {
    version: APP_VERSION, uptime: Math.round((now - STARTED) / 1000), node: process.version,
    system: { cpus: os.availableParallelism?.() || os.cpus().length, load: os.loadavg().map((x) => Math.round(x * 100) / 100), memTotal: os.totalmem(), memFree: os.freemem(), rss: process.memoryUsage().rss },
    users: { total: users.length, blocked: users.filter((u) => u.blocked).length, online: users.filter((u) => online.isOnline(u.id)).length,
      active24h: users.filter((u) => now - seen(u) < 86400000).length, active7d: users.filter((u) => now - seen(u) < 7 * 86400000).length, max: LIMITS.maxAccounts },
    groups: accounts.data.groups.length, games: online.stats(), tournaments: tournaments.stats(),
    engine: engineService.stats(), analysis: analysis.stats(), data: dataUsage,
    backups: { keep: backups.keep, list: backups.list().slice(0, 20) },
    tablebase: tablebase.status(),
    puzzles: puzzles ? { ...puzzles.status(), bytes: dirSize(join(DATA_DIR, 'puzzles.sqlite')) } : null,
  };
}

// ---------- Routing ----------
const limiter = createRateLimiter();
setInterval(() => limiter.sweep(), 600000).unref();
// KI-Coach (Sprach-KI über den eigenen Server, z. B. Ollama): Einstellungen → KI-Coach oder AI_BASE_URL/AI_MODEL
const aiCoach = createAiCoach({ storage, send, readBody, isAdmin: accounts.isAdmin, limiter, env });
const studies = createStudies({ storage, send, readBody, getAccounts, groupsOf, groupById });
const router = createRouter({ authenticate: accounts.authenticate });
router
  .mount('/api/online/', online.handle)
  .mount('/api/engine', engineService.handle)
  .mount('/api/admin/tablebase', tablebase.handle)
  .mount('/api/studies', studies.handle)
  .mount('/api/coach/', aiCoach.handle)
  .mount('/api/admin/coach', aiCoach.handle)
  .mount('/api/analysis', analysis.handle)
  .mount('/api/tournaments', tournaments.handle)
  .mount('/api/tasks', tasks.handle)
  .mount('/api/daily', competitions.handle)
  .mount('/api/duels', competitions.handle)
  .mount('/api/push/', push.handle);
if (puzzles) router.mount('/api/puzzles', puzzles.handle).mount('/api/admin/puzzles', puzzles.handle);
accountRoutes(router, {
  accounts, limiter, limits: LIMITS, forgetUser,
  exportExtras: (uid) => ({ onlineGames: online.exportFor(uid), tasks: tasks.exportFor(uid), ...competitions.exportFor(uid), ...(puzzles ? puzzles.exportFor(uid) : {}), sharedStudies: studies.exportFor(uid) }),
});
adminRoutes(router, { accounts, backups, limits: LIMITS, forgetUser, revokePush: push.forget, stats, restart: () => setTimeout(() => process.exit(0), 500) });
groupRoutes(router, { accounts, limiter, limits: LIMITS, taskStats: tasks.statsFor });

const cors = createCors(ORIGINS);
const clientIp = createClientIp((env.TRUST_PROXY || 'auto').toLowerCase());
const serveStatic = createStatic(PUBLIC_DIR);

const server = http.createServer(async (req, res) => {
  try {
    let path;
    try { path = decodeURIComponent(new URL(req.url || '/', 'http://x').pathname); } catch { return send(res, 400, { error: 'Ungültige Adresse' }); }
    if (path.startsWith('/api/')) {
      cors(req, res);
      if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      if (!await router.dispatch(req, res, path, clientIp(req))) send(res, 404, { error: 'Unbekannt' });
    } else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, path);
    else send(res, 405, { error: 'Methode nicht erlaubt' });
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Serverfehler' });
    if (!e.status) console.error(e);
  }
});
// Sauber beenden (docker stop / Update): keine neuen Anfragen, laufende abschließen
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { engineService.close(); server.close(() => { storage.close?.(); puzzles?.close(); process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); });

// Zeitlimits gegen hängende Verbindungen (Long-Polling dauert höchstens 25 s)
server.headersTimeout = 20000;
server.requestTimeout = 180000;
server.keepAliveTimeout = 30000;

server.listen(PORT, () => {
  dropPrivileges();
  engineService.start();
  backups.start();
  console.log(`CoaChess läuft auf Port ${PORT} · Daten: ${DATA_DIR} (${storage.kind === 'sqlite' ? 'SQLite' : 'JSON-Dateien'}) · Registrierung ${accounts.registrationOpen() ? 'mit Einladungscode' : 'aus'} · ${accounts.data.groups.length} Gruppe(n)${process.getuid?.() === 0 ? ' · WARNUNG: läuft als root' : ''}`);
});

/** Größe einer Datei oder eines Ordners in Bytes (0, wenn es ihn nicht gibt) */
function dirSize(p) {
  try { const st = statSync(p); return st.isDirectory() ? readdirSync(p).reduce((a, f) => a + dirSize(join(p, f)), 0) : st.size; } catch { return 0; }
}

/** Als root gestartet (Docker)? Dann den Datenordner übergeben und als einfacher Benutzer weiterlaufen. */
function dropPrivileges() {
  if (process.getuid?.() !== 0 || env.PUID === undefined) return;
  const uid = +env.PUID; const gid = +(env.PGID ?? env.PUID);
  if (!Number.isInteger(uid) || uid <= 0 || !Number.isInteger(gid)) return;
  const walk = (p) => {
    try { chownSync(p, uid, gid); } catch { /* egal */ }
    try { if (statSync(p).isDirectory()) for (const f of readdirSync(p)) walk(join(p, f)); } catch { /* egal */ }
  };
  walk(DATA_DIR);
  try { process.setgroups?.([gid]); process.setgid?.(gid); process.setuid?.(uid); } catch (e) { console.error(`Konnte nicht zu Benutzer ${uid}:${gid} wechseln: ${e.message}`); }
}
