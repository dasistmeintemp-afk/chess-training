// Spielerprofil: Stärken und Schwächen in sechs Bereichen, berechnet aus den eigenen analysierten Partien
// (gegen den Computer, online, von Lichess/chess.com) und den Übungen. Die schwächsten Bereiche bekommen im Leitplan
// einen eigenen Block in der Einheit für heute; ein wöchentlicher Schnappschuss zeigt die Entwicklung.
import { readJSON, safeSetItem, store } from './storage.js';
import { phaseStats, timePressureStats, openingStats } from './statinsights.js';
import { themeStats } from './puzzlestats.js';
import { safetyStats, safetyAccuracy } from './safetycheck.js';
import { ENDGAMES } from './endgames.js';
import { weekKey } from './program.js';

const BAD = new Set(['mistake', 'blunder', 'miss']);
const HIST_KEY = 'sct.profilehist'; // { [Montag]: { [Bereich]: Wert } }
const clamp = (x) => Math.max(0, Math.min(100, Math.round(x)));
const f1 = (x) => x.toFixed(1).replace('.', ',');
const avg = (parts) => { const p = parts.filter((x) => x != null); return p.length ? clamp(p.reduce((a, b) => a + b, 0) / p.length) : null; };

export const AREAS = [
  { id: 'vigilance', label: 'Wachsamkeit', icon: 'shield', desc: 'nichts einstellen, Drohungen sehen' },
  { id: 'tactics', label: 'Taktik sehen', icon: 'zap', desc: 'Chancen erkennen und nutzen' },
  { id: 'opening', label: 'Eröffnung', icon: 'book', desc: 'gut aus der Eröffnung kommen' },
  { id: 'middlegame', label: 'Mittelspiel', icon: 'target', desc: 'Pläne und Rechnen' },
  { id: 'endgame', label: 'Endspiel', icon: 'crown', desc: 'Technik und Verwertung' },
  { id: 'time', label: 'Zeiteinteilung', icon: 'clock', desc: 'auch mit wenig Zeit sicher spielen' },
];

/** Fehler eines Motivs je Partie */
function motifRate(games, motifs) {
  if (!games.length) return null;
  let n = 0;
  for (const g of games) for (const m of g.analysis.moves) if (m.color === g.userColor && BAD.has(m.cls) && motifs.includes(m.motif)) n++;
  return n / games.length;
}

/**
 * Das Profil: je Bereich ein Wert 0–100 (null = zu wenig Daten), Stufe, Begründungen und passendes Training.
 * @param {any[]} games eigene analysierte Partien (älteste zuerst)
 */
export function computeProfile(games) {
  const recent = games.slice(-30);
  const enoughGames = recent.length >= 3;
  const ph = phaseStats(recent);
  const out = {};
  // Wachsamkeit: hängende Figuren und zugelassene Matts je Partie, Sicherheits-Check
  {
    const r = enoughGames ? motifRate(recent, ['hanging', 'allowedMate']) : null;
    const ss = safetyStats(); const acc = ss.n >= 10 ? safetyAccuracy(ss) : null;
    const reasons = [];
    if (r != null) reasons.push(`${f1(r)} hängende Figuren oder zugelassene Matts je Partie`);
    if (acc != null) reasons.push(`Sicherheits-Check: ${Math.round(acc * 100)} % richtig`);
    out.vigilance = { score: avg([r != null ? 100 - r * 40 : null, acc != null ? acc * 100 : null]), reasons, href: '#/threats', train: '„Was droht?“ üben', kind: 'threat', need: 5 };
  }
  // Taktik sehen: übersehene Matts, Gabeln, Geschenke je Partie, Puzzle-Quote beim ersten Versuch
  {
    const r = enoughGames ? motifRate(recent, ['missedMate', 'missedFork', 'missedWin']) : null;
    const t = Object.values(themeStats().themes); const n = t.reduce((a, x) => a + x.n, 0); const ok = t.reduce((a, x) => a + x.ok, 0);
    const pr = n >= 20 ? ok / n : null;
    const reasons = [];
    if (r != null) reasons.push(`${f1(r)} übersehene Chancen (Matt, Gabel, Material) je Partie`);
    if (pr != null) reasons.push(`Puzzles beim ersten Versuch: ${Math.round(pr * 100)} %`);
    // passendes Training: das häufigste übersehene Motiv
    const cnt = { missedFork: motifRate(recent, ['missedFork']) || 0, missedMate: motifRate(recent, ['missedMate']) || 0, missedWin: motifRate(recent, ['missedWin']) || 0 };
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    const lesson = top && top[1] > 0 ? { missedFork: 'fork', missedMate: 'mate-backrank', missedWin: 'values' }[top[0]] : 'double-attack';
    out.tactics = { score: avg([r != null ? 100 - r * 40 : null, pr != null ? ((pr - 0.3) / 0.5) * 100 : null]), reasons, href: `#/lesson/${lesson}/uebung`, train: 'Übungsrunde zum häufigsten Motiv', kind: 'practice', need: 1 };
  }
  // Partiephasen: Fehler je 10 Züge
  const phase = (k, href, train, kind, need, extra = []) => {
    const x = ph[k];
    const ok = enoughGames && x.n >= 15;
    return { score: ok ? clamp(100 - x.per10 * 30) : null, reasons: ok ? [`${f1(x.per10)} Fehler je 10 Züge (${x.n} Züge)${x.acc != null ? ` · Genauigkeit ${Math.round(x.acc)} %` : ''}`, ...extra] : [], href, train, kind, need };
  };
  const weakOp = openingStats(store.games().filter((g) => (!g.imported || g.external) && g.result)).filter((x) => x.n >= 3 && x.training).sort((a, b) => a.score - b.score)[0];
  out.opening = phase('opening', weakOp?.training?.href || '#/openings', weakOp ? `${weakOp.name} üben` : 'Eröffnungslinie üben', 'opening', 1,
    weakOp && weakOp.score < 45 ? [`${weakOp.name}: nur ${Math.round(weakOp.score)} % der Punkte`] : []);
  out.middlegame = phase('middlegame', '#/calc', 'Rechnen & Visualisieren', 'calc', 3);
  const prog = store.endgameProgress();
  const nextEg = ENDGAMES.find((e) => !prog[e.id]?.solved);
  out.endgame = phase('endgame', nextEg ? `#/endgame/${nextEg.id}` : '#/endgames', nextEg ? `Endspiel: ${nextEg.name}` : 'Endspiel-Training', 'endgame', 1);
  // Zeiteinteilung: Fehler in Zeitnot gegen mit genug Zeit
  {
    const tp = timePressureStats(recent);
    const ok = tp.low.n >= 5 && tp.rest.n >= 10;
    const reasons = ok ? [`In Zeitnot ${f1(tp.low.per10)}, sonst ${f1(tp.rest.per10)} Fehler je 10 Züge`] : [];
    if (ok && tp.lostOnTime) reasons.push(`${tp.lostOnTime} Partie${tp.lostOnTime === 1 ? '' : 'n'} auf Zeit verloren`);
    out.time = { score: ok ? clamp(85 - (tp.low.per10 - tp.rest.per10) * 25 - (tp.lostOnTime / Math.max(1, tp.games)) * 40) : null, reasons, href: '#/play', train: 'Partie mit mehr Bedenkzeit (z. B. 15 | 10)', kind: 'game', need: 1 };
  }
  const areas = AREAS.map((a) => {
    const x = out[a.id];
    const level = x.score == null ? null : x.score >= 70 ? 'stark' : x.score >= 50 ? 'solide' : 'ausbaufähig';
    return { ...a, ...x, level };
  });
  const rated = areas.filter((a) => a.score != null);
  const sorted = rated.slice().sort((a, b) => a.score - b.score);
  const strengths = sorted.slice().reverse().filter((a) => a.score >= 65).slice(0, 2);
  let weaknesses = sorted.filter((a) => a.score < 60).slice(0, 2);
  // alles ordentlich: die relativ schwächste Stelle trotzdem nennen, wenn sie klar abfällt
  if (!weaknesses.length && sorted.length >= 3 && sorted.at(-1).score - sorted[0].score >= 15) weaknesses = [sorted[0]];
  return { areas, strengths, weaknesses, games: recent.length };
}

/** Wöchentlicher Schnappschuss (die laufende Woche wird überschrieben) und Vergleich mit der letzten Woche davor */
export function trackProfile(profile, key = weekKey()) {
  const hist = readJSON(HIST_KEY, {});
  const snap = Object.fromEntries(profile.areas.filter((a) => a.score != null).map((a) => [a.id, a.score]));
  if (Object.keys(snap).length) hist[key] = snap;
  const keys = Object.keys(hist).sort().slice(-26);
  safeSetItem(HIST_KEY, JSON.stringify(Object.fromEntries(keys.map((k) => [k, hist[k]]))));
  const prevKey = keys.filter((k) => k < key).at(-1);
  const prev = prevKey ? hist[prevKey] : null;
  return Object.fromEntries(profile.areas.map((a) => [a.id, prev && prev[a.id] != null && a.score != null ? a.score - prev[a.id] : null]));
}

/** Blöcke für die Einheit „Heute“: die schwächsten Bereiche (1 bzw. 2 bei 60 Minuten) */
export function focusBlocks(profile, minutes, today = {}) {
  return profile.weaknesses.slice(0, minutes >= 60 ? 2 : 1).map((a) => ({
    id: `focus-${a.id}`, icon: a.icon, label: `Schwäche: ${a.label}`, sub: a.train, href: a.href, have: today[a.kind] || 0, need: a.need,
  }));
}
