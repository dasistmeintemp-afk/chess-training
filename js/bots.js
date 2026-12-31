// Computergegner unterschiedlicher Spielstärke.
import { Chess } from './vendor/chess.js';
import { getEngine, winPctWhite } from './engine.js';
import { loadExplorer, explorerMoves } from './explorer.js';
import { maia3Policy } from './maia3.js';

export const BOTS = [
  { id: 'b1', name: 'Bruno', elo: 250, emoji: '🐣', desc: 'Kennt gerade die Regeln – schlägt gern und übersieht fast alles.' },
  { id: 'b2', name: 'Lena', elo: 500, emoji: '🙂', desc: 'Anfängerin – übersieht häufig Drohungen.' },
  { id: 'b3', name: 'Tom', elo: 800, emoji: '😎', desc: 'Spielt nach Gefühl, macht regelmäßig Fehler.' },
  { id: 'b4', name: 'Mia', elo: 1000, emoji: '🤓', desc: 'Vereinsanfängerin, kennt die Grundprinzipien.' },
  { id: 'b5', name: 'Jonas', elo: 1200, emoji: '🧐', desc: 'Solider Hobbyspieler.' },
  { id: 'b6', name: 'Sophie', elo: 1400, emoji: '♟️', desc: 'Starke Hobbyspielerin.' },
  { id: 'b7', name: 'Felix', elo: 1600, emoji: '🎯', desc: 'Vereinsspieler mit gutem Taktikblick.' },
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
  // bis 1700 das menschliche Fehlermodell, darüber Stockfishs Spielstärkebegrenzung (UCI_Elo)
  const base = e >= HUMAN_MAX ? { uciElo: Math.min(3190, e), movetime: 300 + Math.round((e - 1350) / 3) } : {};
  return { id: `adaptive:${e}`, name: 'Mitwachsend', elo: e, emoji: '📈', desc: 'Passt sich deiner Wertung an und wird mit dir stärker.', adaptive: true, ...base };
}

/** Gegner einer Online-Partie (id: 'online:<Name>:<Wertung>') – damit Analyse und Statistik funktionieren. */
function onlineOpponent(id) {
  const [, name = '', elo = ''] = id.split(':');
  let n; try { n = decodeURIComponent(name); } catch { n = name; }
  return { id, name: n || 'Online-Gegner', elo: +elo || 1200, emoji: '👤', desc: 'Online-Partie', online: true };
}
/** „Du selbst“: beide Seiten selbst ziehen – mit Coach für die Seite am Zug */
export const SELF_BOT = { id: 'self', name: 'Du selbst', elo: 0, eloLabel: 'beide Seiten', emoji: '🪞', desc: 'Du ziehst Weiß und Schwarz. Der Coach bewertet jeden Zug, zeigt Drohungen und Tipps für die Seite am Zug – ideal, um Verteidigung und Pläne auszuprobieren.', self: true };

export const getBot = (id) => {
  if (id === 'self') return SELF_BOT;
  if (typeof id === 'string' && id.startsWith('adaptive:')) return adaptiveBot(+id.slice(9));
  if (typeof id === 'string' && id.startsWith('online:')) return onlineOpponent(id);
  return BOTS.find((b) => b.id === id) || BOTS[4];
};


/** Liefert den Zug des Bots (UCI). */
export const STYLES = {
  balanced: { label: 'Ausgewogen', desc: 'Spielt einfach den besten Zug.' },
  aggressive: { label: 'Angriffslustig', desc: 'Bevorzugt Schachs, Schlagzüge und Angriffe auf deinen König.' },
  solid: { label: 'Solide', desc: 'Bevorzugt Abtausch, Rochade und sichere Züge.' },
};
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Wie gut passt ein Zug zum Spielstil? (nur zwischen fast gleich guten Zügen entscheidend) */
function styleScore(ch, uci, style) {
  const c = new Chess(ch.fen());
  let m;
  try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return 0; }
  const me = m.color;
  const rank = +m.to[1];
  const fwd = me === 'w' ? rank : 9 - rank; // 1..8 aus eigener Sicht
  let enemyKing = null;
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color !== me) enemyKing = p.square;
  const dist = enemyKing ? Math.max(Math.abs(enemyKing.charCodeAt(0) - m.to.charCodeAt(0)), Math.abs(+enemyKing[1] - rank)) : 8;
  if (style === 'aggressive') {
    return (c.inCheck() ? 3 : 0) + (m.captured ? 2 : 0) + (fwd >= 5 ? 1 : 0) + (dist <= 2 ? 2 : dist <= 3 ? 1 : 0);
  }
  if (style === 'solid') {
    const trade = m.captured && VALUE[m.captured] === VALUE[m.piece] ? 2 : 0;
    const castle = m.flags.includes('k') || m.flags.includes('q') ? 3 : 0;
    return trade + castle + (fwd <= 4 ? 1 : 0) - (c.inCheck() ? 1 : 0) - (m.piece === 'p' && fwd >= 5 ? 1 : 0);
  }
  return 0;
}

/** Aus mehreren Kandidaten (Engine-Linien) den stilgerechtesten wählen, Toleranz in Centipawns. */
function pickByStyle(ch, lines, style, tol = 40) {
  const key = (sc) => (sc.mate !== undefined ? (sc.mate > 0 ? 100000 - sc.mate : -100000 - sc.mate) : sc.cp);
  const best = key(lines[0].scoreStm);
  const near = lines.filter((l) => best - key(l.scoreStm) <= tol);
  let top = near[0]; let topS = -Infinity;
  for (const l of near) { const sc = styleScore(ch, l.pv[0], style) + Math.random() * 0.5; if (sc > topS) { topS = sc; top = l; } }
  return top.pv[0];
}

// ---------- Menschliches Spielverhalten ----------
// Bis HUMAN_MAX: Stockfish bewertet mehrere Kandidaten mit einer zur Stärke passenden Tiefe, der Bot
// wählt gewichtet nach Verlust (schwächere Bots nehmen öfter schlechtere Züge) und „übersieht“ manchmal
// etwas, indem er einen natürlich wirkenden Zug ohne Sicherheitsprüfung spielt. Eröffnungen kommen
// aus der Meisterdatenbank. Darüber spielt Stockfish mit UCI_Elo (gut kalibriert ab ca. 1400).
const HUMAN_MAX = 1700;
/** Lineare Interpolation über Stützpunkte [[elo, wert], …]. */
function curve(elo, pts) {
  if (elo <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [e1, v1] = pts[i]; const [e0, v0] = pts[i - 1];
    if (elo <= e1) return v0 + ((v1 - v0) * (elo - e0)) / (e1 - e0);
  }
  return pts[pts.length - 1][1];
}
const human = (elo) => ({
  depth: Math.round(curve(elo, [[250, 1], [800, 2], [1000, 3], [1200, 4], [1400, 6], [1700, 8]])),
  temp: curve(elo, [[250, 40], [500, 30], [800, 20], [1000, 15], [1200, 10], [1400, 7], [1700, 4.5]]),        // in Gewinn-%-Punkten
  oversight: curve(elo, [[250, 0.45], [500, 0.3], [800, 0.17], [1000, 0.11], [1200, 0.07], [1400, 0.045], [1700, 0.025]]),
  seeMate: curve(elo, [[250, 0.45], [800, 0.75], [1200, 0.92], [1700, 0.99]]),
  aimless: curve(elo, [[250, 0.22], [500, 0.08], [700, 0]]),                    // echte Anfänger ziehen auch planlos
  bookPlies: Math.round(curve(elo, [[250, 2], [800, 6], [1200, 10], [1700, 14], [2200, 18], [2800, 24]])),
});

/** Eröffnungszug aus der Meisterdatenbank (gewichtet nach Häufigkeit; schwächere Bots abwechslungsreicher). */
async function bookMove(bot, ch, ply) {
  const h = human(bot.elo);
  if (ply >= h.bookPlies) return null;
  if (bot.elo < 1200 && Math.random() < curve(bot.elo, [[250, 0.35], [800, 0.15], [1200, 0.05]])) return null; // früh „eigene Wege“
  try { await loadExplorer(); } catch { return null; }
  const { moves, total } = explorerMoves(ch.fen());
  if (total < 10) return null;
  const minShare = bot.elo >= 2000 ? 0.05 : 0.02;
  const pool = moves.filter((m) => m.share >= minShare);
  if (!pool.length) return null;
  const alpha = curve(bot.elo, [[250, 0.5], [1200, 0.8], [2000, 1]]); // < 1: seltenere Züge öfter
  const w = pool.map((m) => Math.pow(m.n, alpha));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) { const mv = ch.move(pool[i].san); ch.undo(); return mv.from + mv.to + (mv.promotion || ''); } }
  return null;
}

/** Ein „natürlicher“ Zug ohne Sicherheitsprüfung – so entstehen menschliche Patzer (Figur einstellen …). */
function naturalMove(ch, legal, style) {
  const me = ch.turn();
  const backRank = me === 'w' ? '1' : '8';
  const w = legal.map((m) => {
    let s = 1;
    if (m.captured) s += 1 + VALUE[m.captured] * 1.2;
    if (m.san.includes('+')) s += style === 'aggressive' ? 2.5 : 1.3;
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === backRank) s += 1.2;      // Entwicklung
    if ('de'.includes(m.to[0]) && '3456'.includes(m.to[1])) s += 0.6;                  // Zentrum
    if (m.flags.includes('k') || m.flags.includes('q')) s += 1.5;                      // Rochade
    if (m.piece === 'k' && !m.flags.includes('k') && !m.flags.includes('q')) s -= 0.7; // Königszüge selten
    if (m.piece === 'q' && ch.history().length < 10) s += 0.5;                          // Anfänger lieben die Dame
    return Math.max(0.1, s) ** 2;
  });
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legal.length; i++) { r -= w[i]; if (r <= 0) return legal[i]; }
  return legal[0];
}


// ---------- Maia-3: menschenähnliche Züge (bis MAIA_MAX) ----------
// Maia-3 (Universität Toronto) sagt vorher, welchen Zug ein Mensch einer bestimmten Wertung spielt – ein Netz für alle
// Stärken, trainiert auf Lichess-Partien. Der Bot würfelt nach diesen Wahrscheinlichkeiten und macht so die Fehler, die
// Menschen dieser Stärke wirklich machen. Welche Lichess-Wertung (selfElo) und Temperatur zu welcher Stufe unserer Skala
// passt, ist mit Testpartien gegen das bisherige Fehlermodell gleicher Stärke abgestimmt (tools/maia-calibrate.mjs).
export const MAIA_MAX = 2050;
/** Spielt dieser Gegner mit Maia? (bot.noMaia: bisheriges Fehlermodell, z. B. als Vergleich beim Abstimmen) */
export const usesMaia = (bot) => !!bot?.elo && (bot.elo < MAIA_MAX || !!bot.maia) && !bot.noMaia && !bot.online && !bot.self;
// Unsere Skala ist unten strenger als die von Lichess (ein 800er hier spielt wie ein ~420er dort); ab etwa 2000 Lichess
// wird Maia kaum stärker – darüber hilft eine niedrigere Temperatur (öfter der typischste Zug).
export function maiaConfig(elo) {
  const self = Math.round(curve(elo, [[250, 250], [500, 295], [800, 440], [1000, 630], [1200, 920], [1400, 1600], [1600, 2400], [1800, 2800]]));
  const temp = curve(elo, [[1400, 1], [1600, 0.85], [1800, 0.6], [2000, 0.28]]);
  return { self, temp, floor: 0 };
}
let maiaWorker = null; let maiaSeq = 0; const maiaWait = new Map();
/** Maia im Worker (Brett bleibt flüssig); geht das nicht, direkt rechnen */
function maiaMoves(selfElo, oppoElo, startFen, ucis) {
  if (typeof Worker === 'undefined') return maia3Policy(selfElo, oppoElo, startFen, ucis);
  try {
    if (!maiaWorker) {
      maiaWorker = new Worker(new URL('./maia-worker.js', import.meta.url), { type: 'module' });
      maiaWorker.onmessage = (e) => { const w = maiaWait.get(e.data.id); if (!w) return; maiaWait.delete(e.data.id); if (e.data.error) w.reject(new Error(e.data.error)); else w.resolve(e.data.moves); };
      maiaWorker.onerror = () => { for (const w of maiaWait.values()) w.reject(new Error('Maia-Worker')); maiaWait.clear(); maiaWorker = null; };
    }
    const id = ++maiaSeq;
    return new Promise((resolve, reject) => { maiaWait.set(id, { resolve, reject }); maiaWorker.postMessage({ id, selfElo, oppoElo, startFen, ucis }); });
  } catch { return maia3Policy(selfElo, oppoElo, startFen, ucis); }
}

/** Zug aus Maias Verteilung würfeln (Temperatur, sehr unwahrscheinliche Züge weglassen, Stil leicht gewichten) */
async function maiaMove(bot, ch, startFen, ucis, legal, style) {
  const cfg = bot.maia || maiaConfig(bot.elo);
  const moves = await maiaMoves(cfg.self, cfg.self, startFen, ucis);
  if (!moves.length) return null;
  // Matt in 1 sieht nicht jeder – aber je stärker, desto sicherer
  const mates = legal.filter((m) => m.san.includes('#'));
  if (mates.length && Math.random() < human(bot.elo).seeMate) return mates[0].from + mates[0].to + (mates[0].promotion || '');
  const styled = style && style !== 'balanced';
  const pool = moves.filter((m, i) => i === 0 || m.p >= (cfg.floor ?? 0.005));
  const w = pool.map((m) => m.p ** (1 / cfg.temp) * (styled ? Math.exp(0.35 * styleScore(ch, m.uci, style)) : 1));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i].uci; }
  return pool[0].uci;
}

/** Liefert den Zug des Bots (UCI). style: 'balanced' | 'aggressive' | 'solid' */
export async function botMove(bot, startFen, ucis, style = 'balanced') {
  const ch = new Chess(startFen);
  for (const u of ucis) ch.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const legal = ch.moves({ verbose: true });
  if (!legal.length) return null;
  const toUci = (m) => m.from + m.to + (m.promotion || '');
  if (legal.length === 1) return toUci(legal[0]);
  const styled = style && style !== 'balanced';
  const eng = getEngine();

  // 0) Maia: bis MAIA_MAX menschenähnlich (auch die Eröffnung – so wie Menschen dieser Stärke sie spielen)
  if (usesMaia(bot)) {
    try { const mv = await maiaMove(bot, ch, startFen, ucis, legal, style); if (mv) return mv; } catch { /* Netz nicht ladbar: bisheriges Modell */ }
  }

  // 1) Eröffnung aus der Meisterdatenbank (alle Bots außer voller Stockfish-Stärke)
  if (!bot.id?.startsWith('b12') && startFen.split(' ')[0] === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') {
    const bm = await bookMove(bot, ch, ucis.length);
    if (bm) return bm;
  }

  // 2) Starke Bots: Stockfish mit Spielstärkebegrenzung
  if (bot.elo >= HUMAN_MAX || bot.uciElo || !bot.elo) {
    const options = bot.uciElo ? { UCI_LimitStrength: 'true', UCI_Elo: bot.uciElo } : {};
    const r = await eng.analyse({ fen: startFen, moves: ucis, movetime: bot.movetime || 1500, options, multipv: styled ? 3 : 1 });
    if (!r) return null;
    return styled && r.lines.length > 1 ? pickByStyle(ch, r.lines, style) : r.bestmove;
  }

  // 3) Menschliches Fehlermodell
  const h = human(bot.elo);
  const mates = legal.filter((m) => m.san.includes('#'));
  if (mates.length && Math.random() < h.seeMate) return toUci(mates[0]);
  if (Math.random() < h.aimless) return toUci(legal[Math.floor(Math.random() * legal.length)]);
  if (Math.random() < h.oversight) return toUci(naturalMove(ch, legal, style));
  const r = await eng.analyse({ fen: startFen, moves: ucis, depth: h.depth, multipv: Math.min(legal.length, bot.elo < 1000 ? 8 : 6) });
  if (!r || !r.lines.length) return null;
  const lines = r.lines.filter((l) => l.pv?.length);
  const best = winPctWhite(lines[0].scoreStm); // Gewinnchance für die Seite am Zug
  const weights = lines.map((l) => {
    const loss = Math.max(0, best - winPctWhite(l.scoreStm));
    let w = Math.exp(-loss / h.temp);
    if (styled) w *= Math.exp(0.35 * styleScore(ch, l.pv[0], style));
    // ein Matt gegen sich selbst „sieht“ fast jeder
    if (l.scoreStm.mate !== undefined && l.scoreStm.mate < 0 && l.scoreStm.mate > -3) w *= 0.15;
    return w;
  });
  let x = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lines.length; i++) { x -= weights[i]; if (x <= 0) return lines[i].pv[0]; }
  return lines[0].pv[0];
}
