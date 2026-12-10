// Einstieg: Hash-Router mit Seitenübergängen, Tab-Leiste, Service Worker.
import { renderHome, renderGames, renderStats, renderSettings, renderTraining } from './views/misc.js';
import { renderSetup, renderGame } from './views/play.js';
import { renderReview } from './views/review.js';
import { renderPuzzles } from './views/puzzles.js';
import { renderMistakes, dueMistakes } from './views/mistakes.js';
import { renderOpeningList, renderOpeningTrainer, dueOpenings } from './views/openings.js';
import { renderEndgameList, renderEndgame } from './views/endgames.js';
import { renderAnalysisBoard } from './views/analysisBoard.js';
import { renderLessonList, renderLesson } from './views/lessons.js';
import { renderThreats } from './views/threats.js';
import { renderClassicsList, renderClassic } from './views/classics.js';
import { renderVision } from './views/vision.js';
import { renderProgram, renderPlacement, maybeShowWeeklyReport } from './views/program.js';
import { renderCalc } from './views/calc.js';
import { renderRepertoire, renderRepertoireTrain } from './views/repertoire.js';
import { renderTrapList, renderTrapDetail, renderTrapTrainer } from './views/traps.js';
import { renderPath, renderPathExam } from './views/path.js';
import { renderExplorer, renderMasterGame } from './views/explorer.js';
import { getEngine } from './engine.js';
import { h, icon, applyTheme } from './ui.js';
import { initStorage } from './storage.js';
import { setupUpdates, showWhatsNew } from './update.js';
import { setupSync } from './sync.js';
import { initFullEngine } from './fullengine.js';

// [Muster, Renderer, Tab, Tab-Leiste sichtbar]
const routes = [
  [/^$/, renderHome, 'home', true],
  [/^play$/, renderSetup, 'play', true],
  [/^game$/, renderGame, 'play', false],
  [/^review\/(.+)$/, renderReview, 'train', false],
  [/^puzzles(?:\/(\w+))?$/, (r, t) => renderPuzzles(r, 'rated', t || 'all'), 'puzzles', true],
  [/^rush$/, (r) => renderPuzzles(r, 'rush'), 'puzzles', false],
  [/^train$/, renderTraining, 'train', true],
  [/^lessons$/, renderLessonList, 'train', true],
  [/^threats$/, renderThreats, 'train', false],
  [/^classics$/, renderClassicsList, 'train', true],
  [/^vision$/, renderVision, 'train', false],
  [/^program$/, renderProgram, 'train', true],
  [/^calc$/, renderCalc, 'train', false],
  [/^repertoire$/, renderRepertoire, 'train', true],
  [/^repertoire\/train$/, renderRepertoireTrain, 'train', false],
  [/^explorer$/, renderExplorer, 'train', false],
  [/^master\/(\d+)(?:\/(\d+))?$/, renderMasterGame, 'train', false],
  [/^path$/, renderPath, 'train', true],
  [/^path\/exam\/(\w+)$/, renderPathExam, 'train', false],
  [/^traps$/, renderTrapList, 'train', true],
  [/^trap\/([\w-]+)$/, renderTrapDetail, 'train', true],
  [/^trap\/([\w-]+)\/(set|avoid)$/, renderTrapTrainer, 'train', false],
  [/^program\/test$/, renderPlacement, 'train', false],
  [/^classic\/(.+)$/, renderClassic, 'train', false],
  [/^lesson\/(.+)$/, renderLesson, 'train', false],
  [/^mistakes(?:\/(\w+))?$/, (r, m) => renderMistakes(r, m || null), 'train', false],
  [/^openings$/, renderOpeningList, 'train', true],
  [/^opening\/(.+)$/, renderOpeningTrainer, 'train', false],
  [/^endgames$/, renderEndgameList, 'train', true],
  [/^endgame\/(.+)$/, renderEndgame, 'train', false],
  [/^analysis(?:\/(.+))?$/, (r, fen) => renderAnalysisBoard(r, fen ? decodeURIComponent(fen) : null), 'train', false],
  [/^games$/, renderGames, 'train', true],
  [/^stats$/, renderStats, 'stats', true],
  [/^settings$/, renderSettings, 'home', true],
];

const TABS = [
  ['home', '#/', 'home', 'Start'],
  ['play', '#/play', 'knight', 'Spielen'],
  ['puzzles', '#/puzzles', 'puzzle', 'Puzzles'],
  ['train', '#/train', 'dumbbell', 'Training'],
  ['stats', '#/stats', 'chart', 'Statistik'],
];

const root = document.getElementById('app');
const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navigation' });
document.body.append(tabbar);
let cleanup = null;

// Zusätzliche Einträge der Seitenleiste (nur auf großen Bildschirmen sichtbar)
const NAV_EXTRA = [
  ['#/path', 'flag', 'Stufen-Pfad'],
  ['#/lessons', 'cap', 'Lektionen'],
  ['#/explorer', 'search', 'Explorer'],
  ['#/analysis', 'flask', 'Analyse'],
  ['#/games', 'library', 'Meine Partien'],
];

function drawTabs(active) {
  const due = dueMistakes().length + dueOpenings().length;
  const path = location.hash.replace(/^#\/?/, '');
  const ALIAS = { lesson: 'lessons', master: 'explorer', review: 'games' };
  const first = path.split('/')[0];
  const extraActive = (href) => path && href.slice(2) === (ALIAS[first] || first);
  tabbar.replaceChildren(
    h('a', { class: 'nav-logo', href: '#/' }, h('span', { class: 'logo' }, icon('knight', 18)), h('span', {}, 'Schachtrainer')),
    ...TABS.map(([id, href, ic, label]) => h('a', { class: 'tab' + (id === active && !NAV_EXTRA.some(([hr]) => extraActive(hr)) ? ' active' : ''), href },
      icon(ic, 22), h('span', {}, label), id === 'train' && due ? h('span', { class: 'dot' }, due) : null)),
    h('div', { class: 'nav-sep' }),
    ...NAV_EXTRA.map(([href, ic, label]) => h('a', { class: 'tab nav-extra' + (extraActive(href) ? ' active' : ''), href }, icon(ic, 20), h('span', {}, label))),
    h('a', { class: 'tab nav-extra nav-settings' + (path === 'settings' ? ' active' : ''), href: '#/settings' }, icon('settings', 20), h('span', {}, 'Einstellungen')));
}

function render() {
  const path = location.hash.replace(/^#\/?/, '');
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.onkeydown = null;
  for (const [re, fn, tab, showTabs] of routes) {
    const m = path.match(re);
    if (!m) continue;
    root.replaceChildren();
    root.classList.remove('view-enter');
    document.body.classList.toggle('no-tabs', !showTabs);
    drawTabs(tab);
    const c = fn(root, ...m.slice(1));
    cleanup = typeof c === 'function' ? c : null;
    window.scrollTo(0, 0);
    if (!document.startViewTransition) { void root.offsetWidth; root.classList.add('view-enter'); }
    return;
  }
  location.hash = '#/';
}

function route() {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(render);
  else render();
}

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
await initStorage();
await initFullEngine(); // starke Engine vorhanden? (vor dem ersten getEngine('analysis'))
window.addEventListener('hashchange', route);
render();
// Engine früh im Hintergrund laden
setTimeout(() => getEngine(), 300);

setupUpdates();
// Fortschritt mit dem eigenen Server abgleichen; bei neuen Daten die Ansicht auffrischen
// (nicht mitten in einer Partie oder Aufgabe)
setupSync(() => {
  const r = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (['', 'stats', 'train', 'program', 'path', 'lessons', 'games', 'settings', 'traps', 'repertoire', 'mistakes', 'openings', 'endgames'].includes(r)) render();
});
showWhatsNew();
maybeShowWeeklyReport();
