// Stufen-Pfad: vom Neuling zum Fortgeschrittenen in fünf Stufen.
// Jede Stufe bündelt Lektionen, Endspiele, Fallen und Puzzles im passenden Wertungsbereich
// und endet mit einer Prüfung (10 Puzzles, 7 richtig). Wer die Prüfung besteht, hat die Stufe geschafft –
// man kann sie also auch direkt ablegen und eine Stufe überspringen.
import { store, safeSetItem, readJSON } from './storage.js';
import { getLesson } from './lessons.js';
import { getTrap, trapDone, trapProgress } from './traps.js';
import { ENDGAMES } from './endgames.js';
import { hasPractice, practiceProgress, ROUND } from './lessonpractice.js';

/** Hat man schon einmal gegen diesen Computergegner gewonnen? */
export function wonAgainst(botId) {
  return store.games().some((g) => !g.imported && g.botId === botId && g.result && g.result !== '1/2-1/2' && (g.result === '1-0') === (g.userColor === 'w'));
}

/** Nach jeder Lektion mit Übungsrunde einen Übungsschritt einfügen */
const withPractice = (steps) => steps.flatMap((s) => (s.lesson && hasPractice(s.lesson) ? [s, { practice: s.lesson }] : [s]));

export const STAGES = [
  {
    id: 's0', title: 'Neuling', range: 'die Regeln', icon: 'book', grad: 'g-teal', exam: null,
    desc: 'Wie die Figuren ziehen, Schach und Matt, Sonderzüge – und die erste gewonnene Partie.',
    steps: withPractice([
      { lesson: 'r-board' }, { lesson: 'r-rook' }, { lesson: 'r-bishop' }, { lesson: 'r-queen' }, { lesson: 'r-knight' }, { lesson: 'r-king' },
      { lesson: 'r-pawn' }, { lesson: 'r-pawngame' }, { lesson: 'r-games' }, { lesson: 'r-check' }, { lesson: 'r-mate' }, { lesson: 'r-special' }, { lesson: 'r-draw' },
      { win: 'b1' },
    ]),
  },
  {
    id: 's1', title: 'Einsteiger', range: 'bis 800', icon: 'knight', grad: 'g-green', exam: { min: 500, max: 900 },
    desc: 'Figuren richtig einsetzen, nichts einstellen, die ersten Matts und Gabeln.',
    steps: withPractice([
      { lesson: 'values' }, { lesson: 'opening-principles' }, { lesson: 'counter-principles' }, { lesson: 'king-safety' }, { lesson: 'checklist' },
      { lesson: 'basic-mates' }, { endgame: 'kq' }, { endgame: 'krr' }, { lesson: 'stalemate' },
      { lesson: 'fork' }, { lesson: 'mate-backrank' }, { trap: 'schaefer' }, { trap: 'caro-smothered' },
      { puzzles: { min: 0, max: 900, count: 20 } },
    ]),
  },
  {
    id: 's2', title: 'Aufsteiger', range: '800–1200', icon: 'zap', grad: 'g-blue', exam: { min: 900, max: 1300 },
    desc: 'Die wichtigsten Taktikmotive, typische Mattbilder und erste Bauernendspiele.',
    steps: withPractice([
      { lesson: 'pin' }, { lesson: 'skewer' }, { lesson: 'discovered' }, { lesson: 'double-attack' },
      { lesson: 'mate-smothered' }, { lesson: 'mate-h7' }, { lesson: 'mate-rooks' }, { endgame: 'kr' },
      { lesson: 'opposition' }, { lesson: 'square-rule' }, { endgame: 'opp' }, { endgame: 'keysq' },
      { trap: 'petrov' }, { trap: 'legal' }, { trap: 'blackburne' }, { trap: 'stafford' }, { trap: 'englund' },
      { puzzles: { min: 800, max: 1300, count: 25 } },
    ]),
  },
  {
    id: 's3', title: 'Vereinsspieler', range: '1200–1600', icon: 'target', grad: 'g-purple', exam: { min: 1300, max: 1700 },
    desc: 'Komplexere Taktik, Rechnen, Pläne, Bauernstruktur und Turmendspiele.',
    steps: withPractice([
      { lesson: 'remove-defender' }, { lesson: 'overload' }, { lesson: 'zwischenzug' }, { lesson: 'calculation' },
      { lesson: 'open-files' }, { lesson: 'outposts' }, { lesson: 'bishops' }, { lesson: 'pawn-structure' },
      { lesson: 'plans' }, { lesson: 'king-center' }, { lesson: 'rook-endings' }, { endgame: 'defpawn' },
      { endgame: 'wrongbishop' }, { endgame: 'outside' }, { endgame: 'breakthrough' },
      { trap: 'elephant' }, { trap: 'noah' }, { trap: 'siberian' }, { trap: 'fishing-pole' },
      { puzzles: { min: 1250, max: 1700, count: 30 } },
    ]),
  },
  {
    id: 's4', title: 'Fortgeschritten', range: '1600+', icon: 'crown', grad: 'g-orange', exam: { min: 1650, max: 2100 },
    desc: 'Angriff und Verteidigung, Positionsspiel auf Vereinsniveau und Endspieltheorie.',
    steps: withPractice([
      { lesson: 'greek-gift' }, { lesson: 'mating-net' }, { lesson: 'pawn-storm' }, { lesson: 'defense' },
      { lesson: 'minority' }, { lesson: 'majority' }, { lesson: 'weak-squares' }, { lesson: 'bishop-knight' },
      { lesson: 'iqp' }, { lesson: 'exchanges' }, { lesson: 'prophylaxis' }, { lesson: 'piece-activity' },
      { lesson: 'king-activity' }, { lesson: 'zugzwang' }, { lesson: 'wrong-bishop' }, { lesson: 'rook-endgames2' },
      { endgame: 'lucena' }, { endgame: 'philidor' }, { endgame: 'kbb' }, { endgame: 'kqkr' }, { endgame: 'kbn' },
      { trap: 'lasker' },
      { puzzles: { min: 1600, max: 3000, count: 30 } },
    ]),
  },
];

const KEY = 'sct.path';
export const pathState = () => { const s = readJSON(KEY, { exams: {} }); if (!s.exams || typeof s.exams !== 'object' || Array.isArray(s.exams)) s.exams = {}; return s; };
export function saveExam(stageId, score, passed) {
  const s = pathState();
  const prev = s.exams[stageId] || {};
  s.exams[stageId] = { best: Math.max(prev.best || 0, score), passed: !!(prev.passed || passed), last: Date.now() };
  safeSetItem(KEY, JSON.stringify(s));
}

/** Anzahl gelöster Puzzles im Wertungsbereich (braucht die geladenen Puzzles). */
export function solvedInRange(puzzles, min, max) {
  const done = store.puzzleState().done || {};
  return puzzles.filter((p) => done[p.id] === 1 && p.rating >= min && p.rating < max).length;
}

const LESSON_KEY = 'sct.lessons';
const lessonDone = (id) => !!readJSON(LESSON_KEY, {})[id]?.done;

/** Beschreibung eines Schritts: Titel, Ziel-Link, Symbol, erledigt? */
export function stepInfo(step, puzzles = []) {
  if (step.lesson) {
    const l = getLesson(step.lesson);
    return { kind: 'Lektion', title: l?.title || step.lesson, href: `#/lesson/${step.lesson}`, icon: 'cap', done: lessonDone(step.lesson) };
  }
  if (step.practice) {
    const l = getLesson(step.practice); const x = practiceProgress()[step.practice];
    return { kind: 'Übung', title: `${ROUND} Puzzles: ${l?.title || step.practice}`, href: `#/lesson/${step.practice}/uebung`, icon: 'target', done: !!x?.passed, sub: x && !x.passed ? `Bestwert ${x.best}/${ROUND}` : undefined };
  }
  if (step.endgame) {
    const e = ENDGAMES.find((x) => x.id === step.endgame);
    return { kind: 'Endspiel', title: e?.name || step.endgame, href: `#/endgame/${step.endgame}`, icon: 'crown', done: !!store.endgameProgress()[step.endgame]?.solved };
  }
  if (step.trap) {
    const t = getTrap(step.trap);
    return { kind: 'Falle', title: t?.name || step.trap, href: `#/trap/${step.trap}`, icon: 'alert', done: trapDone(step.trap, trapProgress()) };
  }
  if (step.win) {
    const b = { b1: 'Bruno' }[step.win] || step.win;
    return { kind: 'Partie', title: `Gewinne eine Partie gegen ${b}`, href: `#/play?bot=${step.win}`, icon: 'knight', done: wonAgainst(step.win) };
  }
  if (step.puzzles) {
    const { min, max, count } = step.puzzles;
    const n = solvedInRange(puzzles, min, max);
    return { kind: 'Puzzles', title: `${count} Puzzles mit Wertung ${min ? `${min}–${max}` : `bis ${max}`} lösen`, sub: `${Math.min(n, count)}/${count}`, href: '#/puzzles', icon: 'puzzle', done: n >= count };
  }
  return { kind: '', title: '?', href: '#/', icon: 'x', done: false };
}

export function stageStatus(stage, puzzles = []) {
  const infos = stage.steps.map((s) => stepInfo(s, puzzles));
  const done = infos.filter((i) => i.done).length;
  const exam = pathState().exams[stage.id] || {};
  // Stufe ohne Prüfung (Neuling): geschafft, wenn alle Schritte erledigt sind – oder übersprungen,
  // wenn man die Regeln schon kennt (kein Anfänger-Modus).
  if (!stage.exam) {
    const all = done === infos.length;
    return { infos, done, total: infos.length, exam, passed: all || !store.settings().beginner, skipped: !all && !store.settings().beginner };
  }
  return { infos, done, total: infos.length, exam, passed: !!exam.passed };
}

/** Empfohlene Stufe: die erste nicht bestandene. */
export function currentStage(puzzles = []) {
  return STAGES.find((s) => !stageStatus(s, puzzles).passed) || STAGES[STAGES.length - 1];
}
