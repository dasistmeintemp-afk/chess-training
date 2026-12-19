// Server-Engine: natives Stockfish auf dem eigenen Server (siehe server/engine.mjs).
// Nur für angemeldete Nutzer; ist der Server nicht erreichbar, rechnet die App wie bisher selbst.
import { syncState } from './sync.js';
import { store } from './storage.js';

/** @type {{ available: boolean, info: any, checkedAt: number, failUntil: number, checking: Promise<any>|null }} */
const st = { available: false, info: null, checkedAt: 0, failUntil: 0, checking: null };
const listeners = new Set();
export const onServerEngineChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const notify = () => listeners.forEach((f) => { try { f(serverEngineState()); } catch { /* egal */ } });

const base = () => String(syncState().server || '').replace(/\/+$/, '');
const token = () => syncState().token;
const wanted = () => (store.settings().engineMode || 'auto') !== 'device';

export function serverEngineState() {
  return { wanted: wanted(), loggedIn: !!token(), available: st.available, info: st.info, usable: serverUsable() };
}

/** Darf gerade über den Server gerechnet werden? */
export function serverUsable() {
  return wanted() && !!token() && !!base() && st.available && Date.now() >= st.failUntil && navigator.onLine !== false;
}

/** Fragt den Server, ob er eine Engine hat (beim Start, nach der Anmeldung, nach Fehlern). */
export function checkServerEngine(force = false) {
  if (!force && st.checking) return st.checking;
  if (!force && Date.now() - st.checkedAt < 60000 && st.checkedAt) return Promise.resolve(serverEngineState());
  if (!token() || !base()) { st.available = false; st.info = null; notify(); return Promise.resolve(serverEngineState()); }
  st.checking = (async () => {
    try {
      const r = await fetch(`${base()}/api/engine`, { headers: { Authorization: `Bearer ${token()}` }, cache: 'no-store', signal: AbortSignal.timeout(6000) });
      const j = r.ok && (r.headers.get('content-type') || '').includes('application/json') ? await r.json() : null;
      st.available = !!j?.available; st.info = j;
      if (st.available) st.failUntil = 0;
    } catch { st.available = false; }
    st.checkedAt = Date.now(); st.checking = null;
    notify();
    return serverEngineState();
  })();
  return st.checking;
}

/** Fehler: eine Minute lang lokal rechnen, dann erneut versuchen. */
function backoff() {
  st.failUntil = Date.now() + 60000;
  setTimeout(() => checkServerEngine(true), 61000);
  notify();
}

/**
 * Eine Stellung auf dem Server rechnen. Ergebnis im Format von Engine.analyse:
 * { bestmove, lines: [{ multipv, depth, score (Weiß-Sicht), scoreStm, pv }], turn } –
 * oder undefined, wenn der Server nicht kann (dann rechnet das Gerät), oder null bei Abbruch.
 */
export async function serverAnalyse({ fen, depth = 16, multipv = 1, movetime }, signal) {
  if (!serverUsable()) return undefined;
  const turn = fen.split(' ')[1];
  const maxMs = st.info?.maxMs || 3000;
  let res;
  try {
    res = await fetch(`${base()}/api/engine/eval`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
      body: JSON.stringify({ fen, depth: Math.min(depth, st.info?.maxDepth || 22), multipv, movetime: Math.min(movetime || maxMs, maxMs) }),
      cache: 'no-store',
      signal: signal && AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(maxMs + 8000)]) : signal || AbortSignal.timeout(maxMs + 8000),
    });
  } catch (e) {
    if (signal?.aborted) return null;
    backoff();
    return undefined;
  }
  if (res.status === 429) return undefined; // ausgelastet: diese Stellung auf dem Gerät
  if (!res.ok) { if (res.status === 401 || res.status === 503 || res.status >= 500) backoff(); return undefined; }
  let j;
  try { j = await res.json(); } catch { return undefined; }
  if (!j?.lines?.length) return undefined;
  const toWhite = (s) => (turn === 'w' ? { ...s } : s.mate !== undefined ? { mate: -s.mate } : { cp: -s.cp });
  return { bestmove: j.bestmove, turn, server: true, tb: (j.tbhits || 0) > 0, lines: j.lines.map((l) => ({ multipv: l.multipv, depth: l.depth, scoreStm: l.scoreStm, score: toWhite(l.scoreStm), pv: l.pv })) };
}

/** Darf die Endspiel-Datenbank des Servers gefragt werden? (höchstens 5 Steine, keine Rochade) */
export const tablebaseUsable = (fen) => serverUsable() && !!st.info?.tablebase && (fen.split(' ')[0].match(/[a-z]/gi) || []).length <= 5 && fen.split(' ')[2] === '-';

/**
 * Züge laut Endspiel-Datenbank: { result, moves: [{ uci, result }] } aus Sicht der Seite am Zug, bestes zuerst –
 * oder null (keine Datenbank, nicht erreichbar, Stellung nicht drin). Ohne Verbindung rechnet die App wie bisher.
 * @param {string} fen
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ result: 'win'|'draw'|'loss', moves: { uci: string, result: 'win'|'draw'|'loss' }[] }|null>}
 */
export async function tablebaseProbe(fen, signal) {
  if (!tablebaseUsable(fen)) return null;
  try {
    const r = await fetch(`${base()}/api/engine/tb`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` }, body: JSON.stringify({ fen }), cache: 'no-store',
      signal: signal && AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j?.moves?.length ? j : null;
  } catch { return null; }
}
