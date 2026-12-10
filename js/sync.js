// Synchronisierung des Fortschritts mit dem eigenen Server (server/server.mjs, Pfad /api).
// Offline zuerst: Alle Daten bleiben lokal; ist der Server erreichbar, wird zusammengeführt.
//
// Zusammenführen (drei Stände): Basis = Stand der letzten Synchronisation, lokal, Server.
// Hat sich nur eine Seite geändert, gilt diese. Haben sich beide geändert, wird je Datenart
// zusammengeführt (Partien vereinigen, gelöste Puzzles vereinigen, Zähler: Maximum …).
import { store, safeSetItem, readJSON } from './storage.js';

const PREFIX = 'sct.';
const STATE_KEY = 'sct.sync';
const BASE_KEY = 'sct.syncbase';
// Gerätebezogen, wird nicht synchronisiert
const EXCLUDE = new Set([STATE_KEY, BASE_KEY, 'sct.seenVersion', 'sct.current', 'sct.settings', 'sct.games', 'sct.board']);

// ---------- Zustand ----------
const isApp = () => location.hostname === 'appassets.androidplatform.net';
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
  if (!res.ok || !(res.headers.get('content-type') || '').includes('application/json')) throw new Error('Kein Schachtrainer-Server unter dieser Adresse (oder ein Schutz wie Cloudflare blockiert die Anfrage).');
  return res.json();
}
export async function login(server, name, password, invite = null) {
  const s = { ...syncState(), server: server.replace(/\/+$/, '') };
  const res = await call(s, invite !== null ? '/register' : '/login', { method: 'POST', body: { name, password, invite } });
  if (!res.ok) throw new Error(await errorText(res));
  const j = await res.json();
  // Neues Konto oder anderer Nutzer: Basis verwerfen, damit vollständig zusammengeführt wird
  if (s.name !== j.name) localStorage.removeItem(BASE_KEY);
  saveState({ server: s.server, token: j.token, name: j.name, rev: 0, lastSync: 0 });
  return syncNow();
}
export async function logout() {
  const s = syncState();
  try { if (s.token) await call(s, '/logout', { method: 'POST' }); } catch { /* offline – egal */ }
  localStorage.removeItem(BASE_KEY);
  saveState({ server: s.server });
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
  'sct.deleted': (l, r) => [...new Set([...(l || []), ...(r || [])])].slice(-5000),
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
    const k = localStorage.key(i);
    if (!k.startsWith(PREFIX) || EXCLUDE.has(k)) continue;
    try { kv[k] = JSON.parse(localStorage.getItem(k)); } catch { kv[k] = localStorage.getItem(k); }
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
let listeners = new Set();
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
        const merged = { v: 1, kv, games };
        const changed = !eq(kv, local.kv) || !eq(gameHashes(games), gameHashes(local.games));
        if (changed) await applyLocal(merged, local);
        const gh = gameHashes(games);
        let newRev = rev;
        if (rev === 0 || !eq(kv, remote.kv) || !eq(gh, remoteGh)) {
          const put = await call(s, '/sync', { method: 'PUT', body: { baseRev: rev, data: merged }, timeout: 90000 });
          if (put.status === 409) { base = null; continue; } // jemand war schneller: neu laden und zusammenführen
          if (!put.ok) throw new Error(await errorText(put));
          newRev = (await put.json()).rev;
        }
        safeSetItem(BASE_KEY, JSON.stringify({ kv, gh }));
        saveState({ ...s, rev: newRev, lastSync: Date.now(), error: null });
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
