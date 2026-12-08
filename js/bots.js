// Computergegner unterschiedlicher Spielstärke.
import { Chess } from './vendor/chess.js';
import { getEngine } from './engine.js';

export const BOTS = [
  { id: 'b1', name: 'Bruno', elo: 250, emoji: '🐣', desc: 'Kennt gerade die Regeln. Zieht oft zufällig.', depth: 1, random: 0.55, err: 0.3, skill: 0 },
  { id: 'b2', name: 'Lena', elo: 500, emoji: '🙂', desc: 'Anfängerin – übersieht häufig Drohungen.', depth: 2, random: 0.2, err: 0.35, skill: 0 },
  { id: 'b3', name: 'Tom', elo: 800, emoji: '😎', desc: 'Spielt nach Gefühl, macht regelmäßig Fehler.', depth: 3, random: 0.06, err: 0.25, skill: 2 },
  { id: 'b4', name: 'Mia', elo: 1000, emoji: '🤓', desc: 'Vereinsanfängerin, kennt die Grundprinzipien.', depth: 5, random: 0.02, err: 0.15, skill: 5 },
  { id: 'b5', name: 'Jonas', elo: 1200, emoji: '🧐', desc: 'Solider Hobbyspieler.', depth: 7, random: 0, err: 0.09, skill: 8 },
  { id: 'b6', name: 'Sophie', elo: 1400, emoji: '♟️', desc: 'Starke Hobbyspielerin.', uciElo: 1400, movetime: 400 },
  { id: 'b7', name: 'Felix', elo: 1600, emoji: '🎯', desc: 'Vereinsspieler mit gutem Taktikblick.', uciElo: 1600, movetime: 500 },
  { id: 'b8', name: 'Clara', elo: 1800, emoji: '🦉', desc: 'Erfahrene Turnierspielerin.', uciElo: 1800, movetime: 600 },
  { id: 'b9', name: 'Max', elo: 2000, emoji: '🧠', desc: 'Experte – bestraft fast jeden Fehler.', uciElo: 2000, movetime: 700 },
  { id: 'b10', name: 'Anna', elo: 2300, emoji: '👑', desc: 'Meisterniveau.', uciElo: 2300, movetime: 900 },
  { id: 'b11', name: 'Viktor', elo: 2700, emoji: '🔥', desc: 'Großmeister-Stärke.', uciElo: 2700, movetime: 1200 },
  { id: 'b12', name: 'Stockfish', elo: 3200, emoji: '🤖', desc: 'Volle Engine-Stärke. Viel Glück!', movetime: 1500 },
];

/**
 * Mitwachsender Gegner: Spielstärke = deine aktuelle Wertung.
 * Kodiert als Id "adaptive:<elo>", damit gespeicherte Partien die damalige Stärke behalten.
 */
export function adaptiveBot(elo) {
  const e = Math.max(250, Math.min(3000, Math.round(elo / 10) * 10));
  // unter ~1350 die passende schwache Konfiguration nehmen, darüber UCI_Elo direkt
  const base = e >= 1350 ? { uciElo: Math.min(3190, e), movetime: 300 + Math.round((e - 1350) / 3) }
    : (() => { const { id, name, emoji, desc, elo: _, ...cfg } = BOTS.filter((b) => b.elo <= e + 100 && !b.uciElo).at(-1) || BOTS[0]; return cfg; })();
  return { id: `adaptive:${e}`, name: 'Mitwachsend', elo: e, emoji: '📈', desc: 'Passt sich deiner Wertung an und wird mit dir stärker.', adaptive: true, ...base };
}

export const getBot = (id) => {
  if (typeof id === 'string' && id.startsWith('adaptive:')) return adaptiveBot(+id.slice(9));
  return BOTS.find((b) => b.id === id) || BOTS[4];
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];

/** Liefert den Zug des Bots (UCI). */
export async function botMove(bot, startFen, ucis) {
  const ch = new Chess(startFen);
  for (const u of ucis) ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const legal = ch.moves({ verbose: true });
  if (!legal.length) return null;
  const toUci = (m) => m.from + m.to + (m.promotion || '');
  // sofortiges Matt finden auch schwache Bots meistens
  if (bot.random && Math.random() < bot.random) {
    const mate = legal.find((m) => m.san.includes('#'));
    if (mate && Math.random() < 0.5) return toUci(mate);
    // bevorzugt Schlagzüge, sonst zufällig
    const caps = legal.filter((m) => m.captured);
    return toUci(caps.length && Math.random() < 0.5 ? pick(caps) : pick(legal));
  }
  const eng = getEngine();
  if (bot.uciElo || bot.movetime && !bot.depth) {
    const options = bot.uciElo ? { UCI_LimitStrength: 'true', UCI_Elo: bot.uciElo } : {};
    const r = await eng.analyse({ fen: startFen, moves: ucis, movetime: bot.movetime, options });
    return r?.bestmove;
  }
  const r = await eng.analyse({ fen: startFen, moves: ucis, depth: bot.depth, multipv: 4, options: { 'Skill Level': bot.skill } });
  if (!r) return null;
  if (r.lines.length > 1 && Math.random() < bot.err) return pick(r.lines.slice(1)).pv[0];
  return r.bestmove;
}
