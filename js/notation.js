// Schach-Texte ohne Oberfläche: deutsche Notation, Figurennamen, Zugklassen, Uhrzeit.
// Fachlogik (Analyse, Erklärungen) nutzt nur dieses Modul; ui.js reicht alles für die Ansichten weiter.
const DE = { N: 'S', B: 'L', R: 'T', Q: 'D', K: 'K' };
const FIG = { N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔' };
const FIG_DE = { '♘': 'S', '♗': 'L', '♖': 'T', '♕': 'D', '♔': 'K' };
// Figurensymbole (♘f3 statt Sf3): Die Oberfläche meldet hier die Einstellung an (ohne dieses Modul an den
// Speicher zu binden); ohne Anmeldung – z. B. auf dem Server oder in Tests – bleiben es Buchstaben.
let figurines = () => false;
/** @param {() => boolean} fn */
export function setFigurineSource(fn) { figurines = fn; }
/** Deutsche Notation mit Buchstaben (S, L, T, D, K) – unabhängig von der Einstellung, z. B. für den KI-Coach */
export function sanLetters(san) {
  if (!san) return '';
  return san.replace(/^[NBRQK]/, (c) => DE[c]).replace(/=([NBRQ])/, (_, c) => '=' + DE[c]);
}
/** Zug zum Anzeigen: deutsche Buchstaben oder – Einstellung „Figurensymbole“ – ♘f3 */
export function sanDe(san) {
  if (!san) return '';
  if (!figurines()) return sanLetters(san);
  return san.replace(/^[NBRQK]/, (c) => FIG[c]).replace(/=([NBRQ])/, (_, c) => '=' + FIG[c]);
}
/** Figurensymbole in einem Text zurück in Buchstaben (für Texte an den KI-Coach) */
export const toLetters = (text) => String(text ?? '').replace(/[♘♗♖♕♔]/g, (c) => FIG_DE[c]);
export const PIECE_NAME = { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' };
export const PIECE_ACC = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
export const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const COLOR_NAME = { w: 'Weiß', b: 'Schwarz' };

// ---------- Klassifizierung ----------
export const CLS = {
  brilliant: { label: 'Brillant', sym: '!!', color: '#1baca6' },
  great: { label: 'Großartig', sym: '!', color: '#5c8bb0' },
  best: { label: 'Bester Zug', sym: '★', color: '#81b64c' },
  excellent: { label: 'Exzellent', sym: '👍', color: '#96bc4b' },
  good: { label: 'Gut', sym: '✓', color: '#97af8b' },
  book: { label: 'Buchzug', sym: '📖', color: '#a88865' },
  inaccuracy: { label: 'Ungenauigkeit', sym: '?!', color: '#f7c631' },
  mistake: { label: 'Fehler', sym: '?', color: '#e58f2a' },
  miss: { label: 'Verpasst', sym: '✗', color: '#ee6b55' },
  blunder: { label: 'Patzer', sym: '??', color: '#ca3431' },
  forced: { label: 'Erzwungen', sym: '→', color: '#97af8b' },
};
export const CLS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export function fmtTime(ms) {
  if (ms == null) return '';
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

