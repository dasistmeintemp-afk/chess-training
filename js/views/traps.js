// Fallen-Kurs: Übersicht und Trainer (Falle stellen / Falle erkennen).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, playMoveSound, sound } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';
import { evalPosition } from '../analysis.js';
import { winPctFor } from '../engine.js';
import { TRAPS, getTrap, trapMoves, trapProgress, saveTrapResult, trapDone } from '../traps.js';

const LEVELS = { 1: 'Stufe 1 · Einsteiger', 2: 'Stufe 2 · Aufsteiger', 3: 'Stufe 3 · Vereinsspieler', 4: 'Stufe 4 · Fortgeschritten' };
const strip = (s) => s.replace(/[+#!?]/g, '');
// Ansicht neu aufbauen (der Router räumt das alte Brett auf)
const rerun = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
const color = (c) => (c === 'w' ? 'Weiß' : 'Schwarz');

/** Zugfolge als Text: „1.e4 e5 2.Lc4 …“ (deutsche Figurenbuchstaben). */
function lineText(moves, from = 0, to = moves.length) {
  let s = '';
  for (let i = from; i < to; i++) {
    if (i % 2 === 0) s += `${i / 2 + 1}.`;
    else if (i === from) s += `${(i + 1) / 2}...`;
    s += sanDe(moves[i]) + ' ';
  }
  return s.trim();
}

export function renderTrapList(root) {
  const prog = trapProgress();
  const done = TRAPS.filter((t) => trapDone(t.id, prog)).length;
  const chip = (ok, label) => h('span', { class: 'trap-chip' + (ok ? ' ok' : '') }, ok ? icon('check', 12) : null, label);
  root.append(header('Fallen-Kurs', { back: '#/train' }),
    h('main', { class: 'page' },
      h('div', { class: 'card' },
        h('b', {}, `${done} von ${TRAPS.length} Fallen gelernt`),
        h('p', { class: 'muted small' }, 'Bekannte Eröffnungsfallen: Lerne sie selbst zu stellen – und erkenne sie, bevor du hineintappst. Eine Falle gilt als gelernt, wenn du beides geschafft hast.')),
      [1, 2, 3, 4].map((lv) => {
        const ts = TRAPS.filter((t) => t.level === lv);
        if (!ts.length) return null;
        return [h('div', { class: 'section-title' }, LEVELS[lv]),
          h('div', { class: 'list' }, ts.map((t) => h('a', { class: 'list-item', href: `#/trap/${t.id}` },
            h('div', { class: 'lead ' + (trapDone(t.id, prog) ? 'g-green' : t.side === 'w' ? 'g-grey' : 'g-purple') }, trapDone(t.id, prog) ? icon('check', 20) : icon('alert', 20)),
            h('div', { class: 'grow' }, h('b', {}, t.name), h('div', { class: 'muted small' }, `${t.opening} · stellen mit ${color(t.side)}`),
              h('div', { class: 'trap-chips' }, chip(prog[t.id]?.set, 'Stellen'), chip(prog[t.id]?.avoid, 'Erkennen'))),
            icon('next', 18, 'chev'))))];
      })));
}

export function renderTrapDetail(root, id) {
  const t = getTrap(id);
  if (!t) { location.hash = '#/traps'; return; }
  const prog = trapProgress()[t.id] || {};
  const victim = t.side === 'w' ? 'b' : 'w';
  root.append(header(t.name, { back: '#/traps' }),
    h('main', { class: 'page' },
      h('div', { class: 'card' },
        h('div', { class: 'muted small' }, `${t.opening} · ${LEVELS[t.level]}`),
        h('p', {}, t.idea),
        h('p', { class: 'muted small' }, lineText(trapMoves(t)))),
      h('a', { class: 'list-item', href: `#/trap/${t.id}/set` },
        h('div', { class: 'lead g-green' }, icon('target', 20)),
        h('div', { class: 'grow' }, h('b', {}, 'Falle stellen'), h('div', { class: 'muted small' }, `Du spielst ${color(t.side)} und führst die Falle aus.`)),
        prog.set ? icon('check', 18) : icon('next', 18, 'chev')),
      h('a', { class: 'list-item', href: `#/trap/${t.id}/avoid`, style: 'margin-top:8px' },
        h('div', { class: 'lead g-orange' }, icon('eye', 20)),
        h('div', { class: 'grow' }, h('b', {}, 'Falle erkennen'), h('div', { class: 'muted small' }, `Du spielst ${color(victim)} – finde im kritischen Moment einen sicheren Zug.`)),
        prog.avoid ? icon('check', 18) : icon('next', 18, 'chev'))));
}

export function renderTrapTrainer(root, id, mode) {
  const t = getTrap(id);
  if (!t) { location.hash = '#/traps'; return; }
  let destroyed = false;
  const moves = trapMoves(t);
  const user = mode === 'set' ? t.side : (t.side === 'w' ? 'b' : 'w');
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const msg = h('div', { class: 'task-msg' });
  const log = h('div', { class: 'trap-log' });
  const btns = h('div', { class: 'row-btns' });
  root.append(header(mode === 'set' ? 'Falle stellen' : 'Falle erkennen', { back: `#/trap/${t.id}` }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, h('b', {}, t.name), h('div', { class: 'muted small' }, t.opening), msg, btns), h('div', { class: 'card' }, log))));
  board.setOrientation(user);

  const ch = new Chess();
  let ply = 0; let clean = true; let busy = false;
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(() => { if (!destroyed) fn(); }, ms));

  function show(lastMove, shapes) { board.set(ch, { lastMove, interactive: !busy && ply < moves.length && ch.turn() === user ? user : null, shapes }); }
  function note(i, extra) {
    const txt = t.notes[i];
    if (!txt && !extra) return;
    log.prepend(h('div', { class: 'trap-note' + (extra ? ' ' + extra : '') }, h('b', {}, lineText(moves, i, i + 1) + ' '), txt || ''));
  }
  function playLine(i) {
    const m = ch.move(moves[i]);
    playMoveSound(m);
    note(i);
    ply = i + 1;
    return m;
  }
  function setButtons(...b) { btns.replaceChildren(...b); }

  // ---------- Falle stellen ----------
  function stepSet() {
    if (ply >= moves.length) return finishSet();
    if (ch.turn() !== user) {
      busy = true; show();
      later(() => { const m = playLine(ply); busy = false; show([m.from, m.to]); stepSet(); }, 650);
      return;
    }
    show();
    msg.innerHTML = ply > t.bait ? '<p>Der Gegner ist in die Falle getappt! Wie geht es weiter?</p>' : `<p>Dein Zug als ${color(user)}.</p>`;
    setButtons(
      h('button', { class: 'btn small', onclick: () => { clean = false; const m = new Chess(ch.fen()).move(moves[ply]); board.setShapes([{ orig: m.from, brush: 'yellow' }]); } }, icon('bulb', 16), 'Hinweis'),
      h('button', { class: 'btn small', onclick: () => { clean = false; const m = playLine(ply); show([m.from, m.to]); stepSet(); } }, icon('eye', 16), 'Zeigen'));
  }
  function finishSet() {
    saveTrapResult(t.id, 'set', clean); store.logActivity('trap');
    store.logActivity('opening');
    if (clean) sound.good();
    msg.innerHTML = clean ? '<p><b style="color:var(--accent)">Falle gestellt – fehlerfrei!</b></p>' : '<p><b>Geschafft.</b> Spiele sie noch einmal ohne Hilfe, damit sie als gelernt zählt.</p>';
    log.prepend(h('div', { class: 'trap-note good' }, h('b', {}, 'Die Idee: '), t.idea));
    setButtons(h('button', { class: 'btn primary', onclick: rerun }, icon('refresh', 16), 'Nochmal'),
      h('a', { class: 'btn small', href: `#/trap/${t.id}/avoid` }, 'Jetzt erkennen üben'));
    show();
  }

  // ---------- Falle erkennen ----------
  function startAvoid() {
    msg.innerHTML = '<p class="muted">Die Partie läuft bis zum kritischen Moment …</p>';
    busy = true;
    const go = () => {
      if (ply >= t.bait) { busy = false; askAvoid(); return; }
      const m = playLine(ply); show([m.from, m.to]);
      later(go, 700);
    };
    later(go, 500);
  }
  let baitFen = null;
  function askAvoid() {
    baitFen = ch.fen();
    msg.innerHTML = `<p><b>Achtung, hier lauert eine Falle!</b> Du bist als ${color(user)} am Zug – finde einen sicheren, guten Zug.</p>`;
    setButtons(h('button', { class: 'btn small', onclick: revealAvoid }, icon('eye', 16), 'Auflösen'));
    const h0 = ch.history({ verbose: true }).at(-1);
    show(h0 ? [h0.from, h0.to] : undefined);
  }
  function fallIn() {
    // Die Falle zuschnappen lassen
    busy = true; show();
    msg.innerHTML = '<p><b style="color:var(--danger)">Das war die Falle!</b> Schau, was jetzt passiert:</p>';
    const go = () => {
      if (ply >= moves.length) {
        busy = false;
        log.prepend(h('div', { class: 'trap-note bad' }, h('b', {}, 'So vermeidest du sie: '), t.avoid));
        setButtons(h('button', { class: 'btn primary', onclick: rerun }, icon('refresh', 16), 'Nochmal versuchen'));
        saveTrapResult(t.id, 'avoid', false);
        show();
        return;
      }
      const m = playLine(ply); show([m.from, m.to]);
      later(go, 900);
    };
    later(go, 700);
  }
  function revealAvoid() {
    clean = false;
    const c = new Chess(baitFen); const bm = c.move(moves[t.bait]);
    board.setShapes([arrow(bm.from + bm.to, 'red')]);
    log.prepend(h('div', { class: 'trap-note bad' }, h('b', {}, `Nicht ${sanDe(bm.san)}! `), t.avoid));
    msg.innerHTML = `<p>Der Fehler wäre <b>${sanDe(bm.san)}</b>. Probiere jetzt einen anderen Zug.</p>`;
  }
  async function judgeAvoid(m, fenAfter) {
    busy = true; show();
    msg.innerHTML = '<p class="muted">Prüfe deinen Zug …</p>';
    const [best, mine] = await Promise.all([evalPosition(baitFen, { depth: 14, multipv: 1 }), evalPosition(fenAfter, { depth: 14, multipv: 1 })]);
    if (destroyed) return;
    busy = false;
    const wb = best ? winPctFor(best.score, user) : 50;
    const wm = mine ? winPctFor(mine.score, user) : 0;
    const bait = new Chess(baitFen).move(moves[t.bait]);
    if (wm >= wb - 12) {
      saveTrapResult(t.id, 'avoid', clean); store.logActivity('trap');
      store.logActivity('opening');
      sound.good();
      msg.innerHTML = `<p><b style="color:var(--accent)">${sanDe(m.san)} – gut, du bist nicht in die Falle getappt!</b></p>`;
      board.setShapes([arrow(bait.from + bait.to, 'red')]);
      log.prepend(h('div', { class: 'trap-note good' }, h('b', {}, `Die Falle wäre ${sanDe(bait.san)} gewesen: `), `${lineText(moves, t.bait)}. ${t.idea}`));
      setButtons(h('button', { class: 'btn primary', onclick: rerun }, icon('refresh', 16), 'Nochmal'), h('a', { class: 'btn small', href: '#/traps' }, 'Zur Übersicht'));
    } else {
      clean = false;
      sound.bad();
      msg.innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> umgeht zwar diese Falle, ist aber auch ein Fehler. Versuch einen anderen Zug.</p>`;
      later(() => { ch.load(baitFen); show(); }, 900);
    }
  }

  function onMove({ from, to, promotion }) {
    if (busy || ply >= moves.length) return;
    const test = new Chess(ch.fen());
    let m;
    try { m = test.move({ from, to, promotion }); } catch { show(); return; }
    if (mode === 'set') {
      if (strip(m.san) === strip(moves[ply])) { const mm = playLine(ply); show([mm.from, mm.to]); stepSet(); return; }
      clean = false; sound.bad();
      msg.innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> gehört nicht zur Falle. Versuch es noch einmal.</p>`;
      board.set(test, { lastMove: [m.from, m.to] });
      later(() => show(), 800);
      return;
    }
    // Erkennen
    if (strip(m.san) === strip(moves[t.bait])) { playLine(ply); fallIn(); return; }
    ch.move({ from, to, promotion });
    playMoveSound(m);
    show([m.from, m.to]);
    judgeAvoid(m, ch.fen());
  }

  if (mode === 'set') stepSet(); else startAvoid();
  return () => { destroyed = true; timers.forEach(clearTimeout); board.destroy(); };
}
