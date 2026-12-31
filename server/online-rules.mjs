// Regeln der Online-Partien ohne Netz und Speicher: Bedenkzeit, Uhren, Wertung, Bilanz, Zurücknehmen.
// Die Schachregeln selbst (Zug legal? Partie zu Ende?) kommen aus js/game.js der Web-App – derselbe Code wie im Browser.

export const START_RATING = 1200;
export const REACTIONS = ['👍', '🤝', '😮', '😅', '🔥', '💪', '🙈', '👏'];
/** Kurze Sätze (feste Liste, kein freier Chat – auch für Kinder) */
export const PHRASES = ['Gut gespielt!', 'Danke für die Partie!', 'Glückwunsch!', 'Revanche?', 'Viel Glück!', 'Uff, knapp!'];

/** Bedenkzeit-Klasse: Blitz (inkl. Bullet, geschätzte Dauer unter 8 Min), Schnell (länger), Fernschach. */
export function categoryOf(tc) {
  if (!tc || tc.mode === 'corr' || tc.mode === 'free') return 'corr'; // ohne Uhr: Wertung wie Fernschach
  return tc.base / 1000 + (40 * tc.inc) / 1000 < 480 ? 'blitz' : 'rapid';
}

/** Bedenkzeit aus der Anfrage prüfen und vereinheitlichen (null = ungültig) */
export function validTc(tc) {
  if (!tc || typeof tc !== 'object') return null;
  if (tc.mode === 'live') {
    const base = Math.round(+tc.base); const inc = Math.round(+tc.inc || 0);
    if (!(base >= 30000 && base <= 3 * 3600000) || !(inc >= 0 && inc <= 180000)) return null;
    return { mode: 'live', base, inc };
  }
  if (tc.mode === 'free') return { mode: 'free' }; // ohne Uhr und ohne Frist
  if (tc.mode === 'corr') {
    const days = Math.round(+tc.days);
    if (!(days >= 1 && days <= 14)) return null;
    return { mode: 'corr', days };
  }
  return null;
}
export const tcText = (tc) => (tc.mode === 'free' ? 'ohne Uhr' : tc.mode === 'corr' ? `Fernschach, ${tc.days} ${tc.days === 1 ? 'Tag' : 'Tage'} pro Zug` : `${tc.base / 60000} Min${tc.inc ? ` + ${tc.inc / 1000} s` : ''}`);

export const turnOf = (g) => (g.moves.length % 2 === 0 ? 'w' : 'b');
export const colorOf = (g, uid) => (g.white === uid ? 'w' : g.black === uid ? 'b' : null);
export const other = (c) => (c === 'w' ? 'b' : 'w');
/** Die Uhr läuft erst ab dem ersten Zugpaar */
export const clockRuns = (g) => g.status === 'active' && g.tc.mode === 'live' && g.moves.length >= 2;
/** Uhrenstand jetzt (null bei Fernschach) */
export function clocksAt(g, now) {
  if (g.tc.mode !== 'live') return null;
  const c = { ...g.clock };
  if (clockRuns(g)) c[turnOf(g)] = Math.max(0, c[turnOf(g)] - (now - g.lastMoveAt));
  return c;
}

/**
 * Elo-Änderung für beide Seiten.
 * @param {number} ra  Wertung A (Weiß)
 * @param {number} rb  Wertung B (Schwarz)
 * @param {number} sa  Punkte von A (1, 0.5, 0)
 * @param {number} ka  K-Faktor A
 * @param {number} kb  K-Faktor B
 */
export function eloChange(ra, rb, sa, ka, kb) {
  const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
  return { a: Math.round(ka * (sa - ea)), b: Math.round(kb * ((1 - sa) - (1 - ea))) };
}
/** Neue Spieler (unter 10 Partien) bewegen sich schneller */
export const kFactor = (games) => (games < 10 ? 40 : 24);
export const scoreOf = (result, color) => (result === '1/2-1/2' ? 0.5 : (result === '1-0') === (color === 'w') ? 1 : 0);

/** Bilanz von a gegen b (gewonnen, remis, verloren) über beendete Partien */
export function record(games, a, b) {
  const r = { w: 0, d: 0, l: 0 };
  if (a === b) return r;
  for (const g of games) {
    if (g.status !== 'finished' || !g.result) continue;
    const ca = colorOf(g, a);
    if (!ca || colorOf(g, b) !== other(ca)) continue;
    const s = scoreOf(g.result, ca);
    if (s === 0.5) r.d++; else if (s === 1) r.w++; else r.l++;
  }
  return r;
}

/** Zurücknahme auf Bitte von `by`: bis vor dessen letzten Zug (1 oder 2 Halbzüge) */
export const takebackCount = (g, by) => (turnOf(g) === by ? 2 : 1);

/** Grund des Partieendes aus js/game.js (deutscher Text) -> Kürzel, das die App übersetzt (reasonText) */
const REASON_CODE = { Schachmatt: 'Matt', Patt: 'Patt', 'ungenügendes Material': 'Material', 'dreifache Stellungswiederholung': 'Wiederholung', '50-Züge-Regel': '50 Züge' };
export const reasonCode = (reason) => REASON_CODE[reason] || reason;
