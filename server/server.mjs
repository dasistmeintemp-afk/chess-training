// CoaChess-Server: liefert die Web-App aus und synchronisiert den Fortschritt (/api).
// Ohne Fremdpakete (nur Node.js). Daten als JSON-Dateien in DATA_DIR.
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
import http from 'node:http';
import { chownSync, copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { createOnline } from './online.mjs';
import { createEngineService } from './engine.mjs';
import { createAnalysisService } from './analysis.mjs';
import { createTournaments } from './tournaments.mjs';
import { createTasks } from './tasks.mjs';
import { createPush } from './push.mjs';
import { createBackups } from './backup.mjs';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 8080);
const DATA_DIR = resolve(process.env.DATA_DIR || join(here, '..', 'data-sync'));
const PUBLIC_DIR = resolve(process.env.PUBLIC_DIR || (existsSync('/app/public') ? '/app/public' : join(here, '..')));
const INVITE_CODE = (process.env.INVITE_CODE || '').trim();
const ORIGINS = new Set(['https://appassets.androidplatform.net', ...(process.env.EXTRA_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)]);
const TOKEN_DAYS = 365;
const MAX_SYNC_BYTES = Math.max(1, +(process.env.MAX_SYNC_MB || 20)) * 1024 * 1024;
const MAX_ACCOUNTS = Math.max(1, +(process.env.MAX_ACCOUNTS || 200));
const TRUST_PROXY = (process.env.TRUST_PROXY || 'auto').toLowerCase();
const MAX_AUTH_BYTES = 16 * 1024;
// Anmelde-/Registrierversuche pro Adresse in 15 Minuten (für Tests höher einstellbar)
const AUTH_LIMIT = Math.max(5, +(process.env.AUTH_LIMIT || 20));

mkdirSync(join(DATA_DIR, 'users'), { recursive: true });

// ---------- Ablage ----------
const ACCOUNTS = join(DATA_DIR, 'accounts.json');
/** Liest JSON. Fehlt die Datei: fallback. Ist sie beschädigt: Fehler (nie stillschweigend überschreiben). */
function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, 'utf8'));
}
/** Atomar schreiben (temporäre Datei + Umbenennen); optional die vorige Version als .bak behalten. */
function writeJson(file, obj, keepBackup = false) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(obj));
  if (keepBackup && existsSync(file)) { try { copyFileSync(file, `${file}.bak`); } catch { /* egal */ } }
  renameSync(tmp, file);
}
let accounts;
try {
  accounts = readJson(ACCOUNTS, { users: [], tokens: [] });
  if (!Array.isArray(accounts.users) || !Array.isArray(accounts.tokens)) throw new Error('unerwarteter Aufbau');
} catch (e) {
  console.error(`FEHLER: ${ACCOUNTS} ist beschädigt (${e.message}). Der Server startet nicht, damit keine Konten verloren gehen.`);
  console.error(`Sicherung prüfen (z. B. ${ACCOUNTS}.bak) oder die Datei reparieren.`);
  process.exit(1);
}
// Servereinstellungen (Einladungscode, auf der Verwaltungsseite änderbar). INVITE_CODE gilt, bis dort einer gesetzt wird.
const SETTINGS = join(DATA_DIR, 'settings.json');
let settings = {};
try { settings = readJson(SETTINGS, {}); } catch (e) { console.error(`${SETTINGS} beschädigt (${e.message}) – verwende INVITE_CODE.`); }
// ---------- Gruppen ----------
// Jede Gruppe hat einen eigenen Einladungscode. Wer sich damit registriert (oder als Angemeldeter beitritt),
// ist Mitglied. Rangliste, Spielerliste und Online-Herausforderungen zeigen nur Leute aus gemeinsamen Gruppen.
if (!Array.isArray(accounts.groups)) {
  // Übernahme: alle bisherigen Konten in eine Gruppe „Familie“ mit dem bisherigen Einladungscode
  const first = accounts.users.reduce((a, u) => (!a || (u.created || 0) < (a.created || 0) ? u : a), null);
  const code = typeof settings.invite === 'string' ? settings.invite : INVITE_CODE;
  const g = { id: randomBytes(6).toString('hex'), name: 'Familie', invite: code, created: Date.now(), admins: first ? [first.id] : [] };
  accounts.groups = [g];
  for (const u of accounts.users) u.groups = [g.id];
  writeJson(ACCOUNTS, accounts, true);
}
const groupById = (id) => accounts.groups.find((g) => g.id === id);
const groupsOf = (u) => (Array.isArray(u?.groups) ? u.groups : []).filter((id) => groupById(id));
const membersOf = (gid) => accounts.users.filter((u) => groupsOf(u).includes(gid));
const shareGroup = (a, b) => a.id === b.id || groupsOf(a).some((g) => groupsOf(b).includes(g));
const isGroupAdmin = (u, g) => !!g && (g.admins.includes(u.id) || isAdmin(u));
/** Gruppe zum Einladungscode (zeitkonstant verglichen) */
function groupByCode(code) {
  const inv = Buffer.from(String(code || '').trim());
  if (!inv.length) return null;
  return accounts.groups.find((g) => { const w = Buffer.from(g.invite || ''); return w.length && w.length === inv.length && timingSafeEqual(w, inv); }) || null;
}
const inviteCode = () => accounts.groups[0]?.invite || '';  // Kompatibilität: Code der ersten Gruppe
const registrationOpen = () => accounts.groups.some((g) => g.invite);
const newCode = () => Array.from(randomBytes(10), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
/** Administrator: Konto mit admin-Flag, sonst das älteste Konto. */
const ADMIN_NAMES = (process.env.ADMIN_NAMES || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
function isAdmin(user) {
  if (ADMIN_NAMES.length) return ADMIN_NAMES.includes(user.key);
  if (accounts.users.some((u) => u.admin)) return !!user.admin;
  const oldest = accounts.users.reduce((a, u) => (!a || (u.created || 0) < (a.created || 0) ? u : a), null);
  return oldest?.id === user.id;
}
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Zusammenfassung für die Rangliste (vom Gerät berechnet, hier nur geprüft). */
function cleanSummary(x) {
  if (!x || typeof x !== 'object') return null;
  const n = (v, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
  return {
    puzzleRating: n(x.puzzleRating, 4000), puzzlesSolved: n(x.puzzlesSolved, 1e7), streak: n(x.streak, 1e5),
    lastActiveDay: DAY_RE.test(x.lastActiveDay) ? x.lastActiveDay : null, week: DAY_RE.test(x.week) ? x.week : null,
    weekPuzzles: n(x.weekPuzzles, 1e6), elo: n(x.elo, 4000), eloGames: n(x.eloGames, 1e6),
    woodpeckerBest: n(x.woodpeckerBest, 1e9), woodpeckerSize: n(x.woodpeckerSize, 1e4), lessonsDone: n(x.lessonsDone, 1e4),
    // Eltern-Ansicht (nur wenn die App sie mitschickt): Aktivität, Fehler-Training, Schwächen
    shareProgress: x.shareProgress === true,
    ...(x.shareProgress === true ? {
      recent: Array.isArray(x.recent) ? x.recent.slice(0, 14).map((v) => n(v, 1e5)) : [],
      week7: Object.fromEntries(Object.entries(x.week7 && typeof x.week7 === 'object' ? x.week7 : {}).filter(([k]) => /^[a-z]{2,12}$/.test(k)).slice(0, 12).map(([k, v]) => [k, n(v, 1e5)])),
      mistakesTotal: n(x.mistakesTotal, 1e6), mistakesDue: n(x.mistakesDue, 1e6), mistakesMastered: n(x.mistakesMastered, 1e6),
      weak: Array.isArray(x.weak) ? x.weak.filter((k) => typeof k === 'string' && /^[a-zA-Z]{2,24}$/.test(k)).slice(0, 3) : [],
      gamesTotal: n(x.gamesTotal, 1e6), gamesWeek: n(x.gamesWeek, 1e5), accuracy: x.accuracy == null ? null : n(x.accuracy, 100),
    } : {}),
  };
}
const profileOf = (u) => ({ name: u.name, displayName: u.displayName || u.name, showInRanking: u.showInRanking !== false, admin: isAdmin(u), groupAdmin: accounts.groups.some((g) => g.admins.includes(u.id)), mustChangePassword: !!u.tempPassword });

/** Fortschritt eines Nutzers; bei beschädigter Datei die Sicherung. */
function readUserDoc(id) {
  const empty = { rev: 0, data: null, updated: 0 };
  try { return readJson(userFile(id), empty); } catch (e) {
    console.error(`Fortschritt ${id} beschädigt (${e.message}) – verwende die Sicherung.`);
    try { return readJson(`${userFile(id)}.bak`, empty); } catch { return empty; }
  }
}
const saveAccounts = () => writeJson(ACCOUNTS, accounts, true);
const userFile = (id) => join(DATA_DIR, 'users', `${id}.json`);

// ---------- Passwörter & Token ----------
const sha = (s) => createHash('sha256').update(s).digest('hex');
function hashPassword(pw, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex') };
}
function checkPassword(pw, user) {
  const a = Buffer.from(hashPassword(pw, user.salt).hash, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
function issueToken(user) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  accounts.tokens = accounts.tokens.filter((t) => t.expires > now);
  accounts.tokens.push({ h: sha(token), user: user.id, expires: now + TOKEN_DAYS * 86400000 });
  saveAccounts();
  return token;
}
function authUser(req) {
  const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || '');
  if (!m) return null;
  const h = sha(m[1]);
  const t = accounts.tokens.find((x) => x.h === h && x.expires > Date.now());
  const u = t ? accounts.users.find((x) => x.id === t.user) : null;
  return u && !u.blocked ? u : null;
}

// ---------- Schutz gegen Durchprobieren ----------
const attempts = new Map(); // key -> [timestamps]
function limited(key, max, windowMs) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < windowMs);
  attempts.set(key, list);
  return list.length >= max;
}
function hit(key) { const l = attempts.get(key) || []; l.push(Date.now()); attempts.set(key, l); }
setInterval(() => { const now = Date.now(); for (const [k, l] of attempts) if (!l.some((t) => now - t < 3600000)) attempts.delete(k); }, 600000).unref();
// Weitergeleitete Client-Adresse nur glauben, wenn die Anfrage von einem Proxy im eigenen Netz kommt
// (cloudflared, Reverse-Proxy). Sonst könnte ein Angreifer den Header fälschen und die Sperre umgehen.
const PRIVATE_IP = /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd|fe80:|::ffff:(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/i;
function clientIp(req) {
  const peer = String(req.socket.remoteAddress || '?');
  const trust = TRUST_PROXY === '1' || (TRUST_PROXY === 'auto' && PRIVATE_IP.test(peer));
  if (!trust) return peer;
  const fwd = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return String(fwd || peer);
}

// ---------- HTTP-Helfer ----------
function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}
function send(res, status, obj, headers = {}) {
  const body = obj === undefined ? '' : JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}
function readBody(req, limit) {
  return new Promise((ok, fail) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { fail(Object.assign(new Error('zu groß'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { fail(Object.assign(new Error('ungültiges JSON'), { status: 400 })); } });
    req.on('error', fail);
  });
}
const validName = (n) => typeof n === 'string' && /^[\p{L}\p{N} _.-]{2,24}$/u.test(n.trim());

// ---------- API ----------
async function api(req, res, path) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const ip = clientIp(req);

  if (path === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, registration: registrationOpen(), operator: typeof settings.operator === 'string' ? settings.operator : '' });

  if ((path === '/api/register' || path === '/api/login') && req.method === 'POST') {
    if (limited(`ip:${ip}`, AUTH_LIMIT, 15 * 60000)) return send(res, 429, { error: 'Zu viele Versuche – bitte in 15 Minuten erneut.' });
    const b = await readBody(req, MAX_AUTH_BYTES);
    const name = String(b.name || '').trim();
    const pw = String(b.password || '');
    if (path === '/api/register') {
      hit(`ip:${ip}`);
      if (!registrationOpen()) return send(res, 403, { error: 'Registrierung ist auf diesem Server ausgeschaltet.' });
      const group = groupByCode(b.invite);
      if (!group) return send(res, 403, { error: 'Einladungscode stimmt nicht.' });
      if (!validName(name)) return send(res, 400, { error: 'Name: 2–24 Zeichen (Buchstaben, Ziffern, Leerzeichen, - _ .).' });
      if (pw.length < 8) return send(res, 400, { error: 'Das Passwort braucht mindestens 8 Zeichen.' });
      if (accounts.users.some((u) => u.key === name.toLowerCase())) return send(res, 409, { error: 'Diesen Namen gibt es schon.' });
      if (accounts.users.length >= MAX_ACCOUNTS) return send(res, 403, { error: 'Auf diesem Server ist kein Platz für weitere Konten.' });
      const user = { id: randomBytes(8).toString('hex'), name, key: name.toLowerCase(), created: Date.now(), groups: [group.id], ...hashPassword(pw) };
      accounts.users.push(user);
      saveAccounts();
      return send(res, 200, { token: issueToken(user), name: user.name });
    }
    // Anmeldung
    const key = name.toLowerCase();
    if (limited(`user:${key}`, 8, 15 * 60000)) return send(res, 429, { error: 'Zu viele Fehlversuche für diesen Namen – bitte in 15 Minuten erneut.' });
    const user = accounts.users.find((u) => u.key === key);
    if (!user || !checkPassword(pw, user)) { hit(`ip:${ip}`); hit(`user:${key}`); return send(res, 401, { error: 'Name oder Passwort stimmt nicht.' }); }
    if (user.blocked) return send(res, 403, { error: 'Dieses Konto ist gesperrt. Bitte an den Betreiber wenden.' });
    return send(res, 200, { token: issueToken(user), name: user.name });
  }

  const user = authUser(req);
  if (!user) return send(res, 401, { error: 'Nicht angemeldet.' });

  if (path === '/api/me' && req.method === 'GET') return send(res, 200, profileOf(user));
  if (await online.handle(req, res, path, user)) return;
  if (path.startsWith('/api/engine') && await engineService.handle(req, res, path, user)) return;
  if (path.startsWith('/api/analysis') && await analysis.handle(req, res, path, user)) return;
  if (path.startsWith('/api/tournaments') && await tournaments.handle(req, res, path, user)) return;
  if (path.startsWith('/api/tasks') && await tasks.handle(req, res, path, user)) return;
  if (path.startsWith('/api/push/') && await push.handle(req, res, path, user)) return;

  // ---------- Datenschutz: eigene Daten herunterladen, Konto löschen ----------
  if (path === '/api/me/export' && req.method === 'GET') {
    const { hash: _h, salt: _s, ...account } = user;
    return send(res, 200, {
      exported: new Date().toISOString(), account: { ...account, admin: isAdmin(user) },
      progress: readUserDoc(user.id), onlineGames: online.exportFor(user.id), tasks: tasks.exportFor(user.id),
    }, { 'Content-Disposition': 'attachment; filename="schachtrainer-meine-daten.json"' });
  }
  if (path === '/api/me/delete' && req.method === 'POST') {
    const b = await readBody(req, MAX_AUTH_BYTES);
    if (limited(`del:${user.id}`, 5, 15 * 60000)) return send(res, 429, { error: 'Zu viele Versuche – bitte in 15 Minuten erneut.' });
    if (!checkPassword(String(b.password || ''), user)) { hit(`del:${user.id}`); return send(res, 403, { error: 'Passwort stimmt nicht.' }); }
    online.forget(user.id);
    analysis.forget(user.id);
    tasks.forget(user.id);
    push.forget(user.id);
    accounts.users = accounts.users.filter((u) => u.id !== user.id);
    accounts.tokens = accounts.tokens.filter((t) => t.user !== user.id);
    saveAccounts();
    for (const f of [userFile(user.id), `${userFile(user.id)}.bak`]) { try { if (existsSync(f)) unlinkSync(f); } catch { /* egal */ } }
    return send(res, 200, { ok: true });
  }

  if (path === '/api/profile') {
    if (req.method === 'GET') return send(res, 200, profileOf(user));
    if (req.method === 'POST') {
      const b = await readBody(req, MAX_AUTH_BYTES);
      if (b.displayName !== undefined) {
        const dn = String(b.displayName).trim();
        if (!validName(dn)) return send(res, 400, { error: 'Anzeigename: 2–24 Zeichen (Buchstaben, Ziffern, Leerzeichen, - _ .).' });
        user.displayName = dn;
      }
      if (b.showInRanking !== undefined) user.showInRanking = !!b.showInRanking;
      saveAccounts();
      return send(res, 200, profileOf(user));
    }
  }

  if (path === '/api/leaderboard' && req.method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    const today = DAY_RE.test(q.get('today') || '') ? q.get('today') : null;
    const week = DAY_RE.test(q.get('week') || '') ? q.get('week') : null;
    const yesterday = today ? new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10) : null;
    const gid = q.get('group');
    const visible = (u) => (gid ? groupsOf(user).includes(gid) && groupsOf(u).includes(gid) : shareGroup(user, u));
    const rows = accounts.users.filter((u) => visible(u) && u.showInRanking !== false && (u.summary || u.onlineGames)).map((u) => {
      const sm = u.summary || cleanSummary({});
      // Serie verfällt, wenn zuletzt vor gestern trainiert wurde; Wochenwert nur für die laufende Woche
      const streakAlive = !today || (sm.lastActiveDay && sm.lastActiveDay >= yesterday);
      return {
        displayName: u.displayName || u.name, me: u.id === user.id, updated: u.lastSync || 0,
        puzzleRating: sm.puzzleRating, puzzlesSolved: sm.puzzlesSolved, streak: streakAlive ? sm.streak : 0,
        weekPuzzles: !week || sm.week === week ? sm.weekPuzzles : 0, elo: sm.eloGames ? sm.elo : null, eloGames: sm.eloGames,
        woodpeckerBest: sm.woodpeckerBest || null, woodpeckerSize: sm.woodpeckerSize || null, lessonsDone: sm.lessonsDone,
        onlineRating: u.onlineGames ? u.onlineRating : null, onlineGames: u.onlineGames || 0,
      };
    });
    return send(res, 200, rows);
  }

  if (path.startsWith('/api/admin/')) {
    if (!isAdmin(user)) return send(res, 403, { error: 'Nur für den Administrator.' });
    if (path === '/api/admin/users' && req.method === 'GET') {
      return send(res, 200, accounts.users.map((u) => ({ id: u.id, name: u.name, displayName: u.displayName || u.name, created: u.created, lastSync: u.lastSync || null, admin: isAdmin(u), me: u.id === user.id, blocked: !!u.blocked, groups: groupsOf(u) })));
    }
    const mp = /^\/api\/admin\/users\/([0-9a-f]{16})\/(password|block)$/.exec(path);
    if (mp && req.method === 'POST') {
      const target = accounts.users.find((u) => u.id === mp[1]);
      if (!target) return send(res, 404, { error: 'Konto nicht gefunden.' });
      if (target.id === user.id) return send(res, 400, { error: 'Für das eigene Konto bitte die Einstellungen benutzen.' });
      if (mp[2] === 'password') {
        // vorläufiges Passwort: der Administrator gibt es weiter, beim nächsten Mal ändert man es selbst
        const pw = Array.from(randomBytes(10), (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
        Object.assign(target, hashPassword(pw), { tempPassword: true });
        accounts.tokens = accounts.tokens.filter((t) => t.user !== target.id);
        saveAccounts();
        return send(res, 200, { password: pw });
      }
      const b = await readBody(req, MAX_AUTH_BYTES);
      target.blocked = !!b.blocked;
      if (target.blocked) { accounts.tokens = accounts.tokens.filter((t) => t.user !== target.id); push.forget(target.id); }
      saveAccounts();
      return send(res, 200, { blocked: target.blocked });
    }
    const m = /^\/api\/admin\/users\/([0-9a-f]{16})$/.exec(path);
    if (m && req.method === 'DELETE') {
      if (m[1] === user.id) return send(res, 400, { error: 'Das eigene Konto kann hier nicht gelöscht werden.' });
      if (!accounts.users.some((u) => u.id === m[1])) return send(res, 404, { error: 'Konto nicht gefunden.' });
      online.forget(m[1]);
      analysis.forget(m[1]);
      tasks.forget(m[1]);
      push.forget(m[1]);
      accounts.users = accounts.users.filter((u) => u.id !== m[1]);
      accounts.tokens = accounts.tokens.filter((t) => t.user !== m[1]);
      saveAccounts();
      // Fortschritt nicht sofort vernichten, sondern beiseitelegen
      try { if (existsSync(userFile(m[1]))) renameSync(userFile(m[1]), `${userFile(m[1])}.geloescht`); } catch { /* egal */ }
      return send(res, 200, { ok: true });
    }
    if (path === '/api/admin/stats' && req.method === 'GET') {
      const now = Date.now();
      const seen = (u) => Math.max(u.lastSync || 0, online.lastSeen(u.id));
      return send(res, 200, {
        version: APP_VERSION, uptime: Math.round((now - STARTED) / 1000), node: process.version,
        system: { cpus: os.availableParallelism?.() || os.cpus().length, load: os.loadavg().map((x) => Math.round(x * 100) / 100), memTotal: os.totalmem(), memFree: os.freemem(), rss: process.memoryUsage().rss },
        users: { total: accounts.users.length, blocked: accounts.users.filter((u) => u.blocked).length, online: accounts.users.filter((u) => online.isOnline(u.id)).length,
          active24h: accounts.users.filter((u) => now - seen(u) < 86400000).length, active7d: accounts.users.filter((u) => now - seen(u) < 7 * 86400000).length, max: MAX_ACCOUNTS },
        groups: accounts.groups.length, games: online.stats(), tournaments: tournaments.stats(),
        engine: engineService.stats(), analysis: analysis.stats(), data: dataUsage(),
        backups: { keep: backups.keep, list: backups.list().slice(0, 20) },
      });
    }
    if (path === '/api/admin/backups') {
      if (req.method === 'GET') return send(res, 200, { keep: backups.keep, list: backups.list() });
      if (req.method === 'POST') { try { return send(res, 200, backups.create()); } catch (e) { return send(res, 500, { error: `Backup fehlgeschlagen: ${e.message}` }); } }
    }
    const mb = /^\/api\/admin\/backups\/([\w.-]+)(\/restore)?$/.exec(path);
    if (mb) {
      const file = backups.path(mb[1]);
      if (!file) return send(res, 404, { error: 'Backup nicht gefunden.' });
      if (!mb[2] && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${mb[1]}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        createReadStream(file).pipe(res); return;
      }
      if (mb[2] && req.method === 'POST') {
        const r = backups.restore(mb[1]);
        console.log(`Backup ${mb[1]} wiederhergestellt (vorher gesichert: ${r.safety}) – Server startet neu`);
        send(res, 200, { ...r, restart: true });
        // Die Daten liegen im Speicher: neu starten, damit der Stand aus dem Backup gilt (Docker startet den Container wieder)
        setTimeout(() => process.exit(0), 500);
        return;
      }
    }
    if (path === '/api/admin/operator' && req.method === 'POST') {
      const b = await readBody(req, MAX_AUTH_BYTES);
      settings.operator = String(b.text || '').trim().slice(0, 500);
      writeJson(SETTINGS, settings, true);
      return send(res, 200, { text: settings.operator });
    }
    if (path === '/api/admin/invite') {
      if (req.method === 'GET') return send(res, 200, { code: inviteCode() });
      if (req.method === 'POST') {
        const b = await readBody(req, MAX_AUTH_BYTES);
        if (typeof b.code === 'string' && !/^[\w-]{6,40}$/.test(b.code)) return send(res, 400, { error: 'Eigener Code: 6–40 Zeichen (Buchstaben, Ziffern, - _).' });
        const code = b.disable ? '' : typeof b.code === 'string' ? b.code : newCode();
        if (code && accounts.groups.some((g, i) => i > 0 && g.invite === code)) return send(res, 409, { error: 'Diesen Code hat schon eine andere Gruppe.' });
        if (accounts.groups[0]) accounts.groups[0].invite = code;
        saveAccounts();
        return send(res, 200, { code: inviteCode() });
      }
    }
  }

  if (path === '/api/groups' || path.startsWith('/api/groups/')) return groupsApi(req, res, path, user);

  if (path === '/api/logout' && req.method === 'POST') {
    const h = sha((req.headers.authorization || '').slice(7));
    accounts.tokens = accounts.tokens.filter((t) => t.h !== h);
    saveAccounts();
    return send(res, 200, { ok: true });
  }

  if (path === '/api/password' && req.method === 'POST') {
    const b = await readBody(req, MAX_AUTH_BYTES);
    if (!checkPassword(String(b.old || ''), user)) return send(res, 403, { error: 'Altes Passwort stimmt nicht.' });
    if (String(b.password || '').length < 8) return send(res, 400, { error: 'Das Passwort braucht mindestens 8 Zeichen.' });
    Object.assign(user, hashPassword(String(b.password)));
    delete user.tempPassword;
    accounts.tokens = accounts.tokens.filter((t) => t.user !== user.id); // überall abmelden
    saveAccounts();
    return send(res, 200, { ok: true, token: issueToken(user) });
  }

  if (path === '/api/sync') {
    const doc = readUserDoc(user.id);
    if (req.method === 'GET') {
      const etag = `"${doc.rev}"`;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-store' }); res.end(); return; }
      return send(res, 200, doc, { ETag: etag });
    }
    if (req.method === 'PUT') {
      const b = await readBody(req, MAX_SYNC_BYTES);
      if (+b.baseRev !== doc.rev) return send(res, 409, { error: 'Veraltet', rev: doc.rev });
      const d = b.data;
      if (!d || typeof d !== 'object' || Array.isArray(d) || (d.kv !== undefined && (typeof d.kv !== 'object' || Array.isArray(d.kv))) || (d.games !== undefined && !Array.isArray(d.games))) {
        return send(res, 400, { error: 'Ungültige Daten' });
      }
      const next = { rev: doc.rev + 1, data: d, updated: Date.now() };
      writeJson(userFile(user.id), next, true);
      // Rangliste: Zusammenfassung des Geräts übernehmen
      const sm = cleanSummary(d.summary);
      if (sm) user.summary = sm;
      user.lastSync = Date.now();
      saveAccounts();
      return send(res, 200, { rev: next.rev }, { ETag: `"${next.rev}"` });
    }
  }
  return send(res, 404, { error: 'Unbekannt' });
}

const engineService = createEngineService({ send, readBody });
let analysis = null; let tournaments = null;
const safeRead = (f, d) => { try { return readJson(f, d); } catch (e) { console.error(`${f} beschädigt: ${e.message}`); return d; } };
const push = createPush({ dataDir: DATA_DIR, readJson: safeRead, writeJson, send, readBody });
const notify = (uid, msg) => { push.notify(uid, msg).catch(() => {}); };
const online = await createOnline({
  notify,
  dataDir: DATA_DIR, publicDir: PUBLIC_DIR, getAccounts: () => accounts, saveAccounts, writeJson, send, readBody,
  shareGroup, groupsOf, groupById,
  onFinish: (g) => { analysis?.onlineFinished(g); tournaments?.gameFinished(g); },
});
analysis = createAnalysisService({ dataDir: DATA_DIR, writeJson, send, readBody, engine: engineService, onlineGame: (id) => online.getGame(id) });
tournaments = createTournaments({ dataDir: DATA_DIR, readJson: (f, d) => { try { return readJson(f, d); } catch (e) { console.error(`${f} beschädigt: ${e.message}`); return d; } }, writeJson, send, readBody, online, getAccounts: () => accounts, groupsOf, groupById, isGroupAdmin });
const tasks = createTasks({ dataDir: DATA_DIR, readJson: safeRead, writeJson, send, readBody, getAccounts: () => accounts, shareGroup, notify });
const backups = createBackups({ dataDir: DATA_DIR });
const STARTED = Date.now();
let APP_VERSION = '?';
try { APP_VERSION = /APP_VERSION = '([^']+)'/.exec(readFileSync(join(PUBLIC_DIR, 'js', 'version.js'), 'utf8'))?.[1] || '?'; } catch { /* egal */ }
/** Größe des Datenordners (Bytes), nach Bereichen */
function dataUsage() {
  const sizeOf = (p) => { try { const st = statSync(p); if (!st.isDirectory()) return st.size; return readdirSync(p).reduce((a, f) => a + sizeOf(join(p, f)), 0); } catch { return 0; } };
  const parts = Object.fromEntries(['users', 'online', 'analysis', 'backups'].map((d) => [d, sizeOf(join(DATA_DIR, d))]));
  return { total: sizeOf(DATA_DIR), ...parts };
}

// ---------- Gruppen-API ----------
const validGroupName = (n) => typeof n === 'string' && /^[\p{L}\p{N} _.&'-]{2,32}$/u.test(n.trim());
function groupInfo(g, user) {
  const admin = isGroupAdmin(user, g);
  return {
    id: g.id, name: g.name, member: groupsOf(user).includes(g.id), admin, members: membersOf(g.id).length,
    ...(admin ? { invite: g.invite || '' } : {}),
  };
}
async function groupsApi(req, res, path, user) {
  if (path === '/api/groups' && req.method === 'GET') {
    const list = accounts.groups.filter((g) => groupsOf(user).includes(g.id) || isAdmin(user));
    return send(res, 200, list.map((g) => groupInfo(g, user)));
  }
  if (path === '/api/groups' && req.method === 'POST') {
    if (!isAdmin(user)) return send(res, 403, { error: 'Neue Gruppen legt der Administrator an.' });
    const b = await readBody(req, MAX_AUTH_BYTES);
    const name = String(b.name || '').trim();
    if (!validGroupName(name)) return send(res, 400, { error: 'Gruppenname: 2–32 Zeichen.' });
    if (accounts.groups.length >= 50) return send(res, 400, { error: 'Höchstens 50 Gruppen.' });
    const g = { id: randomBytes(6).toString('hex'), name, invite: newCode(), created: Date.now(), admins: [user.id] };
    accounts.groups.push(g);
    user.groups = [...groupsOf(user), g.id];
    saveAccounts();
    return send(res, 200, groupInfo(g, user));
  }
  if (path === '/api/groups/join' && req.method === 'POST') {
    const b = await readBody(req, MAX_AUTH_BYTES);
    if (limited(`join:${user.id}`, 10, 15 * 60000)) return send(res, 429, { error: 'Zu viele Versuche – bitte in 15 Minuten erneut.' });
    const g = groupByCode(b.code);
    if (!g) { hit(`join:${user.id}`); return send(res, 404, { error: 'Einladungscode stimmt nicht.' }); }
    if (!groupsOf(user).includes(g.id)) { user.groups = [...groupsOf(user), g.id]; saveAccounts(); }
    return send(res, 200, groupInfo(g, user));
  }
  const m = /^\/api\/groups\/([0-9a-f]{12})(?:\/(leave|members|progress)(?:\/([0-9a-f]{16}))?)?$/.exec(path);
  const g = m && groupById(m[1]);
  if (!g || (!groupsOf(user).includes(g.id) && !isAdmin(user))) return send(res, 404, { error: 'Gruppe nicht gefunden.' });
  const admin = isGroupAdmin(user, g);
  if (!m[2] && req.method === 'GET') {
    return send(res, 200, { ...groupInfo(g, user), list: membersOf(g.id).map((u) => ({ id: u.id, displayName: u.displayName || u.name, admin: g.admins.includes(u.id), me: u.id === user.id })) });
  }
  if (m[2] === 'leave' && req.method === 'POST') {
    user.groups = groupsOf(user).filter((x) => x !== g.id);
    g.admins = g.admins.filter((x) => x !== user.id);
    saveAccounts();
    return send(res, 200, { ok: true });
  }
  if (!admin) return send(res, 403, { error: 'Nur für Gruppen-Admins.' });
  // Eltern-Ansicht: Fortschritt der Mitglieder (nur, was die App dafür mitschickt; abschaltbar beim Mitglied)
  if (m[2] === 'progress' && req.method === 'GET') {
    return send(res, 200, membersOf(g.id).map((u) => ({
      id: u.id, displayName: u.displayName || u.name, me: u.id === user.id, admin: g.admins.includes(u.id), lastSync: u.lastSync || null,
      summary: u.summary || null, onlineGames: u.onlineGames || 0, onlineRating: u.onlineGames ? u.onlineRating : null, tasks: tasks.statsFor(u.id),
    })));
  }
  if (!m[2] && req.method === 'POST') {
    const b = await readBody(req, MAX_AUTH_BYTES);
    if (b.name !== undefined) { if (!validGroupName(String(b.name))) return send(res, 400, { error: 'Gruppenname: 2–32 Zeichen.' }); g.name = String(b.name).trim(); }
    if (b.disable) g.invite = '';
    else if (typeof b.code === 'string') {
      if (!/^[\w-]{6,40}$/.test(b.code)) return send(res, 400, { error: 'Eigener Code: 6–40 Zeichen (Buchstaben, Ziffern, - _).' });
      if (accounts.groups.some((x) => x !== g && x.invite === b.code)) return send(res, 409, { error: 'Diesen Code hat schon eine andere Gruppe.' });
      g.invite = b.code;
    } else if (b.newInvite) g.invite = newCode();
    saveAccounts();
    return send(res, 200, groupInfo(g, user));
  }
  if (!m[2] && req.method === 'DELETE') {
    if (!isAdmin(user)) return send(res, 403, { error: 'Gruppen löscht der Administrator.' });
    accounts.groups = accounts.groups.filter((x) => x !== g);
    for (const u of accounts.users) u.groups = groupsOf(u);
    saveAccounts();
    return send(res, 200, { ok: true });
  }
  if (m[2] === 'members' && m[3]) {
    const target = accounts.users.find((u) => u.id === m[3]);
    if (!target || !groupsOf(target).includes(g.id)) return send(res, 404, { error: 'Mitglied nicht gefunden.' });
    if (req.method === 'POST') {
      const b = await readBody(req, MAX_AUTH_BYTES);
      g.admins = b.admin ? [...new Set([...g.admins, target.id])] : g.admins.filter((x) => x !== target.id);
      saveAccounts();
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      if (target.id === user.id) return send(res, 400, { error: 'Zum Austreten bitte „Gruppe verlassen“ benutzen.' });
      target.groups = groupsOf(target).filter((x) => x !== g.id);
      g.admins = g.admins.filter((x) => x !== target.id);
      saveAccounts();
      return send(res, 200, { ok: true });
    }
  }
  return send(res, 404, { error: 'Unbekannt' });
}

// ---------- Web-App ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};
const COMPRESS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.wasm', '.txt']);
// Nur diese Bereiche werden ausgeliefert (kein Zugriff auf server/, tools/, .git …)
const SERVE = [/^\/(index\.html|manifest\.webmanifest|sw\.js)$/, /^\/(css|js|engine|engine-full|icons|sounds)\//, /^\/data\/[\w.-]+\.json$/];

// Nur eigene Skripte; WebAssembly für Stockfish; Verbindungen zu anderen Servern nur per HTTPS (Server-Adresse wählbar)
const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:",
  "connect-src 'self' https: blob: data:", "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

function serveStatic(req, res, path) {
  if (path === '/') path = '/index.html';
  let file = normalize(join(PUBLIC_DIR, path));
  // die Freigabeliste gilt für den bereinigten Pfad (sonst kämen „/js/..%2f…“-Tricks aus dem Ordner heraus)
  const rel = file.startsWith(PUBLIC_DIR + sep) ? '/' + file.slice(PUBLIC_DIR.length + 1).split(sep).join('/') : null;
  const allowed = rel !== null && rel === path && SERVE.some((re) => re.test(rel)) && !rel.includes('.part.');
  if (!allowed || !file.startsWith(PUBLIC_DIR + sep) || !existsSync(file) || !statSync(file).isFile()) {
    file = join(PUBLIC_DIR, 'index.html'); path = '/index.html'; // Hash-Router: alles andere -> App
  }
  const ext = extname(file);
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    // „cross-origin isolated“: ermöglicht SharedArrayBuffer und damit die Mehrkern-Engine
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': CSP,
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    // App-Dateien (HTML, JS, CSS, Daten) immer beim Server nachfragen – sonst liefern Zwischenspeicher wie
    // Cloudflare nach einem Update noch alte Dateien und die App bleibt auf der alten Version hängen.
    // Dank ETag kostet das Nachfragen kaum etwas (304). Große, selten geänderte Dateien dürfen kurz gecacht werden.
    'Cache-Control': path.startsWith('/engine-full/') ? 'public, max-age=604800' : /^\/(engine|sounds|icons)\//.test(path) ? 'public, max-age=3600' : 'no-cache',
  };
  if (headers['Cache-Control'] === 'no-cache') { headers['CDN-Cache-Control'] = 'no-store'; headers['Cloudflare-CDN-Cache-Control'] = 'no-store'; }
  const st = statSync(file);
  const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  headers.ETag = etag;
  if (req.headers['if-none-match'] === etag) { delete headers['Content-Type']; res.writeHead(304, headers); res.end(); return; }
  const big = statSync(file).size > 20 * 1024 * 1024; // starke Engine nicht bei jeder Anfrage neu komprimieren
  const gz = !big && COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (gz) { headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; } else headers['Content-Length'] = statSync(file).size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = createReadStream(file);
  (gz ? stream.pipe(createGzip()) : stream).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    let path;
    try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return send(res, 400, { error: 'Ungültige Adresse' }); }
    if (path.startsWith('/api/')) await api(req, res, path);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, path);
    else send(res, 405, { error: 'Methode nicht erlaubt' });
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Serverfehler' });
    if (!e.status) console.error(e);
  }
});
// Sauber beenden (docker stop / Update): keine neuen Anfragen, laufende abschließen
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { engineService.close(); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });

// Zeitlimits gegen hängende Verbindungen (Long-Polling dauert höchstens 25 s)
server.headersTimeout = 20000;
server.requestTimeout = 180000;
server.keepAliveTimeout = 30000;

server.listen(PORT, () => {
  dropPrivileges();
  engineService.start();
  backups.start();
  console.log(`CoaChess läuft auf Port ${PORT} · Daten: ${DATA_DIR} · Registrierung ${registrationOpen() ? 'mit Einladungscode' : 'aus'} · ${accounts.groups.length} Gruppe(n)${process.getuid?.() === 0 ? ' · WARNUNG: läuft als root' : ''}`);
});

/** Als root gestartet (Docker)? Dann den Datenordner übergeben und als einfacher Benutzer weiterlaufen. */
function dropPrivileges() {
  if (process.getuid?.() !== 0 || process.env.PUID === undefined) return;
  const uid = +process.env.PUID; const gid = +(process.env.PGID ?? process.env.PUID);
  if (!Number.isInteger(uid) || uid <= 0 || !Number.isInteger(gid)) return;
  const walk = (p) => {
    try { chownSync(p, uid, gid); } catch { /* egal */ }
    try { if (statSync(p).isDirectory()) for (const f of readdirSync(p)) walk(join(p, f)); } catch { /* egal */ }
  };
  walk(DATA_DIR);
  try { process.setgroups?.([gid]); process.setgid(gid); process.setuid(uid); } catch (e) { console.error(`Konnte nicht zu Benutzer ${uid}:${gid} wechseln: ${e.message}`); }
}
