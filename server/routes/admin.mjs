// Verwaltung (nur Administrator): Konten, Einladungscode, Betreiber-Hinweis, Serverzustand, Backups.
import { createReadStream } from 'node:fs';
import { hashPassword, newCode, validCode } from '../accounts.mjs';
import { send, readBody } from '../http.mjs';

const USER = '([0-9a-f]{16})';

/**
 * @param {ReturnType<import('../http.mjs').createRouter>} router
 * @param {{ accounts: ReturnType<import('../accounts.mjs').createAccounts>, backups: any, limits: { authBytes: number },
 *   forgetUser: (uid: string) => void, revokePush: (uid: string) => void, stats: () => object, restart: () => void }} deps
 */
export function adminRoutes(router, { accounts, backups, limits, forgetUser, revokePush, stats, restart }) {
  const body = (req) => readBody(req, limits.authBytes);
  router.area('/api/admin/', ({ res, user }) => {
    if (accounts.isAdmin(user)) return false;
    send(res, 403, { error: 'Nur für den Administrator.' });
    return true;
  });

  router.get('/api/admin/users', ({ res, user }) => send(res, 200, accounts.data.users.map((u) => ({
    id: u.id, name: u.name, displayName: u.displayName || u.name, created: u.created, lastSync: u.lastSync || null,
    admin: accounts.isAdmin(u), me: u.id === user.id, blocked: !!u.blocked, groups: accounts.groupsOf(u),
  }))));

  /** Ziel-Konto (nicht das eigene) oder Antwort mit Fehler */
  const otherUser = (ctx, ownMsg) => {
    const target = accounts.userById(ctx.params[0]);
    if (!target) { send(ctx.res, 404, { error: 'Konto nicht gefunden.' }); return null; }
    if (target.id === ctx.user.id) { send(ctx.res, 400, { error: ownMsg }); return null; }
    return target;
  };
  router.post(new RegExp(`^/api/admin/users/${USER}/password$`), (ctx) => {
    const target = otherUser(ctx, 'Für das eigene Konto bitte die Einstellungen benutzen.');
    if (!target) return;
    // vorläufiges Passwort: der Administrator gibt es weiter, beim nächsten Mal ändert man es selbst
    const pw = newCode();
    Object.assign(target, hashPassword(pw), { tempPassword: true });
    accounts.revokeAll(target.id);
    accounts.save();
    return send(ctx.res, 200, { password: pw });
  });
  router.post(new RegExp(`^/api/admin/users/${USER}/block$`), async (ctx) => {
    const target = otherUser(ctx, 'Für das eigene Konto bitte die Einstellungen benutzen.');
    if (!target) return;
    const b = await body(ctx.req);
    target.blocked = !!b.blocked;
    if (target.blocked) { accounts.revokeAll(target.id); revokePush(target.id); }
    accounts.save();
    return send(ctx.res, 200, { blocked: target.blocked });
  });
  router.delete(new RegExp(`^/api/admin/users/${USER}$`), (ctx) => {
    const target = otherUser(ctx, 'Das eigene Konto kann hier nicht gelöscht werden.');
    if (!target) return;
    forgetUser(target.id);
    accounts.removeUser(target.id);
    accounts.progress.archive(target.id);
    return send(ctx.res, 200, { ok: true });
  });

  router.get('/api/admin/stats', ({ res }) => send(res, 200, stats()));

  router.get('/api/admin/backups', ({ res }) => send(res, 200, { keep: backups.keep, list: backups.list() }));
  router.post('/api/admin/backups', ({ res }) => {
    try { return send(res, 200, backups.create()); } catch (e) { return send(res, 500, { error: `Backup fehlgeschlagen: ${e.message}` }); }
  });
  const BACKUP = '([\\w.-]+)';
  router.get(new RegExp(`^/api/admin/backups/${BACKUP}$`), ({ res, params: [name] }) => {
    const file = backups.path(name);
    if (!file) return send(res, 404, { error: 'Backup nicht gefunden.' });
    res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    createReadStream(file).pipe(res);
  });
  router.post(new RegExp(`^/api/admin/backups/${BACKUP}/restore$`), ({ res, params: [name] }) => {
    if (!backups.path(name)) return send(res, 404, { error: 'Backup nicht gefunden.' });
    const r = backups.restore(name);
    console.log(`Backup ${name} wiederhergestellt (vorher gesichert: ${r.safety}) – Server startet neu`);
    send(res, 200, { ...r, restart: true });
    // Die Daten liegen im Speicher: neu starten, damit der Stand aus dem Backup gilt (Docker startet den Container wieder)
    restart();
  });

  router.post('/api/admin/operator', async ({ req, res }) => {
    const b = await body(req);
    accounts.settings.operator = String(b.text || '').trim().slice(0, 500);
    accounts.saveSettings();
    return send(res, 200, { text: accounts.settings.operator });
  });

  router.get('/api/admin/invite', ({ res }) => send(res, 200, { code: accounts.inviteCode() }));
  router.post('/api/admin/invite', async ({ req, res }) => {
    const b = await body(req);
    if (typeof b.code === 'string' && !validCode(b.code)) return send(res, 400, { error: 'Eigener Code: 6–40 Zeichen (Buchstaben, Ziffern, - _).' });
    const code = b.disable ? '' : typeof b.code === 'string' ? b.code : newCode();
    const first = accounts.data.groups[0];
    if (accounts.codeTaken(code, first)) return send(res, 409, { error: 'Diesen Code hat schon eine andere Gruppe.' });
    if (first) first.invite = code;
    accounts.save();
    return send(res, 200, { code: accounts.inviteCode() });
  });
}
