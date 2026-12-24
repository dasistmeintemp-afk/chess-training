// Leitplan zum fehlerarmen Spieler: ein Plan statt vieler Kacheln.
// - Hauptmaß ist die Fehlerquote (Fehler, Patzer und verpasste Chancen je Partie) aus den analysierten Partien.
//   Jede Stufe des Pfads hat ein Ziel dafür; das Endziel ist „nahezu fehlerfrei“.
// - „Heute“: eine Trainingseinheit in fester Reihenfolge (20, 40 oder 60 Minuten) aus Wiederholung, dem nächsten
//   Pfad-Schritt, Puzzles aus den eigenen Schwächen, dem Sicherheits-Check und den eigenen Fehlern; einmal pro Woche
//   eine ernste Partie mit Auswertung.
// - Empfehlungen passen sich an: Zeitnot, schwache Themen, Eröffnungen, Partiephasen, häufigste Fehlerursache.
import { store, localDay, readJSON, safeSetItem } from './storage.js';
import { STAGES, stageStatus, stepInfo } from './path.js';
import { dueReviews } from './lessonpractice.js';
import { weakThemes } from './puzzlestats.js';
import { openingStats, phaseStats, timePressureStats } from './statinsights.js';
import { MOTIFS } from './analysis.js';
import { weekActivity, weekKey } from './program.js';
import { computeProfile, focusBlocks } from './profile.js';

const KEY = 'sct.leitplan';
const BAD = new Set(['mistake', 'blunder', 'miss']);
/** Ziel je Stufe: höchstens so viele Fehler je Partie */
export const STAGE_TARGET = { s1: 4, s2: 3, s3: 2, s4: 1.2 };
export const FINAL_TARGET = 0.5;
export const MINUTES = [20, 40, 60];

/** @returns {{ minutes: number }} */
export const leitplanSettings = () => ({ minutes: 40, ...readJSON(KEY, {}) });
export const saveLeitplanSettings = (s) => safeSetItem(KEY, JSON.stringify({ ...leitplanSettings(), ...s }));

/** Eigene Partien mit Analyse (auch von Lichess/chess.com), älteste zuerst */
export const ownAnalysed = (games = store.games()) => games.filter((g) => g.analysis?.moves && (!g.imported || g.external) && !g.local && g.result).sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));

/** Fehler einer Partie (eigene Fehler, Patzer, verpasste Chancen) */
export const errorsOf = (g) => g.analysis.moves.filter((m) => m.color === g.userColor && BAD.has(m.cls)).length;

/**
 * Fehlerquote: je Partie und der Schnitt der letzten 10 (und der 10 davor zum Vergleich).
 * @param {any[]} games eigene analysierte Partien, älteste zuerst
 */
export function errorRate(games) {
  const pts = games.map((g) => ({ t: g.startedAt || 0, e: errorsOf(g), blunders: g.analysis.moves.filter((m) => m.color === g.userColor && m.cls === 'blunder').length }));
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x.e, 0) / a.length : null);
  const last = pts.slice(-10); const prev = pts.slice(-20, -10);
  return { points: pts, recent: avg(last), previous: prev.length >= 5 ? avg(prev) : null, n: pts.length, blunders: last.length ? last.reduce((s, x) => s + x.blunders, 0) / last.length : null };
}

/** Aktuelle Stufe (die erste nicht bestandene) und ihr Fehlerziel */
export function currentGoal() {
  const stage = STAGES.find((s) => !stageStatus(s).passed) || STAGES[STAGES.length - 1];
  return { stage, target: STAGE_TARGET[stage.id] ?? null };
}

/** Nächster sinnvoller Pfad-Schritt für heute (Lektion, Übung, Endspiel, Falle) */
export function nextPathStep(stage = currentGoal().stage) {
  for (const s of stage.steps) {
    if (s.puzzles || s.win) continue;
    const i = stepInfo(s);
    if (!i.done) return i;
  }
  return null;
}

const today = () => store.activity()[localDay()] || {};

/**
 * Die Trainingseinheit für heute.
 * @param {{ minutes?: number, now?: number }} [o]
 * @returns {{ id: string, icon: string, label: string, sub: string, href: string, have: number, need: number, done: boolean }[]}
 */
export function todaySession({ minutes = leitplanSettings().minutes } = {}) {
  const t = today();
  const big = minutes >= 40; const max = minutes >= 60;
  const blocks = [];
  const add = (b) => blocks.push({ ...b, done: b.have >= b.need });
  // 1. Wiederholung (Lektionen): was gelernt wurde, muss sitzen
  const due = dueReviews().length;
  if (due || t.review) add({ id: 'review', icon: 'refresh', label: 'Wiederholen', sub: `${Math.min(10, due)} Aufgaben aus deinen Lektionen`, href: '#/lesson/wiederholung', have: t.review || 0, need: 1 });
  // 2. der nächste Schritt im Stufen-Pfad
  const step = nextPathStep();
  if (step) add({ id: 'path', icon: step.icon, label: `${step.kind}: ${step.title}`, sub: 'Dein nächster Schritt im Stufen-Pfad', href: step.href, have: (t.lesson || 0) + (t.practice || 0) + (t.endgame || 0) + (t.trap || 0), need: 1 });
  // 2b. die schwächsten Bereiche aus dem Spielerprofil gezielt üben
  for (const b of focusBlocks(computeProfile(ownAnalysed()), minutes, t)) add(b);
  // 3. Sicherheits-Check: die Gewohnheit, vor jedem Zug zu prüfen
  const sc = max ? 15 : big ? 10 : 5;
  add({ id: 'safety', icon: 'shield', label: 'Sicherheits-Check', sub: 'Sicher oder Patzer? Vor jedem Zug prüfen', href: '#/sicherheitscheck', have: t.safety || 0, need: sc });
  // 4. Taktik aus den eigenen Schwächen
  const weak = weakThemes();
  const pz = max ? 15 : big ? 10 : 5;
  add({ id: 'puzzles', icon: 'puzzle', label: weak.length ? `Puzzles: ${weak.map((w) => w.label).slice(0, 2).join(', ')}` : 'Taktik-Puzzles', sub: weak.length ? 'Deine schwächsten Themen' : 'Gemischte Themen', href: weak.length ? '#/puzzles/weak' : '#/puzzles', have: t.puzzle || 0, need: pz });
  // 5. eigene Fehler aus Partien
  const dueM = store.mistakes().filter((m) => m.due <= Date.now()).length;
  if (big && (dueM || t.mistake)) add({ id: 'mistakes', icon: 'target', label: 'Eigene Fehler', sub: 'Stellungen aus deinen Partien', href: '#/mistakes', have: t.mistake || 0, need: Math.min(5, Math.max(1, dueM)) });
  // 6. einmal pro Woche: eine ernste Partie mit Auswertung
  const wg = weekGameStatus();
  if (!(wg.played && wg.reviewed)) {
    add({ id: 'game', icon: 'knight', label: 'Wochenpartie',
      sub: `${wg.played ? '✓ Partie gespielt' : '○ Eine ernste Partie spielen (mind. 10 Min.)'} · ${wg.reviewed ? '✓ ausgewertet' : '○ danach „Fehler nochmal versuchen“ oder „Partie besprechen“'}`,
      href: wg.played && wg.latest ? `#/review/${wg.latest}` : '#/play', have: (wg.played ? 1 : 0) + (wg.reviewed ? 1 : 0), need: 2 });
  }
  return blocks;
}

/**
 * Wochenpartie: in dieser Woche eine eigene Partie gespielt (gegen den Computer, online oder von Lichess/chess.com
 * importiert) und eine Partie ausgewertet („Fehler nochmal versuchen“ oder „Partie besprechen“ durchgespielt)?
 * @returns {{ played: boolean, reviewed: boolean, latest: string|null }}
 */
export function weekGameStatus(games = store.games(), startKey = weekKey()) {
  const [y, m, d] = startKey.split('-').map(Number);
  const s = new Date(y, m - 1, d).getTime(); const e = s + 7 * 86400000;
  const when = (g) => g.endedAt || g.startedAt || 0;
  const mine = games.filter((g) => g.result && !g.local && (!g.imported || g.external) && g.moves?.length >= 10 && when(g) >= s && when(g) < e)
    .sort((a, b) => when(b) - when(a));
  const act = weekActivity(startKey);
  return { played: mine.length > 0, reviewed: (act.retry || 0) + (act.gamereview || 0) > 0, latest: mine[0]?.id || null };
}

/**
 * Empfehlungen, die sich an die eigenen Daten anpassen (wichtigste zuerst).
 * @param {any[]} [games] eigene analysierte Partien
 * @returns {{ icon: string, text: string, href: string, label: string }[]}
 */
export function recommendations(games = ownAnalysed()) {
  const out = [];
  const recent = games.slice(-30);
  // häufigste Fehlerursache
  const cnt = {};
  for (const g of recent) for (const m of g.analysis.moves) if (m.color === g.userColor && BAD.has(m.cls) && m.motif) cnt[m.motif] = (cnt[m.motif] || 0) + 1;
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  if (top && top[1] >= 3) {
    const vig = ['hanging', 'allowedMate'].includes(top[0]);
    out.push({ icon: 'alert', text: `Häufigste Fehlerursache: ${MOTIFS[top[0]]?.label || top[0]} (${top[1]}× in deinen letzten Partien).`, href: vig ? '#/sicherheitscheck' : '#/mistakes', label: vig ? 'Sicherheits-Check' : 'Fehler-Training' });
  }
  // Zeitnot
  const tp = timePressureStats(recent);
  if (tp.low.n >= 5 && tp.rest.n >= 10 && tp.low.per10 - tp.rest.per10 > 0.5) out.push({ icon: 'clock', text: `In Zeitnot machst du ${tp.low.per10.toFixed(1)} statt ${tp.rest.per10.toFixed(1)} Fehler je 10 Züge. Spiele langsamere Partien (z. B. 15 | 10) und teile die Zeit früher ein.`, href: '#/play', label: 'Partie mit mehr Zeit' });
  // schwache Partiephase
  const ph = Object.entries(phaseStats(recent)).filter(([, x]) => x.n >= 15).sort((a, b) => b[1].per10 - a[1].per10);
  if (ph.length >= 2 && ph[0][1].per10 - (ph.at(-1)?.[1].per10 ?? 0) > 0.4) {
    const [k] = ph[0];
    out.push({ icon: k === 'endgame' ? 'crown' : k === 'opening' ? 'book' : 'target', text: `Die meisten Fehler machst du ${k === 'opening' ? 'in der Eröffnung' : k === 'endgame' ? 'im Endspiel' : 'im Mittelspiel'}.`, href: k === 'endgame' ? '#/endgames' : k === 'opening' ? '#/openings' : '#/puzzles/weak', label: k === 'endgame' ? 'Endspiel-Training' : k === 'opening' ? 'Eröffnungen üben' : 'Taktik üben' });
  }
  // schwache Eröffnung
  const op = openingStats(store.games().filter((g) => (!g.imported || g.external) && g.result)).filter((x) => x.n >= 3 && x.score <= 40 && x.training).sort((a, b) => a.score - b.score)[0];
  if (op?.training) out.push({ icon: 'book', text: `Mit ${op.name} holst du nur ${Math.round(op.score)} % der Punkte.`, href: op.training.href, label: op.training.label });
  // schwache Puzzle-Themen
  const weak = weakThemes();
  if (weak.length) out.push({ icon: 'puzzle', text: `Schwächste Taktik-Themen: ${weak.map((w) => w.label).join(', ')}.`, href: '#/puzzles/weak', label: 'Schwächen üben' });
  // zu wenig analysierte Partien
  if (games.length < 5) out.push({ icon: 'knight', text: 'Für deine Fehlerquote braucht der Leitplan analysierte Partien – spiele und analysiere ein paar Partien (oder importiere sie von Lichess/chess.com).', href: '#/play', label: 'Partie spielen' });
  return out;
}

/**
 * Rückblick auf eine Woche: erledigte Einheiten, Aktivität, Fehlerquote der Woche gegen die Vorwoche.
 * @param {string} [startKey] Montag der Woche (JJJJ-MM-TT)
 */
export function weekReview(startKey = weekKey(), games = ownAnalysed()) {
  const [y, m, d] = startKey.split('-').map(Number);
  const s = new Date(y, m - 1, d).getTime(); const e = s + 7 * 86400000;
  const inRange = (a, b) => games.filter((g) => (g.startedAt || 0) >= a && (g.startedAt || 0) < b);
  const rate = (gs) => (gs.length ? gs.reduce((x, g) => x + errorsOf(g), 0) / gs.length : null);
  const act = weekActivity(startKey);
  return { act, games: inRange(s, e).length, rate: rate(inRange(s, e)), prevRate: rate(inRange(s - 7 * 86400000, s)) };
}
