// Online-Partien im Hintergrund beobachten: Herausforderungen, „Du bist am Zug“, beendete Partien
// automatisch in „Meine Partien“ übernehmen (dort lassen sie sich mit der Engine analysieren).
import { onlineApi, syncState } from './sync.js';
import { store, readJSON } from './storage.js';
import { detectOpening } from './openings.js';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** @type {{ v: number|null, games: any[], error: string|null, loaded: boolean }} */
let state = { v: null, games: [], error: null, loaded: false };
const listeners = new Set();
let running = false;

export const onlineState = () => state;
export const onOnlineChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const localGameId = (id) => `online-${id}`;
/** Anzahl der Dinge, die auf mich warten (am Zug, neue Herausforderung) */
export function onlinePending(s = state) {
  return s.games.filter((g) => (g.status === 'active' && g.turn === g.you) || (g.status === 'challenge' && !g.mine && g.you)).length;
}
export const opponentOf = (g) => (g.you ? (g.you === 'w' ? g.black : g.white) : g.white.id ? g.white : g.black); // offene Herausforderung: wer sucht

/** Online-Partie im Format der lokalen Partien (für Analyse, Fehler-Training, Statistik). */
export function toLocalGame(g) {
  const opp = opponentOf(g);
  const oc = g.you === 'w' ? 'b' : 'w';
  const oppRating = g.ratings?.[oc] ?? opp.rating ?? 1200;
  return {
    id: localGameId(g.id), startFen: START_FEN, moves: g.moves.slice(), sans: g.sans.slice(), userColor: g.you,
    botId: `online:${encodeURIComponent(opp.name)}:${oppRating}`, rated: false, online: true, onlineId: g.id,
    time: g.tc.mode === 'live' ? { base: g.tc.base, inc: g.tc.inc } : null, clocks: g.clock || null, corrDays: g.tc.mode === 'corr' ? g.tc.days : null,
    help: false, openingId: null, takebacks: 0, hintsUsed: 0,
    startedAt: g.started || g.created, endedAt: g.ended || Date.now(), result: g.result, reason: reasonText(g),
    times: (g.times || []).map((t) => Math.min(600000, t)), opening: detectOpening(g.sans) || '',
    onlineRatingChange: g.rated && g.ratingChange ? g.ratingChange[g.you] : null,
  };
}
export function reasonText(g) {
  const loser = g.result === '1-0' ? 'Schwarz' : g.result === '0-1' ? 'Weiß' : null;
  switch (g.reason) {
    case 'Matt': return 'Schachmatt';
    case 'Aufgabe': return `${loser} hat aufgegeben`;
    case 'Zeit': return g.result === '1/2-1/2' ? 'Zeit abgelaufen, aber kein Mattmaterial' : `${loser}: Zeit abgelaufen`;
    case 'Frist': return g.result === '1/2-1/2' ? 'Frist abgelaufen, aber kein Mattmaterial' : `${loser}: Frist für den Zug verpasst`;
    case 'Einigung': return 'Remis vereinbart';
    case 'Patt': return 'Patt';
    case 'Material': return 'ungenügendes Material';
    case 'Wiederholung': return 'dreifache Stellungswiederholung';
    case '50 Züge': return '50-Züge-Regel';
    default: return g.reason || '';
  }
}
/** Beendete Partie lokal speichern (einmalig; gelöschte nicht wiederherstellen). */
export function saveFinished(g) {
  if (g.status !== 'finished' || !g.you || g.moves.length < 2) return false;
  const id = localGameId(g.id);
  if (store.games().some((x) => x.id === id) || readJSON('sct.deleted', []).includes(id)) return false;
  store.saveGame(toLocalGame(g));
  store.logActivity('game');
  return true;
}

/**
 * Was hat sich seit dem letzten Stand getan? Meldungen für den Nutzer (ohne die gerade offene Partie).
 * @param {{ loaded: boolean, games: any[] }} prev
 * @param {{ games: any[] }} next
 * @param {string|null} openId  Partie, die gerade angezeigt wird
 * @returns {{ text: string, alert: boolean }[]}  alert: mit Signalton (neue Herausforderung)
 */
export function announcements(prev, next, openId = null) {
  if (!prev.loaded) return [];
  const old = new Map(prev.games.map((g) => [g.id, g]));
  const out = [];
  for (const g of next.games) {
    if (g.id === openId) continue;
    const o = old.get(g.id);
    const opp = opponentOf(g).name;
    if (!o && g.status === 'challenge' && !g.mine) out.push({ alert: true, text: g.you ? `${opp} fordert dich heraus` : `${opp} sucht einen Gegner${g.openGroup ? ` (${g.openGroup})` : ''}` });
    else if (o?.status === 'challenge' && g.status === 'active' && g.mine) out.push({ alert: false, text: `${opp} hat deine Herausforderung angenommen` });
    else if (o && g.status === 'active' && g.turn === g.you && g.moves.length > o.moves.length) out.push({ alert: false, text: `${opp} hat gezogen – du bist am Zug` });
    else if (o && o.status === 'active' && g.status === 'finished') out.push({ alert: false, text: `Partie gegen ${opp} beendet` });
  }
  return out;
}
/** Wer die Meldungen anzeigt (die App setzt das beim Start); dazu, welche Partie gerade offen ist */
let notifier = { show: (_m) => {}, openId: () => null };

function apply(next) {
  const prev = state;
  state = { ...next, error: null, loaded: true };
  for (const g of state.games) saveFinished(g);
  for (const m of announcements(prev, state, notifier.openId())) notifier.show(m);
  for (const fn of listeners) { try { fn(state); } catch (e) { console.error(e); } }
}

/** Startet die Beobachtung (einmal beim App-Start). Long-Polling: der Server antwortet bei Änderungen sofort. */
export function watchOnline(opts = {}) {
  notifier = { ...notifier, ...opts };
  if (running) return;
  running = true;
  (async () => {
    let wait = 0;
    for (;;) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const s = syncState();
      if (!s.token || !s.server) { if (state.loaded) apply({ v: null, games: [] }); state.loaded = false; wait = 3000; continue; } // nur ein lokaler Blick: kurz warten, damit es nach dem Anmelden gleich losgeht
      if (document.hidden) { wait = 5000; continue; }
      try {
        const next = await onlineApi.list(state.loaded ? state.v : null);
        if (!state.loaded || next.v !== state.v) apply(next);
        wait = 0;
      } catch (e) {
        state = { ...state, error: e.message };
        wait = 20000; // Server nicht erreichbar oder alter Server ohne Online-Partien
      }
    }
  })();
}
/** Sofort neu laden (z. B. nach eigener Aktion), ohne auf das Long-Polling zu warten. */
export async function refreshOnline() {
  try { apply(await onlineApi.list(null)); } catch (e) { state = { ...state, error: e.message }; }
  return state;
}
