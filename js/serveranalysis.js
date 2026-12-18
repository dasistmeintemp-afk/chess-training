// Partieanalysen vom eigenen Server (server/analysis.mjs): fertige Partien werden dort im Hintergrund
// gerechnet – auch wenn die App zu ist. Die App holt die Ergebnisse ab, speichert sie bei der Partie
// und übernimmt eigene Fehler ins Fehler-Training.
import { syncState } from './sync.js';
import { store } from './storage.js';
import { serverUsable } from './serverengine.js';
import { analysisFromServer } from './analysis.js';
import { addMistakesFromGame } from './views/mistakes.js';

const base = () => String(syncState().server || '').replace(/\/+$/, '');
/** @param {string} path @param {{ method?: string, body?: any }} [opts] */
async function api(path, { method = 'GET', body } = {}) {
  const t = syncState().token;
  if (!t || !base()) return null;
  try {
    const r = await fetch(`${base()}/api${path}`, {
      method, cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok || !(r.headers.get('content-type') || '').includes('application/json')) return null;
    return await r.json();
  } catch { return null; }
}

// Partien aus CoaChess und von Lichess/chess.com importierte (eigene) Partien – keine freien Analysebrett-Stellungen
const analysable = (g) => g && (!g.imported || g.external || g.local) && g.result && Array.isArray(g.moves) && g.moves.length >= 4;

/** Partie zur Analyse an den Server schicken (Online-Partien analysiert er von selbst). */
export function submitGame(g) {
  if (!serverUsable() || !analysable(g)) return Promise.resolve(null);
  return api('/analysis', { method: 'POST', body: g.online ? { id: g.id } : { id: g.id, startFen: g.startFen, moves: g.moves } });
}

/**
 * Analyse dieser Partie vom Server: { analysis } wenn fertig, { status, progress } wenn sie noch läuft,
 * null wenn es keine gibt (oder der Server nicht erreichbar ist).
 */
export async function fetchServerAnalysis(g) {
  if (!serverUsable() || !analysable(g)) return null;
  const r = await api(`/analysis/${encodeURIComponent(g.id)}`);
  if (!r) return null;
  if (r.status !== 'done') return { status: r.status, progress: r.progress || 0 };
  const analysis = analysisFromServer(g.startFen, g.moves, r);
  return analysis ? { analysis } : null;
}

let pulling = null;
/**
 * Fertige Server-Analysen in die eigenen Partien übernehmen und noch nicht analysierte Partien einreichen.
 * Gibt die Zahl der neu übernommenen Analysen zurück.
 */
export function pullAnalyses() {
  if (pulling) return pulling;
  pulling = (async () => {
    if (!serverUsable()) return 0;
    const list = await api('/analysis');
    if (!Array.isArray(list)) return 0;
    const byId = new Map(list.map((x) => [x.id, x]));
    const games = store.games().filter(analysable).sort((a, b) => (b.endedAt || b.startedAt || 0) - (a.endedAt || a.startedAt || 0)).slice(0, 60);
    let taken = 0; let submitted = 0; let mistakes = 0;
    for (const g of games) {
      const s = byId.get(g.id);
      const have = g.analysis?.depth || 0;
      if (s?.status === 'done' && s.depth > have) {
        const r = await fetchServerAnalysis(g);
        if (!r?.analysis) continue;
        const full = { ...g, analysis: r.analysis };
        mistakes += addMistakesFromGame(full);
        store.saveGame(full);
        taken++;
      } else if (!s && !g.analysis && submitted < 10) {
        await submitGame(g);
        submitted++;
      }
    }
    if (taken) window.dispatchEvent(new CustomEvent('server-analyses', { detail: { taken, mistakes } }));
    return taken;
  })().finally(() => { pulling = null; });
  return pulling;
}

/** Regelmäßig abholen: beim Start, alle 5 Minuten (sichtbar) und wenn die App wieder in den Vordergrund kommt. */
export function setupServerAnalyses() {
  const run = () => { if (document.visibilityState === 'visible') pullAnalyses().catch(() => {}); };
  setTimeout(run, 4000);
  setInterval(run, 5 * 60000);
  document.addEventListener('visibilitychange', run);
}
