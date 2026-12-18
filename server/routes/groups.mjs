// Gruppen: anlegen, beitreten, verwalten, verlassen; Eltern-Ansicht für Gruppen-Admins.
import { validCode, validGroupName, newCode } from '../accounts.mjs';
import { send, readBody } from '../http.mjs';

const GROUP = '/api/groups/([0-9a-f]{12})';
const NOT_FOUND = { error: 'Gruppe nicht gefunden.' };

/**
 * @param {ReturnType<import('../http.mjs').createRouter>} router
 * @param {{ accounts: ReturnType<import('../accounts.mjs').createAccounts>, limiter: ReturnType<import('../http.mjs').createRateLimiter>,
 *   limits: { authBytes: number }, taskStats: (uid: string) => any }} deps
 */
export function groupRoutes(router, { accounts, limiter, limits, taskStats }) {
  const { groupsOf, membersOf, isAdmin, isGroupAdmin } = accounts;
  const body = (req) => readBody(req, limits.authBytes);
  const info = (g, user) => {
    const admin = isGroupAdmin(user, g);
    return { id: g.id, name: g.name, member: groupsOf(user).includes(g.id), admin, members: membersOf(g.id).length, ...(admin ? { invite: g.invite || '' } : {}) };
  };

  router.get('/api/groups', ({ res, user }) => {
    const list = accounts.data.groups.filter((g) => groupsOf(user).includes(g.id) || isAdmin(user));
    return send(res, 200, list.map((g) => info(g, user)));
  });
  router.post('/api/groups', async ({ req, res, user }) => {
    if (!isAdmin(user)) return send(res, 403, { error: 'Neue Gruppen legt der Administrator an.' });
    const name = String((await body(req)).name || '').trim();
    if (!validGroupName(name)) return send(res, 400, { error: 'Gruppenname: 2–32 Zeichen.' });
    if (accounts.data.groups.length >= 50) return send(res, 400, { error: 'Höchstens 50 Gruppen.' });
    return send(res, 200, info(accounts.createGroup(name, user), user));
  });
  router.post('/api/groups/join', async ({ req, res, user }) => {
    const b = await body(req);
    if (limiter.limited(`join:${user.id}`, 10, 15 * 60000)) return send(res, 429, { error: 'Zu viele Versuche – bitte in 15 Minuten erneut.' });
    const g = accounts.groupByCode(b.code);
    if (!g) { limiter.hit(`join:${user.id}`); return send(res, 404, { error: 'Einladungscode stimmt nicht.' }); }
    if (!groupsOf(user).includes(g.id)) { user.groups = [...groupsOf(user), g.id]; accounts.save(); }
    return send(res, 200, info(g, user));
  });

  /**
   * Handler für eine bestimmte Gruppe: sichtbar nur für Mitglieder (und den Administrator); mit admin: true nur für Gruppen-Admins.
   * @param {(ctx: any, g: any) => any} fn
   */
  const inGroup = (fn, { admin = false } = {}) => (ctx) => {
    const g = accounts.groupById(ctx.params[0]);
    if (!g || (!groupsOf(ctx.user).includes(g.id) && !isAdmin(ctx.user))) return send(ctx.res, 404, NOT_FOUND);
    if (admin && !isGroupAdmin(ctx.user, g)) return send(ctx.res, 403, { error: 'Nur für Gruppen-Admins.' });
    return fn(ctx, g);
  };
  const re = (s) => new RegExp(`^${GROUP}${s}$`);

  router.get(re(''), inGroup(({ res, user }, g) => send(res, 200, {
    ...info(g, user), list: membersOf(g.id).map((u) => ({ id: u.id, displayName: u.displayName || u.name, admin: g.admins.includes(u.id), me: u.id === user.id })),
  })));
  router.post(re('/leave'), inGroup(({ res, user }, g) => {
    user.groups = groupsOf(user).filter((x) => x !== g.id);
    g.admins = g.admins.filter((x) => x !== user.id);
    accounts.save();
    return send(res, 200, { ok: true });
  }));
  // Eltern-Ansicht: Fortschritt der Mitglieder (nur, was die App dafür mitschickt; abschaltbar beim Mitglied)
  router.get(re('/progress'), inGroup(({ res, user }, g) => send(res, 200, membersOf(g.id).map((u) => ({
    id: u.id, displayName: u.displayName || u.name, me: u.id === user.id, admin: g.admins.includes(u.id), lastSync: u.lastSync || null,
    summary: u.summary || null, onlineGames: u.onlineGames || 0, onlineRating: u.onlineGames ? u.onlineRating : null, tasks: taskStats(u.id),
  }))), { admin: true }));
  router.post(re(''), inGroup(async ({ req, res, user }, g) => {
    const b = await body(req);
    if (b.name !== undefined) {
      if (!validGroupName(String(b.name))) return send(res, 400, { error: 'Gruppenname: 2–32 Zeichen.' });
      g.name = String(b.name).trim();
    }
    if (b.disable) g.invite = '';
    else if (typeof b.code === 'string') {
      if (!validCode(b.code)) return send(res, 400, { error: 'Eigener Code: 6–40 Zeichen (Buchstaben, Ziffern, - _).' });
      if (accounts.codeTaken(b.code, g)) return send(res, 409, { error: 'Diesen Code hat schon eine andere Gruppe.' });
      g.invite = b.code;
    } else if (b.newInvite) g.invite = newCode();
    accounts.save();
    return send(res, 200, info(g, user));
  }, { admin: true }));
  router.delete(re(''), inGroup(({ res, user }, g) => {
    if (!isAdmin(user)) return send(res, 403, { error: 'Gruppen löscht der Administrator.' });
    accounts.removeGroup(g);
    return send(res, 200, { ok: true });
  }, { admin: true }));

  /** Mitglied der Gruppe (für Admin-Aktionen) */
  const member = (fn) => inGroup((ctx, g) => {
    const target = accounts.userById(ctx.params[1]);
    if (!target || !groupsOf(target).includes(g.id)) return send(ctx.res, 404, { error: 'Mitglied nicht gefunden.' });
    return fn(ctx, g, target);
  }, { admin: true });
  const MEMBER = re('/members/([0-9a-f]{16})');
  router.post(MEMBER, member(async ({ req, res }, g, target) => {
    const b = await body(req);
    g.admins = b.admin ? [...new Set([...g.admins, target.id])] : g.admins.filter((x) => x !== target.id);
    accounts.save();
    return send(res, 200, { ok: true });
  }));
  router.delete(MEMBER, member(({ res, user }, g, target) => {
    if (target.id === user.id) return send(res, 400, { error: 'Zum Austreten bitte „Gruppe verlassen“ benutzen.' });
    target.groups = groupsOf(target).filter((x) => x !== g.id);
    g.admins = g.admins.filter((x) => x !== target.id);
    accounts.save();
    return send(res, 200, { ok: true });
  }));
  // alles andere unter /api/groups/…: wie bisher „nicht gefunden“
  router.any(/^\/api\/groups\//, ({ res }) => send(res, 404, NOT_FOUND));
}
