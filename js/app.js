// Einstieg: Hash-Router und Service-Worker-Registrierung.
import { renderHome, renderGames, renderStats, renderSettings } from './views/misc.js';
import { renderSetup, renderGame } from './views/play.js';
import { renderReview } from './views/review.js';
import { renderPuzzles } from './views/puzzles.js';
import { renderMistakes } from './views/mistakes.js';
import { renderOpeningList, renderOpeningTrainer } from './views/openings.js';
import { renderEndgameList, renderEndgame } from './views/endgames.js';
import { renderAnalysisBoard } from './views/analysisBoard.js';
import { getEngine } from './engine.js';

const routes = [
  [/^$/, renderHome],
  [/^play$/, renderSetup],
  [/^game$/, renderGame],
  [/^review\/(.+)$/, renderReview],
  [/^puzzles$/, (r) => renderPuzzles(r, 'rated')],
  [/^rush$/, (r) => renderPuzzles(r, 'rush')],
  [/^mistakes$/, renderMistakes],
  [/^openings$/, renderOpeningList],
  [/^opening\/(.+)$/, renderOpeningTrainer],
  [/^endgames$/, renderEndgameList],
  [/^endgame\/(.+)$/, renderEndgame],
  [/^analysis(?:\/(.+))?$/, (r, fen) => renderAnalysisBoard(r, fen ? decodeURIComponent(fen) : null)],
  [/^games$/, renderGames],
  [/^stats$/, renderStats],
  [/^settings$/, renderSettings],
];

const root = document.getElementById('app');
let cleanup = null;

function route() {
  const path = location.hash.replace(/^#\/?/, '');
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.onkeydown = null;
  root.innerHTML = '';
  for (const [re, fn] of routes) {
    const m = path.match(re);
    if (m) {
      const c = fn(root, ...m.slice(1));
      cleanup = typeof c === 'function' ? c : null;
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/';
}

window.addEventListener('hashchange', route);
route();
// Engine früh im Hintergrund laden
setTimeout(() => getEngine(), 300);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker nicht registriert:', e));
}
