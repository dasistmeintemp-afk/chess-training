// Endspiel-Übungen. goal: 'win' = Matt setzen / gewinnen, 'draw' = Remis halten.
// Der Nutzer spielt die Seite "side" (Standard: die Seite am Zug); sonst zieht die Engine zuerst.
export const ENDGAMES = [
  { id: 'kq', name: 'Dame + König gegen König', goal: 'win', level: 1,
    fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
    tip: 'Mit der Dame einen „Käfig“ bauen (Springerabstand zum König), den Käfig verkleinern, dann den König heranholen. Achtung Patt!' },
  { id: 'krr', name: 'Zwei Türme gegen König', goal: 'win', level: 1,
    fen: '8/8/8/4k3/8/8/8/R3K2R w - - 0 1',
    tip: 'Die „Treppe“: Die Türme schieben den König abwechselnd Reihe für Reihe an den Rand.' },
  { id: 'kr', name: 'Turm + König gegen König', goal: 'win', level: 2,
    fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1',
    tip: 'Turm schneidet den König ab, eigener König geht in Opposition, dann Schach am Rand. Wartezüge mit dem Turm nutzen.' },
  { id: 'kbb', name: 'Zwei Läufer gegen König', goal: 'win', level: 3,
    fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1',
    tip: 'Die Läufer nebeneinander bilden eine Wand. König in die Ecke treiben, der eigene König hilft mit.' },
  { id: 'opp', name: 'Bauernendspiel: Opposition', goal: 'win', level: 2,
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    tip: 'Steht dein König auf der 6. Reihe vor dem Bauern, gewinnst du immer. Seitlich ausweichen, Opposition halten.' },
  { id: 'keysq', name: 'Bauernendspiel: Schlüsselfelder', goal: 'win', level: 2,
    fen: '8/8/8/3k4/8/3K4/3P4/8 b - - 0 1', side: 'w',
    tip: 'Nicht den Bauern zuerst ziehen! Erst den König vor den Bauern bringen und die Opposition erobern.' },
  { id: 'defpawn', name: 'Verteidigung gegen Bauer (Remis halten)', goal: 'draw', level: 2,
    fen: '8/8/8/4k3/8/8/4PK2/8 b - - 0 1',
    tip: 'Mit dem König direkt vor den Bauern gehen und die Opposition nehmen, wenn der gegnerische König vor seinem Bauern steht.' },
  { id: 'breakthrough', name: 'Bauerndurchbruch', goal: 'win', level: 3,
    fen: '8/ppp3k1/8/PPP5/8/8/8/7K w - - 0 1',
    tip: 'Der klassische Durchbruch: b6! – nach jedem Schlagen läuft ein Bauer durch.' },
  { id: 'lucena', name: 'Lucena-Stellung (Brückenbau)', goal: 'win', level: 4,
    fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1',
    tip: 'Erst Td1+ um den König abzudrängen, dann Td4 – die „Brücke“ schützt deinen König vor Seitenschachs.' },
  { id: 'philidor', name: 'Philidor-Stellung (Remis halten)', goal: 'draw', level: 4,
    fen: '4k3/8/r7/3KP3/8/8/8/7R b - - 0 1',
    tip: 'Turm auf der 6. Reihe halten, bis der Bauer auf die 6. zieht – dann von hinten Schach geben.' },
  { id: 'outside', name: 'Entfernter Freibauer', goal: 'win', level: 3,
    fen: '6k1/p4ppp/8/8/8/8/PP3PPP/6K1 w - - 0 1',
    tip: 'Bilde am Damenflügel einen Freibauern. Er lockt den schwarzen König weg – dann holt dein König die Bauern am anderen Flügel.' },
  { id: 'wrongbishop', name: 'Falscher Läufer (Remis halten)', goal: 'draw', level: 2,
    fen: 'k7/8/8/P7/8/8/8/2B1K3 b - - 0 1',
    tip: 'Bleib mit dem König in der Ecke a8/b7. Der weiße Läufer kann das helle Feld a8 nie angreifen.' },
  { id: 'kqkp', name: 'Dame gegen Bauer auf der 7. Reihe', goal: 'win', level: 3,
    fen: '8/8/8/8/8/K7/3pk3/7Q w - - 0 1',
    tip: 'Mit Schachs und Fesselungen den König vor den Bauern zwingen – dann hat dein König einen Tempo zum Herankommen. Wiederholen, bis er da ist.' },
  { id: 'krkp', name: 'Turm gegen Bauer', goal: 'win', level: 3,
    fen: 'R7/8/8/8/8/4k3/4p3/6K1 w - - 0 1',
    tip: 'Den gegnerischen König mit dem Turm abschneiden, damit er den Bauern nicht begleiten kann; dein König holt den Bauern.' },
  { id: 'kqkr', name: 'Dame gegen Turm', goal: 'win', level: 5,
    fen: '8/8/3k4/8/8/2r5/8/4K2Q w - - 0 1',
    tip: 'Schwer! Dame und König arbeiten zusammen, Ziel ist eine Gabel von König und Turm oder eine Zugzwangstellung.' },
  { id: 'kbn', name: 'Läufer + Springer gegen König', goal: 'win', level: 5,
    fen: '8/8/8/4k3/8/8/8/1N2KB2 w - - 0 1',
    tip: 'Die Königsdisziplin: Matt nur in der Ecke mit der Farbe deines Läufers (hier: h1 oder a8). „W-Manöver“ des Springers.' },
];

/**
 * Zug laut Endspiel-Datenbank beurteilen.
 * @param {{ result: 'win'|'draw'|'loss', moves: { uci: string, result: 'win'|'draw'|'loss' }[] }|null} probe Stellung vor dem Zug
 * @param {string} uci gespielter Zug
 * @returns {{ kind: 'ok'|'lostWin'|'lostDraw', now: 'win'|'draw'|'loss', better: string[] }|null}
 */
export function judgeTablebaseMove(probe, uci) {
  const m = probe?.moves.find((x) => x.uci === uci.slice(0, 5) || x.uci === uci.slice(0, 4));
  if (!probe || !m) return null;
  const better = probe.moves.filter((x) => x.result === probe.result).map((x) => x.uci);
  if (probe.result === 'win' && m.result !== 'win') return { kind: 'lostWin', now: m.result, better };
  if (probe.result === 'draw' && m.result === 'loss') return { kind: 'lostDraw', now: m.result, better };
  return { kind: 'ok', now: m.result, better };
}
