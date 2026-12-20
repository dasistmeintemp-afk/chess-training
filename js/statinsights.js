// Auswertungen über viele Partien (Statistik → Einblicke) ohne Oberfläche: gespielte Stärke je Partie,
// Erfolg je eigener Eröffnung, Genauigkeit je Partiephase und Fehler in Zeitnot.
import { Chess } from './vendor/chess.js';
import { phaseOf } from './analysis.js';
import { uciToMove } from './explain.js';
import { LINES, strip } from './openings.js';
import { counterForGame } from './counters.js';

const BAD = new Set(['mistake', 'blunder', 'miss']);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Punkte aus Sicht des Nutzers: 1, ½ oder 0 (null ohne Ergebnis) */
export function pointsOf(g) {
  if (!g.result || g.result === '*') return null;
  if (g.result === '1/2-1/2') return 0.5;
  return (g.result === '1-0') === (g.userColor === 'w') ? 1 : 0;
}

/**
 * Gespielte Stärke je Partie (aus der Genauigkeit geschätzt) mit Vergleich zur eigenen Wertung.
 * @param {any} g Partie mit Analyse
 * @param {number|null} [myElo]
 */
export function performanceOf(g, myElo = null) {
  const r = g.analysis?.rating?.[g.userColor];
  if (!r) return null;
  return { rating: r, diff: myElo ? r - myElo : null };
}

/**
 * Verlauf der gespielten Stärke (älteste zuerst) und gleitender Schnitt der letzten 5 Partien.
 * @param {any[]} games analysierte Partien, älteste zuerst
 */
export function performanceSeries(games) {
  const pts = games.map((g) => ({ r: g.analysis?.rating?.[g.userColor], t: g.startedAt || 0 })).filter((x) => x.r).sort((a, b) => a.t - b.t);
  const avg = pts.length ? Math.round((mean(pts.slice(-5).map((x) => x.r)) || 0) / 10) * 10 : null;
  return { points: pts, recentAvg: avg };
}

/** Eröffnungsfamilie aus dem Namen („Italienische Partie: Giuoco Piano“ → „Italienische Partie“) */
export const openingFamily = (name) => String(name || '').split(/[:,(]| – /)[0].trim();

/**
 * Passendes Training zu einer Partie: die Eröffnungslinie für die eigene Farbe mit den meisten gleichen Zügen
 * (mindestens 4 Halbzüge), sonst das Konter-Training, wenn der Gegner eine fragwürdige Eröffnung gespielt hat.
 * @param {any} g
 * @returns {{ href: string, label: string }|null}
 */
export function trainingForGame(g) {
  const sans = Array.isArray(g.sans) ? g.sans.map(strip) : [];
  if (g.startFen && g.startFen !== 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') return null;
  const k = counterForGame(g);
  let best = null; let bestLen = 0;
  for (const l of LINES) {
    if (l.side !== g.userColor) continue;
    let n = 0;
    while (n < l.moves.length && n < sans.length && strip(l.moves[n][0]) === sans[n]) n++;
    if (n > bestLen) { best = l; bestLen = n; }
  }
  // Konter-Training passt genauer, wenn der Gegner früh abweicht (z. B. Stafford-Gambit statt Russisch)
  if (k && (!best || bestLen < k.key + 1)) return { href: `#/konter/${k.id}`, label: 'Konter üben' };
  if (best && bestLen >= 4) return { href: `#/opening/${best.id}`, label: 'Linie üben' };
  return null;
}

/**
 * Erfolg je eigener Eröffnung (nach Farbe getrennt), ab minGames Partien, häufigste zuerst.
 * @param {any[]} games
 * @returns {{ name: string, color: 'w'|'b', n: number, score: number, acc: number|null, training: { href: string, label: string }|null }[]}
 */
export function openingStats(games, minGames = 2) {
  /** @type {Map<string, any>} */
  const by = new Map();
  for (const g of games) {
    const name = openingFamily(g.opening); const p = pointsOf(g);
    if (!name || p == null) continue;
    const k = `${g.userColor}|${name}`;
    const x = by.get(k) || { name, color: g.userColor, n: 0, pts: 0, accs: [], train: new Map() };
    x.n++; x.pts += p;
    const t = trainingForGame(g);
    if (t) x.train.set(t.href, { ...t, n: (x.train.get(t.href)?.n || 0) + 1 });
    const a = g.analysis?.accuracy?.[g.userColor]; if (a != null) x.accs.push(a);
    by.set(k, x);
  }
  return [...by.values()].filter((x) => x.n >= minGames)
    .map((x) => {
      const t = [...x.train.values()].sort((a, b) => b.n - a.n)[0];
      return { name: x.name, color: x.color, n: x.n, score: (x.pts / x.n) * 100, acc: mean(x.accs), training: t ? { href: t.href, label: t.label } : null };
    })
    .sort((a, b) => b.n - a.n || b.score - a.score);
}

/**
 * Genauigkeit und Fehler je Partiephase über alle Partien (Stellungen werden aus den Zügen nachgespielt).
 * @param {any[]} games analysierte Partien (Analyse gepackt oder entpackt)
 */
export function phaseStats(games) {
  /** @type {Record<string, { acc: number[], errors: number, n: number }>} */
  const ph = { opening: { acc: [], errors: 0, n: 0 }, middlegame: { acc: [], errors: 0, n: 0 }, endgame: { acc: [], errors: 0, n: 0 } };
  for (const g of games) {
    const moves = g.analysis?.moves; if (!moves?.length || !Array.isArray(g.moves)) continue;
    let c;
    try { c = new Chess(g.startFen); } catch { continue; }
    for (let i = 0; i < moves.length && i < g.moves.length; i++) {
      const m = moves[i];
      if (m.color === g.userColor && m.accuracy != null) {
        const x = ph[phaseOf(c.fen(), i)];
        x.acc.push(m.accuracy); x.n++;
        if (BAD.has(m.cls)) x.errors++;
      }
      try { c.move(uciToMove(g.moves[i])); } catch { break; }
    }
  }
  return Object.fromEntries(Object.entries(ph).map(([k, x]) => [k, { n: x.n, acc: mean(x.acc), errors: x.errors, per10: x.n ? (x.errors / x.n) * 10 : 0 }]));
}

/**
 * Fehler in Zeitnot: Züge mit wenig Restzeit (unter 10 % der Grundzeit, mindestens 30 Sekunden) gegen die übrigen.
 * Nur Partien mit Uhr und gespeicherten Zugzeiten (gegen den Computer, online, von Lichess/chess.com importiert).
 * @param {any[]} games
 */
export function timePressureStats(games) {
  /** @type {{ n: number, bad: number, acc: number[] }} */
  const low = { n: 0, bad: 0, acc: [] };
  /** @type {{ n: number, bad: number, acc: number[] }} */
  const rest = { n: 0, bad: 0, acc: [] };
  let gamesWith = 0; let lostOnTime = 0;
  for (const g of games) {
    if (!g.time?.base || !Array.isArray(g.times) || !g.analysis?.moves) continue;
    gamesWith++;
    if (/Zeit/i.test(g.reason || '') && pointsOf(g) === 0) lostOnTime++;
    const limit = Math.max(30000, g.time.base * 0.1);
    let left = g.time.base;
    g.analysis.moves.forEach((m, i) => {
      if (m.color !== g.userColor) return;
      const bucket = left < limit ? low : rest;
      bucket.n++; if (BAD.has(m.cls)) bucket.bad++; if (m.accuracy != null) bucket.acc.push(m.accuracy);
      // Online-Partien: die Uhr läuft erst ab dem dritten Halbzug (wie auf dem Server), vorher kein Abzug und kein Inkrement
      if (!(g.online && i < 2)) left = left - (g.times[i] || 0) + (g.time.inc || 0);
    });
  }
  const view = (x) => ({ n: x.n, bad: x.bad, acc: mean(x.acc), per10: x.n ? (x.bad / x.n) * 10 : 0 });
  return { games: gamesWith, lostOnTime, low: view(low), rest: view(rest) };
}
