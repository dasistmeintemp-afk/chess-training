// Stufen-Pfad: vom Einsteiger zum Fortgeschrittenen in vier Stufen.
// Jede Stufe bündelt Lektionen, Endspiele, Fallen und Puzzles im passenden Wertungsbereich
// und endet mit einer Prüfung (10 Puzzles, 7 richtig). Wer die Prüfung besteht, hat die Stufe geschafft –
// man kann sie also auch direkt ablegen und eine Stufe überspringen.
import { store } from './storage.js';
import { getLesson } from './lessons.js';
import { getTrap, trapDone, trapProgress } from './traps.js';
import { ENDGAMES } from './endgames.js';

export const STAGES = [
  {
    id: 's1', title: 'Einsteiger', range: 'bis 800', icon: 'knight', grad: 'g-green', exam: { min: 500, max: 900 },
    desc: 'Figuren richtig einsetzen, nichts einstellen, die ersten Matts und Gabeln.',
    steps: [
      { lesson: 'values' }, { lesson: 'opening-principles' }, { lesson: 'king-safety' }, { lesson: 'checklist' },
      { lesson: 'basic-mates' }, { endgame: 'kq' }, { endgame: 'krr' }, { lesson: 'stalemate' },
      { lesson: 'fork' }, { lesson: 'mate-backrank' }, { trap: 'schaefer' }, { trap: 'caro-smothered' },
      { puzzles: { min: 0, max: 900, count: 20 } },
    ],
  },
  {
    id: 's2', title: 'Aufsteiger', range: '800–1200', icon: 'zap', grad: 'g-blue', exam: { min: 900, max: 1300 },
    desc: 'Die wichtigsten Taktikmotive, typische Mattbilder und erste Bauernendspiele.',
    steps: [
      { lesson: 'pin' }, { lesson: 'skewer' }, { lesson: 'discovered' }, { lesson: 'double-attack' },
      { lesson: 'mate-smothered' }, { lesson: 'mate-h7' }, { lesson: 'mate-rooks' }, { endgame: 'kr' },
      { lesson: 'opposition' }, { lesson: 'square-rule' }, { endgame: 'opp' }, { endgame: 'keysq' },
      { trap: 'petrov' }, { trap: 'legal' }, { trap: 'blackburne' }, { trap: 'stafford' }, { trap: 'englund' },
      { puzzles: { min: 800, max: 1300, count: 25 } },
    ],
  },
  {
    id: 's3', title: 'Vereinsspieler', range: '1200–1600', icon: 'target', grad: 'g-purple', exam: { min: 1300, max: 1700 },
    desc: 'Komplexere Taktik, Rechnen, Pläne, Bauernstruktur und Turmendspiele.',
    steps: [
      { lesson: 'remove-defender' }, { lesson: 'overload' }, { lesson: 'zwischenzug' }, { lesson: 'calculation' },
      { lesson: 'open-files' }, { lesson: 'outposts' }, { lesson: 'bishops' }, { lesson: 'pawn-structure' },
      { lesson: 'plans' }, { lesson: 'king-center' }, { lesson: 'rook-endings' }, { endgame: 'defpawn' },
      { endgame: 'wrongbishop' }, { endgame: 'outside' }, { endgame: 'breakthrough' },
      { trap: 'elephant' }, { trap: 'noah' }, { trap: 'siberian' }, { trap: 'fishing-pole' },
      { puzzles: { min: 1250, max: 1700, count: 30 } },
    ],
  },
  {
    id: 's4', title: 'Fortgeschritten', range: '1600+', icon: 'crown', grad: 'g-orange', exam: { min: 1650, max: 2100 },
    desc: 'Angriff und Verteidigung, Positionsspiel auf Vereinsniveau und Endspieltheorie.',
    steps: [
      { lesson: 'greek-gift' }, { lesson: 'mating-net' }, { lesson: 'pawn-storm' }, { lesson: 'defense' },
      { lesson: 'minority' }, { lesson: 'majority' }, { lesson: 'weak-squares' }, { lesson: 'bishop-knight' },
      { lesson: 'iqp' }, { lesson: 'exchanges' }, { lesson: 'prophylaxis' }, { lesson: 'piece-activity' },
      { lesson: 'king-activity' }, { lesson: 'zugzwang' }, { lesson: 'wrong-bishop' }, { lesson: 'rook-endgames2' },
      { endgame: 'lucena' }, { endgame: 'philidor' }, { endgame: 'kbb' }, { endgame: 'kqkr' }, { endgame: 'kbn' },
      { trap: 'lasker' },
      { puzzles: { min: 1600, max: 3000, count: 30 } },
    ],
  },
];

const KEY = 'sct.path';
export const pathState = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { exams: {} }; } catch { return { exams: {} }; } };
export function saveExam(stageId, score, passed) {
  const s = pathState();
  const prev = s.exams[stageId] || {};
  s.exams[stageId] = { best: Math.max(prev.best || 0, score), passed: !!(prev.passed || passed), last: Date.now() };
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** Anzahl gelöster Puzzles im Wertungsbereich (braucht die geladenen Puzzles). */
export function solvedInRange(puzzles, min, max) {
  const done = store.puzzleState().done || {};
  return puzzles.filter((p) => done[p.id] === 1 && p.rating >= min && p.rating < max).length;
}

const LESSON_KEY = 'sct.lessons';
const lessonDone = (id) => { try { return !!JSON.parse(localStorage.getItem(LESSON_KEY))?.[id]?.done; } catch { return false; } };

/** Beschreibung eines Schritts: Titel, Ziel-Link, Symbol, erledigt? */
export function stepInfo(step, puzzles = []) {
  if (step.lesson) {
    const l = getLesson(step.lesson);
    return { kind: 'Lektion', title: l?.title || step.lesson, href: `#/lesson/${step.lesson}`, icon: 'cap', done: lessonDone(step.lesson) };
  }
  if (step.endgame) {
    const e = ENDGAMES.find((x) => x.id === step.endgame);
    return { kind: 'Endspiel', title: e?.name || step.endgame, href: `#/endgame/${step.endgame}`, icon: 'crown', done: !!store.endgameProgress()[step.endgame]?.solved };
  }
  if (step.trap) {
    const t = getTrap(step.trap);
    return { kind: 'Falle', title: t?.name || step.trap, href: `#/trap/${step.trap}`, icon: 'alert', done: trapDone(step.trap, trapProgress()) };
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
  return { infos, done, total: infos.length, exam, passed: !!exam.passed };
}

/** Empfohlene Stufe: die erste nicht bestandene. */
export function currentStage(puzzles = []) {
  return STAGES.find((s) => !stageStatus(s, puzzles).passed) || STAGES[STAGES.length - 1];
}
