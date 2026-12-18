// Konten, Gruppen, Passwörter und Anmelde-Token – die Fachlogik dazu, gespeichert über den Speicher-Port.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

const ACCOUNTS = 'accounts.json';
const SETTINGS = 'settings.json';
const progressKey = (id) => `users/${id}.json`;

export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const validName = (n) => typeof n === 'string' && /^[\p{L}\p{N} _.-]{2,24}$/u.test(n.trim());
export const validGroupName = (n) => typeof n === 'string' && /^[\p{L}\p{N} _.&'-]{2,32}$/u.test(n.trim());
export const validCode = (c) => typeof c === 'string' && /^[\w-]{6,40}$/.test(c);
/** Zufälliger, gut lesbarer Code (ohne leicht verwechselbare Zeichen) */
export const newCode = () => Array.from(randomBytes(10), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const sha = (s) => createHash('sha256').update(s).digest('hex');
const oldestOf = (users) => users.reduce((a, u) => (!a || (u.created || 0) < (a.created || 0) ? u : a), null);

/** Zusammenfassung für Rangliste und Eltern-Ansicht (vom Gerät berechnet, hier nur geprüft und begrenzt). */
export function cleanSummary(x) {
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

/** Synchronisierter Fortschritt: nur ein Objekt mit optionalem kv-Objekt und games-Array */
export const validProgress = (d) => !!d && typeof d === 'object' && !Array.isArray(d)
  && (d.kv === undefined || (typeof d.kv === 'object' && !Array.isArray(d.kv))) && (d.games === undefined || Array.isArray(d.games));

export function hashPassword(pw, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex') };
}
export function checkPassword(pw, user) {
  const a = Buffer.from(hashPassword(pw, user.salt).hash, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * @param {{ storage: import('./storage.mjs').Storage, inviteFallback?: string, adminNames?: string[], tokenDays?: number }} deps
 */
export function createAccounts({ storage, inviteFallback = '', adminNames = [], tokenDays = 365 }) {
  const data = storage.read(ACCOUNTS, { users: [], tokens: [] }); // beschädigt: Fehler – der Aufrufer startet dann nicht
  if (!Array.isArray(data.users) || !Array.isArray(data.tokens)) throw new Error('unerwarteter Aufbau');
  // Servereinstellungen (Betreiber-Hinweis, früher der Einladungscode)
  let settings = {};
  try { settings = storage.read(SETTINGS, {}); } catch (e) { console.error(`${SETTINGS} beschädigt (${e.message}) – verwende INVITE_CODE.`); }
  const save = () => storage.write(ACCOUNTS, data, { backup: true });

  // Gruppen: jede mit eigenem Einladungscode. Rangliste, Spielerliste und Herausforderungen zeigen nur Leute aus gemeinsamen Gruppen.
  if (!Array.isArray(data.groups)) {
    // Übernahme: alle bisherigen Konten in eine Gruppe „Familie“ mit dem bisherigen Einladungscode
    const first = oldestOf(data.users);
    const code = typeof settings.invite === 'string' ? settings.invite : inviteFallback;
    const g = { id: randomBytes(6).toString('hex'), name: 'Familie', invite: code, created: Date.now(), admins: first ? [first.id] : [] };
    data.groups = [g];
    for (const u of data.users) u.groups = [g.id];
    save();
  }

  const userById = (id) => data.users.find((u) => u.id === id);
  const groupById = (id) => data.groups.find((g) => g.id === id);
  const groupsOf = (u) => (Array.isArray(u?.groups) ? u.groups : []).filter((id) => groupById(id));
  const membersOf = (gid) => data.users.filter((u) => groupsOf(u).includes(gid));
  const shareGroup = (a, b) => a.id === b.id || groupsOf(a).some((g) => groupsOf(b).includes(g));
  /** Administrator: in ADMIN_NAMES genannt, sonst Konto mit admin-Flag, sonst das älteste Konto */
  function isAdmin(user) {
    if (adminNames.length) return adminNames.includes(user.key);
    if (data.users.some((u) => u.admin)) return !!user.admin;
    return oldestOf(data.users)?.id === user.id;
  }
  const isGroupAdmin = (u, g) => !!g && (g.admins.includes(u.id) || isAdmin(u));
  /** Gruppe zum Einladungscode (zeitkonstant verglichen) */
  function groupByCode(code) {
    const inv = Buffer.from(String(code || '').trim());
    if (!inv.length) return null;
    return data.groups.find((g) => { const w = Buffer.from(g.invite || ''); return w.length && w.length === inv.length && timingSafeEqual(w, inv); }) || null;
  }
  const codeTaken = (code, except) => !!code && data.groups.some((g) => g !== except && g.invite === code);

  // ---------- Token ----------
  function issueToken(user) {
    const token = randomBytes(32).toString('hex');
    const now = Date.now();
    data.tokens = data.tokens.filter((t) => t.expires > now);
    data.tokens.push({ h: sha(token), user: user.id, expires: now + tokenDays * 86400000 });
    save();
    return token;
  }
  /** Konto zum Bearer-Token der Anfrage (gesperrte Konten: null) */
  function authenticate(req) {
    const m = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || '');
    if (!m) return null;
    const h = sha(m[1]);
    const t = data.tokens.find((x) => x.h === h && x.expires > Date.now());
    const u = t ? userById(t.user) : null;
    return u && !u.blocked ? u : null;
  }
  const revokeToken = (token) => { const h = sha(token); data.tokens = data.tokens.filter((t) => t.h !== h); save(); };
  const revokeAll = (uid) => { data.tokens = data.tokens.filter((t) => t.user !== uid); };

  // ---------- Fortschritt ----------
  const progress = {
    read(id) {
      const empty = { rev: 0, data: null, updated: 0 };
      try { return storage.read(progressKey(id), empty); } catch (e) {
        console.error(`Fortschritt ${id} beschädigt (${e.message}) – verwende die Sicherung.`);
        try { return storage.read(`${progressKey(id)}.bak`, empty); } catch { return empty; }
      }
    },
    write: (id, doc) => storage.write(progressKey(id), doc, { backup: true }),
    remove(id) { storage.remove(progressKey(id)); storage.remove(`${progressKey(id)}.bak`); },
    /** nicht sofort vernichten, sondern beiseitelegen */
    archive: (id) => { try { storage.rename(progressKey(id), `${progressKey(id)}.geloescht`); } catch { /* egal */ } },
  };

  function createUser(name, pw, group) {
    const user = { id: randomBytes(8).toString('hex'), name, key: name.toLowerCase(), created: Date.now(), groups: [group.id], ...hashPassword(pw) };
    data.users.push(user);
    save();
    return user;
  }
  /** Konto aus der Liste nehmen und abmelden (Fortschritt und Daten anderer Module räumt der Aufrufer) */
  function removeUser(id) {
    data.users = data.users.filter((u) => u.id !== id);
    revokeAll(id);
    save();
  }
  function createGroup(name, owner) {
    const g = { id: randomBytes(6).toString('hex'), name, invite: newCode(), created: Date.now(), admins: [owner.id] };
    data.groups.push(g);
    owner.groups = [...groupsOf(owner), g.id];
    save();
    return g;
  }
  function removeGroup(g) {
    data.groups = data.groups.filter((x) => x !== g);
    for (const u of data.users) u.groups = groupsOf(u);
    save();
  }

  const profileOf = (u) => ({
    name: u.name, displayName: u.displayName || u.name, showInRanking: u.showInRanking !== false, admin: isAdmin(u),
    groupAdmin: data.groups.some((g) => g.admins.includes(u.id)), mustChangePassword: !!u.tempPassword,
  });

  return {
    /** Rohdaten (für Module, die Konten lesen oder Wertungen speichern) */
    data, save,
    get settings() { return settings; },
    saveSettings: () => storage.write(SETTINGS, settings, { backup: true }),
    userById, findByName: (name) => data.users.find((u) => u.key === String(name).toLowerCase()),
    groupById, groupsOf, membersOf, shareGroup, isAdmin, isGroupAdmin, groupByCode, codeTaken,
    /** Kompatibilität: Code der ersten Gruppe */
    inviteCode: () => data.groups[0]?.invite || '',
    registrationOpen: () => data.groups.some((g) => g.invite),
    issueToken, authenticate, revokeToken, revokeAll, progress, createUser, removeUser, createGroup, removeGroup, profileOf,
  };
}
