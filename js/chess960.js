// Chess960 (Fischer-Zufallsschach): eine der 960 Startstellungen – Läufer auf verschiedenfarbigen Feldern,
// König zwischen den Türmen, Schwarz spiegelbildlich. In CoaChess ohne Rochade (die Schachregeln der App
// kennen die 960-Rochade nicht); alles andere wie gewohnt.

/** Grundreihe (Weiß, Großbuchstaben) zur Startnummer 0–959 nach dem Standardverfahren (Nr. 518 = Grundstellung) */
export function backRank960(n) {
  n = ((Math.floor(n) % 960) + 960) % 960;
  const row = Array(8).fill(null);
  const free = () => row.map((x, i) => (x ? null : i)).filter((i) => i !== null);
  let q = n;
  row[(q % 4) * 2 + 1] = 'B'; q = Math.floor(q / 4); // Läufer auf hellem Feld (b, d, f, h)
  row[(q % 4) * 2] = 'B'; q = Math.floor(q / 4);     // Läufer auf dunklem Feld (a, c, e, g)
  row[free()[q % 6]] = 'Q'; q = Math.floor(q / 6);
  const KN = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][q];
  const f = free(); row[f[KN[0]]] = 'N'; row[f[KN[1]]] = 'N';
  const rest = free(); row[rest[0]] = 'R'; row[rest[1]] = 'K'; row[rest[2]] = 'R';
  return row.join('');
}

/** FEN der Startstellung Nr. n (ohne Rochaderechte) */
export function fen960(n) {
  const w = backRank960(n);
  return `${w.toLowerCase()}/pppppppp/8/8/8/8/PPPPPPPP/${w} w - - 0 1`;
}

export const random960 = (rnd = Math.random) => Math.floor(rnd() * 960);
