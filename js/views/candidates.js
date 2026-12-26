// Kandidatenzüge-Training: erst 2–3 Kandidaten ziehen (das Brett springt danach zurück), dann einen wählen.
// Stockfish bewertet anschließend jeden Kandidaten und zeigt, ob der beste Zug dabei war.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sound, sanDe, loading } from '../ui.js';
import { header, progressBar } from '../components.js';
import { store } from '../storage.js';
import { loadPuzzleRange } from '../puzzles.js';
import { practiceData } from '../lessonpractice.js';
import { uciToSan } from '../explain.js';
import { evalPosition } from '../analysis.js';
import { buildCandidateRound, judge, cpOf, recordCandidate, finishCandidateRound, foundRate, candidateStats, MAX_CANDIDATES, ROUND } from '../candidates.js';

const COLOR = { w: 'Weiß', b: 'Schwarz' };
const BRUSH = ['blue', 'yellow', 'red'];
const GRADE = { best: ['Bester Zug', 'var(--accent)'], good: ['Gut', 'var(--accent)'], weak: ['Ungenau', 'var(--warn, #e0a030)'], bad: ['Fehler', 'var(--danger)'] };
const SEEN_KEY = 'sct.candidatesSeen';

export function renderCandidates(root) {
  let destroyed = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const bar = progressBar();
  const label = h('div', { class: 'muted small' });
  const info = h('div', { class: 'card cand-card' }, loading(2));
  root.append(header('Kandidatenzüge', { back: '#/train' }),
    h('main', { class: 'game-layout fit fit-puzzle' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, label, bar.el), info)));

  let items = []; let i = 0; let found = 0;
  /** @type {{ item: any, chess: Chess, cands: string[], phase: 'collect'|'choose'|'done' }|null} */
  let cur = null;

  async function start() {
    info.replaceChildren(loading(2));
    const r = store.puzzleState().rating;
    const [pz, practice] = await Promise.all([loadPuzzleRange(r - 200, r + 200).then((a) => a.filter((p) => p.rating >= r - 200 && p.rating <= r + 200)).catch(() => []), practiceData()]);
    if (destroyed) return;
    let seen = []; try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch { seen = []; }
    items = buildCandidateRound(pz, practice, { seen });
    i = 0; found = 0;
    if (!items.length) { info.replaceChildren(h('p', {}, 'Keine Stellungen gefunden – bitte einmal online öffnen.')); return; }
    show();
  }
  function markSeen(key) {
    let seen = []; try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); } catch { seen = []; }
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen.filter((k) => k !== key), key].slice(-200)));
  }
  const san = (fen, u) => sanDe(uciToSan(fen, u));
  const shapes = () => cur.cands.map((u, k) => arrow(u, BRUSH[k]));

  function show() {
    bar.set(i / items.length);
    if (i >= items.length) { finish(); return; }
    const it = items[i];
    markSeen(it.key);
    cur = { item: it, chess: new Chess(it.fen), cands: [], phase: 'collect' };
    info.dataset.key = it.key; // für die Tests
    board.setOrientation(cur.chess.turn());
    label.textContent = `Stellung ${i + 1} von ${items.length} · bester Zug ${found}-mal unter deinen Kandidaten`;
    drawCollect();
  }
  function drawCollect() {
    board.set(cur.chess, { interactive: cur.cands.length < MAX_CANDIDATES ? cur.chess.turn() : null, shapes: shapes() });
    const it = cur.item; const n = cur.cands.length;
    info.replaceChildren(
      h('p', {}, h('span', { class: `turn-dot ${cur.chess.turn()}` }), ` ${COLOR[cur.chess.turn()]} am Zug · `, h('span', { class: 'muted' }, it.kind === 'tactic' ? 'Taktik' : 'ruhige Stellung aus einer Meisterpartie')),
      h('p', { class: 'small' }, n === 0 ? 'Schritt 1: Suche Kandidaten – ziehe 2 bis 3 Züge, die in Frage kommen. Denk an Schachs, Schlagzüge und Drohungen, aber auch an ruhige Verbesserungen.'
        : n < MAX_CANDIDATES ? `Noch ${MAX_CANDIDATES - n} Kandidat${MAX_CANDIDATES - n === 1 ? '' : 'en'} möglich – oder entscheide dich jetzt.` : 'Drei Kandidaten – jetzt entscheiden.'),
      n ? h('div', { class: 'cand-list' }, cur.cands.map((u, k) => h('div', { class: 'cand-row' },
        h('span', { class: `cand-dot c${k}` }), h('b', {}, san(it.fen, u)),
        h('button', { class: 'icon-btn small', 'aria-label': 'Kandidat entfernen', onclick: () => { cur.cands.splice(k, 1); drawCollect(); } }, icon('x', 16))))) : null,
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary', disabled: n < 2, onclick: drawChoose }, icon('check', 18), n < 2 ? `Mindestens 2 Kandidaten (${n}/2)` : 'Kandidaten fertig – entscheiden'),
        h('button', { class: 'btn small ghost', onclick: () => reveal(null) }, 'Auflösen')));
  }
  function onMove({ from, to, promotion }) {
    if (!cur || cur.phase !== 'collect') return;
    const test = new Chess(cur.item.fen);
    let m; try { m = test.move({ from, to, promotion }); } catch { drawCollect(); return; }
    const u = m.from + m.to + (m.promotion || '');
    if (!cur.cands.includes(u) && cur.cands.length < MAX_CANDIDATES) cur.cands.push(u);
    drawCollect(); // Brett springt zurück, Pfeil bleibt
  }
  function drawChoose() {
    cur.phase = 'choose';
    board.set(cur.chess, { shapes: shapes() });
    info.replaceChildren(h('p', {}, h('b', {}, 'Schritt 2: '), 'Rechne jeden Kandidaten kurz durch – welchen spielst du?'),
      h('div', { class: 'row-btns cand-choose' }, cur.cands.map((u, k) => h('button', { class: 'btn', onclick: () => reveal(u) }, h('span', { class: `cand-dot c${k}` }), san(cur.item.fen, u)))));
  }
  async function reveal(choice) {
    cur.phase = 'done';
    const it = cur.item; const fen = it.fen;
    info.replaceChildren(h('p', {}, h('span', { class: 'spinner-inline' }), ' Stockfish prüft deine Kandidaten …'));
    const evalAfter = async (u) => { const c = new Chess(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); const e = await evalPosition(c.fen(), { depth: 12, multipv: 1 }); return -cpOf(e?.score); };
    const list = [...new Set([...cur.cands, it.best])];
    let evals;
    try { evals = await Promise.all(list.map(async (u) => ({ uci: u, cp: await evalAfter(u) }))); } catch { evals = list.map((u) => ({ uci: u, cp: 0 })); }
    if (destroyed) return;
    const bestCp = Math.max(...evals.map((e) => e.cp), evals.find((e) => e.uci === it.best)?.cp ?? -Infinity);
    const res = judge(evals.filter((e) => cur.cands.includes(e.uci)), it.best, bestCp);
    const wasFound = cur.cands.includes(it.best);
    const chose = choice === it.best || res.find((r) => r.uci === choice)?.grade === 'best';
    if (cur.cands.length) { recordCandidate({ found: wasFound, chosen: !!chose }); store.logActivity('candidates'); }
    if (wasFound) { found++; sound.good(); } else if (cur.cands.length) sound.bad();
    board.set(cur.chess, { shapes: [...shapes(), ...(wasFound ? [] : [arrow(it.best, 'green')])] });
    const fmt = (cp) => (Math.abs(cp) >= 9000 ? (cp > 0 ? 'Matt' : 'wird matt') : `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1).replace('.', ',')}`);
    info.replaceChildren(
      h('p', {}, h('b', { style: { color: wasFound ? 'var(--accent)' : 'var(--danger)' } }, wasFound ? 'Der beste Zug war unter deinen Kandidaten! ' : cur.cands.length ? 'Der beste Zug war nicht dabei. ' : ''),
        `Bester Zug: `, h('b', {}, san(fen, it.best)), wasFound ? '' : ' (grüner Pfeil)', '.'),
      res.length ? h('div', { class: 'cand-list' }, cur.cands.map((u, k) => { const r = res.find((x) => x.uci === u);
        return h('div', { class: 'cand-row' + (u === choice ? ' chosen' : '') }, h('span', { class: `cand-dot c${k}` }), h('b', {}, san(fen, u)),
          h('span', { class: 'small', style: { color: GRADE[r.grade][1] } }, GRADE[r.grade][0]), h('span', { class: 'muted small' }, fmt(r.cp)), u === choice ? h('span', { class: 'small' }, '← gewählt') : null); })) : null,
      choice && wasFound && !chose ? h('p', { class: 'small muted' }, 'Gefunden, aber nicht gewählt: Beim Durchrechnen lohnt es sich, bei jedem Kandidaten die besten Antworten des Gegners zu prüfen.') : null,
      !wasFound && cur.cands.length ? h('p', { class: 'small muted' }, it.kind === 'tactic' ? 'Tipp: Prüfe zuerst alle Schachs und Schlagzüge – dort verstecken sich die meisten taktischen Lösungen.' : 'Tipp: Frag dich, welche Figur am schlechtesten steht und wo der Gegner schwach ist.') : null,
      it.note ? h('p', { class: 'small lp-note' }, icon('bulb', 16), ' ', it.note) : null,
      it.src ? h('p', { class: 'muted small' }, `Aus der Partie ${it.src.w} – ${it.src.b}${it.src.y ? `, ${it.src.y}` : ''}`) : null,
      h('div', { class: 'row-btns' }, h('button', { class: 'btn primary', onclick: () => { i++; show(); } }, i + 1 < items.length ? 'Nächste Stellung' : 'Auswertung', icon('next', 16))));
  }
  function finish() {
    const s = finishCandidateRound(); const rate = foundRate(s);
    label.textContent = `Bester Zug ${found}-mal unter deinen Kandidaten`;
    info.replaceChildren(
      h('div', { class: 'result-ico ' + (found >= ROUND * 0.6 ? 'g-gold' : 'g-teal') }, icon('target', 32)),
      h('h2', { class: 'center' }, `${found} von ${items.length}`),
      h('p', { class: 'center' }, found >= items.length * 0.6 ? 'Stark – du suchst breit genug, bevor du dich festlegst.' : 'Mit Übung wird das zur Gewohnheit: erst Kandidaten suchen, dann rechnen, dann ziehen.'),
      rate != null ? h('p', { class: 'center muted small' }, `Bester Zug unter den Kandidaten (letzte ${Math.min(40, candidateStats().recent.length)} Stellungen): ${rate} %`) : null,
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } }, h('button', { class: 'btn primary', onclick: start }, icon('refresh', 16), 'Neue Runde'),
        h('a', { class: 'btn', href: '#/prinzipien?p=candidates' }, 'Warum Kandidatenzüge?')));
  }
  start();
  return () => { destroyed = true; board.destroy(); };
}
