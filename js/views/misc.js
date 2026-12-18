// Startseite, Trainings-Übersicht, Partienarchiv, Statistik, Einstellungen.
import { h, modal, toast, fmtDate, CLS, CLS_ORDER, clsBadge, COLOR_NAME, icon, avatar, applyTheme, sound, preloadSounds, loading } from '../ui.js';
import { header, accColor } from '../components.js';
import { store, localDay } from '../storage.js';
import { getBot } from '../bots.js';
import { dueMistakes } from './mistakes.js';
import { dueOpenings } from './openings.js';
import { nextLesson, lessonProgress, nextRuleLesson } from './lessons.js';
import { LESSONS, RULE_LESSONS } from '../lessons.js';
import { STAGES, stageStatus } from '../path.js';
import { achievementStatus, newAchievements } from '../achievements.js';
import { revealAchievements } from '../celebrate.js';
import { fetchLichess, fetchChessCom, saveImported, SITE_NAME } from '../gameimport.js';
import { pullAnalyses } from '../serveranalysis.js';
import { pushSupport, pushState, enablePush, disablePush } from '../notify.js';
import { pushApi } from '../sync.js';
import { APP_VERSION } from '../version.js';
import { syncState, login, logout, syncNow, checkServer, getProfile, saveProfile, exportMyData, deleteAccount, getGroups, joinGroup, leaveGroup, changePassword } from '../sync.js';
import { getEngine, canMultiThread, autoAnalysisDepth } from '../engine.js';
import { checkServerEngine } from '../serverengine.js';
import { fullEngineSupport, fullEngineStatus, downloadFullEngine, removeFullEngine, FULL_SIZE_MB } from '../fullengine.js';
import { loadProgram, weekProgress, currentStrength } from '../program.js';
import { checkForUpdate, hardReload } from '../update.js';
import { onlineState, onlinePending, opponentOf } from '../online.js';
import { countClasses, unpackAnalysis, MOTIFS } from '../analysis.js';

const tile = (href, ic, grad, title, sub, badge) => h('a', { class: 'tile', href },
  h('div', { class: 'tile-icon ' + grad }, icon(ic, 22)), h('div', { class: 'tile-title' }, title), h('div', { class: 'tile-sub' }, sub),
  badge ? h('span', { class: 'tile-badge' }, badge) : icon('next', 18, 'tile-arrow'));

/** Tagesplan aus dem Wochenplan des Trainingsprogramms (Rest der Woche auf die verbleibenden Tage verteilt). */
function programDailyItems(wp) {
  const today = store.activity()[localDay()] || {};
  const daysLeft = 7 - ((new Date().getDay() + 6) % 7);
  const items = [];
  for (const it of wp.items) {
    const remainingBeforeToday = it.target - (it.have - (today[it.kind] || 0));
    if (remainingBeforeToday <= 0) continue;
    const need = Math.max(1, Math.ceil(remainingBeforeToday / daysLeft));
    items.push({ icon: it.icon, label: it.label, href: it.href, have: today[it.kind] || 0, need, focus: wp.plan.focus.includes(it.area) });
  }
  items.sort((a, b) => (b.focus ? 1 : 0) - (a.focus ? 1 : 0));
  return items.slice(0, 6);
}

/** Persönlicher Tagesplan aus fälligen Aufgaben. */
function dailyPlan() {
  const today = store.activity()[localDay()] || {};
  const nl = nextLesson();
  const dueM = dueMistakes().length;
  const dueO = dueOpenings();
  let items = [];
  const prog = loadProgram();
  const wp = prog?.goal ? weekProgress(prog) : null;
  if (wp) items = programDailyItems(wp);
  if (!wp) {
  if (nl) items.push({ icon: 'cap', label: `Lektion: ${nl.title}`, href: `#/lesson/${nl.id}`, have: today.lesson || 0, need: 1 });
  items.push({ icon: 'puzzle', label: '5 Puzzles lösen', href: '#/puzzles', have: today.puzzle || 0, need: 5 });
  if (dueM || today.mistake) items.push({ icon: 'target', label: 'Eigene Fehler wiederholen', href: '#/mistakes', have: today.mistake || 0, need: Math.max(1, Math.min(5, dueM + (today.mistake || 0))) });
  items.push({ icon: 'alert', label: '3× „Was droht?“', href: '#/threats', have: today.threat || 0, need: 3 });
  if (dueO.length || today.opening) items.push({ icon: 'book', label: `Eröffnung wiederholen${dueO[0] ? ': ' + dueO[0].name : ''}`, href: dueO[0] ? `#/opening/${dueO[0].id}?drill` : '#/openings', have: today.opening || 0, need: 1 });
  items.push({ icon: 'knight', label: 'Eine Partie spielen', href: '#/play', have: today.game || 0, need: 1 });
  }
  if (!items.length) items.push({ icon: 'check', label: 'Wochenplan erfüllt – freies Training', href: '#/program', have: 1, need: 1 });
  const done = items.filter((i) => i.have >= i.need).length;
  const r = 20; const c = 2 * Math.PI * r;
  const ring = h('div', { class: 'plan-ring', html: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="5"/><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - done / items.length)}" transform="rotate(-90 24 24)"/></svg><span>${done}/${items.length}</span>` });
  return h('section', { class: 'card plan' },
    h('div', { class: 'plan-head' }, ring, h('div', {}, h('b', {}, done === items.length ? 'Tagesziel erreicht! 🔥' : 'Dein Tagesplan'), h('div', { class: 'muted small' }, done === items.length ? 'Stark – deine Serie wächst.' : wp ? `Aus deinem Wochenplan · Woche zu ${Math.round(wp.pct * 100)} % erledigt` : 'Kurze, abwechslungsreiche Einheiten bringen am meisten.'))),
    h('div', { class: 'plan-items' }, items.map((i) => {
      const ok = i.have >= i.need;
      return h('a', { class: 'plan-item' + (ok ? ' done' : ''), href: i.href },
        h('span', { class: 'plan-check' }, ok ? icon('check', 14) : null), icon(i.icon, 18),
        h('span', { class: 'grow' }, i.label), i.need > 1 ? h('span', { class: 'muted small' }, `${Math.min(i.have, i.need)}/${i.need}`) : null);
    })));
}

export function renderHome(root) {
  const fresh = newAchievements();
  if (fresh.length) setTimeout(() => revealAchievements(fresh), 700);
  const cur = store.currentGame();
  const due = dueMistakes().length;
  const ps = store.puzzleState();
  const streak = store.streak();
  const pr = store.playerRating();
  const games = store.games().filter((g) => !g.imported);
  const beginner = !!store.settings().beginner;
  const hour = new Date().getHours();
  const greet = hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Hallo' : 'Guten Abend';
  let hero;
  if (cur && !cur.result) {
    const bot = getBot(cur.botId);
    hero = h('div', { class: 'hero' }, h('h2', {}, 'Partie läuft'), h('p', {}, `Gegen ${bot.name} (${bot.elo}) · ${Math.ceil(cur.moves.length / 2)} Züge gespielt`),
      h('a', { class: 'btn', href: '#/game' }, icon('play', 18), 'Weiterspielen'));
  } else if (onlinePending()) {
    const os = onlineState().games;
    const myTurn = os.filter((g) => g.status === 'active' && g.turn === g.you);
    const ch = os.filter((g) => g.status === 'challenge' && !g.mine);
    const first = myTurn[0];
    hero = h('div', { class: 'hero' }, h('h2', {}, myTurn.length ? 'Du bist am Zug' : 'Neue Herausforderung'),
      h('p', {}, myTurn.length ? `Online gegen ${opponentOf(first).name}${myTurn.length > 1 ? ` und ${myTurn.length - 1} weitere Partie${myTurn.length > 2 ? 'n' : ''}` : ''}` : `${opponentOf(ch[0]).name} fordert dich heraus${ch.length > 1 ? ` (+${ch.length - 1})` : ''}`),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: myTurn.length === 1 ? `#/online/${first.id}` : '#/online' }, icon('globe', 18), myTurn.length ? 'Weiterspielen' : 'Ansehen'), h('a', { class: 'btn glass', href: '#/play' }, 'Neue Partie')));
  } else if (beginner) {
    hero = beginnerHero();
  } else if (due) {
    hero = h('div', { class: 'hero' }, h('h2', {}, `${due} Fehler zum Wiederholen`), h('p', {}, 'Übe die Stellungen, in denen du zuletzt danebengegriffen hast.'),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/mistakes' }, icon('target', 18), 'Jetzt üben'), h('a', { class: 'btn glass', href: '#/play' }, 'Neue Partie')));
  } else {
    hero = h('div', { class: 'hero' }, h('h2', {}, `${greet}!`), h('p', {}, games.length ? 'Bereit für die nächste Partie? Der Coach ist dabei.' : 'Starte deine erste Partie – mit Coach, der jeden Zug erklärt.'),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/play' }, icon('knight', 18), 'Partie starten'), h('a', { class: 'btn glass', href: '#/puzzles' }, 'Puzzle lösen')));
  }
  hero?.prepend(h('div', { class: 'eyebrow' }, new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })));
  root.append(
    h('header', { class: 'topbar home' }, h('h1', {}, h('span', { class: 'logo' }, icon('knight', 18)), 'CoaChess'),
      h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': 'Einstellungen' }, icon('settings', 22))),
    h('main', { class: 'page home-page' },
      h('div', { class: 'home-main' },
      welcomeCard(),
      hero,
      beginner ? null : dailyPlan(),
      h('div', { class: 'section-title' }, 'Trainieren'),
      beginner ? h('div', { class: 'tiles' },
        tile('#/basics', 'book', 'g-teal', 'Schach von null', nextRuleLesson() ? `Weiter: ${nextRuleLesson().title}` : 'Alle Regeln geschafft'),
        tile('#/play', 'knight', 'g-green', 'Spielen', 'Gegen den Computer, mit Coach'),
        tile('#/puzzles', 'puzzle', 'g-blue', 'Puzzles', 'Kleine Taktik-Aufgaben'),
        tile('#/path', 'flag', 'g-green', 'Stufen-Pfad', 'Dein Weg Schritt für Schritt'),
        tile('#/online', 'globe', 'g-blue', 'Online spielen', 'Familie & Freunde', onlinePending() ? `${onlinePending()}` : null),
        tile(nextLesson() ? `#/lesson/${nextLesson().id}` : '#/lessons', 'cap', 'g-teal', 'Lektionen', 'Nach den Regeln: Taktik & Strategie')) : h('div', { class: 'tiles' },
        tile('#/play', 'knight', 'g-green', 'Spielen', 'Gegen den Computer, mit Coach'),
        tile('#/online', 'globe', 'g-blue', 'Online spielen', 'Familie & Freunde', onlinePending() ? `${onlinePending()}` : null),
        tile('#/puzzles', 'puzzle', 'g-blue', 'Puzzles', 'Taktik mit eigener Wertung'),
        tile(nextLesson() ? `#/lesson/${nextLesson().id}` : '#/lessons', 'cap', 'g-teal', 'Lektionen', nextLesson() ? `Weiter: ${nextLesson().title}` : 'Alle Lektionen geschafft'),
        tile('#/mistakes', 'target', 'g-red', 'Fehler-Training', 'Deine eigenen Fehler üben', due ? `${due}` : null),
        tile('#/path', 'flag', 'g-green', 'Stufen-Pfad', 'Vom Neuling zum Fortgeschrittenen'),
        tile('#/openings', 'book', 'g-orange', 'Eröffnungen', 'Linien lernen mit Erklärungen'),
        tile('#/endgames', 'crown', 'g-purple', 'Endspiele', 'Technik gegen die Engine')),
      h('a', { class: 'more-link', href: '#/train' }, 'Alles im Training ansehen', icon('next', 16))),
      h('aside', { class: 'home-side' },
      beginner ? null : (() => {
        const pg = loadProgram();
        if (!pg?.goal) return h('a', { class: 'list-item program-cta', href: '#/program' }, h('div', { class: 'lead g-blue' }, icon('target', 18)), h('div', { class: 'grow' }, h('b', {}, 'Trainingsprogramm starten'), h('div', { class: 'muted small' }, 'Einstufung, Ziel und ein Wochenplan, der sich an dich anpasst')), icon('next', 20, 'chev'));
        const st = currentStrength(pg);
        const pct = Math.max(0, Math.min(100, ((st.value - pg.goal.from) / Math.max(1, pg.goal.target - pg.goal.from)) * 100));
        return h('a', { class: 'list-item program-cta', href: '#/program' }, h('div', { class: 'lead g-blue' }, icon('target', 18)),
          h('div', { class: 'grow' }, h('b', {}, `Ziel ${pg.goal.target} · aktuell ${st.value}`), h('div', { class: 'mini-bar' }, h('div', { style: { width: `${pct}%` } }))), icon('next', 20, 'chev'));
      })(),
      h('a', { class: 'stat-row', href: '#/stats', title: 'Statistik ansehen' },
        h('div', { class: 'stat' }, icon('flame', 20), h('b', {}, streak), h('span', {}, 'Tage Serie')),
        h('div', { class: 'stat' }, icon('puzzle', 20), h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung')),
        h('div', { class: 'stat' }, icon('trophy', 20), h('b', {}, pr.games ? pr.r : '–'), h('span', {}, pr.games ? (pr.games < 10 ? 'Elo (vorläufig)' : 'Deine Elo') : 'Elo: gewertet spielen'))),
      beginner ? null : h('div', { class: 'section-title tools-title' }, 'Werkzeuge'),
      beginner ? null : h('div', { class: 'tiles tools' },
        tile('#/analysis', 'flask', 'g-teal', 'Analysebrett', 'Stellungen & PGN untersuchen'),
        tile('#/explorer', 'search', 'g-blue', 'Eröffnungs-Explorer', 'Was die Meister spielen'),
        tile('#/games', 'library', 'g-grey', 'Meine Partien', 'Archiv & Analysen')),
      h('p', { class: 'muted small center offline-note', style: { marginTop: '18px' } }, 'Läuft komplett offline · Stockfish 19 im Gerät'))));
}

/** Anfänger-Modus: der eine nächste Schritt aus dem Stufen-Pfad (Regelkurs, erste Partie, dann Stufe 1 …) */
function beginnerHero() {
  for (const st of STAGES) {
    const s = stageStatus(st);
    if (s.passed) continue;
    const next = s.infos.find((i) => !i.done);
    const pct = Math.round((s.done / s.total) * 100);
    if (!next) break; // nur noch die Prüfung offen
    return h('div', { class: 'hero beginner-hero' }, h('h2', {}, 'Dein nächster Schritt'),
      h('p', {}, `${next.kind}: ${next.title}`),
      h('div', { class: 'mini-bar hero-bar' }, h('div', { style: { width: `${pct}%` } })),
      h('p', { class: 'small' }, `Stufe „${st.title}“ · ${s.done} von ${s.total} geschafft`),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: next.href }, icon('play', 18), 'Los geht’s'), h('a', { class: 'btn glass', href: '#/path' }, 'Ganzer Weg')));
  }
  return h('div', { class: 'hero beginner-hero' }, h('h2', {}, 'Weiter so!'), h('p', {}, 'Leg die Prüfung deiner Stufe ab oder spiel eine Partie.'),
    h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/path' }, icon('flag', 18), 'Zum Stufen-Pfad'), h('a', { class: 'btn glass', href: '#/play' }, 'Partie starten')));
}

/** Willkommenskarte beim ersten Start: die wichtigsten Bereiche in vier Sätzen */
function welcomeCard() {
  if (localStorage.getItem('schachtrainer.welcome') !== '1') return null;
  const loggedIn = !!syncState().token;
  const item = (href, ic, grad, title, text) => h('a', { class: 'welcome-item', href }, h('div', { class: `lead ${grad}` }, icon(ic, 18)), h('div', {}, h('b', {}, title), h('div', { class: 'muted small' }, text)));
  if (!store.settings().beginnerAsked) {
    const choose = (beginner) => {
      store.saveSettings({ ...store.settings(), beginnerAsked: true, beginner, ...(beginner ? { showLegal: true } : {}) });
      if (beginner) { localStorage.removeItem('schachtrainer.welcome'); location.hash = '#/basics'; } else window.dispatchEvent(new HashChangeEvent('hashchange'));
    };
    return h('section', { class: 'card welcome-card' },
      h('h2', {}, 'Willkommen bei CoaChess!'),
      h('p', {}, 'Kennst du die Schachregeln schon?'),
      h('div', { class: 'welcome-choice' },
        h('button', { class: 'btn primary', onclick: () => choose(true) }, icon('book', 18), 'Nein – bring sie mir bei'),
        h('button', { class: 'btn', onclick: () => choose(false) }, icon('knight', 18), 'Ja, ich kenne die Regeln')),
      h('p', { class: 'muted small' }, 'Mit „Nein“ startest du im Anfänger-Modus: erst die Regeln, dann deine erste Partie. Umstellen kannst du das jederzeit in den Einstellungen.'));
  }
  const card = h('section', { class: 'card welcome-card' },
    h('h2', {}, 'Willkommen bei CoaChess!'),
    h('p', { class: 'muted' }, 'Alles läuft auf deinem Gerät, auch offline. So findest du dich zurecht:'),
    h('div', { class: 'welcome-grid' },
      item('#/play', 'knight', 'g-green', 'Spielen', 'Gegen den Computer (250–3200 Elo) mit Coach, der jeden Zug erklärt – oder online gegen deine Gruppe.'),
      item('#/puzzles', 'puzzle', 'g-blue', 'Puzzles', 'Taktik aus echten Turnierpartien mit eigener Wertung.'),
      item('#/train', 'dumbbell', 'g-orange', 'Training', 'Lektionen, Eröffnungen, Endspiele und deine eigenen Fehler zum Üben.'),
      item('#/games', 'flask', 'g-teal', 'Analyse', 'Nach jeder Partie: Fehler sehen und die wichtigsten Momente besprechen.'),
      loggedIn ? item('#/konto', 'user', 'g-purple', 'Konto & Gruppen', 'Dein Fortschritt wird gesichert und mit deinen anderen Geräten abgeglichen.') : null),
    h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', onclick: () => { localStorage.removeItem('schachtrainer.welcome'); card.remove(); } }, 'Verstanden')));
  return card;
}

export function renderTraining(root) {
  const due = dueMistakes().length;
  const total = store.mistakes().length;
  const rulesDone = RULE_LESSONS.filter((l) => lessonProgress()[l.id]?.done).length;
  const basicsTile = tile('#/basics', 'book', 'g-teal', 'Schach von null', rulesDone ? `Regeln · ${rulesDone}/${RULE_LESSONS.length} geschafft` : 'Alle Regeln Schritt für Schritt');
  if (store.settings().beginner) {
    // Anfänger: erst das Wichtigste, der Rest eingeklappt
    root.append(header('Training', { back: null }),
      h('main', { class: 'page' },
        h('div', { class: 'section-title' }, 'Für den Anfang'),
        h('div', { class: 'tiles' },
          basicsTile,
          tile('#/path', 'flag', 'g-green', 'Stufen-Pfad', 'Dein Weg Schritt für Schritt'),
          tile('#/lessons', 'cap', 'g-teal', 'Lektionen', `${LESSONS.filter((l) => lessonProgress()[l.id]?.done).length}/${LESSONS.length} abgeschlossen`),
          tile('#/puzzles', 'puzzle', 'g-blue', 'Puzzles', 'Kleine Aufgaben, große Wirkung'),
          tile('#/threats', 'alert', 'g-orange', 'Was droht?', 'Drohungen erkennen und abwehren'),
          tile('#/endgames', 'crown', 'g-purple', 'Endspiele', 'Mattsetzen üben')),
        h('details', { class: 'more-training' }, h('summary', { class: 'section-title' }, 'Mehr für später'),
          h('div', { class: 'tiles' },
            tile('#/mistakes', 'target', 'g-red', 'Fehler-Training', total ? `${total} Stellungen, ${due} fällig` : 'Füllt sich mit deinen analysierten Partien', due ? `${due}` : null),
            tile('#/traps', 'alert', 'g-red', 'Fallen-Kurs', 'Eröffnungsfallen stellen und erkennen'),
            tile('#/openings', 'book', 'g-orange', 'Eröffnungen', '18 Linien, jeder Zug erklärt'),
            tile('#/konter', 'flag', 'g-red', 'Konter-Training', 'Gegner-Eröffnungen bestrafen'),
            tile('#/program', 'target', 'g-blue', 'Trainingsprogramm', 'Einstufung & Wochenplan'),
            tile('#/classics', 'trophy', 'g-gold', 'Meisterpartien', 'Kommentiert & „Zug erraten“'),
            tile('#/calc', 'flask', 'g-red', 'Rechnen & Visualisieren', 'Lösungen im Kopf'),
            tile('#/vision', 'eye', 'g-purple', 'Brettvision', 'Koordinaten blind finden'),
            tile('#/woodpecker', 'zap', 'g-gold', 'Woodpecker', 'Fester Puzzle-Satz'),
            tile('#/rush', 'zap', 'g-gold', 'Puzzle-Rush', 'Tempo-Taktik'),
            tile('#/stats', 'chart', 'g-blue', 'Statistik', 'Elo, Genauigkeit, Erfolge'),
            tile('#/explorer', 'search', 'g-blue', 'Eröffnungs-Explorer', 'Was die Meister spielen'),
            tile('#/analysis', 'flask', 'g-teal', 'Analysebrett', 'Freie Analyse mit Engine'),
            tile('#/games', 'library', 'g-grey', 'Meine Partien', 'Archiv & Partieanalysen')))));
    return;
  }
  const lessonsDone = LESSONS.filter((l) => lessonProgress()[l.id]?.done).length;
  const group = (title, sub, ...tiles) => [h('div', { class: 'section-title group-title' }, h('span', {}, title), h('span', { class: 'group-sub' }, sub)), h('div', { class: 'tiles' }, ...tiles)];
  root.append(header('Training', { back: null }),
    h('main', { class: 'page train-page' },
      group('Dein Weg', 'Schritt für Schritt besser werden',
        tile('#/path', 'flag', 'g-green', 'Stufen-Pfad', 'Vom Einsteiger zum Fortgeschrittenen'),
        tile('#/program', 'target', 'g-blue', 'Trainingsprogramm', loadProgram()?.goal ? `Ziel ${loadProgram().goal.target}` : 'Einstufung & Wochenplan'),
        tile('#/lessons', 'cap', 'g-teal', 'Lektionen', `${lessonsDone}/${LESSONS.length} abgeschlossen`),
        basicsTile),
      group('Taktik & Rechnen', 'Muster erkennen, Varianten sehen',
        tile('#/puzzles', 'puzzle', 'g-blue', 'Puzzles', 'Taktik mit eigener Wertung'),
        tile('#/mistakes', 'target', 'g-red', 'Fehler-Training', total ? `${total} Stellungen, ${due} fällig` : 'Füllt sich mit deinen analysierten Partien', due ? `${due}` : null),
        tile('#/threats', 'alert', 'g-orange', 'Was droht?', 'Drohungen erkennen und abwehren'),
        tile('#/calc', 'flask', 'g-red', 'Rechnen & Visualisieren', 'Lösungen im Kopf, ohne zu ziehen'),
        tile('#/vision', 'eye', 'g-purple', 'Brettvision', 'Koordinaten blind finden'),
        tile('#/woodpecker', 'zap', 'g-gold', 'Woodpecker', 'Fester Puzzle-Satz, jedes Mal schneller'),
        tile('#/rush', 'zap', 'g-gold', 'Puzzle-Rush', 'Tempo-Taktik')),
      group('Eröffnungen', 'Gut aus der Eröffnung kommen',
        tile('#/openings', 'book', 'g-orange', 'Eröffnungen', dueOpenings().length ? `${dueOpenings().length} Linie(n) wiederholen` : '18 Linien, jeder Zug erklärt', dueOpenings().length ? `${dueOpenings().length}` : null),
        tile('#/konter', 'flag', 'g-red', 'Konter-Training', 'Gegner-Eröffnungen bestrafen – Stärken, Schwächen, Antworten'),
        tile('#/traps', 'alert', 'g-red', 'Fallen-Kurs', 'Eröffnungsfallen stellen und erkennen'),
        tile('#/explorer', 'search', 'g-blue', 'Eröffnungs-Explorer', 'Was die Meister spielen – 70.000 Partien')),
      group('Endspiel & Meister', 'Technik und Vorbilder',
        tile('#/endgames', 'crown', 'g-purple', 'Endspiele', '14 Lehrstellungen'),
        tile('#/classics', 'trophy', 'g-gold', 'Meisterpartien', 'Kommentiert & „Zug erraten“'),
        tile('#/analysis', 'flask', 'g-teal', 'Analysebrett', 'Freie Analyse mit Engine'),
        tile('#/games', 'library', 'g-grey', 'Meine Partien', 'Archiv & Partieanalysen')),
      group('Fortschritt', 'Wo du stehst',
        tile('#/stats', 'chart', 'g-blue', 'Statistik', 'Elo, Genauigkeit, Schwächen, Erfolge'),
        tile('#/rangliste', 'trophy', 'g-gold', 'Rangliste', 'Vergleich in deinen Gruppen'))));
}

const GAME_KIND = (g) => (g.local ? 'local' : g.external ? 'extern' : g.imported ? 'import' : g.online || String(g.botId || '').startsWith('online:') ? 'online' : 'bot');
const GAME_FILTERS = [['all', 'Alle'], ['bot', 'Computer'], ['online', 'Online'], ['local', 'Zu zweit'], ['extern', 'Lichess & chess.com'], ['import', 'Importiert']];

/** Einstellungen: Benachrichtigungen (Web Push vom eigenen Server). */
function notifyCard() {
  const status = h('div', { class: 'muted small' });
  const toggle = h('input', { type: 'checkbox' });
  const testBtn = h('button', { class: 'btn small', hidden: true, onclick: async () => { try { const r = await pushApi.test(); toast(r.sent ? 'Test gesendet – gleich sollte eine Meldung kommen (bei geschlossener oder verdeckter App)' : 'Kein Gerät erreicht – bitte aus- und wieder einschalten.', 4500); } catch (e) { toast(e.message); } } }, 'Test senden');
  const draw = async () => {
    const sup = pushSupport();
    const st = await pushState().catch(() => 'off');
    toggle.checked = st === 'on'; toggle.disabled = !sup.ok || st === 'denied';
    testBtn.hidden = st !== 'on';
    status.textContent = !sup.ok ? sup.why : st === 'denied' ? 'Im Browser blockiert – in den Website-Einstellungen erlauben.' : st === 'on' ? 'An: Herausforderungen, „Du bist am Zug“ (wenn du nicht gerade in der App bist), neue Turnierpartien und Aufgaben.' : 'Aus.';
  };
  toggle.addEventListener('change', async () => {
    toggle.disabled = true;
    try { if (toggle.checked) await enablePush(); else await disablePush(); } catch (e) { toast(e.message, 5000); }
    draw();
  });
  draw();
  return h('section', { class: 'card' },
    h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Benachrichtigungen'), status), toggle),
    h('div', { class: 'row-btns' }, testBtn));
}

/** Karte „Eigene Partien holen“: Lichess- oder chess.com-Name eingeben, letzte Partien importieren. */
function importCard(onDone) {
  const st = store.settings();
  let site = st.importSite || 'lichess';
  const nameIn = h('input', { class: 'select', placeholder: 'Benutzername', autocomplete: 'off', spellcheck: 'false', value: (site === 'lichess' ? st.importLichess : st.importChessCom) || '' });
  const count = h('select', { class: 'select', 'aria-label': 'Anzahl' }, [10, 20, 50].map((n) => h('option', { value: n, selected: n === (st.importCount || 20) }, `letzte ${n}`)));
  const status = h('div', { class: 'muted small import-status' });
  const seg = h('div', { class: 'seg small-seg' });
  const drawSeg = () => seg.replaceChildren(...[['lichess', 'Lichess'], ['chesscom', 'chess.com']].map(([k, l]) => h('button', { class: k === site ? 'active' : '', onclick: () => { site = k; const s2 = store.settings(); nameIn.value = (k === 'lichess' ? s2.importLichess : s2.importChessCom) || ''; drawSeg(); } }, l)));
  drawSeg();
  const go = async () => {
    const name = nameIn.value.trim();
    if (!/^[\w-]{2,30}$/.test(name)) { status.textContent = 'Bitte deinen Benutzernamen eingeben.'; return; }
    btn.disabled = true; status.replaceChildren(h('span', { class: 'spinner-inline' }), ` Lade Partien von ${SITE_NAME[site]} …`);
    try {
      const n = +count.value;
      const list = site === 'lichess' ? await fetchLichess(name, n) : await fetchChessCom(name, n);
      const added = saveImported(list);
      store.saveSettings({ ...store.settings(), importSite: site, importCount: n, [site === 'lichess' ? 'importLichess' : 'importChessCom']: name, importedAt: Date.now() });
      status.textContent = added ? `${added} neue Partie${added === 1 ? '' : 'n'} importiert. Dein Server analysiert sie im Hintergrund; Fehler landen im Fehler-Training.` : list.length ? 'Keine neuen Partien – alle schon importiert.' : 'Keine passenden Partien gefunden (nur normales Schach, mindestens 2 Züge je Seite).';
      if (added) { pullAnalyses().catch(() => {}); onDone(); }
    } catch (e) {
      status.textContent = e.message || 'Laden fehlgeschlagen.';
    } finally { btn.disabled = false; }
  };
  const btn = h('button', { class: 'btn primary', onclick: go }, icon('download', 18), 'Partien holen');
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  return h('details', { class: 'card import-card', open: !store.games().some((g) => g.external) || undefined },
    h('summary', {}, h('b', {}, 'Eigene Partien von Lichess oder chess.com holen'), h('span', { class: 'muted small' }, ' – analysieren und Fehler üben')),
    seg, h('div', { class: 'import-row' }, nameIn, count, btn), status,
    h('p', { class: 'muted small' }, 'Es werden nur öffentliche Partien deines Kontos geladen (ohne Anmeldung, direkt von deinem Gerät). Gespeichert wird nur bei dir.'));
}
export function renderGames(root) {
  const list = h('div', { class: 'list' });
  let filter = store.settings().gamesFilter || 'all';
  const filterEl = h('div', { class: 'seg games-filter' });
  const draw = () => {
    list.replaceChildren();
    const all = store.games();
    const counts = { all: all.length };
    for (const g of all) counts[GAME_KIND(g)] = (counts[GAME_KIND(g)] || 0) + 1;
    if (filter !== 'all' && !counts[filter]) filter = 'all';
    filterEl.replaceChildren(...GAME_FILTERS.filter(([k]) => k === 'all' || counts[k]).map(([k, l]) => h('button', {
      class: k === filter ? 'active' : '', onclick: () => { filter = k; store.saveSettings({ ...store.settings(), gamesFilter: k }); draw(); },
    }, l, h('span', { class: 'muted small' }, ` ${counts[k] || 0}`))));
    filterEl.hidden = Object.keys(counts).length <= 2; // nur eine Art -> kein Filter nötig
    const games = filter === 'all' ? all : all.filter((g) => GAME_KIND(g) === filter);
    if (!games.length) list.append(h('div', { class: 'card center' }, h('p', { class: 'muted' }, 'Noch keine Partien.'), h('a', { class: 'btn primary', href: '#/play' }, 'Partie spielen')));
    for (const g of games) {
      const bot = getBot(g.botId);
      const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
      const draw_ = g.result === '1/2-1/2';
      const lead = g.local ? h('div', { class: 'lead g-gold' }, icon('users', 18)) : g.imported && !g.external ? h('div', { class: 'lead g-grey' }, icon('upload', 18))
        : h('div', { class: 'lead ' + (draw_ ? 'g-grey' : won ? 'g-green' : 'g-red') }, draw_ ? '½' : won ? icon('check', 20) : icon('x', 20));
      const acc = g.analysis?.accuracy?.[g.userColor];
      list.append(h('div', { class: 'list-item' }, lead,
        h('a', { href: `#/review/${g.id}`, class: 'grow' },
          h('div', {}, h('b', {}, g.local ? `${g.players.w} – ${g.players.b}` : g.external ? `vs. ${g.opponent}` : g.imported ? 'Importierte Partie' : `vs. ${bot.name} (${bot.elo})`), g.external ? h('span', { class: 'muted small' }, ` · ${SITE_NAME[g.external]}`) : '', g.help ? h('span', { class: 'muted small' }, ' · Coach') : '', GAME_KIND(g) === 'online' ? h('span', { class: 'muted small' }, ' · Online') : ''),
          h('div', { class: 'muted small' }, `${fmtDate(g.startedAt)} · ${g.local ? `Zu zweit · ${g.result === '1/2-1/2' ? 'Remis' : g.result === '1-0' ? `${g.players.w} gewinnt` : `${g.players.b} gewinnt`}` : COLOR_NAME[g.userColor]} · ${Math.ceil(g.moves.length / 2)} Züge${g.reason ? ' · ' + g.reason : ''}`),
          h('div', { class: 'muted small' }, g.opening || '', g.ratingChange != null ? h('span', { class: 'rc ' + (g.ratingChange >= 0 ? 'up' : 'down') }, ` · ${g.ratingChange >= 0 ? '+' : ''}${g.ratingChange} Elo`) : null)),
        acc != null ? h('b', { style: { color: accColor(acc) } }, acc.toFixed(0) + '%') : h('span', { class: 'muted small' }, 'neu'),
        h('button', {
          class: 'icon-btn', 'aria-label': 'Löschen',
          onclick: async () => { if (await modal('Partie löschen?', '', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { store.deleteGame(g.id); draw(); } },
        }, icon('trash', 18))));
    }
  };
  draw();
  root.append(header('Meine Partien', { back: '#/train' }), h('main', { class: 'page narrow' }, importCard(() => draw()), filterEl, list));
}

let chartSeq = 0;
/** Liniendiagramm: weiche Kurve mit Farbverlauf, zeichnet sich beim Öffnen, Werte beim Darüberfahren. */
/**
 * @param {{ v: number, label: string }[]} points
 * @param {{ min?: number, max?: number, fmt?: (v: number) => any, label: string }} opts
 */
export function lineChart(points, { min, max, fmt = (v) => v, label }) {
  if (points.length < 2) return h('p', { class: 'muted small' }, 'Noch zu wenige Daten für ein Diagramm.');
  const W = 600; const H = 180; const P = 34;
  const lo = min ?? Math.min(...points.map((p) => p.v)) - 20; const hi = max ?? Math.max(...points.map((p) => p.v)) + 20;
  const span = hi - lo || 1;
  const x = (i) => P + (i / (points.length - 1)) * (W - P - 12);
  const y = (v) => 12 + (1 - (v - lo) / span) * (H - 36);
  const pts = points.map((p, i) => [x(i), y(p.v)]);
  // Catmull-Rom → Bézier: weiche Kurve durch alle Punkte
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const id = `cg${++chartSeq}`;
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${P}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1" stroke-dasharray="3 5"/><text x="${P - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="var(--muted)">${fmt(Math.round(v))}</text>`).join('');
  const last = pts[pts.length - 1];
  const svg = `<svg viewBox="0 0 ${W} ${H}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--cta)" stop-opacity=".38"/><stop offset="1" stop-color="var(--cta)" stop-opacity="0"/></linearGradient></defs>${grid}`
    + `<path class="chart-area" d="${d} L ${last[0]} ${H - 24} L ${pts[0][0]} ${H - 24} Z" fill="url(#${id})"/>`
    + `<path class="chart-line" d="${d}" pathLength="1" fill="none" stroke="var(--cta)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle class="chart-end" cx="${last[0]}" cy="${last[1]}" r="5" fill="var(--cta)" stroke="var(--surface)" stroke-width="2.5"/>`
    + `<line class="chart-cross" x1="0" x2="0" y1="10" y2="${H - 24}" stroke="var(--border2)" stroke-width="1"/><circle class="chart-dot" r="5.5" fill="var(--cta)" stroke="var(--surface)" stroke-width="2.5"/></svg>`;
  const tipEl = h('div', { class: 'chart-tip' });
  const el = h('div', { class: 'chart', role: 'img', 'aria-label': label, html: svg });
  el.append(tipEl);
  const svgEl = el.querySelector('svg'); const cross = el.querySelector('.chart-cross'); const dot = el.querySelector('.chart-dot');
  const show = (e) => {
    const r = svgEl.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((fx - P) / (W - P - 12)) * (points.length - 1))));
    const [px, py] = pts[i];
    cross.setAttribute('x1', px); cross.setAttribute('x2', px);
    dot.setAttribute('cx', px); dot.setAttribute('cy', py);
    tipEl.replaceChildren(h('b', {}, fmt(Math.round(points[i].v * 10) / 10)), h('span', {}, points[i].label));
    tipEl.style.left = `${(px / W) * 100}%`; tipEl.style.top = `${(py / H) * 100}%`;
    el.classList.add('hover');
  };
  el.addEventListener('pointermove', show);
  el.addEventListener('pointerdown', show);
  el.addEventListener('pointerleave', () => el.classList.remove('hover'));
  return el;
}

/** Ältere Analysen um Fehlerursachen ergänzen (einmalig). */
function ensureMotifs() {
  const fenMotif = new Map();
  for (const g of store.games()) {
    if (!g.analysis) continue;
    const missing = g.analysis.moves.some((m) => ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(m.cls) && !m.motif);
    if (!missing) continue;
    const full = unpackAnalysis(g.analysis, g.startFen, g.moves);
    if (!full?.moves) continue;
    for (const m of full.moves) if (m.motif) fenMotif.set(m.fenBefore, m.motif);
    store.saveGame({ ...g, analysis: full });
  }
  if (fenMotif.size) {
    const list = store.mistakes();
    let changed = false;
    for (const m of list) if (!m.motif && fenMotif.has(m.fen)) { m.motif = fenMotif.get(m.fen); changed = true; }
    if (changed) store.saveMistakes(list);
  }
}

/** Schwächenprofil aus den letzten analysierten Partien. */
function weaknessCard(analysed) {
  const W = { inaccuracy: 1, mistake: 2, miss: 2, blunder: 3 };
  const score = {}; let total = 0; let n = 0;
  for (const g of analysed.slice(-30)) {
    for (const m of g.analysis.moves) {
      if (m.color !== g.userColor || !m.motif || !W[m.cls]) continue;
      score[m.motif] = (score[m.motif] || 0) + W[m.cls]; total += W[m.cls]; n++;
    }
  }
  const card = h('section', { class: 'card' }, h('h3', {}, icon('target', 18), 'Deine Schwächen'));
  if (n < 3) { card.append(h('p', { class: 'muted' }, 'Sobald ein paar Partien analysiert sind, erkennt die App hier, welche Fehler du am häufigsten machst.')); return card; }
  const sorted = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [topKey] = sorted[0];
  const top = MOTIFS[topKey];
  const haveMistakes = store.mistakes().some((m) => m.motif === topKey);
  card.append(h('div', { class: 'weak-top' },
    h('div', { class: 'muted small' }, 'Häufigste Fehlerursache'),
    h('b', {}, top.label),
    h('p', { class: 'small' }, top.tip),
    h('div', { class: 'row-btns' },
      h('a', { class: 'btn small primary', href: top.action[0] }, top.action[1]),
      haveMistakes && !top.action[0].startsWith('#/mistakes') ? h('a', { class: 'btn small', href: `#/mistakes/${topKey}` }, 'Eigene Fehler dazu üben') : null)));
  card.append(h('div', { class: 'weak-bars' }, sorted.map(([k, v]) => {
    const fill = h('div', { style: { width: '0%' } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${(v / total) * 100}%`; }));
    return h('a', { class: 'weak-row', href: MOTIFS[k].action[0] }, h('span', {}, MOTIFS[k].label), h('div', { class: 'cls-bar' }, fill), h('b', {}, `${Math.round((v / total) * 100)} %`));
  })));
  card.append(h('p', { class: 'muted small' }, `Grundlage: ${n} Fehler aus den letzten ${Math.min(30, analysed.length)} analysierten Partien (Patzer zählen dreifach).`));
  return card;
}

function achievementsCard() {
  const list = achievementStatus();
  const n = list.filter((a) => a.done).length;
  return h('section', { class: 'card' }, h('h3', {}, icon('trophy', 18), `Erfolge · ${n}/${list.length}`),
    h('div', { class: 'ach-grid' }, list.map((a) => h('div', { class: 'ach' + (a.done ? ' done' : ''), title: a.desc },
      h('div', { class: 'ach-ico' }, icon(a.icon, 20)), h('b', {}, a.title), h('span', { class: 'muted small' }, a.desc)))));
}

/** Einblicke: Farbe, Figur, Bedenkzeit, Verwertung, Gegnerstärke. */
function insightsCard(analysed) {
  const card = h('section', { class: 'card' }, h('h3', {}, icon('sparkles', 18), 'Einblicke'));
  const games = analysed.slice(-50);
  if (games.length < 3) { card.append(h('p', { class: 'muted' }, 'Ab drei analysierten Partien siehst du hier, wo du stark bist und wo du Punkte verlierst – nach Farbe, Figur, Bedenkzeit und Gegnerstärke.')); return card; }
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const row = (label, val, sub, pct) => {
    const fill = h('div', { style: { width: '0%', background: accColor(pct ?? val) } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${Math.max(0, Math.min(100, pct ?? val ?? 0))}%`; }));
    return h('div', { class: 'ins-row' }, h('span', {}, label), h('div', { class: 'cls-bar' }, fill), h('b', {}, val == null ? '–' : `${Math.round(val)} %`), sub ? h('span', { class: 'muted small ins-sub' }, sub) : null);
  };
  const section = (title) => h('div', { class: 'section-title', style: { margin: '14px 0 6px' } }, title);
  const BAD = new Set(['mistake', 'blunder', 'miss']);
  // pro Zug: Genauigkeit, Figur, Zeit
  const mv = [];
  for (const g of games) g.analysis.moves.forEach((m, i) => { if (m.color === g.userColor) mv.push({ acc: m.accuracy, cls: m.cls, san: g.sans?.[i] || '', t: g.times?.[i], g }); });
  // Farbe
  card.append(section('Nach Farbe'));
  for (const c of ['w', 'b']) {
    const gs = games.filter((g) => g.userColor === c);
    const score = gs.length ? (gs.reduce((a, g) => a + (g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (c === 'w') ? 1 : 0), 0) / gs.length) * 100 : null;
    card.append(row(c === 'w' ? 'Mit Weiß' : 'Mit Schwarz', mean(gs.map((g) => g.analysis.accuracy[c]).filter((x) => x != null)), gs.length ? `${gs.length} Partie${gs.length === 1 ? "" : "n"} · ${Math.round(score)} % Punkte` : ''));
  }
  // Figur
  const PIECES = { K: 'König', Q: 'Dame', R: 'Turm', B: 'Läufer', N: 'Springer', P: 'Bauer' };
  const pieceOf = (san) => (san.startsWith('O') ? 'K' : 'NBRQK'.includes(san[0]) ? san[0] : 'P');
  const byPiece = Object.keys(PIECES).map((k) => { const ms = mv.filter((m) => m.san && pieceOf(m.san) === k); return { k, acc: mean(ms.map((m) => m.acc)), n: ms.length, bad: ms.filter((m) => BAD.has(m.cls)).length }; }).filter((x) => x.n >= 5);
  if (byPiece.length) {
    card.append(section('Nach Figur'));
    const worst = byPiece.slice().sort((a, b) => a.acc - b.acc)[0];
    for (const x of byPiece) card.append(row(PIECES[x.k], x.acc, `${x.n} Züge${x.bad ? ` · ${x.bad} Fehler` : ''}`));
    card.append(h('p', { class: 'small muted' }, `Am ungenauesten spielst du mit: ${PIECES[worst.k]}.`));
  }
  // Bedenkzeit
  const timed = mv.filter((m) => m.t != null);
  if (timed.length >= 15) {
    card.append(section('Nach Bedenkzeit'));
    /** @type {[string, (t: number) => boolean][]} */
    const buckets = [['Schnell (< 5 s)', (t) => t < 5000], ['Normal (5–20 s)', (t) => t >= 5000 && t < 20000], ['Lange (> 20 s)', (t) => t >= 20000]];
    const stats = buckets.map(([label, f]) => { const ms = timed.filter((m) => f(m.t)); return { label, acc: mean(ms.map((m) => m.acc)), n: ms.length, bad: ms.filter((m) => BAD.has(m.cls)).length }; });
    for (const x of stats) card.append(row(x.label, x.acc, x.n ? `${x.n} Züge · ${x.bad} Fehler` : 'keine Züge'));
    const fast = stats[0]; const slow = stats[2].n ? stats[2] : stats[1];
    const badFast = timed.filter((m) => BAD.has(m.cls) && m.t < 5000).length; const badAll = timed.filter((m) => BAD.has(m.cls)).length;
    if (fast.n >= 5 && slow.n >= 5 && slow.acc - fast.acc >= 5) card.append(h('p', { class: 'small' }, `Wenn du schnell ziehst, sinkt deine Genauigkeit um ${Math.round(slow.acc - fast.acc)} Prozentpunkte${badAll ? ` – ${Math.round((badFast / badAll) * 100)} % deiner Fehler passierten in unter 5 Sekunden` : ''}. Nimm dir vor kritischen Zügen mehr Zeit.`));
    card.append(h('p', { class: 'small muted' }, `Durchschnittliche Bedenkzeit: ${Math.round(mean(timed.map((m) => m.t)) / 1000)} s pro Zug.`));
  }
  // Verwertung / Verteidigung
  const won = (g) => (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
  const winning = games.filter((g) => g.analysis.moves.some((m) => m.color === g.userColor && m.winBefore >= 85));
  const losing = games.filter((g) => g.analysis.moves.some((m) => m.color === g.userColor && m.winBefore <= 15));
  if (winning.length || losing.length) {
    card.append(section('Verwertung und Verteidigung'));
    if (winning.length) { const conv = winning.filter(won).length; card.append(row('Gewinnstellung verwertet', (conv / winning.length) * 100, `${conv} von ${winning.length} Partien`)); }
    if (losing.length) { const saved = losing.filter((g) => won(g) || g.result === '1/2-1/2').length; card.append(row('Verlorene Stellung gerettet', (saved / losing.length) * 100, `${saved} von ${losing.length} Partien`)); }
  }
  // Gegnerstärke
  /** @type {[string, (e: number) => boolean][]} */
  const groups = [['Gegner unter 1000', (e) => e < 1000], ['Gegner 1000–1599', (e) => e >= 1000 && e < 1600], ['Gegner ab 1600', (e) => e >= 1600]];
  const gRows = groups.map(([label, f]) => { const gs = games.filter((g) => f(getBot(g.botId).elo)); return { label, gs }; }).filter((x) => x.gs.length);
  if (gRows.length) {
    card.append(section('Nach Gegnerstärke'));
    for (const { label, gs } of gRows) {
      const score = (gs.reduce((a, g) => a + (won(g) ? 1 : g.result === '1/2-1/2' ? 0.5 : 0), 0) / gs.length) * 100;
      card.append(row(label, score, `${gs.length} Partie${gs.length === 1 ? "" : "n"} · Ø Genauigkeit ${Math.round(mean(gs.map((g) => g.analysis.accuracy[g.userColor] ?? 0)))} %`));
    }
  }
  return card;
}

export function renderStats(root) {
  ensureMotifs();
  const games = store.games().filter((g) => !g.imported && g.result);
  const ps = store.puzzleState();
  let w = 0, d = 0, l = 0;
  const byBot = {};
  for (const g of games) {
    const won = (g.result === '1-0' && g.userColor === 'w') || (g.result === '0-1' && g.userColor === 'b');
    const b = byBot[g.botId] = byBot[g.botId] || { w: 0, d: 0, l: 0 };
    if (g.result === '1/2-1/2') { d++; b.d++; } else if (won) { w++; b.w++; } else { l++; b.l++; }
  }
  const analysed = games.filter((g) => g.analysis).reverse();
  const accPts = analysed.map((g) => ({ v: g.analysis.accuracy[g.userColor] ?? 0, label: `${fmtDate(g.startedAt)} vs. ${getBot(g.botId).name}` }));
  const avgAcc = accPts.length ? accPts.reduce((a, b) => a + b.v, 0) / accPts.length : null;
  const ratingPts = ps.history.slice(-60).map((x) => ({ v: x.r, label: fmtDate(x.t) }));
  const pr = store.playerRating();
  const eloPts = pr.history.slice(-60).map((x) => ({ v: x.r, label: fmtDate(x.t) }));
  const cls = {};
  for (const g of analysed) for (const [k, v] of Object.entries(countClasses(g.analysis.moves, g.userColor))) cls[k] = (cls[k] || 0) + v;
  const totalMoves = Object.values(cls).reduce((a, b) => a + b, 0) || 1;
  const bars = h('div', { class: 'cls-bars' }, CLS_ORDER.map((k) => {
    const fill = h('div', { style: { width: '0%', background: CLS[k].color } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${((cls[k] || 0) / totalMoves) * 100}%`; }));
    return h('div', { class: 'cls-bar-row' }, clsBadge(k), h('span', {}, CLS[k].label), h('div', { class: 'cls-bar' }, fill), h('b', {}, cls[k] || 0));
  }));
  root.append(header('Statistik', { back: '#/' }),
    h('main', { class: 'page' },
      h('div', { class: 'stat-row' },
        h('div', { class: 'stat' }, icon('trophy', 20), h('b', {}, `${w}/${d}/${l}`), h('span', {}, 'S / R / N')),
        h('div', { class: 'stat' }, icon('target', 20), h('b', {}, avgAcc != null ? avgAcc.toFixed(1) : '–'), h('span', {}, 'Ø Genauigkeit')),
        h('div', { class: 'stat' }, icon('puzzle', 20), h('b', {}, ps.rating), h('span', {}, 'Puzzle-Wertung'))),
      h('section', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, icon('trophy', 18), `Deine Elo: ${pr.games ? pr.r : '–'}`),
        pr.games ? lineChart([{ v: 800, label: 'Start' }, ...eloPts], { label: 'Verlauf deiner Elo' }) : h('p', { class: 'muted small' }, 'Spiele „gewertete Partien“ (ohne Tipps und Zurücknehmen), damit die App deine Spielstärke berechnet. Der Gegner „Mitwachsend“ passt sich automatisch an.')),
      h('section', { class: 'card' }, h('h3', {}, 'Genauigkeit pro Partie'), lineChart(accPts, { min: 0, max: 100, label: 'Genauigkeit je Partie' })),
      h('section', { class: 'card' }, h('h3', {}, 'Puzzle-Wertung'), lineChart(ratingPts, { label: 'Verlauf der Puzzle-Wertung' })),
      weaknessCard(analysed),
      insightsCard(analysed),
      achievementsCard(),
      h('section', { class: 'card' }, h('h3', {}, 'Deine Zugqualität'), bars),
      h('section', { class: 'card' }, h('h3', {}, 'Bilanz pro Gegner'),
        Object.keys(byBot).length ? h('table', { class: 'table' }, h('tr', {}, h('th', {}, 'Gegner'), h('th', {}, 'Siege'), h('th', {}, 'Remis'), h('th', {}, 'Niederl.')),
          Object.entries(byBot).map(([id, b]) => h('tr', {}, h('td', {}, h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: '8px' } }, avatar(getBot(id), true), `${getBot(id).name} (${getBot(id).elo})`)), h('td', {}, b.w), h('td', {}, b.d), h('td', {}, b.l))))
          : h('p', { class: 'muted' }, 'Noch keine Partien.'))));
}

export function renderSettings(root) {
  const s = store.settings();
  const set = (k, v) => { s[k] = v; store.saveSettings(s); };
  const row = (label, input, sub) => h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), input);
  const check = (k, def = true) => h('input', { type: 'checkbox', checked: s[k] ?? def, onchange: (e) => set(k, e.target.checked) });
  const select = (k, opts, num = false, after) => h('select', { class: 'select', onchange: (e) => { set(k, num ? +e.target.value : e.target.value); after?.(); } },
    opts.map(([v, l]) => h('option', { value: v, selected: s[k] === v }, l)));
  // kleine Vorschau: Brettfarben und Figuren
  const boardPreview = h('div', { class: 'board-preview' });
  const PREVIEW = [['rook', 'black'], ['knight', 'black'], ['bishop', 'black'], ['queen', 'black'], ['king', 'white'], ['bishop', 'white'], ['knight', 'white'], ['rook', 'white']];
  function drawPreview() {
    const st = store.settings();
    boardPreview.className = `board-preview cg-wrap theme-${st.theme || 'coachess'}`;
    boardPreview.replaceChildren(...PREVIEW.map(([p, c], i) => h('div', { class: 'bp-sq' + ((i % 2) ? ' dark' : '') }, h('piece', { class: `${p} ${c}` }))));
  }
  drawPreview();
  root.append(header('Einstellungen'),
    h('main', { class: 'page narrow settings-page' },
      h('div', { class: 'section-title' }, 'Lernen'),
      h('section', { class: 'card' },
        row('Anfänger-Modus', h('input', { type: 'checkbox', checked: !!s.beginner, onchange: (e) => { set('beginner', e.target.checked); if (e.target.checked) set('showLegal', true); } }),
          'Für alle, die gerade erst Schach lernen: Startseite mit einem klaren nächsten Schritt, Regelkurs zuerst, weniger Optionen. Fortgeschrittenes bleibt unter „Training“ erreichbar.')),
      h('div', { class: 'section-title' }, 'Darstellung'),
      h('section', { class: 'card' },
        row('Farbschema', select('appearance', [['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'Wie System']], false, applyTheme)),
        row('Brett-Farben', select('theme', [['coachess', 'CoaChess (Salbei)'], ['green', 'Grün'], ['brown', 'Holz'], ['sand', 'Sand'], ['blue', 'Blau'], ['night', 'Nacht'], ['purple', 'Lila'], ['grey', 'Grau']], false, drawPreview)),
        row('Figuren', select('pieceSet', [['cburnett', 'Klassisch'], ['merida', 'Merida'], ['chessnut', 'Chessnut (modern)'], ['spatial', 'Spatial (plastisch)']], false, () => { applyTheme(); drawPreview(); })),
        boardPreview,
        row('Animationen', select('animation', [[0, 'Aus'], [150, 'Schnell'], [250, 'Normal'], [400, 'Langsam']], true)),
        row('Figurensymbole in Zuglisten', check('figurines', false), 'Zeigt ♘f3 statt Sf3 – leichter lesbar, auch für Kinder'),
        row('Koordinaten anzeigen', check('coords')),
        row('Legale Züge anzeigen', check('showLegal'))),
      h('div', { class: 'section-title' }, 'Spiel'),
      h('section', { class: 'card' },
        row('Töne', check('sound')),
        row('Klänge', select('soundSet', [['mix', 'Holzfiguren & Klavier'], ['lichess', 'Lichess sfx'], ['synth', 'Synthetisch']], false, preloadSounds), 'Holzfiguren & Klavier: Figuren von PyChess, Erfolg und Partieende von Lichess'),
        h('div', { class: 'sound-preview' }, h('span', { class: 'muted small' }, 'Anhören:'),
          [['move', 'Zug'], ['capture', 'Schlagen'], ['check', 'Schach'], ['castle', 'Rochade'], ['good', 'Gelöst'], ['bad', 'Falsch'], ['win', 'Sieg'], ['loss', 'Niederlage']].map(([k, l]) =>
            h('button', { class: 'btn small ghost', onclick: () => { if (!store.settings().sound) toast('Töne sind ausgeschaltet'); if (k === 'win' || k === 'loss') sound.end(k); else sound[k](); } }, l))),
        row('Vibration', check('haptics'), 'Kurzes Feedback bei Zügen und Fehlern (Android)'),
        row('Automatisch zur Dame umwandeln', check('autoQueen', false)),
        row('Vorzüge (Premove)', check('premove'), 'Während der Gegner überlegt, schon den nächsten Zug vormerken – er wird sofort ausgeführt, wenn du dran bist (falls dann noch erlaubt)'),
        row('Analysetiefe', select('analysisDepth', [[0, `Automatisch (${autoAnalysisDepth()})`], [12, 'Schnell (12)'], [15, 'Normal (15)'], [18, 'Tief (18)'], [21, 'Sehr tief (21)']], true), 'Für die genaue Partieanalyse im Hintergrund – die schnelle Übersicht kommt immer zuerst. „Automatisch“ rechnet auf starken Geräten tiefer.')),
      h('div', { class: 'section-title' }, 'Engine'),
      engineCard(),
      h('div', { class: 'section-title' }, 'Synchronisierung'),
      syncCard(),
      notifyCard(),
      h('section', { class: 'card' },
        row('Fortschritt mit Gruppen-Admins teilen', check('shareProgress'), 'Gruppen-Admins (z. B. Eltern) sehen in der Eltern-Ansicht deine Aktivität der letzten 14 Tage, Fehler-Training, Genauigkeit und häufigste Fehler. Ausgeschaltet sehen sie nur die Zahlen aus der Rangliste.')),
      h('div', { class: 'section-title' }, 'Daten'),
      h('section', { class: 'card' },
        h('p', { class: 'muted small' }, 'Alle Daten liegen nur auf diesem Gerät. Mit einem Backup kannst du sie sichern oder übertragen.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn', onclick: exportData }, icon('download', 18), 'Backup exportieren'),
          h('button', { class: 'btn', onclick: importData }, icon('upload', 18), 'Backup importieren'),
          h('button', {
            class: 'btn danger',
            onclick: async () => { if (await modal('Alles löschen?', 'Alle Partien, Puzzles und Fortschritte werden gelöscht.', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { await store.resetAll(); toast('Gelöscht'); location.hash = '#/'; } },
          }, icon('trash', 18), 'Zurücksetzen'))),
      h('div', { class: 'section-title' }, 'App'),
      h('section', { class: 'card' },
        h('div', { class: 'switch-row' }, h('div', {}, h('b', {}, `Version ${APP_VERSION}`), h('div', { class: 'muted small' }, window.AndroidApp ? `Android-App ${window.AndroidApp.versionName?.() || ''}` : 'Web-App')),
          h('button', {
            class: 'btn small',
            onclick: async (e) => {
              const b = e.currentTarget; b.disabled = true;
              if (window.AndroidApp?.checkForUpdate) { window.AndroidApp.checkForUpdate(); toast('Suche nach Updates …'); }
              else toast(await checkForUpdate(), 3500);
              b.disabled = false;
            },
          }, icon('refresh', 16), 'Nach Updates suchen'),
          window.AndroidApp ? null : h('button', { class: 'btn small ghost', title: 'Lädt die App frisch vom Server – Fortschritt und Einstellungen bleiben erhalten', onclick: () => hardReload() }, 'Frisch laden'))),
      h('section', { class: 'card small muted licenses' },
        h('h3', {}, 'Lizenzen & Dank'),
        h('p', {}, 'Engine: Stockfish 19 (WebAssembly-Version von stockfish.js; auf dem Server das native Stockfish aus dem offiziellen Quellcode) – GPLv3. Brett: chessground von Lichess (GPLv3), Figuren „cburnett“ (CC BY-SA 3.0 / GPLv2+). Regeln: chess.js (BSD-2). QR-Codes: qrcode-generator (MIT). Klänge: PyChess (GPLv3) und Lichess-Sets „piano“ und „sfx“ von Enigmahack (AGPLv3+).'),
        h('p', {}, 'Puzzles, Eröffnungs-Explorer und Beispielpartien stammen aus Turnierpartien der Lichess-Broadcast-Datenbank (database.lichess.org, CC0). Vielen Dank an Lichess, das diese Daten frei zur Verfügung stellt.'),
        h('p', {}, h('a', { href: '#/datenschutz' }, 'Datenschutz'), ' · CoaChess selbst steht unter der GPL-3.0-or-later. Die App funktioniert vollständig offline; online geht nur, was du einschaltest (Synchronisierung, Online-Partien).'))));
}

function exportData() {
  saveTextFile(`schachtrainer-backup-${new Date().toISOString().slice(0, 10)}.json`, store.exportAll());
}
/** Datei speichern: Webseite als Download, Android-App über „Speichern unter“ */
function saveTextFile(name, text) {
  if (location.hostname === 'appassets.androidplatform.net') {
    if (window.AndroidApp?.saveFile) window.AndroidApp.saveFile(name, text);
    else toast('Für den Export bitte die neueste App-Version (APK) installieren.');
    return;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}

function importData() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try { await store.importAll(await f.text()); toast('Backup importiert'); location.hash = '#/'; location.reload(); }
    catch (e) { toast('Import fehlgeschlagen: ' + e.message); }
  };
  input.click();
}


/** Einstellungen: Fortschritt mit dem eigenen Server synchronisieren. */
function syncCard() {
  const card = h('section', { class: 'card sync-card' });
  const ago = (t) => { if (!t) return 'noch nie'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : fmtDate(t); };
  const draw = () => {
    const s = syncState();
    if (s.token) {
      const status = h('div', { class: 'muted small' }, s.error ? `⚠️ ${s.error}` : `Zuletzt synchronisiert: ${ago(s.lastSync)}`);
      const btnSync = h('button', { class: 'btn primary small', onclick: async () => {
        btnSync.disabled = true; status.textContent = 'Synchronisiere …';
        try { const r = await syncNow(); toast(r.changed ? 'Synchronisiert – Daten aktualisiert' : 'Synchronisiert'); } catch (e) { toast(e.message); }
        draw();
      } }, icon('refresh', 16), 'Jetzt synchronisieren');
      card.replaceChildren(
        h('div', { class: 'sync-head' }, h('div', { class: 'lead g-green' }, icon('check', 18)),
          h('div', { class: 'grow' }, h('b', {}, `Angemeldet als ${s.name}`), h('div', { class: 'muted small sync-server' }, s.server))),
        status,
        h('p', { class: 'muted small' }, 'Partien, Puzzles, Lektionen und dein ganzer Fortschritt werden automatisch abgeglichen (beim Start, alle paar Minuten und beim Verlassen). Einstellungen wie Farben bleiben pro Gerät.'),
        (() => { // vorläufiges Passwort? deutlich darauf hinweisen
          const warn = h('div');
          getProfile().then((p) => { if (p.mustChangePassword) warn.replaceChildren(h('a', { class: 'pw-warning', href: '#/konto' }, icon('alert', 16), ' Vorläufiges Passwort – bitte unter „Konto & Gruppen“ ein eigenes festlegen.')); }).catch(() => {});
          return warn;
        })(),
        h('div', { class: 'row-btns' }, btnSync,
          h('a', { class: 'btn small', href: '#/konto' }, icon('user', 16), 'Konto & Gruppen'),
          h('button', { class: 'btn small', onclick: async () => {
            if (!(await modal('Abmelden?', 'Die Daten auf diesem Gerät bleiben erhalten. Auf dem Server bleibt dein Stand gespeichert.', [{ label: 'Abbrechen', value: false }, { label: 'Abmelden', value: true, class: 'danger' }]))) return;
            await logout(); draw();
          } }, 'Abmelden')));
      return;
    }
    let mode = 'login';
    const server = h('input', { class: 'select', type: 'url', placeholder: 'https://dein-server.de', value: s.server || '', autocomplete: 'url' });
    const name = h('input', { class: 'select', type: 'text', placeholder: 'Name', autocomplete: 'username', maxlength: 24 });
    const pw = h('input', { class: 'select', type: 'password', placeholder: 'Passwort (mind. 8 Zeichen)', autocomplete: 'current-password' });
    const invite = h('input', { class: 'select hidden', type: 'text', placeholder: 'Einladungscode', autocomplete: 'off' });
    const msg = h('div', { class: 'muted small' });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Anmelden');
    const switchBtn = h('button', { class: 'btn small ghost', type: 'button' }, 'Neues Konto erstellen');
    const setMode = (m) => {
      mode = m;
      invite.classList.toggle('hidden', m !== 'register');
      pw.autocomplete = m === 'register' ? 'new-password' : 'current-password';
      go.textContent = m === 'register' ? 'Konto erstellen' : 'Anmelden';
      switchBtn.textContent = m === 'register' ? 'Ich habe schon ein Konto' : 'Neues Konto erstellen';
    };
    switchBtn.onclick = () => setMode(mode === 'login' ? 'register' : 'login');
    const form = h('form', { class: 'sync-form', onsubmit: async (e) => {
      e.preventDefault();
      const srv = server.value.trim().replace(/\/+$/, '');
      if (!/^https?:\/\//.test(srv)) { msg.textContent = 'Bitte die Server-Adresse mit https:// angeben.'; return; }
      go.disabled = true; msg.textContent = 'Verbinde …';
      try {
        await checkServer(srv);
        const r = await login(srv, name.value.trim(), pw.value, mode === 'register' ? invite.value.trim() : null);
        toast(r.changed ? 'Angemeldet – Fortschritt zusammengeführt' : 'Angemeldet und synchronisiert');
        draw();
      } catch (err) {
        msg.textContent = err instanceof TypeError ? 'Server nicht erreichbar – Adresse prüfen.' : err.message;
        go.disabled = false;
      }
    } },
      server, name, pw, invite, msg, h('div', { class: 'row-btns' }, go, switchBtn));
    card.replaceChildren(
      h('p', { class: 'muted small' }, 'Mit einem Konto auf deinem eigenen CoaChess-Server wird dein Fortschritt zwischen Handy und Webseite abgeglichen. Für ein neues Konto brauchst du den Einladungscode des Servers.'),
      form);
  };
  draw();
  return card;
}


/** Einstellungen: aktive Engine und optionale starke Engine. */
function engineCard() {
  const card = h('section', { class: 'card engine-card' });
  const draw = async () => {
    const main = getEngine();
    await main.ready.catch(() => {});
    const sup = fullEngineSupport();
    const st = await fullEngineStatus();
    const info = h('div', { class: 'muted small' }, `Gegner, Coach und Puzzles: ${main.label}${canMultiThread() ? '' : location.hostname === 'appassets.androidplatform.net' ? ' (die Android-App rechnet auf einem Kern; mehrere Kerne gibt es auf der Webseite über deinen Server)' : ' (ein Kern – mehrere Kerne gibt es, wenn die Seite über den CoaChess-Server geöffnet wird)'}`);
    const rows = [h('b', {}, 'Rechenleistung'), info];
    // Server-Engine (natives Stockfish auf dem eigenen Server)
    const se = await checkServerEngine(true);
    const seInfo = !se.loggedIn ? 'Dafür unter Synchronisierung anmelden.'
      : !se.available ? 'Der Server bietet keine Engine an (oder ist nicht erreichbar) – es wird auf diesem Gerät gerechnet.'
        : se.wanted ? `✅ Aktiv: ${se.info.name} auf dem Server · ${se.info.threads} Kerne. Coach und Analysen rechnen dort, Gegner und Puzzles auf dem Gerät.`
          : `Verfügbar: ${se.info.name} auf dem Server · ${se.info.threads} Kerne.`;
    rows.push(h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Engine auf dem Server nutzen'),
      h('div', { class: 'muted small' }, `Coach-Bewertungen, Partieanalyse und Analysebrett rechnet dein Server – deutlich schneller und tiefer. Ohne Verbindung rechnet automatisch wieder das Gerät. ${seInfo}`)),
      h('input', { type: 'checkbox', checked: se.wanted, onchange: (e) => { store.saveSettings({ ...store.settings(), engineMode: e.target.checked ? 'auto' : 'device' }); draw(); } })));
    const fullRow = h('div', { class: 'engine-full' });
    rows.push(h('div', { class: 'switch-row', style: 'cursor:default' }, h('div', {}, h('b', {}, 'Starke Engine für Analysen'),
      h('div', { class: 'muted small' }, `Großes neuronales Netz: genauer in schwierigen Stellungen. Wird für Partieanalyse und Analysebrett genutzt. Einmaliger Download von ca. ${FULL_SIZE_MB} MB, bleibt bei Updates erhalten.`))), fullRow);
    if (!sup.ok) fullRow.append(h('div', { class: 'muted small' }, sup.why));
    else if (st.state === 'ready') {
      fullRow.append(h('div', { class: 'small' }, '✅ Geladen und aktiv.'),
        h('button', { class: 'btn small', onclick: async () => { await removeFullEngine(); toast('Starke Engine entfernt'); draw(); } }, icon('trash', 16), 'Entfernen'));
    } else {
      const bar = h('div', { class: 'mini-bar' }, h('div', { style: { width: '0%' } }));
      const pct = h('span', { class: 'muted small' });
      const btn = h('button', { class: 'btn primary small', onclick: async () => {
        btn.disabled = true; fullRow.append(bar, pct);
        try {
          await downloadFullEngine((p) => { bar.firstChild.style.width = `${Math.round(p * 100)}%`; pct.textContent = `${Math.round(p * 100)} % von ${FULL_SIZE_MB} MB`; });
          toast('Starke Engine geladen');
        } catch (e) { toast(e.message); }
        draw();
      } }, icon('download', 16), `Laden (${FULL_SIZE_MB} MB)`);
      if (st.error) fullRow.append(h('div', { class: 'muted small' }, `⚠️ ${st.error}`));
      fullRow.append(btn);
      if (st.state === 'downloading') btn.click();
    }
    card.replaceChildren(...rows);
  };
  draw();
  return card;
}


/** Profil: Gruppen, Anzeigename, Sichtbarkeit in der Rangliste, Verwaltung (Administrator). */
function profileBox() {
  const box = h('div', { class: 'profile-box' }, loading(1));
  getProfile().then((p) => {
    const dn = h('input', { class: 'select', type: 'text', value: p.displayName, maxlength: 24, placeholder: 'Anzeigename' });
    const show = h('input', { type: 'checkbox', class: 'toggle', checked: p.showInRanking, onchange: (e) => saveProfile({ showInRanking: e.target.checked }).then(() => toast(e.target.checked ? 'Du erscheinst in der Rangliste' : 'Du bist in der Rangliste ausgeblendet')).catch((err) => toast(err.message)) });
    const groupsEl = h('div', { class: 'group-list' });
    const code = h('input', { class: 'select', type: 'text', placeholder: 'Einladungscode einer Gruppe', autocomplete: 'off' });
    const drawGroups = () => getGroups().then((gs) => {
      const mine = gs.filter((g) => g.member);
      groupsEl.replaceChildren(...(mine.length ? mine.map((g) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('b', {}, g.name), h('div', { class: 'muted small' }, `${g.members} Mitglied${g.members === 1 ? '' : 'er'}${g.admin ? ' · du verwaltest sie' : ''}`)),
        h('button', { class: 'btn small ghost', onclick: async () => {
          if (!(await modal(`„${g.name}“ verlassen?`, 'Du siehst die Mitglieder danach nicht mehr in Rangliste und Lobby. Zurück geht es nur mit einem Einladungscode.', [{ label: 'Abbrechen', value: false }, { label: 'Verlassen', value: true, class: 'danger' }]))) return;
          leaveGroup(g.id).then(drawGroups).catch((e) => toast(e.message));
        } }, 'Verlassen'))) : [h('p', { class: 'muted small' }, 'Du bist in keiner Gruppe – mit einem Einladungscode trittst du einer bei.')]));
    }).catch(() => groupsEl.replaceChildren());
    drawGroups();
    const pwBox = passwordBox(p.mustChangePassword);
    box.replaceChildren(
      p.mustChangePassword ? h('div', { class: 'pw-warning' }, icon('alert', 16), ' Du bist mit einem vorläufigen Passwort angemeldet – bitte lege jetzt ein eigenes fest.') : null,
      p.mustChangePassword ? pwBox : null,
      h('div', { class: 'section-title', style: 'margin:10px 0 6px' }, 'Gruppen'),
      groupsEl,
      h('div', { class: 'profile-row' }, code, h('button', { class: 'btn small', onclick: () => joinGroup(code.value.trim()).then((g) => { toast(`Willkommen in „${g.name}“`); code.value = ''; drawGroups(); }).catch((e) => toast(e.message)) }, 'Beitreten')),
      h('div', { class: 'section-title', style: 'margin:10px 0 6px' }, 'Profil'),
      h('div', { class: 'profile-row' }, dn, h('button', { class: 'btn small', onclick: () => saveProfile({ displayName: dn.value.trim() }).then(() => toast('Anzeigename gespeichert')).catch((e) => toast(e.message)) }, 'Speichern')),
      h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'In der Rangliste zeigen'), h('div', { class: 'muted small' }, 'Nur Zahlen wie Puzzle-Wertung und Serie – keine Partien.')), show),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn small', href: '#/rangliste' }, icon('trophy', 16), 'Rangliste'),
        p.admin || p.groupAdmin ? h('a', { class: 'btn small', href: '#/verwaltung' }, icon('settings', 16), 'Verwaltung & Einladen') : null,
        p.mustChangePassword ? null : h('button', { class: 'btn small', onclick: (e) => { e.currentTarget.replaceWith(pwBox); } }, 'Passwort ändern')));
  }).catch(() => { box.replaceChildren(); });
  return box;
}
/** Eigenes Passwort ändern */
function passwordBox(temp) {
  const old = h('input', { class: 'select', type: 'password', placeholder: temp ? 'Vorläufiges Passwort' : 'Bisheriges Passwort', autocomplete: 'current-password' });
  const neu = h('input', { class: 'select', type: 'password', placeholder: 'Neues Passwort (mind. 8 Zeichen)', autocomplete: 'new-password' });
  return h('form', { class: 'sync-form pw-form', onsubmit: async (e) => {
    e.preventDefault();
    try { await changePassword(old.value, neu.value); toast('Passwort geändert – andere Geräte sind abgemeldet.'); location.reload(); } catch (err) { toast(err.message); }
  } }, old, neu, h('button', { class: 'btn small primary', type: 'submit' }, 'Passwort speichern'));
}

/** Konto & Gruppen: Gruppen, Profil, Passwort, eigene Daten, Konto löschen */
export function renderAccount(root) {
  const main = h('main', { class: 'page narrow account-page' });
  root.append(header('Konto & Gruppen', { back: '#/settings' }), main);
  const s = syncState();
  if (!s.token) {
    main.append(h('section', { class: 'card' }, h('p', {}, 'Du bist nicht angemeldet. Melde dich unter Einstellungen → Synchronisierung an oder lege ein Konto an.'), h('a', { class: 'btn primary', href: '#/settings' }, 'Zu den Einstellungen')));
    return;
  }
  main.append(h('section', { class: 'card' }, h('div', { class: 'sync-head' }, h('div', { class: 'lead g-green' }, icon('user', 18)),
    h('div', { class: 'grow' }, h('b', {}, s.name), h('div', { class: 'muted small sync-server' }, s.server))), profileBox()),
  h('section', { class: 'card' },
    h('div', { class: 'section-title', style: 'margin:14px 0 6px' }, 'Deine Daten'),
        h('p', { class: 'muted small' }, 'Was auf dem Server gespeichert ist und wer es sieht: ', h('a', { href: '#/datenschutz' }, 'Datenschutz')),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: async () => {
            try { saveTextFile(`schachtrainer-meine-daten-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportMyData(), null, 1)); } catch (e) { toast(e.message); }
          } }, icon('download', 16), 'Meine Daten herunterladen'),
          h('button', { class: 'btn small danger', onclick: async () => {
            const pw = h('input', { class: 'select', type: 'password', placeholder: 'Passwort zur Bestätigung', autocomplete: 'current-password' });
            const ok = await modal('Konto löschen?', h('div', {},
              h('p', {}, 'Dein Konto und dein gespeicherter Fortschritt werden vom Server ', h('b', {}, 'endgültig gelöscht'), '. Laufende Online-Partien werden abgebrochen, in den Partien der anderen erscheinst du als „Gelöschtes Konto“.'),
              h('p', { class: 'muted small' }, 'Auf diesem Gerät bleiben deine Daten erhalten (sie verschwinden erst, wenn du die App deinstallierst oder die Website-Daten im Browser löschst).'), pw),
            [{ label: 'Abbrechen', value: false }, { label: 'Endgültig löschen', value: true, class: 'danger' }]);
            if (!ok) return;
            try { await deleteAccount(pw.value); toast('Dein Konto wurde gelöscht.'); location.hash = '#/settings'; } catch (e) { toast(e.message); }
          } }, icon('trash', 16), 'Konto löschen'))));
}
