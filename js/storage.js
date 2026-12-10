// Lokale Datenhaltung (alles bleibt auf dem Gerät).
// Kleine Daten (Einstellungen, Fortschritt) liegen im localStorage,
// Partien samt Analysen in IndexedDB (deutlich mehr Platz).
import { packAnalysis } from './analysis.js';

const PREFIX = 'sct.';
const DB_NAME = 'schachtrainer';
const MAX_GAMES = 2000;
let db = null;          // IDBDatabase oder null (Fallback localStorage)
let gamesCache = [];    // neueste zuerst

function idb(mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('games', mode);
    const req = fn(tx.objectStore('games'));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) { reject(new Error('kein IndexedDB')); return; }
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('games', { keyPath: 'id' }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const byDate = (a, b) => (b.startedAt || 0) - (a.startedAt || 0);
/** Analyse vor dem Speichern verdichten (ohne das Original zu verändern). */
const packGame = (g) => (g.analysis ? { ...g, analysis: packAnalysis(g.analysis) } : g);

/** Muss vor dem ersten Rendern abgewartet werden. */
export async function initStorage() {
  try {
    db = await openDb();
    gamesCache = (await idb('readonly', (st) => st.getAll())) || [];
    // Einmalige Übernahme der alten Partien aus dem localStorage
    const legacy = localStorage.getItem(PREFIX + 'games');
    if (legacy) {
      const old = JSON.parse(legacy).map(packGame);
      await idb('readwrite', (st) => { for (const g of old) st.put(g); });
      const have = new Set(gamesCache.map((g) => g.id));
      gamesCache.push(...old.filter((g) => !have.has(g.id)));
      localStorage.removeItem(PREFIX + 'games');
    }
    gamesCache.sort(byDate);
    // Browser bitten, die Daten nicht automatisch zu löschen
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    console.warn('IndexedDB nicht verfügbar, nutze localStorage', e);
    db = null;
    gamesCache = load('games', []);
  }
}

function persistGames(changed, removedId) {
  if (db) {
    idb('readwrite', (st) => { if (changed) st.put(changed); if (removedId) st.delete(removedId); })
      .catch((e) => { console.error(e); alert('Speichern fehlgeschlagen: ' + e.message); });
  } else save('games', gamesCache.slice(0, 150));
}

function load(key, fallback) {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v ? JSON.parse(v) : fallback;
  } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); }
  catch (e) { console.warn('Speichern fehlgeschlagen', e); alert('Speicher voll – bitte alte Partien löschen oder ein Backup exportieren.'); }
}

export const DEFAULT_SETTINGS = {
  sound: true,
  coords: true,
  theme: 'green',
  analysisDepth: 15,
  showLegal: true,
  animation: 250,
  appearance: 'dark',
  uiStyle: 'classic',
  haptics: true,
  autoQueen: false,
  lastBot: 'b5',
  lastColor: 'w',
  lastTime: 'none',
  lastHelp: true,
  lastRated: false,
  lastOpening: '',
};

export const store = {
  settings() { return { ...DEFAULT_SETTINGS, ...load('settings', {}) }; },
  saveSettings(s) { save('settings', s); },

  games() { return gamesCache.slice(); },
  game(id) { return gamesCache.find((g) => g.id === id); },
  saveGame(g) {
    const packed = packGame(g);
    const i = gamesCache.findIndex((x) => x.id === g.id);
    if (i >= 0) gamesCache[i] = packed; else { gamesCache.unshift(packed); gamesCache.sort(byDate); }
    if (gamesCache.length > MAX_GAMES) { const gone = gamesCache.pop(); persistGames(null, gone.id); }
    persistGames(packed);
  },
  deleteGame(id) {
    gamesCache = gamesCache.filter((g) => g.id !== id); persistGames(null, id);
    // Löschung merken, damit die Synchronisierung die Partie nicht zurückholt
    const del = load('deleted', []); if (!del.includes(id)) { del.push(id); save('deleted', del.slice(-5000)); }
  },
  /** Partienliste ersetzen (nach der Synchronisierung); schreibt nur Änderungen. */
  async replaceGames(list) {
    const next = new Map(list.map((g) => [g.id, g]));
    const old = new Map(gamesCache.map((g) => [g.id, g]));
    const removed = [...old.keys()].filter((id) => !next.has(id));
    const changed = list.filter((g) => !old.has(g.id) || JSON.stringify(old.get(g.id)) !== JSON.stringify(g));
    gamesCache = list.slice().sort(byDate);
    if (db) { if (removed.length || changed.length) await idb('readwrite', (st) => { for (const id of removed) st.delete(id); for (const g of changed) st.put(g); }); } else save('games', gamesCache.slice(0, 150));
  },

  // Eigene Spielstärke aus gewerteten Partien
  playerRating() { return load('rating', { r: 800, games: 0, history: [] }); },
  /** Wertung nach einer gewerteten Partie anpassen. score: 1 / 0.5 / 0. Gibt die Änderung zurück. */
  updatePlayerRating(oppElo, score, gameId) {
    const st = this.playerRating();
    const k = st.games < 10 ? 48 : st.games < 30 ? 32 : 20; // anfangs schneller einpendeln
    const exp = 1 / (1 + Math.pow(10, (oppElo - st.r) / 400));
    const delta = Math.round(k * (score - exp));
    st.r = Math.max(100, st.r + delta);
    st.games++;
    st.history.push({ t: Date.now(), r: st.r, g: gameId });
    st.history = st.history.slice(-500);
    save('rating', st);
    return { delta, rating: st.r };
  },

  // Puzzles: Wertung + gelöste IDs
  puzzleState() { return load('puzzles', { rating: 800, rd: 300, history: [], done: {}, streak: 0, best: 0 }); },
  savePuzzleState(s) { save('puzzles', s); },

  // Eigene Fehler (Spaced Repetition)
  mistakes() { return load('mistakes', []); },
  saveMistakes(m) { save('mistakes', m.slice(-500)); },

  openingProgress() { return load('openings', {}); },
  saveOpeningProgress(p) { save('openings', p); },

  endgameProgress() { return load('endgames', {}); },
  saveEndgameProgress(p) { save('endgames', p); },

  activity() { return load('activity', {}); },
  /** Zählt Trainingsaktivität für die Tages-Serie. */
  logActivity(kind) {
    const a = this.activity();
    const d = localDay();
    a[d] = a[d] || {};
    a[d][kind] = (a[d][kind] || 0) + 1;
    save('activity', a);
  },
  streak() {
    const a = this.activity();
    let n = 0;
    const day = new Date();
    if (!a[localDay(day)]) day.setDate(day.getDate() - 1);
    while (a[localDay(day)]) { n++; day.setDate(day.getDate() - 1); }
    return n;
  },

  currentGame() { return load('current', null); },
  saveCurrentGame(g) { save('current', g); },
  clearCurrentGame() { localStorage.removeItem(PREFIX + 'current'); },

  /** Backup als JSON-Text (inkl. aller Partien). */
  exportAll() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(PREFIX) && k !== PREFIX + 'games') out[k] = localStorage.getItem(k);
    }
    return JSON.stringify({ app: 'schachtrainer', version: 2, data: out, games: gamesCache });
  },
  /** Backup einspielen (Version 1 und 2). */
  async importAll(json) {
    const obj = JSON.parse(json);
    if (obj.app !== 'schachtrainer') throw new Error('Keine gültige Sicherungsdatei');
    let games = obj.games || [];
    for (const [k, v] of Object.entries(obj.data || {})) {
      if (!k.startsWith(PREFIX)) continue;
      if (k === PREFIX + 'games') { games = games.concat(JSON.parse(v)); continue; }
      localStorage.setItem(k, v);
    }
    games = games.map(packGame);
    const have = new Map(gamesCache.map((g) => [g.id, g]));
    for (const g of games) have.set(g.id, g);
    gamesCache = [...have.values()].sort(byDate);
    if (db) await idb('readwrite', (st) => { for (const g of games) st.put(g); });
    else save('games', gamesCache.slice(0, 150));
  },
  async resetAll() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PREFIX)) keys.push(k); }
    keys.forEach((k) => localStorage.removeItem(k));
    gamesCache = [];
    if (db) await idb('readwrite', (st) => st.clear());
  },
};

/** Lokales Datum JJJJ-MM-TT (nicht UTC, damit der Tag um Mitternacht Ortszeit wechselt). */
export function localDay(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
