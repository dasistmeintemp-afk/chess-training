// Einstieg: Hash-Router mit Seitenübergängen, Tab-Leiste, Service Worker.
// Die Seiten (js/views) werden erst beim Öffnen geladen – der Start bleibt schlank.
import { shownGame } from './game.js';
import { dueMistakes, dueOpenings, openTaskCount, refreshTasks } from './due.js';
import { loadProgram, weekProgress } from './program.js';
import { prefetchPuzzles } from './puzzles.js';
import { DAILY_MIN, DAILY_MAX, flushCompetitions } from './competitions.js';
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
import { setupSync, onSyncChange, syncState, signalAway } from './sync.js';
import { checkServerEngine } from './serverengine.js';
import { setupServerAnalyses } from './serveranalysis.js';
import { dueReviews } from './puzzlereview.js';
import { initFullEngine } from './fullengine.js';

/** Geladene Seiten-Module (der Browser lädt jedes nur einmal) */
const loadView = (mod) => import(`./views/${mod}.js`);
let renderSeq = 0; // zählt Seitenwechsel: eine langsam geladene Seite zeichnet nicht über eine neuere
/**
 * Seite erst beim Aufruf laden. Gibt die Aufräumfunktion der Seite zurück (oder null, wenn inzwischen gewechselt wurde).
 * @param {string} mod  Datei in js/views
 * @param {string} name  exportierte Render-Funktion
 * @returns {(root: HTMLElement, ...args: any[]) => Promise<any>}
 */
const view = (mod, name) => async (root, ...args) => {
  const seq = renderSeq;
  const m = await loadView(mod);
  if (seq !== renderSeq) return null;
  return m[name](root, ...args);
};

// [Muster, Renderer, Tab, Tab-Leiste sichtbar]
/** @type {[RegExp, Function, string, boolean][]} Pfad-Muster, Ansicht, aktiver Tab, Tab-Leiste zeigen */
const routes = [
  [/^$/, view('home', 'renderHome'), 'home', true],
  [/^play(?:\?.*)?$/, view('play', 'renderSetup'), 'play', true],
  [/^game$/, view('play', 'renderGame'), 'play', false],
  [/^zuzweit$/, view('local', 'renderLocalSetup'), 'play', true],
  [/^zuzweit\/partie$/, view('local', 'renderLocalGame'), 'play', false],
  [/^aufgaben$/, view('tasks', 'renderTasks'), 'friends', true],
  [/^aufgabe\/([0-9a-f]{16})$/, view('tasks', 'renderTask'), 'friends', false],
  [/^fortschritt\/([0-9a-f]{12})$/, view('progress', 'renderGroupProgress'), 'friends', true],
  [/^online$/, view('online', 'renderOnline'), 'play', true],
  [/^online\/statistik$/, view('onlinestats', 'renderOnlineStats'), 'play', true],
  [/^duell\/([0-9a-f]{16})$/, view('onlinestats', 'renderDuel'), 'play', true],
  [/^online\/([0-9a-f]{16})$/, view('online', 'renderOnlineGame'), 'play', false],
  [/^review\/(.+)$/, view('review', 'renderReview'), 'train', false],
  [/^puzzles(?:\/(\w+))?$/, (r, t) => view('puzzles', 'renderPuzzles')(r, 'rated', t || 'all'), 'puzzles', true],
  [/^tagespuzzle$/, view('daily', 'renderDaily'), 'puzzles', false],
  [/^puzzleduelle$/, view('duels', 'renderDuels'), 'friends', true],
  [/^puzzleduell\/([0-9a-f]{16})$/, view('duels', 'renderPuzzleDuel'), 'friends', false],
  [/^rush$/, (r) => view('puzzles', 'renderPuzzles')(r, 'rush'), 'puzzles', false],
  [/^coach(?:\?(.*))?$/, view('coachtalk', 'renderCoachTalk'), 'coach', true],
  [/^leitplan$/, view('leitplan', 'renderLeitplan'), 'train', true],
  [/^sicherheitscheck$/, view('safetycheck', 'renderSafetyCheck'), 'train', false],
  [/^wochenberichte(?:\?(.*))?$/, view('weeks', 'renderWeeks'), 'train', true],
  [/^studien$/, view('studies', 'renderStudies'), 'train', true],
  [/^studie\/geteilt\/([0-9a-z]{6,24})\/(\d+)$/, view('studies', 'renderSharedStudy'), 'train', false],
  [/^studie\/([0-9a-z]{6,24})\/(\d+)$/, view('studies', 'renderStudyBoard'), 'train', false],
  [/^kandidaten$/, view('candidates', 'renderCandidates'), 'train', false],
  [/^train$/, view('home', 'renderTraining'), 'train', true],
  [/^lessons$/, view('lessons', 'renderLessonList'), 'train', true],
  [/^basics$/, view('lessons', 'renderBasics'), 'train', true],
  [/^threats$/, view('threats', 'renderThreats'), 'train', false],
  [/^classics$/, view('classics', 'renderClassicsList'), 'train', true],
  [/^vision$/, view('vision', 'renderVision'), 'train', false],
  [/^program$/, view('program', 'renderProgram'), 'train', true],
  [/^calc$/, view('calc', 'renderCalc'), 'train', false],
  [/^repertoire$/, view('repertoire', 'renderRepertoire'), 'train', true],
  [/^repertoire\/train$/, view('repertoire', 'renderRepertoireTrain'), 'train', false],
  [/^explorer$/, view('explorer', 'renderExplorer'), 'train', false],
  [/^master\/(\d+)(?:\/(\d+))?$/, view('explorer', 'renderMasterGame'), 'train', false],
  [/^rangliste$/, view('family', 'renderLeaderboard'), 'friends', true],
  [/^freunde$/, view('family', 'renderFriends'), 'friends', true],
  [/^turnier\/([0-9a-f]{16})$/, view('tournaments', 'renderTournament'), 'friends', true],
  [/^verwaltung$/, view('family', 'renderAdmin'), 'home', true],
  [/^datenschutz$/, view('family', 'renderPrivacy'), 'home', true],
  [/^beitreten(?:\?(.*))?$/, view('family', 'renderJoin'), 'home', true],
  [/^woodpecker$/, view('woodpecker', 'renderWoodpecker'), 'train', true],
  [/^woodpecker\/run$/, view('woodpecker', 'renderWoodpeckerRun'), 'train', false],
  [/^path$/, view('path', 'renderPath'), 'train', true],
  [/^path\/exam\/(\w+)$/, view('path', 'renderPathExam'), 'train', false],
  [/^traps$/, view('traps', 'renderTrapList'), 'train', true],
  [/^trap\/([\w-]+)$/, view('traps', 'renderTrapDetail'), 'train', true],
  [/^trap\/([\w-]+)\/(set|avoid)$/, view('traps', 'renderTrapTrainer'), 'train', false],
  [/^program\/test$/, view('program', 'renderPlacement'), 'train', false],
  [/^classic\/(.+)$/, view('classics', 'renderClassic'), 'train', false],
  [/^lesson\/([\w-]+)\/uebung$/, view('lessonpractice', 'renderLessonPractice'), 'train', false],
  [/^lesson\/(.+)$/, view('lessons', 'renderLesson'), 'train', false],
  [/^mistakes(?:\/(\w+))?$/, (r, m) => view('mistakes', 'renderMistakes')(r, m || null), 'train', false],
  [/^openings$/, view('openings', 'renderOpeningList'), 'train', true],
  [/^konter$/, view('counters', 'renderCounters'), 'train', true],
  [/^konter\/(k-[\w-]+)$/, view('counters', 'renderCounter'), 'train', false],
  [/^opening\/(.+)$/, view('openings', 'renderOpeningTrainer'), 'train', false],
  [/^endgames$/, view('endgames', 'renderEndgameList'), 'train', true],
  [/^endgame\/(.+)$/, view('endgames', 'renderEndgame'), 'train', false],
  [/^analysis(?:\/(.+))?$/, (r, fen) => view('analysisBoard', 'renderAnalysisBoard')(r, fen ? decodeURIComponent(fen) : null), 'train', false],
  [/^games$/, view('games', 'renderGames'), 'train', true],
  [/^stats$/, view('stats', 'renderStats'), 'stats', true],
  [/^prinzipien(?:\?(.*))?$/, view('principles', 'renderPrinciples'), 'train', true],
  [/^settings$/, view('settings', 'renderSettings'), 'settings', true],
  [/^konto$/, view('settings', 'renderAccount'), 'settings', true],
];

const TABS = [
  ['home', '#/', 'home', 'Start'],
  ['play', '#/play', 'knight', 'Spielen'],
  ['puzzles', '#/puzzles', 'puzzle', 'Puzzles'],
  ['train', '#/train', 'dumbbell', 'Training'],
  ['coach', '#/coach', 'sparkles', 'Coach'],
  ['friends', '#/freunde', 'users', 'Freunde'],
  ['settings', '#/settings', 'settings', 'Einstellungen'],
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
    ...TABS.map(([id, href, ic, label]) => h('a', { class: 'tab' + (id === 'settings' ? ' tab-settings' : '') + (id === active && !NAV_EXTRA.some(([hr]) => extraActive(hr)) ? ' active' : ''), href, title: label, 'aria-label': label },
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

async function render() {
  const path = location.hash.replace(/^#\/?/, '');
  const seq = ++renderSeq;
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
      const c = await fn(root, ...m.slice(1));
      if (seq !== renderSeq) { if (typeof c === 'function') try { c(); } catch { /* egal */ } return; } // inzwischen weiter
      cleanup = typeof c === 'function' ? c : null;
    } catch (e) {
      if (seq !== renderSeq) return;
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
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncTasks(); else signalAway(); });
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
// Wochenbericht des Trainingsprogramms: die Seite nur laden, wenn wirklich einer ansteht
{ const p = loadProgram(); if (p?.goal) { weekProgress(p); if (loadProgram()?.pendingReport) loadView('program').then((m) => m.maybeShowWeeklyReport()).catch(() => {}); } }
// Häufige Seiten im Leerlauf vorladen, damit der erste Wechsel sofort geht
setTimeout(() => { for (const v of ['home', 'play', 'puzzles']) loadView(v).catch(() => {}); }, 2500);
// Puzzles rund um die eigene Wertung für offline bereithalten (nur abrufen; der Service Worker merkt sie sich)
setTimeout(() => {
  if (navigator.onLine === false || !navigator.serviceWorker?.controller) return;
  prefetchPuzzles(store.puzzleState().rating)
    .then(() => prefetchPuzzles((DAILY_MIN + DAILY_MAX) / 2, (DAILY_MAX - DAILY_MIN) / 2)) // Tagespuzzle auch offline
    .catch(() => {});
}, 4000);
// Tagespuzzle- und Duell-Ergebnisse, die offline entstanden sind, nachmelden
flushCompetitions().catch(() => {});
addEventListener('online', () => { flushCompetitions().catch(() => {}); });
// Android-App: erfolgreichen Start melden (sonst kehrt die App nach 3 Fehlstarts zur vorigen Version zurück)
setTimeout(() => { try { window.AndroidApp?.confirmStarted?.(); } catch { /* ältere App */ } }, 2000);
