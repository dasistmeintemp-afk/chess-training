// Brett-Hilfen ohne Browser-Abhängigkeiten (auch in den Unit-Tests nutzbar).

export const FILES = 'abcdefgh';
export const onBoard = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
export const keyOf = (f, r) => FILES[f] + (r + 1);

/** Bewegungsmuster einer Figur (rein geometrisch, ohne Rücksicht auf andere Figuren). */
export function patternSquares(key, piece) {
  const f0 = FILES.indexOf(key[0]); const r0 = +key[1] - 1;
  const out = new Set();
  const ray = (df, dr, max = 7) => { for (let i = 1; i <= max; i++) { const f = f0 + df * i; const r = r0 + dr * i; if (!onBoard(f, r)) break; out.add(keyOf(f, r)); } };
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]]; const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  switch (piece?.type) {
    case 'n': for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) if (onBoard(f0 + df, r0 + dr)) out.add(keyOf(f0 + df, r0 + dr)); break;
    case 'b': DIAG.forEach(([a, b]) => ray(a, b)); break;
    case 'r': ORTHO.forEach(([a, b]) => ray(a, b)); break;
    case 'q': [...DIAG, ...ORTHO].forEach(([a, b]) => ray(a, b)); break;
    case 'k':
      [...DIAG, ...ORTHO].forEach(([a, b]) => ray(a, b, 1));
      if (f0 === 4 && r0 === (piece.color === 'w' ? 0 : 7)) { out.add(keyOf(2, r0)); out.add(keyOf(6, r0)); } // Rochade
      break;
    case 'p': {
      const d = piece.color === 'w' ? 1 : -1;
      if (onBoard(f0, r0 + d)) out.add(keyOf(f0, r0 + d));
      if (r0 === (piece.color === 'w' ? 1 : 6)) out.add(keyOf(f0, r0 + 2 * d));
      for (const df of [-1, 1]) if (onBoard(f0 + df, r0 + d)) out.add(keyOf(f0 + df, r0 + d)); // Schlagen
      break;
    }
    default: // leeres Feld: Linien und Springerzüge wie bisher
      [...DIAG, ...ORTHO].forEach(([a, b]) => ray(a, b));
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) if (onBoard(f0 + df, r0 + dr)) out.add(keyOf(f0 + df, r0 + dr));
  }
  return out;
}


/** Eigene Figuren, die angegriffen und nicht gedeckt sind (König ausgenommen). chess: chess.js-Stellung. */
export function hangingSquares(chess, color) {
  const opp = color === 'w' ? 'b' : 'w';
  const out = [];
  for (const row of chess.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === 'k') continue;
    if (chess.isAttacked(p.square, opp) && !chess.isAttacked(p.square, color)) out.push(p.square);
  }
  return out;
}

/** Eingetippten Zug finden: deutsche (Sf3, Lxb5, De8=D, 0-0) oder englische Kurzschrift (Nf3) oder
 *  Feldangaben (e2e4). Liefert { move } (chess.js-Zug), { ambiguous: [...] } oder null. */
export function findMove(chess, text) {
  let t = String(text || '').trim().replace(/\s+/g, '');
  if (!t) return null;
  const legal = chess.moves({ verbose: true });
  // Feldangaben e2e4 / e7e8q
  const uci = t.toLowerCase().match(/^([a-h][1-8])-?([a-h][1-8])([qrbnd])?$/);
  if (uci) {
    const promo = uci[3] === 'd' ? 'q' : uci[3];
    const m = legal.filter((x) => x.from === uci[1] && x.to === uci[2] && (!x.promotion || x.promotion === (promo || 'q')));
    if (m.length) return { move: m[0] };
  }
  // Rochade
  if (/^[0o]-?[0o]-?[0o]$/i.test(t)) { const m = legal.find((x) => x.flags.includes('q')); return m ? { move: m } : null; }
  if (/^[0o]-?[0o]$/i.test(t)) { const m = legal.find((x) => x.flags.includes('k')); return m ? { move: m } : null; }
  // deutsche Figurenbuchstaben → englische, Zusätze weg
  const DE = { S: 'N', L: 'B', T: 'R', D: 'Q' };
  t = t.replace(/^[SLTD]/, (c) => DE[c]).replace(/=?([SLTDQRBN])$/i, (_, c) => '=' + (DE[c.toUpperCase()] || c.toUpperCase()));
  const norm = (san) => san.replace(/[+#x!?]/g, '');
  const want = norm(t);
  const exact = legal.filter((m) => norm(m.san) === want);
  if (exact.length === 1) return { move: exact[0] };
  // Bauernzug ohne Umwandlungsangabe (e8 → e8=Q)
  const promo = legal.filter((m) => norm(m.san) === `${want}=Q`);
  if (promo.length === 1) return { move: promo[0] };
  // nur Zielfeld mit Figur (Sd2, wenn genau ein Springer dorthin kann)
  const loose = legal.filter((m) => norm(m.san).replace(/^([NBRQK])[a-h1-8]?([a-h][1-8])/, '$1$2') === want);
  if (loose.length === 1) return { move: loose[0] };
  if (loose.length > 1) return { ambiguous: loose.map((m) => m.san) };
  return null;
}
