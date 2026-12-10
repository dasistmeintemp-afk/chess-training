// Eröffnungsrepertoire: Auswahl (Weiß / gegen 1.e4 / gegen 1.d4), Karten zur Wiederholung, Buchzüge.
import { Chess } from './vendor/chess.js';
import { LINES, getLine, strip } from './openings.js';
import { safeSetItem, readJSON } from './storage.js';

const KEY = 'sct.repertoire';
const DAY = 86400000;
export const REP_INTERVALS = [0, 1, 3, 7, 16, 35, 90];
export const loadRep = () => { try { return { white: null, vsE4: null, vsD4: null, cards: {}, ...readJSON(KEY, {}) }; } catch { return { white: null, vsE4: null, vsD4: null, cards: {} }; } };
export const saveRep = (r) => safeSetItem(KEY, JSON.stringify(r));

let DEV = null;
export async function loadDeviations() {
  if (!DEV) { try { DEV = await (await fetch('data/repertoire.json')).json(); } catch { DEV = {}; } }
  return DEV;
}

/** Wählbare Linien je Platz. */
export function slotOptions(slot) {
  if (slot === 'white') return LINES;
  const first = slot === 'vsE4' ? 'e4' : 'd4';
  return LINES.filter((l) => l.moves[0][0] === first);
}
export const SLOT_LABEL = { white: 'Mit Weiß', vsE4: 'Mit Schwarz gegen 1.e4', vsD4: 'Mit Schwarz gegen 1.d4' };
export const slotSide = (slot) => (slot === 'white' ? 'w' : 'b');

/** Alle Karten (Stellungen, in denen du ziehen musst) des gewählten Repertoires. */
export function buildCards(rep, devs) {
  const cards = [];
  for (const slot of ['white', 'vsE4', 'vsD4']) {
    const id = rep[slot];
    const line = id && getLine(id);
    if (!line) continue;
    const side = slotSide(slot);
    const sans = line.moves.map((m) => m[0]);
    sans.forEach((san, i) => {
      const turn = i % 2 === 0 ? 'w' : 'b';
      if (turn !== side) return;
      cards.push({ key: `${id}:${side}:m${i}`, slot, line, side, prefix: sans.slice(0, i), answer: san, explain: line.moves[i][1], kind: 'main', order: i });
    });
    (devs[`${id}:${side}`] || []).forEach((d, k) => {
      if (side === 'b' && d.ply === 0) return; // der erste weiße Zug bestimmt den Platz
      cards.push({ key: `${id}:${side}:d${k}`, slot, line, side, prefix: [...sans.slice(0, d.ply), d.san], answer: d.reply, dev: d, kind: 'dev', order: d.ply + 0.5 });
    });
  }
  return cards;
}

export function cardState(rep, key) { return rep.cards[key] || { box: -1, due: 0, reps: 0, fails: 0 }; }

export function dueCards(rep, cards, now = Date.now()) {
  return cards.filter((c) => cardState(rep, c.key).due <= now);
}

export function gradeCard(rep, key, result) {
  const s = { ...cardState(rep, key) };
  s.reps++;
  if (result === 'right') { s.box = Math.min(REP_INTERVALS.length - 1, s.box + 1); s.due = Date.now() + Math.max(REP_INTERVALS[s.box], s.box === 0 ? 0.5 : 0) * DAY; }
  else if (result === 'ok') { s.due = Date.now() + DAY; }
  else { s.fails++; s.box = 0; s.due = Date.now() + 10 * 60000; }
  rep.cards[key] = s;
  saveRep(rep);
}

/**
 * Buchzug aus dem Repertoire für die aktuelle Partie (für den Gegner zufällig unter Hauptlinie und Abweichungen).
 * @returns {{uci, san, expl, dev?}|null}
 */
export function repertoireMove(rep, devs, sans, userColor) {
  const slots = userColor === 'w' ? ['white'] : ['vsE4', 'vsD4'];
  const options = [];
  for (const slot of slots) {
    const line = rep[slot] && getLine(rep[slot]);
    if (!line) continue;
    const side = slotSide(slot);
    const main = line.moves.map((m) => m[0]);
    const n = sans.length;
    const onMain = sans.every((s, i) => strip(s) === strip(main[i] || ''));
    const turn = n % 2 === 0 ? 'w' : 'b';
    if (onMain && n < main.length) {
      options.push({ san: main[n], expl: line.moves[n][1] });
      if (turn !== side) for (const d of devs[`${line.id}:${side}`] || []) if (d.ply === n && !(side === 'b' && n === 0)) options.push({ san: d.san, expl: null, dev: d });
    }
    // in einer Abweichung: Antwort des Repertoires
    if (turn === side) {
      for (const d of devs[`${line.id}:${side}`] || []) {
        if (d.ply + 1 !== n) continue;
        const pre = [...main.slice(0, d.ply), d.san];
        if (pre.every((s, i) => strip(s) === strip(sans[i]))) options.push({ san: d.reply, expl: null, dev: d });
      }
    }
  }
  if (!options.length) return null;
  const c = new Chess();
  for (const s of sans) c.move(s);
  const pick = options[Math.floor(Math.random() * options.length)];
  let m;
  try { m = c.move(pick.san); } catch { return null; }
  return { uci: m.from + m.to + (m.promotion || ''), san: m.san, expl: pick.expl, dev: pick.dev };
}

export const repertoireReady = (rep) => !!(rep.white || rep.vsE4 || rep.vsD4);
