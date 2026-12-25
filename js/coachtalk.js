// Erklär-Coach: Fragen zum eigenen Spiel – beantwortet aus den eigenen Daten (analysierte Partien, Spielerprofil,
// Übungen), nicht von einer Sprach-KI. Dadurch offline, kostenlos und immer korrekt; dafür nur die Fragen, die der
// Coach kennt (freier Text wird über Stichworte zugeordnet).
import { store } from './storage.js';
import { ownAnalysed, errorRate, currentGoal, todaySession, errorsOf, FINAL_TARGET } from './leitplan.js';
import { computeProfile, AREAS } from './profile.js';
import { openingStats, phaseStats, timePressureStats, pointsOf } from './statinsights.js';
import { MOTIFS, unpackAnalysis } from './analysis.js';
import { safetyAccuracy, safetyStats } from './safetycheck.js';
import { sanDe } from './notation.js';

/** @typedef {{ text: string[], links: { label: string, href: string }[], followups: string[] }} Answer */
const f1 = (x) => (x == null ? '–' : x.toFixed(1).replace('.', ','));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const strip = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/** Was die Bereiche bedeuten und wie man sie verbessert */
export const AREA_HELP = {
  vigilance: {
    what: 'Wachsamkeit heißt: nichts einstellen und die Drohungen des Gegners sehen, bevor es zu spät ist. Die meisten Partien unter 1500 werden durch hängende Figuren und übersehene Matts entschieden – nicht durch Strategie.',
    tips: ['Vor jedem Zug drei Fragen: Was hat der letzte Zug des Gegners verändert? Was hängt nach meinem Zug? Welche Schachs, Schlagzüge und Drohungen hat der Gegner dann?', 'Erst den Zug finden, dann die Hand bewegen – der Zug wird erst gespielt, wenn die Prüfung fertig ist.', 'Täglich ein paar Sicherheits-Checks und „Was droht?“-Aufgaben machen die Prüfung zur Gewohnheit.'],
    links: [{ label: 'Sicherheits-Check', href: '#/sicherheitscheck' }, { label: '„Was droht?“', href: '#/threats' }],
  },
  tactics: {
    what: 'Taktik sehen heißt: die Chancen nutzen, die der Gegner dir lässt – Matts, Gabeln, hängende Figuren. Wer Taktik übersieht, gibt gewonnene Partien aus der Hand.',
    tips: ['Wenn der Gegner zieht, frag dich immer: Was greift der Zug an – und was lässt er ungedeckt?', 'Suche zuerst nach Schachs, dann nach Schlagzügen, dann nach Drohungen (in dieser Reihenfolge).', 'Taktische Muster lernt man durch Wiederholung: Täglich Puzzles zu deinen schwächsten Themen.'],
    links: [{ label: 'Puzzles: deine Schwächen', href: '#/puzzles/weak' }, { label: 'Lektionen', href: '#/lessons' }],
  },
  opening: {
    what: 'In der Eröffnung entscheidet sich, ob du bequem ins Mittelspiel kommst. Ziel ist nicht, Varianten auswendig zu kennen, sondern gesund zu entwickeln.',
    tips: ['Zentrum besetzen, Leichtfiguren entwickeln, früh rochieren – und keine Figur zweimal ziehen ohne Grund.', 'Die Dame nicht zu früh herausholen und den Punkt f7 (bzw. f2) im Blick behalten.', 'Lieber wenige Eröffnungen gut verstehen: In der Theorie jeder Eröffnung stehen die Pläne, dann die Züge.'],
    links: [{ label: 'Eröffnungen', href: '#/openings' }, { label: 'Lektion: Eröffnungsprinzipien', href: '#/lesson/opening-principles' }],
  },
  middlegame: {
    what: 'Im Mittelspiel braucht man einen Plan und muss Varianten rechnen. Fehler entstehen hier oft, weil man ohne Plan zieht oder eine Antwort des Gegners nicht zu Ende rechnet.',
    tips: ['Frag dich: Was ist meine schlechteste Figur – und wie verbessere ich sie?', 'Bei Abtauschen und Schlagzügen die Variante bis zum Ende rechnen: Wer schlägt zuletzt?', 'Erst prüfen, was der Gegner will (Prophylaxe), dann den eigenen Plan verfolgen.'],
    links: [{ label: 'Rechnen & Visualisieren', href: '#/calc' }, { label: 'Lektion: Einen Plan finden', href: '#/lesson/plans' }],
  },
  endgame: {
    what: 'Im Endspiel wird eine gewonnene Stellung verwertet oder eine schlechtere gerettet. Wenige Grundtechniken entscheiden sehr viele Partien.',
    tips: ['Der König ist im Endspiel eine starke Figur – bring ihn in die Mitte.', 'Freibauern müssen laufen; rechne Bauernrennen mit der Quadratregel.', 'Opposition, Lucena und Philidor kennen – dann sind die meisten Turm- und Bauernendspiele kein Rätsel mehr.'],
    links: [{ label: 'Endspiel-Training', href: '#/endgames' }, { label: 'Lektion: Opposition', href: '#/lesson/opposition' }],
  },
  time: {
    what: 'Zeiteinteilung heißt: die Bedenkzeit dort einsetzen, wo sie gebraucht wird. Wer in Zeitnot gerät, macht fast immer mehr Fehler.',
    tips: ['In der Eröffnung reichen bekannte Züge oft in wenigen Sekunden – spare Zeit für kritische Stellungen.', 'Lange nachdenken, wenn sich etwas verändert hat: nach Schlagzügen, Schachs oder einem Plan des Gegners.', 'Spiele zum Üben Partien mit Inkrement (z. B. 15 | 10) – das nimmt den Druck aus der Zeitnot.'],
    links: [{ label: 'Partie mit mehr Zeit', href: '#/play' }],
  },
};

/** Fragen, die der Coach beantworten kann (Reihenfolge = Vorschläge) */
export const QUESTIONS = [
  { id: 'overview', q: 'Wie stehe ich insgesamt da?', keys: ['insgesamt', 'stehe', 'überblick', 'stand', 'niveau', 'wie gut'] },
  { id: 'next', q: 'Was soll ich als Nächstes üben?', keys: ['üben', 'trainieren', 'nächstes', 'heute', 'woran arbeiten', 'was soll ich'] },
  { id: 'fewer', q: 'Wie mache ich weniger Fehler?', keys: ['weniger fehler', 'fehlerfrei', 'patzer', 'einstellen', 'verbessern', 'besser werden'] },
  { id: 'lastgame', q: 'Was war in meiner letzten Partie mein größter Fehler?', keys: ['letzte partie', 'letzten partie', 'größter fehler', 'grösster fehler', 'diese partie'] },
  { id: 'losing', q: 'Warum verliere ich meine Partien?', keys: ['verliere', 'verloren', 'niederlage'] },
  { id: 'openings', q: 'Welche Eröffnung liegt mir?', keys: ['eröffnung', 'eroeffnung', 'opening'] },
  { id: 'progress', q: 'Werde ich besser?', keys: ['besser geworden', 'werde ich besser', 'entwicklung', 'fortschritt', 'verlauf'] },
  ...AREAS.map((a) => ({ id: `area:${a.id}`, q: `Wie bin ich bei „${a.label}“?`, keys: { vigilance: ['wachsam', 'hängen', 'drohung'], tactics: ['taktik', 'gabel', 'kombination'], opening: [], middlegame: ['mittelspiel', 'plan'], endgame: ['endspiel', 'endgame'], time: ['zeit', 'zeitnot', 'uhr'] }[a.id] })),
];
const Q = Object.fromEntries(QUESTIONS.map((x) => [x.id, x]));
export const questionText = (id) => Q[id]?.q || id;

/** Freien Text einer Frage zuordnen (Stichworte, längste Übereinstimmung gewinnt); null, wenn nichts passt */
export function matchQuestion(text) {
  const t = String(text || '').toLowerCase();
  let best = null; let len = 0;
  for (const x of QUESTIONS) for (const k of x.keys) if (k && t.includes(k) && k.length > len) { best = x.id; len = k.length; }
  return best;
}

/** Daten für die Antworten (einmal je Gespräch berechnet) */
export function coachContext(games = ownAnalysed()) {
  const profile = computeProfile(games);
  return { games, profile, er: errorRate(games), goal: currentGoal(), session: todaySession() };
}

const needGames = (ctx, n = 3) => ctx.games.length >= n ? null : {
  text: [`Dafür brauche ich mindestens ${plural(n, 'analysierte Partie', 'analysierte Partien')} von dir – bisher ${plural(ctx.games.length, 'ist es eine', 'sind es')}${ctx.games.length === 1 ? '' : ` ${ctx.games.length}`}.`, 'Spiel eine Partie gegen den Computer oder online, oder importiere deine Partien von Lichess oder chess.com – danach analysiert die App sie automatisch.'],
  links: [{ label: 'Partie spielen', href: '#/play' }, { label: 'Partien importieren', href: '#/games' }], followups: ['next'],
};

/** Die größten Fehler einer Partie (Verlust an Gewinnchance), mit Erklärung, wenn die Analyse sich entpacken lässt */
export function biggestMistakes(g, n = 1) {
  let moves = g.analysis.moves;
  try { const A = unpackAnalysis(g.analysis, g.startFen, g.moves); if (A?.moves?.length) moves = A.moves; } catch { /* gepackte Kennzahlen reichen */ }
  return moves.map((m, i) => ({ ...m, ply: m.ply ?? i, drop: (m.winBefore ?? 0) - (m.winAfter ?? 0) }))
    .filter((m) => m.color === g.userColor && ['mistake', 'blunder', 'miss'].includes(m.cls))
    .sort((a, b) => b.drop - a.drop).slice(0, n);
}

/**
 * Antwort auf eine Frage.
 * @param {string} id Frage (z. B. 'overview', 'area:endgame', 'lastgame')
 * @param {ReturnType<typeof coachContext>} ctx
 * @param {{ gameId?: string }} [opt]
 * @returns {Answer}
 */
export function answer(id, ctx, opt = {}) {
  const { profile, er, goal } = ctx;
  if (id === 'overview') {
    const miss = needGames(ctx); if (miss) return miss;
    const recent = er.recent ?? 0;
    const text = [`Du spielst gerade im Schnitt mit ${f1(er.recent)} Fehlern je Partie (Fehler, Patzer und verpasste Chancen, letzte ${Math.min(10, er.n)} Partien).`];
    if (goal.target != null) text.push(recent <= goal.target ? `Das Ziel deiner Stufe „${goal.stage.title}“ (unter ${f1(goal.target)}) hast du erreicht – jetzt fehlt noch die Prüfung im Stufen-Pfad.` : `Das Ziel deiner Stufe „${goal.stage.title}“ liegt bei unter ${f1(goal.target)} – da fehlen noch ${f1(recent - goal.target)}. Endziel: unter ${f1(FINAL_TARGET)}.`);
    const line = (x) => `• ${x.label}: ${(x.reasons[0] || x.level).replace(/ \(\d+ Züge\)/, '')}`;
    if (profile.strengths.length) text.push('Deine Stärken:', ...profile.strengths.map(line));
    if (profile.weaknesses.length) text.push('Daran solltest du arbeiten:', ...profile.weaknesses.map(line));
    return { text, links: [{ label: 'Leitplan', href: '#/leitplan' }], followups: ['next', ...profile.weaknesses.slice(0, 1).map((a) => `area:${a.id}`), 'progress'] };
  }
  if (id === 'next') {
    const open = ctx.session.filter((b) => !b.done);
    const text = [];
    if (!open.length) text.push('Deine Einheit für heute ist geschafft – stark! Wenn du noch Lust hast: eine Partie spielen und danach „Fehler nochmal versuchen“.');
    else {
      text.push(`Für heute stehen noch ${plural(open.length, 'Schritt', 'Schritte')} an – in dieser Reihenfolge, weil zuerst gefestigt wird, was du schon kannst, und dann Neues und deine Schwächen drankommen:`);
      for (const b of open.slice(0, 4)) text.push(`• ${b.label}: ${b.sub}`);
    }
    if (profile.weaknesses.length) text.push(`Warum ${profile.weaknesses.map((a) => `„${a.label}“`).join(' und ')}? Das sind laut deinen Partien deine schwächsten Bereiche – dort bringt jede Übung am meisten.`);
    return { text, links: open[0] ? [{ label: `Los: ${open[0].label}`, href: open[0].href }] : [{ label: 'Partie spielen', href: '#/play' }], followups: ['fewer', ...profile.weaknesses.slice(0, 1).map((a) => `area:${a.id}`)] };
  }
  if (id === 'fewer') {
    const text = ['Weniger Fehler entstehen vor allem durch eine feste Routine vor jedem Zug:', '1. Was hat der letzte Zug des Gegners verändert – was greift er an, was droht er?', '2. Welche Züge habe ich (zuerst Schachs, Schlagzüge, Drohungen)?', '3. Bevor ich ziehe: Was hängt danach? Was kann der Gegner dann schlagen oder drohen?'];
    const cnt = {};
    for (const g of ctx.games.slice(-30)) for (const m of g.analysis.moves) if (m.color === g.userColor && ['mistake', 'blunder', 'miss'].includes(m.cls) && m.motif) cnt[m.motif] = (cnt[m.motif] || 0) + 1;
    const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    if (top && MOTIFS[top[0]]) text.push(`Bei dir passiert am häufigsten: ${MOTIFS[top[0]].label} (${top[1]}× in deinen letzten Partien). ${MOTIFS[top[0]].tip}`);
    const tp = timePressureStats(ctx.games.slice(-30));
    if (tp.low.n >= 5 && tp.rest.n >= 10 && tp.low.per10 - tp.rest.per10 > 0.5) text.push(`Außerdem: In Zeitnot machst du ${f1(tp.low.per10)} statt ${f1(tp.rest.per10)} Fehler je 10 Züge – teile deine Zeit früher ein.`);
    const acc = safetyAccuracy(); if (acc != null && safetyStats().n >= 10) text.push(`Im Sicherheits-Check liegst du bei ${Math.round(acc * 100)} % – ${acc >= 0.85 ? 'die Routine sitzt schon gut, jetzt muss sie in die Partien.' : 'hier lohnt sich tägliches Üben besonders.'}`);
    const links = [{ label: 'Sicherheits-Check', href: '#/sicherheitscheck' }];
    if (top && MOTIFS[top[0]]) links.push({ label: MOTIFS[top[0]].action[1], href: MOTIFS[top[0]].action[0] });
    return { text, links, followups: ['area:vigilance', 'lastgame'] };
  }
  if (id === 'lastgame') {
    const miss = needGames(ctx, 1); if (miss) return miss;
    const g = (opt.gameId && ctx.games.find((x) => x.id === opt.gameId)) || ctx.games.at(-1);
    const [m] = biggestMistakes(g);
    const no = (ply) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
    if (!m) return { text: [`In dieser Partie (${f1(errorsOf(g))} Fehler) hast du keinen echten Fehler gemacht – sehr sauber gespielt!`], links: [{ label: 'Partie ansehen', href: `#/review/${g.id}` }], followups: ['progress', 'next'] };
    const text = [`Dein größter Fehler war ${no(m.ply)} ${m.san ? sanDe(m.san) : 'dieser Zug'}${m.drop > 0 ? ` – deine Gewinnchance fiel dadurch um etwa ${Math.round(m.drop)} Prozentpunkte` : ''}.`];
    if (m.explanation) text.push(strip(m.explanation));
    if (m.motif && MOTIFS[m.motif]) text.push(`Art des Fehlers: ${MOTIFS[m.motif].label}. ${MOTIFS[m.motif].tip}`);
    const all = g.analysis.moves.filter((x) => x.color === g.userColor && ['mistake', 'blunder', 'miss'].includes(x.cls)).length;
    if (all > 1) text.push(`Insgesamt waren es ${all} Fehler – alle kannst du mit „Fehler nochmal versuchen“ selbst korrigieren.`);
    return { text, links: [{ label: 'Zum Zug in der Analyse', href: `#/review/${g.id}` }], followups: ['fewer', 'losing'] };
  }
  if (id === 'losing') {
    const miss = needGames(ctx, 5); if (miss) return miss;
    const lost = ctx.games.filter((g) => pointsOf(g) === 0).slice(-20);
    if (!lost.length) return { text: ['In deinen analysierten Partien hast du nicht verloren – da gibt es nichts zu erklären!'], links: [], followups: ['progress'] };
    const onTime = lost.filter((g) => /Zeit/i.test(g.reason || '')).length;
    const hadWin = lost.filter((g) => g.analysis.moves.some((m) => m.color === g.userColor && m.winBefore >= 75)).length;
    const phases = phaseStats(lost);
    const text = [`Ich habe deine letzten ${plural(lost.length, 'verlorene Partie', 'verlorenen Partien')} angesehen:`];
    if (hadWin) text.push(`• In ${hadWin} davon standest du zwischendurch klar besser – die Partie ging also nicht am Anfang, sondern beim Verwerten verloren.`);
    if (onTime) text.push(`• ${plural(onTime, 'Partie', 'Partien')} gingen auf Zeit verloren.`);
    const worst = Object.entries(phases).filter(([, x]) => x.n >= 10).sort((a, b) => b[1].per10 - a[1].per10)[0];
    if (worst) text.push(`• Die meisten Fehler in diesen Partien passierten ${{ opening: 'in der Eröffnung', middlegame: 'im Mittelspiel', endgame: 'im Endspiel' }[worst[0]]} (${f1(worst[1].per10)} je 10 Züge).`);
    const bl = lost.reduce((s, g) => s + g.analysis.moves.filter((m) => m.color === g.userColor && m.cls === 'blunder').length, 0) / lost.length;
    text.push(`• Im Schnitt ${f1(bl)} Patzer je verlorener Partie – ${bl >= 1 ? 'ein einzelner Patzer entscheidet oft schon die Partie. Die Sicherheitsroutine vor jedem Zug hilft hier am meisten.' : 'es sind eher viele kleine Ungenauigkeiten als einzelne Patzer.'}`);
    return { text, links: [{ label: hadWin ? 'Endspiel-Training' : 'Sicherheits-Check', href: hadWin ? '#/endgames' : '#/sicherheitscheck' }], followups: ['fewer', 'area:endgame'] };
  }
  if (id === 'openings') {
    const list = openingStats(store.games().filter((g) => (!g.imported || g.external) && g.result));
    if (!list.length) return { text: ['Dafür brauche ich mindestens zwei Partien mit derselben Eröffnung.'], links: [{ label: 'Eröffnungen', href: '#/openings' }], followups: ['area:opening'] };
    const enough = list.filter((x) => x.n >= 3);
    const pool = enough.length ? enough : list;
    const best = pool.slice().sort((a, b) => b.score - a.score)[0]; const worst = pool.slice().sort((a, b) => a.score - b.score)[0];
    const col = (c) => (c === 'w' ? 'mit Weiß' : 'mit Schwarz');
    const text = [`Am besten liegt dir ${best.name} ${col(best.color)}: ${Math.round(best.score)} % der Punkte aus ${plural(best.n, 'Partie', 'Partien')}.`];
    if (worst !== best) text.push(`Am schwersten tust du dich mit ${worst.name} ${col(worst.color)}: ${Math.round(worst.score)} % aus ${plural(worst.n, 'Partie', 'Partien')}.${worst.training ? ' Hier lohnt sich die Theorie: erst die Idee und Pläne verstehen, dann die Züge.' : ''}`);
    text.push('Tipp: Lieber zwei, drei Eröffnungen gut verstehen als viele oberflächlich.');
    return { text, links: worst.training && worst !== best ? [{ label: `${worst.name} üben`, href: worst.training.href }] : [{ label: 'Eröffnungen', href: '#/openings' }], followups: ['area:opening', 'next'] };
  }
  if (id === 'progress') {
    const miss = needGames(ctx, 5); if (miss) return miss;
    const text = [];
    if (er.previous != null && er.recent != null) text.push(er.recent < er.previous ? `Ja! Deine Fehlerquote ist von ${f1(er.previous)} auf ${f1(er.recent)} Fehler je Partie gesunken (je 10 Partien verglichen).` : er.recent > er.previous ? `Gerade nicht: Deine Fehlerquote ist von ${f1(er.previous)} auf ${f1(er.recent)} Fehler je Partie gestiegen. Das passiert oft gegen stärkere Gegner oder in schnellen Partien – bleib bei deiner täglichen Einheit.` : `Deine Fehlerquote ist gleich geblieben (${f1(er.recent)} je Partie).`);
    else text.push(`Für einen Vergleich brauche ich mehr Partien (mindestens 15, bisher ${ctx.games.length}). Aktuell: ${f1(er.recent)} Fehler je Partie.`);
    const pr = store.playerRating();
    const h = pr.history || [];
    if (pr.games >= 5 && h.length >= 2) text.push(`Deine Wertung aus gewerteten Partien: ${pr.r} (vor ${plural(Math.min(10, h.length - 1), 'Partie', 'Partien')}: ${h[Math.max(0, h.length - 11)].r}).`);
    const ps = store.puzzleState();
    if ((ps.history || []).length >= 20) text.push(`Puzzle-Wertung: ${ps.rating} (vor 20 Puzzles: ${ps.history[ps.history.length - 20].r}).`);
    return { text, links: [{ label: 'Statistik', href: '#/stats' }], followups: ['overview', 'next'] };
  }
  if (id.startsWith('area:')) {
    const a = profile.areas.find((x) => x.id === id.slice(5));
    const help = AREA_HELP[a?.id];
    if (!a || !help) return { text: ['Dazu kann ich noch nichts sagen.'], links: [], followups: ['overview'] };
    const text = [help.what];
    if (a.score == null) text.push('Für eine Einschätzung habe ich noch zu wenig Daten aus deinen Partien und Übungen.');
    else text.push(`Bei dir: ${a.level} (${a.score} von 100) – ${a.reasons.join(', ')}.`);
    text.push('So wirst du besser:', ...help.tips.map((t) => `• ${t}`));
    return { text, links: [{ label: a.train, href: a.href }, ...help.links.filter((l) => l.href !== a.href)].slice(0, 3), followups: ['next', 'fewer'] };
  }
  return { text: ['Das kann ich (noch) nicht beantworten. Ich beantworte Fragen zu deinem Spiel – zum Beispiel diese:'], links: [], followups: ['overview', 'next', 'fewer', 'lastgame'] };
}

/**
 * Die Daten des Spielers als kompakter Text für den KI-Coach (Grundlage seiner Antworten).
 * Enthält nur Schachdaten – keine Namen, Konten oder Geräteinformationen.
 * @param {ReturnType<typeof coachContext>} ctx
 */
export function aiContext(ctx) {
  const { games, profile, er, goal } = ctx;
  const L = [];
  L.push(`Stufe im Stufen-Pfad: ${goal.stage.title}${goal.target != null ? ` (Ziel: unter ${f1(goal.target)} Fehler je Partie)` : ''}. Endziel: unter ${f1(FINAL_TARGET)}.`);
  L.push(games.length ? `Analysierte Partien: ${games.length}. Fehler (Fehler, Patzer, verpasste Chancen) je Partie, letzte 10: ${f1(er.recent)}${er.previous != null ? `, die 10 davor: ${f1(er.previous)}` : ''}. Patzer je Partie: ${f1(er.blunders)}.` : 'Noch keine analysierten Partien.');
  const pr = store.playerRating(); const ps = store.puzzleState();
  L.push(`Wertung aus gewerteten Partien gegen den Computer: ${pr.games ? pr.r : 'noch keine'}. Puzzle-Wertung: ${ps.rating}.`);
  L.push('Spielerprofil (0–100, höher ist besser):');
  for (const a of profile.areas) L.push(`- ${a.label}: ${a.score == null ? 'zu wenig Daten' : `${a.score} (${a.level})${a.reasons.length ? ` – ${a.reasons.join('; ')}` : ''}`}`);
  if (profile.strengths.length) L.push(`Stärken: ${profile.strengths.map((a) => a.label).join(', ')}.`);
  if (profile.weaknesses.length) L.push(`Schwächen: ${profile.weaknesses.map((a) => a.label).join(', ')}.`);
  const cnt = {};
  for (const g of games.slice(-30)) for (const m of g.analysis.moves) if (m.color === g.userColor && ['mistake', 'blunder', 'miss'].includes(m.cls) && m.motif) cnt[m.motif] = (cnt[m.motif] || 0) + 1;
  const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 4).filter(([k]) => MOTIFS[k]);
  if (top.length) L.push(`Häufigste Fehlerursachen (letzte 30 Partien): ${top.map(([k, n]) => `${MOTIFS[k].label} ${n}×`).join(', ')}.`);
  const tp = timePressureStats(games.slice(-30));
  if (tp.low.n >= 5) L.push(`Zeitnot: in Zeitnot ${f1(tp.low.per10)}, sonst ${f1(tp.rest.per10)} Fehler je 10 Züge; ${tp.lostOnTime} Partien auf Zeit verloren.`);
  const ops = openingStats(store.games().filter((g) => (!g.imported || g.external) && g.result)).slice(0, 6);
  if (ops.length) L.push(`Eröffnungen: ${ops.map((x) => `${x.name} (${x.color === 'w' ? 'Weiß' : 'Schwarz'}, ${x.n} Partien, ${Math.round(x.score)} % Punkte)`).join('; ')}.`);
  const acc = safetyAccuracy(); if (acc != null && safetyStats().n >= 10) L.push(`Sicherheits-Check (sicher oder Patzer erkennen): ${Math.round(acc * 100)} % richtig.`);
  const recent = games.slice(-5).reverse();
  if (recent.length) {
    L.push('Letzte Partien (neueste zuerst):');
    for (const g of recent) {
      const p = pointsOf(g);
      const res = p === 1 ? 'gewonnen' : p === 0 ? 'verloren' : 'remis';
      const opp = g.external ? `auf ${g.external === 'lichess' ? 'Lichess' : 'chess.com'}` : g.online ? 'online' : 'gegen den Computer';
      L.push(`- ${res} ${opp} als ${g.userColor === 'w' ? 'Weiß' : 'Schwarz'}${g.opening ? `, ${g.opening}` : ''}${g.reason ? `, ${g.reason}` : ''}: ${errorsOf(g)} Fehler${g.analysis.accuracy?.[g.userColor] != null ? `, Genauigkeit ${Math.round(g.analysis.accuracy[g.userColor])} %` : ''}${g.analysis.rating?.[g.userColor] ? `, gespielt wie etwa ${g.analysis.rating[g.userColor]}` : ''}`);
    }
    const last = games.at(-1);
    const ms = biggestMistakes(last, 3);
    if (ms.length) {
      L.push('Größte Fehler der letzten Partie (Bewertung von Stockfish):');
      for (const m of ms) L.push(`- Zug ${Math.floor(m.ply / 2) + 1}${m.ply % 2 ? '…' : '.'} ${m.san ? sanDe(m.san) : '?'}${m.motif && MOTIFS[m.motif] ? ` (${MOTIFS[m.motif].label})` : ''}${m.drop > 0 ? `, Gewinnchance −${Math.round(m.drop)} Prozentpunkte` : ''}${m.explanation ? `: ${strip(m.explanation)}` : ''}`);
    }
  }
  const open = ctx.session.filter((b) => !b.done);
  if (open.length) L.push(`Heute im Trainingsplan noch offen: ${open.map((b) => b.label).join('; ')}.`);
  return L.join('\n').slice(0, 8000);
}

/** Antwort der KI für die Anzeige: Absätze und Aufzählungen, ohne Markdown-Zeichen */
export const aiParagraphs = (text) => String(text || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').split(/\n+/).map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/^[-*]\s+/, '• '));
