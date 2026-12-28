// Persönliches Trainingsprogramm: Ziel, Einstufung, Wochenplan, Wochenbericht.
import { store, safeSetItem, readJSON } from './storage.js';
import { MOTIFS } from './analysis.js';

const KEY = 'sct.program';
export const loadProgram = () => { const p = readJSON(KEY, {}); return Object.keys(p).length ? p : null; };
export const saveProgram = (p) => safeSetItem(KEY, JSON.stringify(p));
export const resetProgram = () => localStorage.removeItem(KEY);

// ---------- Datum / Woche (lokal, Montag als Wochenbeginn) ----------
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export const weekKey = (d = new Date()) => dayKey(weekStart(d));
function daysOfWeek(startKey) {
  const [y, m, dd] = startKey.split('-').map(Number);
  return Array.from({ length: 7 }, (_, i) => dayKey(new Date(y, m - 1, dd + i)));
}

/** Aktivitäten einer Woche, summiert je Art. Das Protokoll speichert UTC- und lokale Tage – beide werden gelesen. */
export function weekActivity(startKey) {
  const act = store.activity();
  const days = new Set(daysOfWeek(startKey));
  // Einträge wurden bisher mit UTC-Datum gespeichert; Abweichungen um Mitternacht sind vernachlässigbar.
  const sum = {};
  for (const [d, kinds] of Object.entries(act)) {
    if (!days.has(d)) continue;
    for (const [k, n] of Object.entries(kinds)) sum[k] = (sum[k] || 0) + n;
  }
  return sum;
}

// ---------- Bereiche des Programms ----------
// kind = Art im Aktivitätsprotokoll, base = Wochenziel bei normaler Gewichtung
export const AREAS = [
  { id: 'lesson', kind: 'lesson', label: 'Lektionen', icon: 'cap', href: '#/lessons', base: 3, area: 'knowledge' },
  { id: 'puzzle', kind: 'puzzle', label: 'Taktik-Puzzles', icon: 'puzzle', href: '#/puzzles', base: 35, area: 'tactics' },
  { id: 'threat', kind: 'threat', label: '„Was droht?“', icon: 'alert', href: '#/threats', base: 10, area: 'vigilance' },
  { id: 'mistake', kind: 'mistake', label: 'Eigene Fehler wiederholen', icon: 'target', href: '#/mistakes', base: 10, area: 'tactics' },
  { id: 'opening', kind: 'opening', label: 'Eröffnungslinien üben', icon: 'book', href: '#/openings', base: 3, area: 'opening' },
  { id: 'endgame', kind: 'endgame', label: 'Endspiele', icon: 'crown', href: '#/endgames', base: 2, area: 'endgame' },
  { id: 'game', kind: 'game', label: 'Partien spielen', icon: 'knight', href: '#/play', base: 3, area: 'practice' },
  { id: 'classic', kind: 'classic', label: 'Meisterpartie (Zug erraten)', icon: 'trophy', href: '#/classics', base: 1, area: 'knowledge' },
  { id: 'vision', kind: 'vision', label: 'Brettvision', icon: 'eye', href: '#/vision', base: 3, area: 'vigilance' },
  { id: 'calc', kind: 'calc', label: 'Rechnen & Visualisieren', icon: 'flask', href: '#/calc', base: 8, area: 'tactics' },
];

export const SKILLS = {
  tactics: 'Taktik',
  vigilance: 'Wachsamkeit',
  endgame: 'Endspiel',
  opening: 'Eröffnung',
  knowledge: 'Strategie & Wissen',
  practice: 'Spielpraxis',
};

/** Schwerpunkte (Gewicht je Bereich, 1 = normal) aus Einstufung und Fehlerprofil. */
export function computeFocus(p) {
  const w = { tactics: 1, vigilance: 1, endgame: 1, opening: 1, knowledge: 1, practice: 1 };
  const reasons = [];
  const sk = p?.placement?.skills || {};
  // Einstufung: schwache Bereiche stärker gewichten
  for (const [k, v] of Object.entries(sk)) {
    if (v == null) continue;
    if (v < 45) { w[k] += 0.7; reasons.push(`${SKILLS[k]} ist in der Einstufung schwach (${Math.round(v)} %)`); }
    else if (v < 65) w[k] += 0.3;
  }
  // Fehlerprofil der letzten Partien
  const games = store.games().filter((g) => g.analysis && !g.imported).slice(0, 20);
  const cnt = {}; let n = 0;
  for (const g of games) for (const m of g.analysis.moves) if (m.color === g.userColor && m.motif && ['mistake', 'blunder', 'miss'].includes(m.cls)) { cnt[m.motif] = (cnt[m.motif] || 0) + 1; n++; }
  if (n >= 5) {
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0];
    const map = { hanging: 'vigilance', allowedMate: 'vigilance', missedMate: 'tactics', missedFork: 'tactics', missedWin: 'tactics', opening: 'opening', endgame: 'endgame', positional: 'knowledge' };
    w[map[top]] += 0.6;
    reasons.push(`Häufigste Fehlerursache in deinen Partien: ${MOTIFS[top].label}`);
  }
  return { weights: w, reasons };
}

/** Wochenplan für die aktuelle Woche (wird einmal pro Woche festgelegt und gespeichert). */
export function currentWeekPlan(p = loadProgram()) {
  if (!p) return null;
  const wk = weekKey();
  if (p.week?.key === wk) return p.week;
  // Vorwoche archivieren und den Wochenbericht vormerken
  if (p.week?.key) { p.history = [...(p.history || []).filter((h) => h.key !== p.week.key), p.week].slice(-26); p.pendingReport = p.week.key; }
  const { weights, reasons } = computeFocus(p);
  const dueM = store.mistakes().filter((m) => m.due <= Date.now() + 7 * 86400000).length;
  const items = AREAS.map((a) => {
    let target = Math.round(a.base * weights[a.area]);
    if (a.id === 'mistake') target = Math.min(Math.max(3, dueM), Math.round(12 * weights.tactics));
    if (a.id === 'lesson' && p.placement?.level >= 1800) target = Math.max(1, target - 1);
    return { id: a.id, target: Math.max(1, target) };
  });
  const focus = Object.entries(weights).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 1.2).map(([k]) => k).slice(0, 2);
  p.week = { key: wk, items, focus, reasons, created: Date.now() };
  saveProgram(p);
  return p.week;
}

/** Fortschritt der aktuellen Woche: [{...area, target, have}], Gesamtquote. */
export function weekProgress(p = loadProgram()) {
  const plan = currentWeekPlan(p);
  if (!plan) return null;
  const act = weekActivity(plan.key);
  const items = plan.items.map((it) => ({ ...AREAS.find((a) => a.id === it.id), target: it.target, have: act[AREAS.find((a) => a.id === it.id)?.kind ?? ''] || 0 }));
  const pct = items.reduce((s, i) => s + Math.min(1, i.have / i.target), 0) / items.length;
  return { plan, items, pct };
}

/** Geschätzte aktuelle Spielstärke. */
export function currentStrength(p = loadProgram()) {
  const pr = store.playerRating();
  if (pr.games >= 5) return { value: pr.r, source: 'deinen gewerteten Partien' };
  const ps = store.puzzleState();
  const puzzleReliable = (ps.history || []).length >= 20; // erst nach genug gewerteten Puzzles aussagekräftig
  const base = p?.placement?.level;
  if (base && pr.games) return { value: Math.round((base + pr.r) / 2), source: 'Einstufung und gewerteten Partien' };
  if (base && puzzleReliable) return { value: Math.round((base * 2 + ps.rating) / 3), source: 'Einstufung und Puzzle-Wertung' };
  if (base) return { value: base, source: 'deiner Einstufung' };
  return { value: ps.rating, source: 'deiner Puzzle-Wertung' };
}

// ---------- Wochenbericht ----------
function avg(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }
function inWeek(ts, startKey) {
  const [y, m, d] = startKey.split('-').map(Number);
  const s = new Date(y, m - 1, d).getTime();
  return ts >= s && ts < s + 7 * 86400000;
}

/** Bericht über eine abgeschlossene Woche (startKey = Montag). */
export function weekReport(startKey, p = loadProgram()) {
  const [y, m, d] = startKey.split('-').map(Number);
  const prevKey = dayKey(new Date(y, m - 1, d - 7));
  const act = weekActivity(startKey);
  const planned = p?.history?.find((h) => h.key === startKey)?.items || p?.week?.key === startKey && p.week.items || null;
  const games = store.games().filter((g) => !g.imported && g.result);
  const wg = games.filter((g) => inWeek(g.startedAt, startKey));
  const pg = games.filter((g) => inWeek(g.startedAt, prevKey));
  const accOf = (gs) => avg(gs.filter((g) => g.analysis).map((g) => g.analysis.accuracy[g.userColor]).filter((x) => x != null));
  const won = (g) => (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
  const ratingAt = (hist, startTs, endTs) => {
    const inside = hist.filter((x) => x.t >= startTs && x.t < endTs);
    if (!inside.length) return null;
    const before = hist.filter((x) => x.t < startTs).at(-1);
    return { from: before ? before.r : inside[0].r, to: inside.at(-1).r };
  };
  const s = new Date(y, m - 1, d).getTime(); const e = s + 7 * 86400000;
  const elo = ratingAt(store.playerRating().history, s, e);
  const pz = ratingAt(store.puzzleState().history, s, e);
  const total = Object.values(act).reduce((a, b) => a + b, 0);
  const done = planned ? planned.filter((it) => (act[AREAS.find((a) => a.id === it.id)?.kind] || 0) >= it.target).length : null;
  // Fehler dieser Woche nach Ursache
  const motifs = {};
  for (const g of wg) for (const mv of g.analysis?.moves || []) if (mv.color === g.userColor && mv.motif && ['mistake', 'blunder', 'miss'].includes(mv.cls)) motifs[mv.motif] = (motifs[mv.motif] || 0) + 1;
  const topMotif = Object.entries(motifs).sort((a, b) => b[1] - a[1])[0];
  const lines = [];
  if (!total) lines.push('In dieser Woche hast du nicht trainiert. Schon 15 Minuten am Tag machen einen großen Unterschied – fang mit dem Tagesplan an.');
  else {
    lines.push(`Du hast ${total} Übungseinheiten absolviert${planned ? ` und ${done} von ${planned.length} Wochenzielen erreicht` : ''}.`);
    if (wg.length) lines.push(`${wg.length} Partie${wg.length > 1 ? 'n' : ''}: ${wg.filter(won).length} Siege, ${wg.filter((g) => g.result === '1/2-1/2').length} Remis, ${wg.filter((g) => !won(g) && g.result !== '1/2-1/2').length} Niederlagen.`);
    const a1 = accOf(wg); const a0 = accOf(pg);
    if (a1 != null) lines.push(`Durchschnittliche Genauigkeit: ${a1.toFixed(1)} %${a0 != null ? ` (Vorwoche ${a0.toFixed(1)} %, ${a1 >= a0 ? '+' : ''}${(a1 - a0).toFixed(1)})` : ''}.`);
    if (elo) lines.push(`Elo: ${elo.from} → ${elo.to} (${elo.to - elo.from >= 0 ? '+' : ''}${elo.to - elo.from}).`);
    if (pz) lines.push(`Puzzle-Wertung: ${pz.from} → ${pz.to} (${pz.to - pz.from >= 0 ? '+' : ''}${pz.to - pz.from}).`);
    if (topMotif) lines.push(`Häufigster Fehler: ${MOTIFS[topMotif[0]].label} (${topMotif[1]}×). ${MOTIFS[topMotif[0]].tip}`);
  }
  return { key: startKey, total, act, lines, elo, pz, done, planned };
}

/** Vorige Woche (Montag) zu einem Wochenschlüssel; delta = -1 vorige, +1 nächste */
export function shiftWeek(key, delta) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + 7 * delta));
}

/**
 * Abgeschlossene Wochen mit Training oder Partien, neueste zuerst (höchstens n Wochen zurück).
 * @returns {{ key: string, total: number, games: number, done: number|null, planned: number|null }[]}
 */
export function pastWeeks(n = 26, p = loadProgram()) {
  const games = store.games().filter((g) => !g.imported && g.result);
  const out = [];
  let key = shiftWeek(weekKey(), -1);
  for (let i = 0; i < n; i++, key = shiftWeek(key, -1)) {
    const act = weekActivity(key);
    const total = Object.values(act).reduce((a, b) => a + b, 0);
    const [y, m, d] = key.split('-').map(Number); const s = new Date(y, m - 1, d).getTime();
    const g = games.filter((x) => (x.startedAt || 0) >= s && (x.startedAt || 0) < s + 7 * 86400000).length;
    if (!total && !g) continue;
    const planned = p?.history?.find((h) => h.key === key)?.items || null;
    const done = planned ? planned.filter((it) => (act[AREAS.find((a) => a.id === it.id)?.kind ?? ''] || 0) >= it.target).length : null;
    out.push({ key, total, games: g, done, planned: planned ? planned.length : null });
  }
  return out;
}
