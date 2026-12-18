// Fehler-Training ohne Oberfläche: eigene Fehler aus analysierten Partien sammeln, fällige Wiederholungen.
import { store, uid } from './storage.js';

/** Fehler, Patzer und verpasste Chancen des Spielers ins Fehler-Training übernehmen; gibt die Anzahl neuer zurück. */
export function addMistakesFromGame(game) {
  if (!game.analysis || game.local) return 0; // Zu-zweit-Partien: nicht ins eigene Fehler-Training
  const list = store.mistakes();
  const have = new Set(list.map((m) => m.fen));
  let n = 0;
  for (const mv of game.analysis.moves) {
    if (mv.color !== game.userColor) continue;
    if (!['mistake', 'blunder', 'miss'].includes(mv.cls)) continue;
    if (!mv.before.best || have.has(mv.fenBefore)) continue;
    list.push({
      id: uid(), fen: mv.fenBefore, best: mv.before.best, line: mv.before.lines[0]?.pv || [mv.before.best],
      bestScore: mv.before.score, played: mv.uci, playedSan: mv.san, cls: mv.cls, gameId: game.id,
      explanation: mv.explanation, motif: mv.motif || null, box: 0, due: Date.now(), added: Date.now(), reps: 0, fails: 0,
    });
    n++;
  }
  store.saveMistakes(list);
  return n;
}

export function dueMistakes() {
  const now = Date.now();
  return store.mistakes().filter((m) => m.due <= now);
}
