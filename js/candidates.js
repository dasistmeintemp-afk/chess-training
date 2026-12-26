// Kandidatenzüge-Training („Denken wie ein Großmeister“): erst 2–3 sinnvolle Züge suchen, dann entscheiden.
// Danach zeigt Stockfish, wie gut jeder Kandidat war und ob der beste Zug dabei war.
// Stellungen: taktische Puzzles (Lösung eindeutig) und ruhige Meisterzüge aus den Strategie-Übungen
// (der Meisterzug ist mit deutlichem Abstand der beste, vgl. tools/build-strategy-practice.mjs).
import { Chess } from './vendor/chess.js';
import { readJSON, safeSetItem } from './storage.js';

const KEY = 'sct.candidates'; // { rounds, items, found, chosen, recent: '1101…' (beste Zug unter den Kandidaten) }
const toMove = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export const MAX_CANDIDATES = 3;
export const ROUND = 8;
/** Lektionen mit ruhigen Meisterzügen (Strategie) */
export const QUIET_LESSONS = ['outposts', 'open-files', 'minority', 'iqp', 'weak-squares', 'pawn-structure', 'bishops', 'exchanges', 'piece-activity', 'plans'];

/** @typedef {{ fen: string, best: string, kind: 'tactic'|'quiet', key: string, note?: string, src?: any }} Item */

/**
 * Stellung nach dem ersten (gegnerischen) Puzzlezug; bester Zug = erster Lösungszug.
 * @param {any} p Puzzle { id, fen, moves }
 * @param {'tactic'|'quiet'} kind
 * @returns {Item|null}
 */
export function itemOf(p, kind) {
  if (!p?.moves || p.moves.length < 2) return null;
  try {
    const c = new Chess(p.fen); c.move(toMove(p.moves[0]));
    if (c.moves().length < 3) return null; // zu wenig Auswahl
    return { fen: c.fen(), best: p.moves[1], kind, key: `${kind[0]}${p.id}`, ...(p.note ? { note: p.note } : {}), ...(p.src?.w ? { src: p.src } : {}) };
  } catch { return null; }
}

/**
 * Runde: abwechselnd Taktik und ruhige Stellung (falls vorhanden), zuletzt gesehene vermeiden.
 * @param {any[]} puzzles @param {Record<string, any[]>} practice Daten aus lesson-practice.json
 * @param {{ n?: number, seen?: string[], rnd?: () => number }} [o]
 * @returns {Item[]}
 */
export function buildCandidateRound(puzzles, practice, { n = ROUND, seen = [], rnd = Math.random } = {}) {
  const shuffle = (a) => a.map((x) => [rnd(), x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
  const fresh = (arr) => { const s = new Set(seen); const f = arr.filter((x) => !s.has(x.key)); return f.length >= n / 2 ? f : arr; };
  const tactic = shuffle(fresh(puzzles.map((p) => itemOf(p, 'tactic')).filter(Boolean)));
  const quiet = shuffle(fresh(QUIET_LESSONS.flatMap((l) => practice?.[l] || []).map((p) => itemOf(p, 'quiet')).filter(Boolean)));
  const out = [];
  while (out.length < n && (tactic.length || quiet.length)) {
    const from = (out.length % 2 === 1 && quiet.length) || !tactic.length ? quiet : tactic;
    out.push(from.shift());
  }
  return out;
}

/** Bewertung (aus Sicht der Seite am Zug) in Centipawns; Matt = ±10000 minus Entfernung */
export function cpOf(score) {
  if (!score) return 0;
  if (score.mate !== undefined) return score.mate > 0 ? 10000 - score.mate : -10000 - score.mate;
  return score.cp ?? 0;
}

/**
 * Kandidaten beurteilen: Verlust gegenüber dem besten Zug.
 * @param {{ uci: string, cp: number }[]} cands Bewertung nach dem Zug, aus Sicht des Ziehenden
 * @param {string} best bester Zug (uci) @param {number} bestCp
 * @returns {{ uci: string, cp: number, loss: number, grade: 'best'|'good'|'weak'|'bad' }[]}
 */
export function judge(cands, best, bestCp) {
  return cands.map((c) => {
    const loss = c.uci === best ? 0 : Math.max(0, bestCp - c.cp);
    const grade = c.uci === best || loss <= 30 ? 'best' : loss <= 100 ? 'good' : loss <= 250 ? 'weak' : 'bad';
    return { ...c, loss, grade };
  });
}

export const candidateStats = () => ({ rounds: 0, items: 0, found: 0, chosen: 0, recent: '', ...readJSON(KEY, {}) });

/**
 * Ergebnis einer Stellung speichern.
 * @param {{ found: boolean, chosen: boolean }} r found = bester Zug unter den Kandidaten, chosen = am Ende gewählt
 */
export function recordCandidate(r) {
  const s = candidateStats();
  s.items++; if (r.found) s.found++; if (r.chosen) s.chosen++;
  s.recent = (s.recent + (r.found ? '1' : '0')).slice(-40);
  safeSetItem(KEY, JSON.stringify(s));
  return s;
}
export function finishCandidateRound() { const s = candidateStats(); s.rounds++; safeSetItem(KEY, JSON.stringify(s)); return s; }
/** Anteil der letzten Stellungen, in denen der beste Zug unter den Kandidaten war (null = zu wenig Daten) */
export const foundRate = (s = candidateStats()) => (s.recent.length >= 8 ? Math.round(100 * [...s.recent].filter((x) => x === '1').length / s.recent.length) : null);
