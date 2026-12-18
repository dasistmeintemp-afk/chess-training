// Einstieg: Hash-Router mit Seitenübergängen, Tab-Leiste, Service Worker.
import { renderHome, renderTraining } from './views/home.js';
import { renderGames } from './views/games.js';
import { renderStats } from './views/stats.js';
import { renderSettings, renderAccount } from './views/settings.js';
import { renderSetup, renderGame, shownGame } from './views/play.js';
import { renderReview } from './views/review.js';
import { renderPuzzles } from './views/puzzles.js';
import { renderMistakes, dueMistakes } from './views/mistakes.js';
import { renderOpeningList, renderOpeningTrainer, dueOpenings } from './views/openings.js';
import { renderEndgameList, renderEndgame } from './views/endgames.js';
import { renderAnalysisBoard } from './views/analysisBoard.js';
import { renderLessonList, renderLesson, renderBasics } from './views/lessons.js';
import { renderThreats } from './views/threats.js';
import { renderClassicsList, renderClassic } from './views/classics.js';
import { renderVision } from './views/vision.js';
import { renderProgram, renderPlacement, maybeShowWeeklyReport } from './views/program.js';
import { renderCalc } from './views/calc.js';
import { renderRepertoire, renderRepertoireTrain } from './views/repertoire.js';
import { renderTrapList, renderTrapDetail, renderTrapTrainer } from './views/traps.js';
import { renderPath, renderPathExam } from './views/path.js';
import { renderWoodpecker, renderWoodpeckerRun } from './views/woodpecker.js';
import { renderLeaderboard, renderAdmin, renderJoin, renderPrivacy, renderFriends } from './views/family.js';
import { renderTournament } from './views/tournaments.js';
import { renderExplorer, renderMasterGame } from './views/explorer.js';
import { renderOnline, renderOnlineGame } from './views/online.js';
import { renderLocalSetup, renderLocalGame } from './views/local.js';
import { renderTasks, renderTask, openTaskCount, refreshTasks } from './views/tasks.js';
import { renderGroupProgress } from './views/progress.js';
import { renderOnlineStats, renderDuel } from './views/onlinestats.js';
import { renderCounters, renderCounter } from './views/counters.js';
import { watchOnline, onOnlineChange, onlinePending } from './online.js';
import { getEngine } from './engine.js';
import { h, icon, applyTheme, toast, preloadSounds, sound } from './ui.js';
import { animateView, placeIndicator, initMotion } from './motion.js';
import { openPalette, initPalette } from './palette.js';
import { initSelects } from './select.js';
import { initShortcuts } from './shortcuts.js';
import { initCelebrations } from './celebrate.js';
import { refreshPush } from './notify.js';
import { initStorage, store } from './storage.js';
import { setupUpdates, showWhatsNew } from './update.js';
import { setupSync, onSyncChange, syncState } from './sync.js';
import { checkServerEngine } from './serverengine.js';
import { setupServerAnalyses } from './serveranalysis.js';
import { dueReviews } from './puzzlereview.js';
import { initFullEngine } from './fullengine.js';

// [Muster, Renderer, Tab, Tab-Leiste sichtbar]
/** @type {[RegExp, Function, string, boolean][]} Pfad-Muster, Ansicht, aktiver Tab, Tab-Leiste zeigen */
const routes = [
  [/^$/, renderHome, 'home', true],
  [/^play(?:\?.*)?$/, renderSetup, 'play', true],
  [/^game$/, renderGame, 'play', false],
  [/^zuzweit$/, renderLocalSetup, 'play', true],
  [/^zuzweit\/partie$/, renderLocalGame, 'play', false],
  [/^aufgaben$/, renderTasks, 'friends', true],
  [/^aufgabe\/([0-9a-f]{16})$/, renderTask, 'friends', false],
  [/^fortschritt\/([0-9a-f]{12})$/, renderGroupProgress, 'friends', true],
  [/^online$/, renderOnline, 'play', true],
  [/^online\/statistik$/, renderOnlineStats, 'play', true],
  [/^duell\/([0-9a-f]{16})$/, renderDuel, 'play', true],
  [/^online\/([0-9a-f]{16})$/, renderOnlineGame, 'play', false],
  [/^review\/(.+)$/, renderReview, 'train', false],
  [/^puzzles(?:\/(\w+))?$/, (r, t) => renderPuzzles(r, 'rated', t || 'all'), 'puzzles', true],
  [/^rush$/, (r) => renderPuzzles(r, 'rush'), 'puzzles', false],
  [/^train$/, renderTraining, 'train', true],
  [/^lessons$/, renderLessonList, 'train', true],
  [/^basics$/, renderBasics, 'train', true],
  [/^threats$/, renderThreats, 'train', false],
  [/^classics$/, renderClassicsList, 'train', true],
  [/^vision$/, renderVision, 'train', false],
  [/^program$/, renderProgram, 'train', true],
  [/^calc$/, renderCalc, 'train', false],
  [/^repertoire$/, renderRepertoire, 'train', true],
  [/^repertoire\/train$/, renderRepertoireTrain, 'train', false],
  [/^explorer$/, renderExplorer, 'train', false],
  [/^master\/(\d+)(?:\/(\d+))?$/, renderMasterGame, 'train', false],
  [/^rangliste$/, renderLeaderboard, 'friends', true],
  [/^freunde$/, renderFriends, 'friends', true],
  [/^turnier\/([0-9a-f]{16})$/, renderTournament, 'friends', true],
  [/^verwaltung$/, renderAdmin, 'home', true],
  [/^datenschutz$/, renderPrivacy, 'home', true],
  [/^beitreten(?:\?(.*))?$/, renderJoin, 'home', true],
  [/^woodpecker$/, renderWoodpecker, 'train', true],
  [/^woodpecker\/run$/, renderWoodpeckerRun, 'train', false],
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
  [/^konter$/, renderCounters, 'train', true],
  [/^konter\/(k-[\w-]+)$/, renderCounter, 'train', false],
  [/^opening\/(.+)$/, renderOpeningTrainer, 'train', false],
  [/^endgames$/, renderEndgameList, 'train', true],
  [/^endgame\/(.+)$/, renderEndgame, 'train', false],
  [/^analysis(?:\/(.+))?$/, (r, fen) => renderAnalysisBoard(r, fen ? decodeURIComponent(fen) : null), 'train', false],
  [/^games$/, renderGames, 'train', true],
  [/^stats$/, renderStats, 'stats', true],
  [/^settings$/, renderSettings, 'home', true],
  [/^konto$/, renderAccount, 'home', true],
];

const TABS = [
  ['home', '#/', 'home', 'Start'],
  ['play', '#/play', 'knight', 'Spielen'],
  ['puzzles', '#/puzzles', 'puzzle', 'Puzzles'],
  ['train', '#/train', 'dumbbell', 'Training'],
  ['friends', '#/freunde', 'users', 'Freunde'],
];

const root = document.getElementById('app');
const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Navigation' });
document.body.append(tabbar);
let cleanup = null;
let lastTab = 'home';

// Zusätzliche Einträge der Seitenleiste (nur auf großen Bildschirmen sichtbar)
const NAV_EXTRA = [
  ['#/path', 'flag', 'Stufen-Pfad'],
  ['#/lessons', 'cap', 'Lektionen'],
  ['#/explorer', 'search', 'Explorer'],
  ['#/analysis', 'flask', 'Analyse'],
  ['#/games', 'library', 'Meine Partien'],
  ['#/stats', 'chart', 'Statistik'],
];

function drawTabs(active) {
  const due = dueMistakes().length + dueOpenings().length;
  const duePuzzles = dueReviews().length;
  const dueOnline = onlinePending() + openTaskCount();
  const path = location.hash.replace(/^#\/?/, '');
  const ALIAS = { lesson: 'lessons', master: 'explorer', review: 'games' };
  const first = path.split('/')[0];
  const extraActive = (href) => path && href.slice(2) === (ALIAS[first] || first);
  const pinned = localStorage.getItem('sct.navPinned') === '1';
  document.body.classList.toggle('nav-pinned', pinned);
  tabbar.replaceChildren(
    h('a', { class: 'nav-logo', href: '#/' }, h('span', { class: 'logo' }, icon('knight', 18)), h('span', { class: 'nav-text' }, 'CoaChess')),
    h('button', { class: 'tab nav-extra nav-search', type: 'button', onclick: openPalette, title: 'Suchen (Strg+K)' }, icon('search', 20), h('span', { class: 'nav-text' }, 'Suchen'), h('kbd', { class: 'nav-kbd' }, navigator.platform?.startsWith('Mac') ? '⌘K' : 'Strg K')),
    ...TABS.map(([id, href, ic, label]) => h('a', { class: 'tab' + (id === active && !NAV_EXTRA.some(([hr]) => extraActive(hr)) ? ' active' : ''), href, title: label },
      icon(ic, 22), h('span', { class: 'nav-text' }, label), id === 'train' && due ? h('span', { class: 'dot' }, due) : id === 'friends' && dueOnline ? h('span', { class: 'dot' }, dueOnline) : id === 'puzzles' && duePuzzles ? h('span', { class: 'dot' }, duePuzzles) : null)),
    h('div', { class: 'nav-sep' }, h('span', { class: 'nav-text' }, 'Mehr')),
    ...NAV_EXTRA.map(([href, ic, label]) => h('a', { class: 'tab nav-extra' + (extraActive(href) ? ' active' : ''), href, title: label }, icon(ic, 20), h('span', { class: 'nav-text' }, label))),
    h('a', { class: 'tab nav-extra nav-settings' + (path === 'settings' ? ' active' : ''), href: '#/settings', title: 'Einstellungen' }, icon('settings', 20), h('span', { class: 'nav-text' }, 'Einstellungen')),
    h('button', { class: 'tab nav-extra nav-pin', type: 'button', title: pinned ? 'Menü einklappen' : 'Menü fest aufklappen',
      onclick: () => { localStorage.setItem('sct.navPinned', pinned ? '0' : '1'); drawTabs(active); } },
    icon('sidebar', 20), h('span', { class: 'nav-text' }, pinned ? 'Einklappen' : 'Fest aufklappen')));
  placeIndicator(tabbar);
}

/** Kopfzeile am Computer: Wertungen, Hell/Dunkel und Profil (auf dem Handy ausgeblendet). */
function decorateTopbar() {
  const bar = root.querySelector('.topbar');
  if (!bar || bar.querySelector('.top-actions')) return;
  const dark = document.documentElement.dataset.theme !== 'light';
  const pr = store.playerRating();
  const ps = store.puzzleState();
  const me = syncState();
  const actions = h('div', { class: 'top-actions' },
    h('a', { class: 'rating-chip', href: '#/stats', 'data-tip': 'Deine Wertungen – zur Statistik' },
      h('span', {}, icon('trophy', 15), pr.games ? pr.r : '–'), h('span', {}, icon('puzzle', 15), ps.rating)),
    h('button', { class: 'icon-btn theme-toggle', type: 'button', 'aria-label': dark ? 'Hell' : 'Dunkel', 'data-tip': dark ? 'Heller Modus' : 'Dunkler Modus',
      onclick: () => {
        const go = () => { store.saveSettings({ ...store.settings(), appearance: dark ? 'light' : 'dark' }); applyTheme(); root.querySelector('.top-actions')?.remove(); decorateTopbar(); };
        if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(go); else go();
      } }, icon(dark ? 'sun' : 'moon', 20)),
    h('a', { class: 'me-chip', href: me.token ? '#/konto' : '#/settings', 'data-tip': me.token ? `Angemeldet als ${me.name}` : 'Einstellungen' },
      h('span', { class: 'me-av' }, me.name ? me.name.slice(0, 1).toUpperCase() : icon('user', 16))));
  bar.append(actions);
  // Brett-Seiten: Fokus-Modus (Z) – nur Brett, Uhren, Zugliste und Steuerung
  if (root.querySelector('.game-layout')) {
    actions.prepend(h('button', { class: 'icon-btn focus-toggle', type: 'button', 'data-key': 'z', 'aria-label': 'Fokus-Modus', 'data-tip': 'Fokus-Modus: alles außer dem Brett ausblenden', onclick: toggleFocus }, icon('eye', 20)));
  }
}

/** Fokus-Modus an/aus; beim Seitenwechsel endet er von selbst. */
function toggleFocus() {
  const on = !document.body.classList.contains('focus-mode');
  document.body.classList.toggle('focus-mode', on);
  document.querySelector('.focus-exit')?.remove();
  if (on) document.body.append(h('button', { class: 'focus-exit', type: 'button', 'data-key': 'z', 'data-tip': 'Fokus-Modus beenden', onclick: toggleFocus }, icon('eye', 16), 'Fokus', h('kbd', {}, 'Z')));
  window.dispatchEvent(new Event('resize'));
}

/** Einstellungen am Computer: Inhaltsverzeichnis links, das beim Scrollen mitläuft. */
function settingsToc() {
  const page = root.querySelector('.settings-page');
  if (!page) return;
  const titles = [...page.querySelectorAll(':scope > .section-title')];
  const links = titles.map((t, i) => {
    t.id = `set-${i}`;
    return h('a', { href: `#/settings`, class: i ? '' : 'on', onclick: (e) => { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, t.textContent);
  });
  page.prepend(h('nav', { class: 'settings-toc' }, h('div', { class: 'eyebrow' }, 'Einstellungen'), links));
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { const i = titles.indexOf(e.target); links.forEach((l, j) => l.classList.toggle('on', j === i)); }
  }, { rootMargin: '-10% 0px -75% 0px' });
  titles.forEach((t) => io.observe(t));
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
    try {
      lastTab = tab;
      drawTabs(tab);
      const c = fn(root, ...m.slice(1));
      cleanup = typeof c === 'function' ? c : null;
    } catch (e) {
      // Fehlergrenze: statt einer leeren Seite einen Ausweg anbieten
      console.error('Ansicht', path, e);
      root.replaceChildren(h('main', { class: 'page' }, h('section', { class: 'card' },
        h('h3', {}, icon('alert', 20), 'Hier ist etwas schiefgegangen'),
        h('p', { class: 'muted small' }, `Die Ansicht konnte nicht geladen werden (${e.message}). Deine Daten sind nicht betroffen.`),
        h('div', { class: 'row-btns' }, h('a', { class: 'btn primary', href: '#/' }, 'Zur Startseite'), h('button', { class: 'btn', onclick: () => location.reload() }, 'Neu laden')))));
    }
    window.scrollTo(0, 0);
    if (!document.startViewTransition) { void root.offsetWidth; root.classList.add('view-enter'); }
    if (document.body.classList.contains('focus-mode')) toggleFocus();
    decorateTopbar();
    settingsToc();
    animateView(root);
    return;
  }
  location.hash = '#/';
}

function route() {
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const t = document.startViewTransition(render);
    // bei schnellem Wechsel bricht der Browser den vorigen Übergang ab – das ist harmlos
    for (const p of [t.ready, t.finished, t.updateCallbackDone]) p?.catch(() => {});
  } else render();
}

// Unerwartete Fehler sichtbar machen, ohne den Nutzer mit Meldungen zu überschwemmen
let lastErrorToast = 0;
const reportError = (msg) => {
  if (Date.now() - lastErrorToast < 10000) return;
  lastErrorToast = Date.now();
  toast(msg, 4000);
};
addEventListener('error', (e) => { console.error(e.error || e.message); if (e.error) reportError('Ein Fehler ist aufgetreten – falls etwas hängt, bitte die Seite wechseln.'); });
addEventListener('unhandledrejection', (e) => {
  // harmlos: abgebrochene Seitenübergänge und Abbrüche durch Seitenwechsel
  if (['AbortError', 'InvalidStateError'].includes(e.reason?.name) || /Transition was skipped/.test(String(e.reason?.message || e.reason))) return;
  console.error(e.reason);
  reportError('Ein Fehler ist aufgetreten – falls etwas hängt, bitte die Seite wechseln.');
});
addEventListener('engine-problem', (e) => reportError(/** @type {CustomEvent} */ (e).detail));
addEventListener('storage-full', () => reportError('Der Speicher ist voll – alte Partien löschen (Meine Partien) oder ein Backup exportieren.'));

initMotion();
initSelects();
initShortcuts();
initCelebrations();
addEventListener('resize', () => placeIndicator(tabbar));
initPalette();
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
await initStorage();
// Erster Start auf diesem Gerät: Willkommenskarte auf der Startseite zeigen (bis „Verstanden“)
if (!localStorage.getItem('sct.seenVersion')) localStorage.setItem('schachtrainer.welcome', '1');
// einmalig: die frühere Standard-Analysetiefe 15 wird zu „Automatisch“ (eigene Wahl bleibt erhalten)
{ const st = store.settings(); if (!st.depthMigrated) store.saveSettings({ ...st, depthMigrated: true, analysisDepth: st.analysisDepth === 15 ? 0 : st.analysisDepth }); }
await initFullEngine(); // starke Engine vorhanden? (vor dem ersten getEngine('analysis'))
// Server-Engine: beim Start, nach An-/Abmeldung und wenn das Netz zurück ist nachfragen
checkServerEngine();
onSyncChange(() => checkServerEngine(true));
addEventListener('online', () => checkServerEngine(true));
// Partieanalysen vom Server abholen (laufen dort im Hintergrund, auch bei geschlossener App)
setupServerAnalyses();
addEventListener('server-analyses', (e) => {
  const { taken, mistakes } = /** @type {CustomEvent} */ (e).detail;
  toast(`${taken} ${taken === 1 ? 'Partie' : 'Partien'} vom Server analysiert${mistakes ? ` · ${mistakes} Fehler ins Fehler-Training übernommen` : ''}`, 3500);
});
window.addEventListener('hashchange', route);
render();
// Engine früh im Hintergrund laden
setTimeout(() => getEngine(), 300);
// Klänge laden, sobald der Nutzer das erste Mal tippt (vorher erlaubt der Browser kein Audio)
addEventListener('pointerdown', () => preloadSounds(), { once: true });

setupUpdates();
// Fortschritt mit dem eigenen Server abgleichen; bei neuen Daten die Ansicht auffrischen
// (nicht mitten in einer Partie oder Aufgabe)
setupSync(() => {
  const r = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (r === 'game') {
    // laufende Partie wurde auf einem anderen Gerät weitergespielt -> neu laden
    const cur = store.currentGame();
    if (cur && !cur.result && (cur.id !== shownGame.id || cur.moves.length !== shownGame.n)) render();
    return;
  }
  if (['', 'stats', 'freunde', 'train', 'program', 'path', 'lessons', 'games', 'settings', 'traps', 'repertoire', 'mistakes', 'openings', 'endgames'].includes(r)) render();
});
// Benachrichtigungen: Abo beim Server auffrischen; Klick auf eine Meldung öffnet die passende Seite
refreshPush();
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.type === 'open' && e.data.url) location.href = e.data.url; });
// Aufgaben der Familie: offene Aufgaben auf dem Freunde-Tab zählen (beim Start, alle 5 Minuten, beim Zurückkehren)
const syncTasks = () => refreshTasks().then(() => drawTabs(lastTab)).catch(() => {});
syncTasks();
setInterval(() => { if (!document.hidden) syncTasks(); }, 5 * 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncTasks(); });
// Online-Partien: Herausforderungen und „Du bist am Zug“ im Hintergrund beobachten
let lastPending = 0;
onOnlineChange(() => {
  drawTabs(lastTab);
  const n = onlinePending();
  if (n !== lastPending && location.hash.replace(/^#\/?/, '') === '') render(); // Startseite: Hinweis „Du bist am Zug“
  lastPending = n;
});
// Online-Meldungen als Hinweis (mit Signalton bei neuen Herausforderungen); die offene Partie meldet sich selbst
watchOnline({
  show: ({ text, alert }) => { if (alert) sound.notify(); toast(text, 4000); },
  openId: () => /^#\/online\/([\w-]+)$/.exec(location.hash)?.[1] || null,
});
showWhatsNew();
maybeShowWeeklyReport();
// Android-App: erfolgreichen Start melden (sonst kehrt die App nach 3 Fehlstarts zur vorigen Version zurück)
setTimeout(() => { try { window.AndroidApp?.confirmStarted?.(); } catch { /* ältere App */ } }, 2000);
