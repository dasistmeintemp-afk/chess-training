// Züge ansagen (Blindschach, Barrierefreiheit): SAN in gesprochenes Deutsch und Ausgabe über die
// Sprachausgabe des Geräts (Web Speech API – offline, wenn das Gerät eine deutsche Stimme hat).

const PIECE = { N: 'Springer', B: 'Läufer', R: 'Turm', Q: 'Dame', K: 'König' };
/** „Nf3“ → „Springer f3“, „exd5“ → „e schlägt d5“, „O-O“ → „kurze Rochade“, „Qxf7#“ → „Dame schlägt f7, Schachmatt“ */
export function sanToSpeech(san) {
  if (!san) return '';
  const s = String(san).replace(/[!?]+$/, '');
  const mate = s.includes('#'); const check = !mate && s.includes('+');
  const core = s.replace(/[+#]/g, '');
  let text;
  if (core === 'O-O') text = 'kurze Rochade';
  else if (core === 'O-O-O') text = 'lange Rochade';
  else {
    const m = /^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([NBRQ]))?$/.exec(core);
    if (!m) text = core;
    else {
      const [, piece, fromFile, fromRank, cap, to, promo] = m;
      const who = piece ? PIECE[piece] : fromFile && cap ? fromFile : '';
      const from = piece ? `${fromFile || ''}${fromRank || ''}` : '';
      text = [who, from, cap ? 'schlägt' : '', to, promo ? `wandelt in ${PIECE[promo]} um` : ''].filter(Boolean).join(' ');
    }
  }
  return text + (mate ? ', Schachmatt' : check ? ', Schach' : '');
}

/** Ansagen, falls das Gerät es kann (deutsche Stimme bevorzugt); gibt false zurück, wenn es keine Sprachausgabe gibt */
export function speak(text) {
  const ss = typeof window !== 'undefined' ? window.speechSynthesis : null;
  if (!ss || !text) return false;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    const v = ss.getVoices().find((x) => x.lang?.toLowerCase().startsWith('de'));
    if (v) u.voice = v;
    u.rate = 1.05;
    ss.cancel(); ss.speak(u);
    return true;
  } catch { return false; }
}
export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
