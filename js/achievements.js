// Erfolge (Abzeichen) – werden aus den gespeicherten Daten berechnet.
import { store } from './storage.js';
import { getBot } from './bots.js';
import { LESSONS, CATEGORIES } from './lessons.js';

const lessonsDone = () => { try { return JSON.parse(localStorage.getItem('sct.lessons')) || {}; } catch { return {}; } };
const threats = () => { try { return JSON.parse(localStorage.getItem('sct.threats')) || {}; } catch { return {}; } };
const classics = () => { try { return JSON.parse(localStorage.getItem('sct.classics')) || {}; } catch { return {}; } };

function ctx() {
  const games = store.games().filter((g) => !g.imported && g.result);
  const won = (g) => (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
  const wins = games.filter(won);
  const ps = store.puzzleState();
  return {
    games, wins,
    maxBeat: Math.max(0, ...wins.map((g) => getBot(g.botId).elo)),
    bestAcc: Math.max(0, ...games.map((g) => g.analysis?.accuracy?.[g.userColor] ?? 0)),
    brilliant: games.some((g) => g.analysis?.moves?.some((m) => m.color === g.userColor && m.cls === 'brilliant')),
    puzzlesSolved: Object.values(ps.done || {}).filter((x) => x === 1).length,
    puzzleRating: ps.rating, puzzleBest: ps.best || 0, rushBest: ps.rushBest || 0,
    streak: store.streak(),
    elo: store.playerRating(),
    lessons: lessonsDone(),
    threats: threats(), classics: classics(),
    mistakesMastered: store.mistakes().filter((m) => m.box >= 4).length,
  };
}

export const ACHIEVEMENTS = [
  { id: 'first-game', icon: 'knight', title: 'Erste Partie', desc: 'Spiele deine erste Partie zu Ende.', test: (c) => c.games.length >= 1 },
  { id: 'first-win', icon: 'trophy', title: 'Erster Sieg', desc: 'Gewinne eine Partie gegen den Computer.', test: (c) => c.wins.length >= 1 },
  { id: 'games-25', icon: 'library', title: 'Fleißig', desc: 'Spiele 25 Partien.', test: (c) => c.games.length >= 25 },
  { id: 'beat-1200', icon: 'trophy', title: 'Hobbyspieler besiegt', desc: 'Gewinne gegen einen Gegner mit 1200 oder mehr.', test: (c) => c.maxBeat >= 1200 },
  { id: 'beat-1600', icon: 'trophy', title: 'Vereinsspieler besiegt', desc: 'Gewinne gegen einen Gegner mit 1600 oder mehr.', test: (c) => c.maxBeat >= 1600 },
  { id: 'beat-2000', icon: 'crown', title: 'Experte besiegt', desc: 'Gewinne gegen einen Gegner mit 2000 oder mehr.', test: (c) => c.maxBeat >= 2000 },
  { id: 'acc-80', icon: 'target', title: 'Präzise', desc: 'Spiele eine Partie mit mindestens 80 % Genauigkeit.', test: (c) => c.bestAcc >= 80 },
  { id: 'acc-90', icon: 'target', title: 'Fast fehlerlos', desc: 'Spiele eine Partie mit mindestens 90 % Genauigkeit.', test: (c) => c.bestAcc >= 90 },
  { id: 'brilliant', icon: 'sparkles', title: 'Brillant!', desc: 'Finde in einer Partie einen brillanten Zug (!!).', test: (c) => c.brilliant },
  { id: 'elo-1000', icon: 'chart', title: 'Elo 1000', desc: 'Erreiche eine Elo von 1000 in gewerteten Partien.', test: (c) => c.elo.games > 0 && c.elo.r >= 1000 },
  { id: 'elo-1400', icon: 'chart', title: 'Elo 1400', desc: 'Erreiche eine Elo von 1400 in gewerteten Partien.', test: (c) => c.elo.games > 0 && c.elo.r >= 1400 },
  { id: 'puzzles-50', icon: 'puzzle', title: 'Taktiker', desc: 'Löse 50 Puzzles.', test: (c) => c.puzzlesSolved >= 50 },
  { id: 'puzzles-200', icon: 'puzzle', title: 'Taktik-Meister', desc: 'Löse 200 Puzzles.', test: (c) => c.puzzlesSolved >= 200 },
  { id: 'prating-1200', icon: 'puzzle', title: 'Puzzle-Wertung 1200', desc: 'Erreiche eine Puzzle-Wertung von 1200.', test: (c) => c.puzzleRating >= 1200 },
  { id: 'prating-1600', icon: 'puzzle', title: 'Puzzle-Wertung 1600', desc: 'Erreiche eine Puzzle-Wertung von 1600.', test: (c) => c.puzzleRating >= 1600 },
  { id: 'pstreak-10', icon: 'flame', title: 'Serie', desc: 'Löse 10 Puzzles hintereinander ohne Fehler.', test: (c) => c.puzzleBest >= 10 },
  { id: 'rush-15', icon: 'zap', title: 'Blitzschnell', desc: 'Schaffe 15 Puzzles im Puzzle-Rush.', test: (c) => c.rushBest >= 15 },
  { id: 'streak-7', icon: 'flame', title: 'Eine Woche dabei', desc: 'Trainiere 7 Tage in Folge.', test: (c) => c.streak >= 7 },
  { id: 'streak-30', icon: 'flame', title: 'Ein Monat dabei', desc: 'Trainiere 30 Tage in Folge.', test: (c) => c.streak >= 30 },
  { id: 'lesson-1', icon: 'cap', title: 'Wissbegierig', desc: 'Schließe deine erste Lektion ab.', test: (c) => Object.values(c.lessons).some((l) => l.done) },
  ...CATEGORIES.map((cat) => ({ id: `course-${cat.id}`, icon: cat.icon, title: `Kapitel ${cat.title}`, desc: `Schließe alle Lektionen im Kapitel „${cat.title}“ ab.`, test: (c) => LESSONS.filter((l) => l.cat === cat.id).every((l) => c.lessons[l.id]?.done) })),
  { id: 'threats-20', icon: 'alert', title: 'Wachsam', desc: 'Löse 20 „Was droht?“-Übungen auf Anhieb.', test: (c) => (c.threats.solved || 0) >= 20 },
  { id: 'classic-80', icon: 'trophy', title: 'Wie ein Meister', desc: 'Erreiche 80 % beim Zugraten einer Meisterpartie.', test: (c) => Object.values(c.classics).some((x) => x.best >= 80) },
  { id: 'mistakes-10', icon: 'target', title: 'Aus Fehlern gelernt', desc: 'Meistere 10 eigene Fehler im Fehler-Training.', test: (c) => c.mistakesMastered >= 10 },
];

const SEEN = 'sct.achievements';
export function achievementStatus() {
  const c = ctx();
  return ACHIEVEMENTS.map((a) => ({ ...a, done: !!a.test(c) }));
}

/** Liefert neu freigeschaltete Erfolge (seit dem letzten Aufruf) und merkt sie sich. */
export function newAchievements() {
  let seen;
  try { seen = new Set(JSON.parse(localStorage.getItem(SEEN)) || []); } catch { seen = new Set(); }
  const st = achievementStatus();
  const fresh = st.filter((a) => a.done && !seen.has(a.id));
  if (fresh.length) localStorage.setItem(SEEN, JSON.stringify([...seen, ...fresh.map((a) => a.id)]));
  return fresh;
}
