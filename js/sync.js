// Synchronisierung des Fortschritts mit dem eigenen Server (server/server.mjs, Pfad /api).
// Offline zuerst: Alle Daten bleiben lokal; ist der Server erreichbar, wird zusammengeführt.
//
// Zusammenführen (drei Stände): Basis = Stand der letzten Synchronisation, lokal, Server.
// Hat sich nur eine Seite geändert, gilt diese. Haben sich beide geändert, wird je Datenart
// zusammengeführt (Partien vereinigen, gelöste Puzzles vereinigen, Zähler: Maximum …).
import { store, safeSetItem, readJSON, localDay } from './storage.js';
import { toLetters } from './notation.js';

const PREFIX = 'sct.';
const STATE_KEY = 'sct.sync';
const BASE_KEY = 'sct.syncbase';
// Gerätebezogen, wird nicht synchronisiert
// (die laufende Partie 'sct.current' wird mitgenommen: am Handy anfangen, am PC weiterspielen)
const EXCLUDE = new Set([STATE_KEY, BASE_KEY, 'sct.seenVersion', 'sct.settings', 'sct.games', 'sct.board', 'sct.puzzlepool', 'sct.duelcache', 'sct.duelout']);

// ---------- Zustand ----------
const isApp = () => location.hostname === 'appassets.androidplatform.net';
/** @returns {{ server?: string, token?: string, name?: string, [k: string]: any }} */
export function syncState() {
  let s = {};
  s = readJSON(STATE_KEY, {});
  // Webseite: standardmäßig der eigene Server (gleiche Adresse)
  if (!s.server && !isApp() && /^https?:$/.test(location.protocol)) s.server = location.origin;
  return s;
}
const saveState = (s) => safeSetItem(STATE_KEY, JSON.stringify(s));
const apiUrl = (s, path) => `${String(s.server || '').replace(/\/+$/, '')}/api${path}`;

const NOT_OURS = 'Der Server antwortet unerwartet – vielleicht blockiert ein Schutz (z. B. Cloudflare) die Anfrage, oder die Adresse stimmt nicht.';
/**
 * @param {{ server?: string, token?: string }} s
 * @param {string} path
 * @param {{ method?: string, body?: any, headers?: Record<string, string>, timeout?: number }} [opts]
 */
async function call(s, path, { method = 'GET', body, headers = {}, timeout = 20000 } = {}) {
  let res;
  try {
    res = await fetch(apiUrl(s, path), {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(s.token ? { Authorization: `Bearer ${s.token}` } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(timeout), // nie endlos hängen (schlechtes Netz)
    });
  } catch (e) {
    if (e.name === 'TimeoutError' || e.name === 'AbortError') throw new Error('Der Server antwortet nicht (Zeitüberschreitung).');
    throw e;
  }
  // Antwortet etwas anderes als unser Server (Schutzseite, falsche Adresse), gibt es kein JSON
  if (res.status !== 304 && res.status !== 204 && !(res.headers.get('content-type') || '').includes('application/json')) throw new Error(NOT_OURS);
  return res;
}
async function errorText(res) { try { return (await res.json()).error || `Fehler ${res.status}`; } catch { return `Fehler ${res.status}`; } }

// ---------- Anmeldung ----------
export async function checkServer(server) {
  let res;
  try { res = await fetch(`${String(server).replace(/\/+$/, '')}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(15000) }); } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'Der Server antwortet nicht (Zeitüberschreitung).' : 'Server nicht erreichbar – Adresse prüfen.');
  }
  if (!res.ok || !(res.headers.get('content-type') || '').includes('application/json')) throw new Error('Kein CoaChess-Server unter dieser Adresse (oder ein Schutz wie Cloudflare blockiert die Anfrage).');
  return res.json();
}
/** Wer zuletzt auf diesem Gerät angemeldet war (nach dem Abmelden), sonst null */
export const previousUser = () => syncState().prev || null;

/**
 * @param {{ fresh?: boolean }} [opt] fresh: die Daten auf diesem Gerät vorher leeren (anderer Spieler am selben
 *   Gerät) – dann kommt nur der Stand des neuen Kontos vom Server, nichts wird vermischt
 */
export async function login(server, name, password, invite = null, opt = {}) {
  const s = { ...syncState(), server: server.replace(/\/+$/, '') };
  const res = await call(s, invite !== null ? '/register' : '/login', { method: 'POST', body: { name, password, invite } });
  if (!res.ok) throw new Error(await errorText(res));
  const j = await res.json();
  if (opt.fresh) {
    // Einstellungen des Geräts (Brett, Ton, Bedienung) bleiben, alle Spielerdaten gehen
    const keep = ['sct.settings', 'sct.seenVersion'].map((k) => [k, localStorage.getItem(k)]);
    await store.resetAll();
    for (const [k, v] of keep) if (v != null) safeSetItem(k, v);
  }
  // Neues Konto oder anderer Nutzer: Basis verwerfen, damit vollständig zusammengeführt wird
  if (s.name !== j.name) localStorage.removeItem(BASE_KEY);
  saveState({ server: s.server, token: j.token, name: j.name, rev: 0, lastSync: 0 });
  return syncNow();
}
export async function logout() {
  const s = syncState();
  // Benachrichtigungen dieses Geräts gehören zum Konto: beim Abmelden austragen
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    if (sub && s.token) { await call(s, '/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  } catch { /* egal */ }
  // vorher den letzten Stand hochladen – er gehört zu diesem Konto
  try { if (s.token) await syncNow(); } catch { /* offline – beim nächsten Anmelden */ }
  try { if (s.token) await call(s, '/logout', { method: 'POST' }); } catch { /* offline – egal */ }
  localStorage.removeItem(BASE_KEY);
  saveState({ server: s.server, prev: s.name || null });
}

// ---------- Zusammenführen ----------
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

function unionBy(a = [], b = [], key) {
  const m = new Map();
  for (const x of [...a, ...b]) { const k = isObj(x) && key in x ? x[key] : JSON.stringify(x); if (!m.has(k)) m.set(k, x); else if (isObj(x)) m.set(k, deepMerge(m.get(k), x)); }
  const out = [...m.values()];
  if (key === 't') out.sort((x, y) => (x.t || 0) - (y.t || 0));
  return out;
}
/** Allgemeine Zusammenführung, wenn beide Seiten geändert wurden. */
export function deepMerge(a, b) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (Array.isArray(a) && Array.isArray(b)) {
    const sample = a.find(isObj) || b.find(isObj);
    if (sample && 'id' in sample) return unionBy(a, b, 'id');
    if (sample && 't' in sample) return unionBy(a, b, 't');
    return unionBy(a, b, null);
  }
  if (isObj(a) && isObj(b)) {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = deepMerge(a[k], b[k]);
    return out;
  }
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b); // Fortschrittszähler, Intervalle …
  if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;       // „erledigt“ gewinnt
  return a;
}
const lastT = (s) => (s?.history?.length ? s.history[s.history.length - 1].t || 0 : 0);
const MERGERS = {
  // Puzzles: gelöste vereinigen, Wertung vom zuletzt aktiven Gerät
  'sct.puzzles': (l, r) => {
    const newer = lastT(l) >= lastT(r) ? l : r;
    const done = { ...(l.done || {}) };
    for (const [k, v] of Object.entries(r.done || {})) done[k] = Math.max(done[k] ?? 0, v);
    return { ...newer, done, history: unionBy(l.history, r.history, 't').slice(-500), best: Math.max(l.best || 0, r.best || 0), learnMode: l.learnMode };
  },
  // Spielstärke: die Seite mit mehr gewerteten Partien
  'sct.rating': (l, r) => {
    const main = (l.games || 0) > (r.games || 0) || ((l.games || 0) === (r.games || 0) && lastT(l) >= lastT(r)) ? l : r;
    return { ...main, history: unionBy(l.history, r.history, 't').slice(-500) };
  },
  // Tagesaktivität: je Tag und Art das Maximum (nie doppelt zählen)
  'sct.activity': (l, r) => deepMerge(l, r),
  // Laufende Partie: die zuletzt gespeicherte gewinnt (auf beiden Geräten weitergespielt)
  'sct.current': (l, r) => ((l?.savedAt || 0) >= (r?.savedAt || 0) ? l : r),
  'sct.deleted': (l, r) => [...new Set([...(l || []), ...(r || [])])].slice(-5000),
  // zuletzt gezeigte Puzzles: beide Geräte zusammen (gegen Wiederholungen auf dem anderen Gerät)
  'sct.puzzleseen': (l, r) => [...new Set([...(r || []), ...(l || [])])].slice(-3000),
  // Puzzle-Themen: je Thema die Seite mit mehr Versuchen (Zähler lassen sich nicht vereinigen)
  'sct.puzzlethemes': (l, r) => {
    const themes = { ...(r?.themes || {}) };
    for (const [t, v] of Object.entries(l?.themes || {})) if (!themes[t] || v.n >= themes[t].n) themes[t] = v;
    return { themes, backfilled: !!(l?.backfilled || r?.backfilled) };
  },
  // Tagespuzzle: je Tag zählt der frühere Versuch (gemeldet ist gemeldet)
  'sct.daily': (l, r) => {
    const out = { ...r };
    for (const [d, v] of Object.entries(l || {})) {
      const o = out[d];
      out[d] = !o || (v.at || 0) < (o.at || 0) ? { ...v, sent: !!(v.sent || o?.sent) } : { ...o, sent: !!(v.sent || o.sent) };
    }
    return out;
  },
};

function mergeKV(base = {}, local = {}, remote = {}) {
  const out = {};
  for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    const b = base[k]; const l = local[k]; const r = remote[k];
    let v;
    if (eq(l, r)) v = l;
    else if (l === undefined) v = b !== undefined && eq(b, r) ? undefined : r;      // lokal gelöscht?
    else if (r === undefined) v = b !== undefined && eq(b, l) ? undefined : l;      // auf dem Server gelöscht?
    else if (eq(l, b)) v = r;
    else if (eq(r, b)) v = l;
    else v = (MERGERS[k] || deepMerge)(l, r);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
function mergeGames(local = [], remote = [], deleted = []) {
  const gone = new Set(deleted);
  const m = new Map();
  for (const g of [...remote, ...local]) {
    if (!g?.id || gone.has(g.id)) continue;
    const have = m.get(g.id);
    // gleiche Partie auf beiden Seiten: die vollständigere (z. B. mit Analyse) behalten
    if (!have || JSON.stringify(g).length >= JSON.stringify(have).length) m.set(g.id, g);
  }
  return [...m.values()];
}
const gameHashes = (games) => Object.fromEntries(games.map((g) => [g.id, hash(JSON.stringify(g))]));

function collectLocal() {
  const kv = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i) || '';
    if (!k.startsWith(PREFIX) || EXCLUDE.has(k)) continue;
    const raw = localStorage.getItem(k) ?? 'null';
    try { kv[k] = JSON.parse(raw); } catch { kv[k] = raw; }
  }
  return { kv, games: store.games() };
}
function applyLocal(merged, local) {
  for (const [k, v] of Object.entries(merged.kv)) {
    if (eq(v, local.kv[k])) continue;
    if (!safeSetItem(k, typeof v === 'string' ? v : JSON.stringify(v))) throw new Error('Der Speicher auf diesem Gerät ist voll – Synchronisierung abgebrochen.');
  }
  for (const k of Object.keys(local.kv)) if (!(k in merged.kv)) localStorage.removeItem(k);
  return store.replaceGames(merged.games);
}

// ---------- Synchronisieren ----------
let running = null;
const listeners = new Set();
export const onSyncChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach((f) => { try { f(syncState()); } catch { /* egal */ } });

/** Führt lokale und Server-Daten zusammen. Rückgabe: { changed } (lokale Daten geändert?). */
export function syncNow() {
  if (running) return running;
  running = (async () => {
    const s = syncState();
    if (!s.token || !s.server) return { changed: false };
    let base = null;
    base = readJSON(BASE_KEY, null);
    if (!base || typeof base.kv !== 'object' || base.kv === null || typeof base.gh !== 'object' || base.gh === null) base = null;
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const res = await call(s, '/sync', { headers: base && s.rev ? { 'If-None-Match': `"${s.rev}"` } : {} });
        if (res.status === 401) { saveState({ server: s.server }); localStorage.removeItem(BASE_KEY); throw new Error('Anmeldung abgelaufen – bitte erneut anmelden.'); }
        let rev; let remote; let remoteGh;
        if (res.status === 304) { rev = s.rev; remote = { kv: base.kv, games: null }; remoteGh = base.gh; }
        else if (res.ok) {
          const j = await res.json();
          rev = j.rev; remote = j.data || { kv: {}, games: [] }; remoteGh = gameHashes(remote.games || []);
        } else throw new Error(await errorText(res));
        const local = collectLocal();
        const kv = mergeKV(base?.kv, local.kv, remote.kv || {});
        const games = mergeGames(local.games, remote.games || [], kv['sct.deleted']);
        const merged = { v: 1, kv, games, summary: computeSummary() };
        const changed = !eq(kv, local.kv) || !eq(gameHashes(games), gameHashes(local.games));
        if (changed) await applyLocal(merged, local);
        const gh = gameHashes(games);
        let newRev = rev;
        const sumHash = hash(JSON.stringify(merged.summary));
        if (rev === 0 || !eq(kv, remote.kv) || !eq(gh, remoteGh) || sumHash !== s.sumHash) {
          const put = await call(s, '/sync', { method: 'PUT', body: { baseRev: rev, data: merged }, timeout: 90000 });
          if (put.status === 409) { base = null; continue; } // jemand war schneller: neu laden und zusammenführen
          if (!put.ok) throw new Error(await errorText(put));
          newRev = (await put.json()).rev;
        }
        safeSetItem(BASE_KEY, JSON.stringify({ kv, gh }));
        saveState({ ...s, rev: newRev, lastSync: Date.now(), error: null, sumHash });
        notify();
        return { changed };
      }
      throw new Error('Server ist gerade sehr beschäftigt – später erneut.');
    } catch (e) {
      const msg = e instanceof TypeError ? 'Server nicht erreichbar (offline?)' : e.message;
      const cur = syncState();
      if (cur.token) saveState({ ...cur, error: msg });
      notify();
      throw new Error(msg);
    }
  })().finally(() => { running = null; });
  return running;
}

/** Automatisch synchronisieren: beim Start, alle 3 Minuten (sichtbar) und beim Verlassen. */
export function setupSync(onRemoteChange) {
  const run = async () => {
    if (!syncState().token) return;
    try { const r = await syncNow(); if (r.changed) onRemoteChange?.(); } catch { /* still */ }
  };
  run();
  setInterval(() => { if (document.visibilityState === 'visible') run(); }, 3 * 60000);
  document.addEventListener('visibilitychange', run);
  addEventListener('online', run);
}

/** Nur für die Tests (tests/unit/sync-merge.test.mjs). */
export const __test = { mergeKV, mergeGames, MERGERS };


// ---------- Rangliste, Profil, Verwaltung ----------
/** Montag der laufenden Woche (JJJJ-MM-TT, Ortszeit). */
export function weekStartDay(d = new Date()) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return localDay(x); }

/** Kennzahlen dieses Geräts für die Rangliste (nur Zahlen, keine Partien oder Fehler). */
export function computeSummary() {
  const ps = store.puzzleState();
  const act = store.activity();
  const days = Object.keys(act).filter((d) => Object.values(act[d] || {}).some((n) => n > 0)).sort();
  const week = weekStartDay();
  const weekPuzzles = Object.entries(act).filter(([d]) => d >= week).reduce((sum, [, a]) => sum + (+a?.puzzle || 0), 0);
  const pr = store.playerRating();
  const wp = readJSON('sct.woodpecker', { sets: [] });
  const set = (wp.sets || []).find((x) => x.id === wp.active);
  const finished = (set?.cycles || []).filter((c) => c.finished);
  const best = finished.length ? Math.min(...finished.map((c) => c.elapsed)) : 0;
  const lessons = readJSON('sct.lessons', {});
  return {
    puzzleRating: ps.rating, puzzlesSolved: Object.values(ps.done).filter((x) => x === 1).length,
    streak: store.streak(), lastActiveDay: days[days.length - 1] || null, week, weekPuzzles,
    elo: pr.r, eloGames: pr.games, woodpeckerBest: best, woodpeckerSize: best ? set.size : 0,
    lessonsDone: Object.values(lessons).filter((l) => l?.done).length,
    ...progressDetails(act),
  };
}

/** Mehr Details für die Eltern-Ansicht (sehen nur Gruppen-Admins; abschaltbar unter Einstellungen → Synchronisierung). */
function progressDetails(act) {
  if (store.settings().shareProgress === false) return { shareProgress: false };
  const day = (i) => { const d = new Date(); d.setDate(d.getDate() - i); return localDay(d); };
  const total = (a) => Object.values(a || {}).reduce((s, n) => s + (+n || 0), 0);
  const recent = Array.from({ length: 14 }, (_, i) => total(act[day(13 - i)]));
  const week7 = {};
  for (let i = 0; i < 7; i++) for (const [k, n] of Object.entries(act[day(i)] || {})) week7[k] = (week7[k] || 0) + (+n || 0);
  const now = Date.now();
  const mistakes = store.mistakes();
  const motif = {};
  for (const m of mistakes) if (m.motif && now - (m.added || 0) < 60 * 86400000) motif[m.motif] = (motif[m.motif] || 0) + 1;
  const own = store.games().filter((g) => !g.imported && g.result);
  const accs = own.filter((g) => g.analysis?.accuracy?.[g.userColor] != null).slice(0, 10).map((g) => g.analysis.accuracy[g.userColor]);
  return {
    shareProgress: true, recent, week7,
    mistakesTotal: mistakes.length, mistakesDue: mistakes.filter((m) => (m.due || 0) <= now).length, mistakesMastered: mistakes.filter((m) => m.box >= 4).length,
    weak: Object.entries(motif).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => k),
    gamesTotal: own.length, gamesWeek: own.filter((g) => now - (g.endedAt || g.startedAt || 0) < 7 * 86400000).length,
    accuracy: accs.length ? Math.round(accs.reduce((s, a) => s + a, 0) / accs.length) : null,
  };
}

/**
 * JSON-Aufruf mit Anmeldung; wirft verständliche Fehler.
 * @param {string} path
 * @param {{ method?: string, body?: any, timeout?: number }} [opts]
 * @returns {Promise<any>}
 */
async function apiJson(path, { method = 'GET', body, timeout } = {}) {
  const s = syncState();
  if (!s.token || !s.server) throw new Error('Bitte zuerst unter Einstellungen → Synchronisierung anmelden.');
  const res = await call(s, path, { method, body, timeout });
  if (res.status === 401) throw new Error('Anmeldung abgelaufen – bitte erneut anmelden.');
  if (!res.ok) {
    let j = {};
    try { j = await res.json(); } catch { /* kein JSON */ }
    throw Object.assign(new Error(j.error || `Fehler ${res.status}`), { status: res.status, data: j });
  }
  return res.json();
}
export const getProfile = () => apiJson('/profile');
export const saveProfile = (p) => apiJson('/profile', { method: 'POST', body: p });
export const getLeaderboard = (group) => apiJson(`/leaderboard?today=${localDay()}&week=${weekStartDay()}${group ? `&group=${group}` : ''}`);
export const adminUsers = () => apiJson('/admin/users');
export const adminDeleteUser = (id) => apiJson(`/admin/users/${id}`, { method: 'DELETE' });
export const adminInvite = () => apiJson('/admin/invite');
// ---------- Gruppen ----------
export const getGroups = () => apiJson('/groups');
export const createGroup = (name) => apiJson('/groups', { method: 'POST', body: { name } });
export const joinGroup = (code) => apiJson('/groups/join', { method: 'POST', body: { code } });
export const groupDetail = (id) => apiJson(`/groups/${id}`);
export const updateGroup = (id, body) => apiJson(`/groups/${id}`, { method: 'POST', body });
export const deleteGroup = (id) => apiJson(`/groups/${id}`, { method: 'DELETE' });
export const leaveGroup = (id) => apiJson(`/groups/${id}/leave`, { method: 'POST' });
export const setGroupAdmin = (id, uid, admin) => apiJson(`/groups/${id}/members/${uid}`, { method: 'POST', body: { admin } });
export const removeGroupMember = (id, uid) => apiJson(`/groups/${id}/members/${uid}`, { method: 'DELETE' });
export const adminResetPassword = (uid) => apiJson(`/admin/users/${uid}/password`, { method: 'POST' });
export const adminBlock = (uid, blocked) => apiJson(`/admin/users/${uid}/block`, { method: 'POST', body: { blocked } });
/** Eigenes Passwort ändern; danach sind alle anderen Geräte abgemeldet, dieses bekommt eine neue Anmeldung. */
export async function changePassword(old, password) {
  const r = await apiJson('/password', { method: 'POST', body: { old, password } });
  if (r.token) saveState({ ...syncState(), token: r.token });
  return r;
}
export const adminOperator = (text) => apiJson('/admin/operator', { method: 'POST', body: { text } });
export const exportMyData = () => apiJson('/me/export');
/** Konto auf dem Server endgültig löschen; auf diesem Gerät abmelden (lokale Daten bleiben). */
export async function deleteAccount(password) {
  await apiJson('/me/delete', { method: 'POST', body: { password } });
  const s = syncState();
  localStorage.removeItem(BASE_KEY);
  saveState({ server: s.server });
}
export const adminNewInvite = (disable = false, code) => apiJson('/admin/invite', { method: 'POST', body: code ? { code } : { disable } });
/** Einladungslink für die Webseite des Servers. */
export const inviteLink = (code) => `${String(syncState().server || location.origin).replace(/\/+$/, '')}/#/beitreten?code=${encodeURIComponent(code)}`;

// ---------- Online-Partien ----------
const q = (k, v) => (v == null ? '' : `?${k}=${v}`);
export const onlineApi = {
  players: () => apiJson('/online/players'),
  /** wartet serverseitig bis zu 25 s, wenn sich seit Version v nichts geändert hat */
  list: (v) => apiJson(`/online/list${q('v', v)}`, { timeout: 40000 }),
  game: (id, rev) => apiJson(`/online/game/${id}${q('rev', rev)}`, { timeout: 40000 }),
  challenge: (body) => apiJson('/online/challenge', { method: 'POST', body }),
  act: (id, action, body = {}) => apiJson(`/online/game/${id}/${action}`, { method: 'POST', body }),
  live: () => apiJson('/online/live'),
  stats: (user) => apiJson(`/online/stats${user ? `?user=${encodeURIComponent(user)}` : ''}`),
  react: (id, e) => apiJson(`/online/game/${id}/react`, { method: 'POST', body: { e } }),
};
// Geteilte Studien (Gruppe)
export const studyApi = {
  list: () => apiJson('/studies'),
  get: (id) => apiJson(`/studies/${id}`),
  share: (body) => apiJson('/studies', { method: 'POST', body }),
  unshare: (id) => apiJson(`/studies/${id}`, { method: 'DELETE' }),
};
export const pushApi = {
  key: () => apiJson('/push/key'),
  subscribe: (subscription) => apiJson('/push/subscribe', { method: 'POST', body: { subscription } }),
  unsubscribe: (endpoint) => apiJson('/push/unsubscribe', { method: 'POST', body: { endpoint } }),
  test: () => apiJson('/push/test', { method: 'POST', body: {} }),
};

// ---------- Turniere und Server-Verwaltung ----------
export const tournamentApi = {
  list: () => apiJson('/tournaments'),
  get: (id) => apiJson(`/tournaments/${id}`),
  create: (body) => apiJson('/tournaments', { method: 'POST', body }),
  act: (id, action) => apiJson(`/tournaments/${id}/${action}`, { method: 'POST', body: {} }),
};
export const taskApi = {
  list: () => apiJson('/tasks'),
  create: (body) => apiJson('/tasks', { method: 'POST', body }),
  result: (id, body) => apiJson(`/tasks/${id}/result`, { method: 'POST', body }),
  remove: (id) => apiJson(`/tasks/${id}`, { method: 'DELETE' }),
};
export const groupProgress = (gid) => apiJson(`/groups/${gid}/progress`);
/** Puzzle-Vorrat auf dem Server (server/puzzles.mjs) */
export const puzzleApi = {
  status: () => apiJson('/puzzles/status', { timeout: 8000 }),
  next: (rating, theme, n) => apiJson(`/puzzles/next?rating=${Math.round(rating)}&theme=${encodeURIComponent(theme)}&n=${n}`, { timeout: 10000 }),
  played: (ids) => apiJson('/puzzles/played', { method: 'POST', body: { ids }, timeout: 20000 }),
  byId: (ids) => apiJson(`/puzzles/byid?ids=${ids.join(',')}`, { timeout: 10000 }),
  startImport: () => apiJson('/admin/puzzles/import', { method: 'POST', body: {} }),
  setAuto: (enabled) => apiJson('/admin/puzzles/auto', { method: 'POST', body: { enabled } }),
};
// KI-Coach (Sprach-KI über den eigenen Server; Einrichtung nur durch den Administrator)
export const aiCoachApi = {
  status: () => apiJson('/coach/status', { timeout: 6000 }),
  // an die KI immer Buchstaben-Notation (Sf3 statt ♘f3) – Sprachmodelle lesen das verlässlicher
  ask: (question, context, history) => apiJson('/coach/ask', { method: 'POST', body: { question: toLetters(question), context: toLetters(context), history: (history || []).map((x) => ({ ...x, content: toLetters(x.content) })) }, timeout: 200000 }),
  getConfig: () => apiJson('/admin/coach'),
  setConfig: (c) => apiJson('/admin/coach', { method: 'POST', body: c }),
  test: () => apiJson('/admin/coach/test', { method: 'POST', body: {}, timeout: 200000 }),
};
// Endspiel-Datenbank (nur Administrator)
export const tablebaseApi = {
  download: () => apiJson('/admin/tablebase/download', { method: 'POST', body: {} }),
  remove: () => apiJson('/admin/tablebase', { method: 'DELETE' }),
};
// Tagespuzzle und Puzzle-Duell (Rangliste der Gruppe)
export const competitionApi = {
  daily: (day) => apiJson(`/daily?day=${day}`, { timeout: 8000 }),
  dailyResult: (r) => apiJson('/daily', { method: 'POST', body: r, timeout: 8000 }),
  duels: () => apiJson('/duels', { timeout: 8000 }),
  createDuel: (group, seconds, live = false) => apiJson('/duels', { method: 'POST', body: { group, seconds, live } }),
  joinDuel: (id) => apiJson(`/duels/${id}/join`, { method: 'POST', body: {} }),
  startDuel: (id) => apiJson(`/duels/${id}/start`, { method: 'POST', body: {} }),
  duelProgress: (id, p) => apiJson(`/duels/${id}/progress`, { method: 'POST', body: p, timeout: 5000 }),
  duel: (id) => apiJson(`/duels/${id}`, { timeout: 8000 }),
  duelResult: (id, r) => apiJson(`/duels/${id}/result`, { method: 'POST', body: r, timeout: 8000 }),
};
export const adminStats = () => apiJson('/admin/stats');
export const adminBackupCreate = () => apiJson('/admin/backups', { method: 'POST', body: {} });
export const adminBackupRestore = (name) => apiJson(`/admin/backups/${encodeURIComponent(name)}/restore`, { method: 'POST', body: {} });
/** Backup herunterladen (mit Anmeldung, daher über fetch statt Link) */
export async function adminBackupDownload(name) {
  const s = syncState();
  const res = await fetch(apiUrl(s, `/admin/backups/${encodeURIComponent(name)}`), { headers: { Authorization: `Bearer ${s.token}` }, cache: 'no-store' });
  if (!res.ok) throw new Error(`Download fehlgeschlagen (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** App verschwindet in den Hintergrund: dem Server sagen, dass Meldungen ab jetzt per Push kommen sollen */
export function signalAway() {
  const s = syncState();
  if (!s.token || !s.server) return;
  try { fetch(apiUrl(s, '/online/away'), { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${s.token}` } }).catch(() => {}); } catch { /* egal */ }
}
