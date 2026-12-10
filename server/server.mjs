// Schachtrainer-Server: liefert die Web-App aus und synchronisiert den Fortschritt (/api).
// Ohne Fremdpakete (nur Node.js). Daten als JSON-Dateien in DATA_DIR.
//
// Umgebungsvariablen:
//   PORT=8080            Port im Container
//   DATA_DIR=/data       Ablage für Konten und Fortschritt (als Volume einbinden!)
//   PUBLIC_DIR=…         Ordner mit der Web-App (Standard: ../ relativ zu dieser Datei bzw. /app/public)
//   INVITE_CODE=…        Einladungscode für neue Konten (leer = keine Registrierung möglich)
//   EXTRA_ORIGINS=…      weitere erlaubte Origins (Komma-getrennt); die Android-App ist immer erlaubt
//   ADMIN_NAMES=…        Kontonamen mit Verwaltungsrechten (Komma-getrennt); sonst das älteste Konto
//
// API (JSON):
//   GET  /api/health                         -> { ok, registration }
//   POST /api/register { name, password, invite } -> { token, name }
//   POST /api/login    { name, password }    -> { token, name }
//   POST /api/logout                          (Authorization: Bearer <token>)
//   GET  /api/me                              -> { name }
//   POST /api/password { old, password }      -> { ok }
//   GET  /api/sync                            -> { rev, data, updated }   (If-None-Match: "<rev>" -> 304)
//   PUT  /api/sync     { baseRev, data }      -> { rev }   (409, wenn baseRev veraltet ist; data.summary -> Rangliste)
//   GET/POST /api/profile                     -> { name, displayName, showInRanking, admin }
//   GET  /api/leaderboard?today=JJJJ-MM-TT&week=JJJJ-MM-TT -> [{ displayName, puzzleRating, streak, … }]
//   Verwaltung (nur Administrator = ältestes Konto oder admin-Flag):
//   GET  /api/admin/users · DELETE /api/admin/users/<id> · GET/POST /api/admin/invite
//   Online-Partien: /api/online/… (siehe online.mjs)
import http from 'node:http';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { createOnline } from './online.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 8080);
const DATA_DIR = resolve(process.env.DATA_DIR || join(here, '..', 'data-sync'));
const PUBLIC_DIR = resolve(process.env.PUBLIC_DIR || (existsSync('/app/public') ? '/app/public' : join(here, '..')));
const INVITE_CODE = (process.env.INVITE_CODE || '').trim();
const ORIGINS = new Set(['https://appassets.androidplatform.net', ...(process.env.EXTRA_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean)]);
const TOKEN_DAYS = 365;
const MAX_SYNC_BYTES = 40 * 1024 * 1024;
const MAX_AUTH_BYTES = 16 * 1024;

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
const inviteCode = () => (typeof settings.invite === 'string' ? settings.invite : INVITE_CODE);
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
  };
}
const profileOf = (u) => ({ name: u.name, displayName: u.displayName || u.name, showInRanking: u.showInRanking !== false, admin: isAdmin(u) });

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
  return t ? accounts.users.find((u) => u.id === t.user) || null : null;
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
const clientIp = (req) => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '?');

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
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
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

  if (path === '/api/health' && req.method === 'GET') return send(res, 200, { ok: true, registration: !!inviteCode() });

  if ((path === '/api/register' || path === '/api/login') && req.method === 'POST') {
    if (limited(`ip:${ip}`, 20, 15 * 60000)) return send(res, 429, { error: 'Zu viele Versuche – bitte in 15 Minuten erneut.' });
    const b = await readBody(req, MAX_AUTH_BYTES);
    const name = String(b.name || '').trim();
    const pw = String(b.password || '');
    if (path === '/api/register') {
      hit(`ip:${ip}`);
      if (!inviteCode()) return send(res, 403, { error: 'Registrierung ist auf diesem Server ausgeschaltet.' });
      const inv = Buffer.from(String(b.invite || '').trim()); const want = Buffer.from(inviteCode());
      if (inv.length !== want.length || !timingSafeEqual(inv, want)) return send(res, 403, { error: 'Einladungscode stimmt nicht.' });
      if (!validName(name)) return send(res, 400, { error: 'Name: 2–24 Zeichen (Buchstaben, Ziffern, Leerzeichen, - _ .).' });
      if (pw.length < 8) return send(res, 400, { error: 'Das Passwort braucht mindestens 8 Zeichen.' });
      if (accounts.users.some((u) => u.key === name.toLowerCase())) return send(res, 409, { error: 'Diesen Namen gibt es schon.' });
      const user = { id: randomBytes(8).toString('hex'), name, key: name.toLowerCase(), created: Date.now(), ...hashPassword(pw) };
      accounts.users.push(user);
      saveAccounts();
      return send(res, 200, { token: issueToken(user), name: user.name });
    }
    // Anmeldung
    const key = name.toLowerCase();
    if (limited(`user:${key}`, 8, 15 * 60000)) return send(res, 429, { error: 'Zu viele Fehlversuche für diesen Namen – bitte in 15 Minuten erneut.' });
    const user = accounts.users.find((u) => u.key === key);
    if (!user || !checkPassword(pw, user)) { hit(`ip:${ip}`); hit(`user:${key}`); return send(res, 401, { error: 'Name oder Passwort stimmt nicht.' }); }
    return send(res, 200, { token: issueToken(user), name: user.name });
  }

  const user = authUser(req);
  if (!user) return send(res, 401, { error: 'Nicht angemeldet.' });

  if (path === '/api/me' && req.method === 'GET') return send(res, 200, profileOf(user));
  if (await online.handle(req, res, path, user)) return;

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
    const rows = accounts.users.filter((u) => u.showInRanking !== false && (u.summary || u.onlineGames)).map((u) => {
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
      return send(res, 200, accounts.users.map((u) => ({ id: u.id, name: u.name, displayName: u.displayName || u.name, created: u.created, lastSync: u.lastSync || null, admin: isAdmin(u), me: u.id === user.id })));
    }
    const m = /^\/api\/admin\/users\/([0-9a-f]{16})$/.exec(path);
    if (m && req.method === 'DELETE') {
      if (m[1] === user.id) return send(res, 400, { error: 'Das eigene Konto kann hier nicht gelöscht werden.' });
      if (!accounts.users.some((u) => u.id === m[1])) return send(res, 404, { error: 'Konto nicht gefunden.' });
      accounts.users = accounts.users.filter((u) => u.id !== m[1]);
      accounts.tokens = accounts.tokens.filter((t) => t.user !== m[1]);
      saveAccounts();
      // Fortschritt nicht sofort vernichten, sondern beiseitelegen
      try { if (existsSync(userFile(m[1]))) renameSync(userFile(m[1]), `${userFile(m[1])}.geloescht`); } catch { /* egal */ }
      return send(res, 200, { ok: true });
    }
    if (path === '/api/admin/invite') {
      if (req.method === 'GET') return send(res, 200, { code: inviteCode() });
      if (req.method === 'POST') {
        const b = await readBody(req, MAX_AUTH_BYTES);
        if (typeof b.code === 'string' && !/^[\w-]{6,40}$/.test(b.code)) return send(res, 400, { error: 'Eigener Code: 6–40 Zeichen (Buchstaben, Ziffern, - _).' });
        settings.invite = b.disable ? '' : typeof b.code === 'string' ? b.code : newCode();
        writeJson(SETTINGS, settings, true);
        return send(res, 200, { code: inviteCode() });
      }
    }
  }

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

const online = await createOnline({
  dataDir: DATA_DIR, publicDir: PUBLIC_DIR, getAccounts: () => accounts, saveAccounts, writeJson, send, readBody,
});

// ---------- Web-App ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};
const COMPRESS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.wasm', '.txt']);
// Nur diese Bereiche werden ausgeliefert (kein Zugriff auf server/, tools/, .git …)
const SERVE = [/^\/(index\.html|manifest\.webmanifest|sw\.js)$/, /^\/(css|js|engine|engine-full|icons)\//, /^\/data\/[\w.-]+\.json$/];

function serveStatic(req, res, path) {
  if (path === '/') path = '/index.html';
  let file = normalize(join(PUBLIC_DIR, path));
  const allowed = SERVE.some((re) => re.test(path)) && !path.includes('.part.');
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
    'Cache-Control': path === '/sw.js' || path === '/index.html' ? 'no-cache' : path.startsWith('/engine-full/') ? 'public, max-age=604800' : 'public, max-age=3600',
  };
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
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });

server.listen(PORT, () => console.log(`Schachtrainer läuft auf Port ${PORT} · Daten: ${DATA_DIR} · Registrierung ${inviteCode() ? 'mit Einladungscode' : 'aus'}`));
