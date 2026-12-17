// Eigene Partien von Lichess und chess.com holen (öffentliche Schnittstellen, ohne Anmeldung).
// Die Partien landen in „Meine Partien“, werden auf dem eigenen Server analysiert und
// eigene Fehler kommen ins Fehler-Training – wie bei Partien in CoaChess.
import { Chess } from './vendor/chess.js';
import { store } from './storage.js';
import { detectOpening } from './openings.js';

const START = new Chess().fen();
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const REASON = {
  mate: 'Schachmatt', checkmated: 'Schachmatt', resign: 'Aufgabe', resigned: 'Aufgabe', outoftime: 'Zeit abgelaufen', timeout: 'Zeit abgelaufen',
  draw: 'Remis', agreed: 'Remis vereinbart', stalemate: 'Patt', repetition: 'Stellungswiederholung', insufficient: 'ungenügendes Material',
  '50move': '50-Züge-Regel', timevsinsufficient: 'Zeit/ungenügendes Material', abandoned: 'Partie verlassen', noStart: 'nicht begonnen',
};

/** Partie aus Startstellung + SAN-Zügen bauen; null bei Fehlern oder zu kurzen Partien. */
export function buildGame({ startFen = START, sans, white, black, me, result, reason, site, extId, url, startedAt, speed }) {
  const c = new Chess(startFen);
  const moves = []; const san = [];
  try {
    for (const s of sans) { const m = c.move(s); moves.push(m.from + m.to + (m.promotion || '')); san.push(m.san); }
  } catch { return null; }
  if (moves.length < 4) return null;
  const meLc = String(me).toLowerCase();
  const userColor = String(white.name).toLowerCase() === meLc ? 'w' : String(black.name).toLowerCase() === meLc ? 'b' : null;
  if (!userColor) return null;
  const opp = userColor === 'w' ? black : white;
  return {
    id: uid(), startFen, moves, sans: san, userColor, botId: null, startedAt: startedAt || Date.now(), endedAt: startedAt || Date.now(),
    result, reason: reason || '', imported: true, external: site, extId: String(extId), url: url || null,
    opponent: opp.rating ? `${opp.name} (${opp.rating})` : opp.name, speed: speed || null,
    opening: startFen === START ? detectOpening(san) : null,
  };
}

/** Lichess: GET /api/games/user/<name> als NDJSON. */
export async function fetchLichess(user, max = 20) {
  const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${max}&moves=true&opening=false&clocks=false&evals=false`, { headers: { Accept: 'application/x-ndjson' } });
  if (r.status === 404) throw new Error(`Auf Lichess gibt es kein Konto „${user}“.`);
  if (r.status === 429) throw new Error('Lichess bremst gerade (zu viele Anfragen) – bitte in einer Minute noch einmal.');
  if (!r.ok) throw new Error(`Lichess antwortet nicht (${r.status}).`);
  const text = await r.text();
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let x; try { x = JSON.parse(line); } catch { continue; }
    if (x.variant !== 'standard' || !x.moves || ['aborted', 'noStart', 'created', 'started'].includes(x.status)) continue;
    const pl = (p) => ({ name: p?.user?.name || (p?.aiLevel ? `Stockfish ${p.aiLevel}` : 'Unbekannt'), rating: p?.rating || null });
    const g = buildGame({
      startFen: x.initialFen || START, sans: x.moves.split(' '), white: pl(x.players?.white), black: pl(x.players?.black), me: user,
      result: x.winner === 'white' ? '1-0' : x.winner === 'black' ? '0-1' : '1/2-1/2', reason: REASON[x.status] || x.status,
      site: 'lichess', extId: x.id, url: `https://lichess.org/${x.id}`, startedAt: x.createdAt, speed: x.speed,
    });
    if (g) out.push(g);
  }
  return out;
}

/** Zugtext einer PGN (ohne Kopf, Kommentare, Varianten, Zugnummern) als SAN-Liste. */
export function pgnSans(pgn) {
  let body = String(pgn).replace(/^\s*\[[^\]]*\]\s*$/gm, '');
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, ' ');
  return body.replace(/\$\d+/g, ' ').split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).map((t) => t.replace(/^\d+\.+/, '')).filter(Boolean);
}
const tag = (pgn, name) => (new RegExp(`\\[${name} "([^"]*)"\\]`).exec(pgn) || [])[1];

/** chess.com: Monatsarchive (neueste zuerst), bis genug Partien beisammen sind. */
export async function fetchChessCom(user, max = 20) {
  const u = encodeURIComponent(String(user).toLowerCase());
  const r = await fetch(`https://api.chess.com/pub/player/${u}/games/archives`);
  if (r.status === 404) throw new Error(`Auf chess.com gibt es kein Konto „${user}“.`);
  if (!r.ok) throw new Error(`chess.com antwortet nicht (${r.status}).`);
  const { archives = [] } = await r.json();
  const out = [];
  for (const url of archives.slice().reverse().slice(0, 6)) {
    const m = await fetch(url);
    if (!m.ok) continue;
    const { games = [] } = await m.json();
    for (const x of games.slice().reverse()) {
      if (x.rules !== 'chess' || !x.pgn) continue;
      const res = x.white?.result === 'win' ? '1-0' : x.black?.result === 'win' ? '0-1' : '1/2-1/2';
      const loser = res === '1-0' ? x.black?.result : res === '0-1' ? x.white?.result : x.white?.result;
      const g = buildGame({
        startFen: tag(x.pgn, 'FEN') || START, sans: pgnSans(x.pgn),
        white: { name: x.white?.username, rating: x.white?.rating }, black: { name: x.black?.username, rating: x.black?.rating }, me: user,
        result: res, reason: REASON[loser] || loser, site: 'chesscom', extId: x.uuid || x.url, url: x.url,
        startedAt: (x.end_time || 0) * 1000, speed: x.time_class,
      });
      if (g) out.push(g);
      if (out.length >= max) return out;
    }
  }
  return out;
}

/** Neue Partien speichern (schon importierte werden übersprungen). Gibt die Zahl der neuen zurück. */
export function saveImported(list) {
  const have = new Set(store.games().filter((g) => g.external).map((g) => `${g.external}:${g.extId}`));
  let n = 0;
  for (const g of list.sort((a, b) => a.startedAt - b.startedAt)) {
    if (have.has(`${g.external}:${g.extId}`)) continue;
    store.saveGame(g);
    n++;
  }
  return n;
}

export const SITE_NAME = { lichess: 'Lichess', chesscom: 'chess.com' };
