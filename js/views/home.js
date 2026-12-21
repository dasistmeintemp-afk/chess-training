// Startseite und Trainingsübersicht
import { h, icon } from '../ui.js';
import { header } from '../components.js';
import { store, localDay } from '../storage.js';
import { getBot } from '../bots.js';
import { dueMistakes, dueOpenings, nextLesson, lessonProgress, nextRuleLesson } from '../due.js';
import { LESSONS, RULE_LESSONS } from '../lessons.js';
import { STAGES, stageStatus } from '../path.js';
import { newAchievements } from '../achievements.js';
import { revealAchievements } from '../celebrate.js';
import { syncState } from '../sync.js';
import { dailyResult, dailyStreak, dayKey } from '../competitions.js';
import { dueReviews } from '../lessonpractice.js';
import { loadProgram, weekProgress, currentStrength } from '../program.js';
import { onlineState, onlinePending, opponentOf } from '../online.js';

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
  { const due = Math.min(10, dueReviews().length); if (due) items.push({ icon: 'refresh', label: `Lektionen wiederholen (${due})`, href: '#/lesson/wiederholung', have: 0, need: 1 }); }
  items.push({ icon: 'puzzle', label: '5 Puzzles lösen', href: '#/puzzles', have: today.puzzle || 0, need: 5 });
  items.push({ icon: 'zap', label: dailyStreak() > 1 ? `Tagespuzzle (🔥 ${dailyStreak()} Tage)` : 'Tagespuzzle', href: '#/tagespuzzle', have: dailyResult(dayKey()) ? 1 : 0, need: 1 });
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
