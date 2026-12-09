// Eröffnungs-Explorer: Statistik aus Turnierpartien starker Spieler (offline, data/explorer.json).
// Format: pos[key] = [ [[san, weiß, remis, schwarz, eloSchnitt], …], [beispielpartie-index, …]? ]
// key = FEN ohne En-passant-Feld und Zugzähler (gleich wie in tools/build-explorer.mjs).

let DATA = null; let GAMES = null;
export const posKey = (fen) => fen.split(' ').slice(0, 3).join(' ');

export async function loadExplorer() {
  if (DATA) return DATA;
  try { DATA = await (await fetch('data/explorer.json')).json(); } catch { DATA = { games: 0, pos: {} }; }
  return DATA;
}
export async function loadMasterGames() {
  if (GAMES) return GAMES;
  try { GAMES = await (await fetch('data/master-games.json')).json(); } catch { GAMES = []; }
  return GAMES;
}

/** Züge einer Stellung mit Statistik: [{ san, n, w, d, b, elo, share, score (für die Seite am Zug) }]. */
export function explorerMoves(fen) {
  const e = DATA?.pos[posKey(fen)];
  if (!e) return { moves: [], total: 0, examples: [] };
  const turn = fen.split(' ')[1];
  const moves = e[0].map(([san, w, d, b, elo]) => {
    const n = w + d + b;
    const score = ((turn === 'w' ? w : b) + d / 2) / n;
    return { san, n, w, d, b, elo, score };
  });
  const total = moves.reduce((s, m) => s + m.n, 0);
  moves.forEach((m) => { m.share = m.n / total; });
  return { moves, total, examples: e[1] || [] };
}

/** Ein Partie-Eintrag als Objekt. */
export function gameInfo(g) {
  const [white, black, we, be, event, year, res, moves] = g;
  return { white, black, we, be, event, year, result: ['1-0', '½-½', '0-1'][res], sans: moves.split(' ') };
}

/** Zufälliger Zug nach Häufigkeit (für das Training gegen die Datenbank). Seltene Züge (< 3 %) entfallen. */
export function sampleMove(fen) {
  const { moves } = explorerMoves(fen);
  const pool = moves.filter((m) => m.share >= 0.03);
  if (!pool.length) return null;
  const sum = pool.reduce((s, m) => s + m.n, 0);
  let r = Math.random() * sum;
  for (const m of pool) { r -= m.n; if (r <= 0) return m; }
  return pool[0];
}
