// Übung „Was droht?“: erst die Drohung des Gegners finden, dann die beste Verteidigung.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound, COLOR_NAME } from '../ui.js';
import { header } from '../components.js';
import { store, safeSetItem, readJSON } from '../storage.js';
import { evalPosition } from '../analysis.js';
import { winPctFor, formatScore, getEngine } from '../engine.js';
import { describeMove, sentence, pvToSan, uciToSan, explainWrongMove, uciToMove } from '../explain.js';

const KEY = 'sct.threats';
const loadState = () => { try { return { solved: 0, attempts: 0, streak: 0, best: 0, done: {}, ...readJSON(KEY, {}) }; } catch { return { solved: 0, attempts: 0, streak: 0, best: 0, done: {} }; } };
const saveState = (s) => safeSetItem(KEY, JSON.stringify(s));

/** Stellung mit gewechseltem Zugrecht (Nullzug), um die Drohung des Gegners zu prüfen. */
export function nullMoveFen(fen) {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w';
  p[3] = '-';
  return p.join(' ');
}

let DATA = null;
async function loadData() {
  if (!DATA) { try { DATA = await (await fetch('data/threats.json')).json(); } catch { DATA = []; } }
  return DATA;
}

export function renderThreats(root) {
  let destroyed = false;
  const st = loadState();
  let cur = null; let phase = 'threat'; let firstTry = true;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const stats = h('div', { class: 'muted small' });
  const info = h('div', { class: 'card' });
  const drawStats = () => { stats.textContent = `Gelöst: ${st.solved} · Serie: ${st.streak} (Rekord ${st.best})`; };

  root.append(header('Was droht?', { back: '#/train' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' },
        h('div', { class: 'card' }, h('h3', {}, icon('alert', 18), 'Drohungen erkennen'),
          h('p', { class: 'small' }, 'Die wichtigste Gewohnheit beim Schach: nach jedem gegnerischen Zug fragen „Was droht er?“. Finde zuerst die Drohung, dann die beste Verteidigung.'), stats),
        info)));

  async function next() {
    const all = await loadData();
    if (destroyed) return;
    if (!all.length) { info.innerHTML = '<p>Keine Übungen gefunden.</p>'; return; }
    const fresh = all.filter((x) => st.done[x.id] !== 1);
    const pool = fresh.length ? fresh : all;
    cur = pool[Math.floor(Math.random() * pool.length)];
    phase = 'threat'; firstTry = true;
    showThreatPhase();
  }

  function showThreatPhase() {
    const opp = cur.me === 'w' ? 'b' : 'w';
    const nm = new Chess(nullMoveFen(cur.fen));
    board.setOrientation(cur.me);
    // Brett zeigt die echte Stellung, aber die gegnerischen Figuren sind beweglich
    board.set(nm, { interactive: opp });
    info.replaceChildren(
      h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + cur.me }), h('b', {}, `Du spielst ${COLOR_NAME[cur.me]} und bist am Zug.`)),
      h('p', {}, h('b', {}, '1. Was droht dein Gegner?'), ' Ziehe die gegnerische Figur so, wie er spielen würde, wenn du jetzt nichts unternimmst.'),
      h('div', { class: 'task-msg' }), h('div', { class: 'task-expl' }),
      h('div', { class: 'row-btns threat-help' },
        h('button', { class: 'btn small', onclick: hintThreat }, icon('bulb', 16), 'Tipp'),
        h('button', { class: 'btn small', onclick: () => revealThreat(true) }, icon('eye', 16), 'Drohung zeigen')));
  }

  const $ = (sel) => info.querySelector(sel);

  function hintThreat() {
    firstTry = false;
    board.setShapes([{ orig: cur.threats[0].slice(0, 2), brush: 'yellow' }]);
    $('.task-msg').innerHTML = `<p class="muted">Schau dir die markierte Figur an.${cur.mate ? ' Es geht um deinen König!' : cur.capture ? ' Sie kann etwas schlagen.' : ''}</p>`;
  }

  function threatExplanation() {
    const nfen = nullMoveFen(cur.fen);
    const t = cur.threats[0];
    const reasons = describeMove(nfen, t);
    return `<p><b>Die Drohung: ${sanDe(uciToSan(nfen, t))}</b>${reasons.length ? ' – ' + sentence(reasons, 2).replace(/^./, (x) => x.toLowerCase()) : ''}</p>`
      + `<p class="muted small">Mögliche Folge: ${pvToSan(nfen, cur.threatLine, 6)}</p>`;
  }

  function revealThreat(viaButton = false) {
    if (viaButton) firstTry = false;
    board.set(new Chess(cur.fen), { shapes: [arrow(cur.threats[0], 'red')] });
    $('.task-expl').innerHTML = threatExplanation();
    setTimeout(() => { if (!destroyed && phase === 'threat') showDefensePhase(); }, viaButton ? 400 : 900);
  }

  function showDefensePhase() {
    phase = 'defense';
    $('.threat-help')?.remove(); // Drohung ist gefunden: deren Tipp/„Drohung zeigen“ weg
    const c = new Chess(cur.fen);
    board.set(c, { interactive: cur.me, shapes: [arrow(cur.threats[0], 'red')] });
    info.append(h('div', { class: 'defense-box' },
      h('p', {}, h('b', {}, '2. Wie verteidigst du dich?'), ' Spiele den besten Zug gegen die Drohung.'),
      h('div', { class: 'def-msg' }), h('div', { class: 'def-expl' }),
      h('div', { class: 'row-btns def-btns' },
        h('button', { class: 'btn small', onclick: () => { firstTry = false; board.setShapes([arrow(cur.threats[0], 'red'), { orig: cur.defenses[0].slice(0, 2), brush: 'yellow' }]); } }, icon('bulb', 16), 'Tipp'),
        h('button', { class: 'btn small', onclick: () => finish(false, true) }, icon('eye', 16), 'Lösung zeigen'))));
  }

  async function onMove({ from, to, promotion }) {
    if (!cur) return;
    const uci = from + to + (promotion || '');
    if (phase === 'threat') {
      const nm = new Chess(nullMoveFen(cur.fen));
      let m;
      try { m = nm.move({ from, to, promotion }); } catch { showThreatPhase(); return; }
      if (cur.threats.includes(uci) || (cur.mate && nm.isCheckmate())) {
        sound.good();
        playMoveSound(m);
        $('.task-msg').innerHTML = `<p><b style="color:var(--accent)">Richtig erkannt!</b></p>`;
        revealThreat();
      } else {
        firstTry = false;
        sound.bad();
        const reasons = describeMove(nullMoveFen(cur.fen), uci);
        $('.task-msg').innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> ist nicht die gefährlichste Drohung${reasons.length ? ` (${reasons[0]})` : ''}. Such weiter – welche deiner Figuren ist in Gefahr?</p>`;
        setTimeout(() => { if (!destroyed && phase === 'threat') board.set(new Chess(nullMoveFen(cur.fen)), { interactive: cur.me === 'w' ? 'b' : 'w' }); }, 800);
      }
      return;
    }
    // Verteidigung
    if (phase !== 'defense') return;
    const c = new Chess(cur.fen);
    let m;
    try { m = c.move({ from, to, promotion }); } catch { return; }
    playMoveSound(m);
    board.set(c, { lastMove: [from, to] });
    let ok = cur.defenses.includes(uci);
    if (!ok) {
      $('.def-msg').innerHTML = '<p class="muted">Prüfe deinen Zug …</p>';
      const bestC = new Chess(cur.fen); bestC.move(uciToMove(cur.defenses[0]));
      const [a, b] = await Promise.all([evalPosition(c.fen(), { depth: 13, multipv: 1 }), evalPosition(bestC.fen(), { depth: 13, multipv: 1 })]);
      if (destroyed || phase !== 'defense') return;
      ok = a && b && winPctFor(a.score, cur.me) >= winPctFor(b.score, cur.me) - 8;
    }
    if (ok) { finish(true); return; }
    firstTry = false;
    sound.bad();
    $('.def-msg').innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> verteidigt nicht ausreichend.</p>`;
    explainWrongMove(cur.fen, uci, cur.defenses[0], (f) => evalPosition(f, { depth: 12, multipv: 1 }), formatScore)
      .then((html) => { if (!destroyed && phase === 'defense') $('.def-expl').innerHTML = html; });
    setTimeout(() => { if (!destroyed && phase === 'defense') board.set(new Chess(cur.fen), { interactive: cur.me, shapes: [arrow(cur.threats[0], 'red')] }); }, 900);
  }

  function finish(success, viaSolution = false) {
    if (phase === 'done') return; // schon aufgelöst (z. B. doppelt auf „Lösung zeigen“ getippt)
    phase = 'done';
    const best = cur.defenses[0];
    if (viaSolution) {
      const c = new Chess(cur.fen); const m = c.move(uciToMove(best));
      playMoveSound(m);
      board.set(c, { lastMove: [m.from, m.to] });
    } else sound.good();
    const clean = success && firstTry;
    st.attempts++;
    if (clean) { st.solved++; st.streak++; st.best = Math.max(st.best, st.streak); st.done[cur.id] = 1; } else { st.streak = 0; st.done[cur.id] = st.done[cur.id] || 0; }
    saveState(st); drawStats();
    store.logActivity('threat');
    const others = cur.defenses.slice(1).map((u) => sanDe(uciToSan(cur.fen, u)));
    const reasons = describeMove(cur.fen, best);
    $('.def-msg').innerHTML = success ? `<p><b style="color:var(--accent)">${clean ? 'Perfekt!' : 'Gut verteidigt.'}</b></p>` : '';
    $('.def-expl').innerHTML = `<p>${success ? '' : 'Lösung: '}<b>${sanDe(uciToSan(cur.fen, best))}</b>${reasons.length ? ' – ' + sentence(reasons, 2).replace(/^./, (x) => x.toLowerCase()) : ''}</p>${others.length ? `<p class="muted small">Ebenfalls gut: ${others.join(', ')}</p>` : ''}`;
    // Tipp/Lösung durch „Nächste Übung“ ersetzen
    $('.def-btns').replaceChildren(h('button', { class: 'btn primary', onclick: next }, 'Nächste Übung', icon('next', 18)));
  }

  drawStats();
  next();
  return () => { destroyed = true; getEngine().cancelAll(); board.destroy(); };
}
