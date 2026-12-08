// Lokale Datenhaltung (alles bleibt auf dem Gerät).
const PREFIX = 'sct.';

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
  haptics: true,
  autoQueen: false,
  lastBot: 'b5',
  lastColor: 'w',
  lastTime: 'none',
  lastHelp: true,
  lastOpening: '',
};

export const store = {
  settings() { return { ...DEFAULT_SETTINGS, ...load('settings', {}) }; },
  saveSettings(s) { save('settings', s); },

  games() { return load('games', []); },
  game(id) { return this.games().find((g) => g.id === id); },
  saveGame(g) {
    const all = this.games();
    const i = all.findIndex((x) => x.id === g.id);
    if (i >= 0) all[i] = g; else all.unshift(g);
    save('games', all.slice(0, 300));
  },
  deleteGame(id) { save('games', this.games().filter((g) => g.id !== id)); },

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
    const d = new Date().toISOString().slice(0, 10);
    a[d] = a[d] || {};
    a[d][kind] = (a[d][kind] || 0) + 1;
    save('activity', a);
  },
  streak() {
    const a = this.activity();
    let n = 0;
    const day = new Date();
    if (!a[day.toISOString().slice(0, 10)]) day.setDate(day.getDate() - 1);
    while (a[day.toISOString().slice(0, 10)]) { n++; day.setDate(day.getDate() - 1); }
    return n;
  },

  currentGame() { return load('current', null); },
  saveCurrentGame(g) { save('current', g); },
  clearCurrentGame() { localStorage.removeItem(PREFIX + 'current'); },

  exportAll() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k.startsWith(PREFIX)) out[k] = localStorage.getItem(k);
    }
    return JSON.stringify({ app: 'schachtrainer', version: 1, data: out });
  },
  importAll(json) {
    const obj = JSON.parse(json);
    if (obj.app !== 'schachtrainer') throw new Error('Keine gültige Sicherungsdatei');
    for (const [k, v] of Object.entries(obj.data)) if (k.startsWith(PREFIX)) localStorage.setItem(k, v);
  },
  resetAll() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PREFIX)) keys.push(k); }
    keys.forEach((k) => localStorage.removeItem(k));
  },
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
