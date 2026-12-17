// Fehler-Training: Deine eigenen Fehler aus analysierten Partien – mit Wiederholung in Intervallen.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, toast, sanDe, playMoveSound, sound, CLS, clsBadge } from '../ui.js';
import { header } from '../components.js';
import { store, uid } from '../storage.js';
import { evalPosition, MOTIFS } from '../analysis.js';
import { getEngine, winPctFor, formatScore } from '../engine.js';
import { pvToSan, uciToSan } from '../explain.js';
import { playFromPosition } from './play.js';
import { counterForGame } from '../counters.js';

const DAY = 86400000;
const INTERVALS = [0, 1, 3, 7, 16, 35, 90];

export function addMistakesFromGame(game) {
  if (!game.analysis || game.local) return 0; // Zu-zweit-Partien: nicht ins eigene Fehler-Training
  const list = store.mistakes();
  const have = new Set(list.map((m) => m.fen));
  let n = 0;
  for (const mv of game.analysis.moves) {
    if (mv.color !== game.userColor) continue;
    if (!['mistake', 'blunder', 'miss'].includes(mv.cls)) continue;
    if (!mv.before.best || have.has(mv.fenBefore)) continue;
    list.push({
      id: uid(), fen: mv.fenBefore, best: mv.before.best, line: mv.before.lines[0]?.pv || [mv.before.best],
      bestScore: mv.before.score, played: mv.uci, playedSan: mv.san, cls: mv.cls, gameId: game.id,
      explanation: mv.explanation, motif: mv.motif || null, box: 0, due: Date.now(), added: Date.now(), reps: 0, fails: 0,
    });
    n++;
  }
  store.saveMistakes(list);
  return n;
}

export function dueMistakes() {
  const now = Date.now();
  return store.mistakes().filter((m) => m.due <= now);
}

export function renderMistakes(root, motif = null) {
  const inMotif = (m) => !motif || m.motif === motif;
  let destroyed = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const info = h('div', { class: 'card' });
  let cur = null;
  let firstTry = true;

  root.append(header(motif ? `Üben: ${MOTIFS[motif]?.label || motif}` : 'Fehler-Training', { back: motif ? '#/stats' : '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, info)));

  function next() {
    const due = dueMistakes().filter(inMotif).sort((a, b) => a.due - b.due);
    const all = store.mistakes().filter(inMotif);
    info.innerHTML = '';
    if (!all.length) {
      board.set(new Chess(), {});
      info.append(h('h3', {}, 'Noch keine Fehler gesammelt'),
        h('p', {}, motif ? 'Zu dieser Fehlerart gibt es noch keine gespeicherten Stellungen.' : 'Spiele Partien und lass sie analysieren. Deine Fehler und Patzer landen automatisch hier – und du übst sie, bis du sie sicher findest.'),
        h('a', { class: 'btn primary', href: '#/play' }, 'Partie spielen'));
      return;
    }
    if (!due.length) {
      board.set(new Chess(), {});
      const nextDue = Math.min(...all.map((m) => m.due));
      info.append(h('div', { class: 'result-ico g-green' }, icon('check', 32)), h('h3', { class: 'center' }, 'Alles erledigt für heute!'),
        h('p', {}, `${all.length} Stellungen im Training. Nächste Wiederholung: ${new Date(nextDue).toLocaleDateString('de-DE')}.`),
        h('button', { class: 'btn', onclick: () => practiceAll() }, 'Trotzdem alle üben'));
      boxStats();
      return;
    }
    start(due[0], due.length);
  }

  function practiceAll() {
    const all = store.mistakes().filter(inMotif);
    start(all[Math.floor(Math.random() * all.length)], all.length, true);
  }

  function start(m, remaining, free = false) {
    cur = { ...m, free };
    firstTry = true;
    const c = new Chess(m.fen);
    board.setOrientation(c.turn());
    board.set(c, { interactive: c.turn() });
    info.innerHTML = '';
    info.append(h('div', { class: 'muted small' }, free ? 'Freies Üben' : `${remaining} fällig · Stufe ${m.box + 1}/${INTERVALS.length}`),
      h('p', {}, h('span', { class: 'turn-dot ' + c.turn() }), ' ', h('b', {}, `${c.turn() === 'w' ? 'Weiß' : 'Schwarz'} am Zug. `), `In dieser Stellung hast du `, h('b', {}, sanDe(m.playedSan)), ' gespielt (', clsBadge(m.cls), ` ${CLS[m.cls]?.label}). Finde den besseren Zug!`),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn small', onclick: () => { firstTry = false; board.setShapes([{ orig: m.best.slice(0, 2), brush: 'yellow' }]); } }, icon('bulb', 16), 'Hinweis'),
        h('button', { class: 'btn small', onclick: () => reveal(false) }, 'Lösung zeigen'),
        m.gameId ? h('a', { class: 'btn small', href: `#/review/${m.gameId}` }, 'Zur Partie') : null),
      (() => { // Fehler aus der Eröffnung einer Partie gegen eine typische Gegner-Eröffnung: Konter-Kapitel anbieten
        const g = m.gameId && store.game(m.gameId);
        const k = g && +String(m.fen).split(' ')[5] <= 12 ? counterForGame(g) : null; // nur Fehler in den ersten 12 Zügen
        return k ? h('a', { class: 'more-link', href: `#/konter/${k.id}` }, `Gegen ${k.name}: Konter-Training`, icon('next', 14)) : null;
      })());
  }

  async function onMove({ from, to, promotion }) {
    if (!cur) return;
    const c = new Chess(cur.fen);
    let mv;
    try { mv = c.move({ from, to, promotion }); } catch { return; }
    const uci = mv.from + mv.to + (mv.promotion || '');
    playMoveSound(mv);
    board.set(c, { lastMove: [from, to] });
    let ok = uci === cur.best || c.isCheckmate();
    let extra = '';
    if (!ok) {
      info.append(h('p', { class: 'muted' }, 'Prüfe …'));
      const e = await evalPosition(c.fen(), { depth: 14, multipv: 1 });
      if (destroyed || !e) return;
      const color = new Chess(cur.fen).turn();
      ok = winPctFor(cur.bestScore, color) - winPctFor(e.score, color) < 4;
      extra = ` (${formatScore(e.score)})`;
    }
    if (ok) {
      sound.good();
      grade(firstTry);
      info.innerHTML = '';
      info.append(h('h3', { style: { color: 'var(--accent)' } }, firstTry ? 'Richtig!' : 'Richtig (mit Hilfe)'),
        h('p', {}, `${sanDe(mv.san)}${extra} – ${uci === cur.best ? 'genau der Engine-Zug' : 'ebenfalls stark'}.`),
        h('p', { html: `Beste Variante: ${pvToSan(cur.fen, cur.line, 8)}` }),
        h('p', { class: 'small', html: cur.explanation || '' }),
        h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', onclick: next }, 'Weiter', icon('next', 18)), h('button', { class: 'btn small', onclick: () => playFromPosition(cur.fen) }, icon('knight', 16), 'Stellung ausspielen')));
    } else {
      sound.bad();
      firstTry = false;
      info.querySelector('.muted:last-child')?.remove();
      info.append(h('p', {}, h('b', { style: { color: 'var(--danger)' } }, sanDe(mv.san)), `${extra} ist nicht besser. Nochmal!`));
      setTimeout(() => { if (!destroyed) board.set(new Chess(cur.fen), { interactive: new Chess(cur.fen).turn() }); }, 700);
    }
  }

  function reveal() {
    firstTry = false;
    grade(false);
    const c = new Chess(cur.fen);
    board.set(c, { shapes: [arrow(cur.best, 'green'), arrow(cur.played, 'red')] });
    info.innerHTML = '';
    info.append(h('h3', {}, 'Lösung'),
      h('p', { html: `Bester Zug: <b>${sanDe(uciToSan(cur.fen, cur.best))}</b> (grün). Du hattest <b>${sanDe(cur.playedSan)}</b> gespielt (rot).` }),
      h('p', { html: `Variante: ${pvToSan(cur.fen, cur.line, 8)}` }),
      h('p', { class: 'small', html: cur.explanation || '' }),
      h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', onclick: next }, 'Weiter', icon('next', 18)), h('button', { class: 'btn small', onclick: () => playFromPosition(cur.fen) }, icon('knight', 16), 'Stellung ausspielen')));
  }

  function grade(success) {
    if (!cur || cur.graded || cur.free) { if (cur) cur.graded = true; return; }
    cur.graded = true;
    const list = store.mistakes();
    const m = list.find((x) => x.id === cur.id);
    if (!m) return;
    m.reps++;
    if (success) { m.box = Math.min(INTERVALS.length - 1, m.box + 1); m.due = Date.now() + INTERVALS[m.box] * DAY; }
    else { m.fails++; m.box = 0; m.due = Date.now() + 10 * 60000; }
    store.saveMistakes(list);
    store.logActivity('mistake');
  }

  function boxStats() {
    const all = store.mistakes();
    const boxes = INTERVALS.map((_, i) => all.filter((m) => m.box === i).length);
    info.append(h('div', { class: 'boxes' }, boxes.map((n, i) => h('div', { class: 'box' }, h('b', {}, n), h('span', { class: 'small muted' }, i === INTERVALS.length - 1 ? 'Gemeistert' : `Stufe ${i + 1}`)))));
  }

  next();
  return () => { destroyed = true; getEngine().cancelAll(); board.destroy(); };
}
