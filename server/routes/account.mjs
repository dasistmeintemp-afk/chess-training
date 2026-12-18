// Routen rund um das eigene Konto: Anmeldung, Profil, Passwort, Synchronisierung, Rangliste, Datenschutz.
import { checkPassword, cleanSummary, DAY_RE, hashPassword, validName, validProgress } from '../accounts.mjs';
import { send, readBody } from '../http.mjs';

const MIN = 60000;
const TOO_MANY = { error: 'Zu viele Versuche – bitte in 15 Minuten erneut.' };

/**
 * @param {ReturnType<import('../http.mjs').createRouter>} router
 * @param {{ accounts: ReturnType<import('../accounts.mjs').createAccounts>, limiter: ReturnType<import('../http.mjs').createRateLimiter>,
 *   limits: { authBytes: number, syncBytes: number, maxAccounts: number, authPerIp: number },
 *   exportExtras: (uid: string) => object, forgetUser: (uid: string) => void }} deps
 */
export function accountRoutes(router, { accounts, limiter, limits, exportExtras, forgetUser }) {
  const body = (req) => readBody(req, limits.authBytes);

  router.get('/api/health', ({ res }) => send(res, 200, {
    ok: true, registration: accounts.registrationOpen(), operator: typeof accounts.settings.operator === 'string' ? accounts.settings.operator : '',
  }), { public: true });

  router.post('/api/register', async ({ req, res, ip }) => {
    if (limiter.limited(`ip:${ip}`, limits.authPerIp, 15 * MIN)) return send(res, 429, TOO_MANY);
    const b = await body(req);
    const name = String(b.name || '').trim();
    const pw = String(b.password || '');
    limiter.hit(`ip:${ip}`);
    if (!accounts.registrationOpen()) return send(res, 403, { error: 'Registrierung ist auf diesem Server ausgeschaltet.' });
    const group = accounts.groupByCode(b.invite);
    if (!group) return send(res, 403, { error: 'Einladungscode stimmt nicht.' });
    if (!validName(name)) return send(res, 400, { error: 'Name: 2–24 Zeichen (Buchstaben, Ziffern, Leerzeichen, - _ .).' });
    if (pw.length < 8) return send(res, 400, { error: 'Das Passwort braucht mindestens 8 Zeichen.' });
    if (accounts.findByName(name)) return send(res, 409, { error: 'Diesen Namen gibt es schon.' });
    if (accounts.data.users.length >= limits.maxAccounts) return send(res, 403, { error: 'Auf diesem Server ist kein Platz für weitere Konten.' });
    const user = accounts.createUser(name, pw, group);
    return send(res, 200, { token: accounts.issueToken(user), name: user.name });
  }, { public: true });

  router.post('/api/login', async ({ req, res, ip }) => {
    if (limiter.limited(`ip:${ip}`, limits.authPerIp, 15 * MIN)) return send(res, 429, TOO_MANY);
    const b = await body(req);
    const key = String(b.name || '').trim().toLowerCase();
    if (limiter.limited(`user:${key}`, 8, 15 * MIN)) return send(res, 429, { error: 'Zu viele Fehlversuche für diesen Namen – bitte in 15 Minuten erneut.' });
    const user = accounts.findByName(key);
    if (!user || !checkPassword(String(b.password || ''), user)) {
      limiter.hit(`ip:${ip}`); limiter.hit(`user:${key}`);
      return send(res, 401, { error: 'Name oder Passwort stimmt nicht.' });
    }
    if (user.blocked) return send(res, 403, { error: 'Dieses Konto ist gesperrt. Bitte an den Betreiber wenden.' });
    return send(res, 200, { token: accounts.issueToken(user), name: user.name });
  }, { public: true });

  router.post('/api/logout', ({ req, res }) => {
    accounts.revokeToken((req.headers.authorization || '').slice(7));
    return send(res, 200, { ok: true });
  });

  router.post('/api/password', async ({ req, res, user }) => {
    const b = await body(req);
    if (!checkPassword(String(b.old || ''), user)) return send(res, 403, { error: 'Altes Passwort stimmt nicht.' });
    if (String(b.password || '').length < 8) return send(res, 400, { error: 'Das Passwort braucht mindestens 8 Zeichen.' });
    Object.assign(user, hashPassword(String(b.password)));
    delete user.tempPassword;
    accounts.revokeAll(user.id); // überall abmelden
    accounts.save();
    return send(res, 200, { ok: true, token: accounts.issueToken(user) });
  });

  const profile = ({ res, user }) => send(res, 200, accounts.profileOf(user));
  router.get('/api/me', profile);
  router.get('/api/profile', profile);
  router.post('/api/profile', async ({ req, res, user }) => {
    const b = await body(req);
    if (b.displayName !== undefined) {
      const dn = String(b.displayName).trim();
      if (!validName(dn)) return send(res, 400, { error: 'Anzeigename: 2–24 Zeichen (Buchstaben, Ziffern, Leerzeichen, - _ .).' });
      user.displayName = dn;
    }
    if (b.showInRanking !== undefined) user.showInRanking = !!b.showInRanking;
    accounts.save();
    return send(res, 200, accounts.profileOf(user));
  });

  // ---------- Datenschutz: eigene Daten herunterladen, Konto löschen ----------
  router.get('/api/me/export', ({ res, user }) => {
    const { hash: _h, salt: _s, ...account } = user;
    return send(res, 200, {
      exported: new Date().toISOString(), account: { ...account, admin: accounts.isAdmin(user) },
      progress: accounts.progress.read(user.id), ...exportExtras(user.id),
    }, { 'Content-Disposition': 'attachment; filename="schachtrainer-meine-daten.json"' });
  });
  router.post('/api/me/delete', async ({ req, res, user }) => {
    const b = await body(req);
    if (limiter.limited(`del:${user.id}`, 5, 15 * MIN)) return send(res, 429, TOO_MANY);
    if (!checkPassword(String(b.password || ''), user)) { limiter.hit(`del:${user.id}`); return send(res, 403, { error: 'Passwort stimmt nicht.' }); }
    forgetUser(user.id);
    accounts.removeUser(user.id);
    accounts.progress.remove(user.id);
    return send(res, 200, { ok: true });
  });

  // ---------- Synchronisierung ----------
  router.get('/api/sync', ({ req, res, user }) => {
    const doc = accounts.progress.read(user.id);
    const etag = `"${doc.rev}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-store' }); res.end(); return; }
    return send(res, 200, doc, { ETag: etag });
  });
  router.put('/api/sync', async ({ req, res, user }) => {
    const doc = accounts.progress.read(user.id);
    const b = await readBody(req, limits.syncBytes);
    if (+b.baseRev !== doc.rev) return send(res, 409, { error: 'Veraltet', rev: doc.rev });
    if (!validProgress(b.data)) return send(res, 400, { error: 'Ungültige Daten' });
    const next = { rev: doc.rev + 1, data: b.data, updated: Date.now() };
    accounts.progress.write(user.id, next);
    // Rangliste: Zusammenfassung des Geräts übernehmen
    const sm = cleanSummary(b.data.summary);
    if (sm) user.summary = sm;
    user.lastSync = Date.now();
    accounts.save();
    return send(res, 200, { rev: next.rev }, { ETag: `"${next.rev}"` });
  });

  // ---------- Rangliste ----------
  router.get('/api/leaderboard', ({ req, res, user }) => {
    const q = new URL(req.url, 'http://x').searchParams;
    const today = DAY_RE.test(q.get('today') || '') ? q.get('today') : null;
    const week = DAY_RE.test(q.get('week') || '') ? q.get('week') : null;
    const gid = q.get('group');
    return send(res, 200, leaderboard(accounts, user, { today, week, group: gid }));
  });
}

/**
 * Zeilen der Rangliste aus Sicht von me (nur Leute aus gemeinsamen Gruppen bzw. der gewählten Gruppe)
 * @param {any} accounts
 * @param {any} me
 * @param {{ today?: string|null, week?: string|null, group?: string|null }} [opts]
 */
export function leaderboard(accounts, me, { today = null, week = null, group = null } = {}) {
  const yesterday = today ? new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10) : null;
  const { groupsOf, shareGroup } = accounts;
  const visible = (u) => (group ? groupsOf(me).includes(group) && groupsOf(u).includes(group) : shareGroup(me, u));
  return accounts.data.users.filter((u) => visible(u) && u.showInRanking !== false && (u.summary || u.onlineGames)).map((u) => {
    const sm = u.summary || cleanSummary({});
    // Serie verfällt, wenn zuletzt vor gestern trainiert wurde; Wochenwert nur für die laufende Woche
    const streakAlive = !today || (sm.lastActiveDay && sm.lastActiveDay >= (yesterday ?? ''));
    return {
      displayName: u.displayName || u.name, me: u.id === me.id, updated: u.lastSync || 0,
      puzzleRating: sm.puzzleRating, puzzlesSolved: sm.puzzlesSolved, streak: streakAlive ? sm.streak : 0,
      weekPuzzles: !week || sm.week === week ? sm.weekPuzzles : 0, elo: sm.eloGames ? sm.elo : null, eloGames: sm.eloGames,
      woodpeckerBest: sm.woodpeckerBest || null, woodpeckerSize: sm.woodpeckerSize || null, lessonsDone: sm.lessonsDone,
      onlineRating: u.onlineGames ? u.onlineRating : null, onlineGames: u.onlineGames || 0,
    };
  });
}
