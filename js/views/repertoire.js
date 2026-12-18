// Repertoire: Auswahl, Variantenübersicht und Training mit Wiederholung in wachsenden Abständen.
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, sanDe, sound, playMoveSound } from '../ui.js';
import { header, progressBar } from '../components.js';
import { store } from '../storage.js';
import { evalPosition } from '../analysis.js';
import { winPctFor, getEngine, formatScore } from '../engine.js';
import { describeMove, sentence, pvToSan } from '../explain.js';
import { getLine, strip } from '../openings.js';
import { analyseRepertoire } from '../myrepertoire.js';
import { loadRep, saveRep, loadDeviations, slotOptions, SLOT_LABEL, slotSide, buildCards, dueCards, cardState, gradeCard, REP_INTERVALS } from '../repertoire.js';

export function renderRepertoire(root) {
  const rep = loadRep();
  const main = h('main', { class: 'page' });
  root.append(header('Mein Repertoire', { back: '#/openings' }), main);
  loadDeviations().then((devs) => {
    const cards = buildCards(rep, devs);
    const due = dueCards(rep, cards);
    const mastered = cards.filter((c) => cardState(rep, c.key).box >= 4).length;
    main.append(
      h('p', { class: 'muted' }, 'Lege fest, was du spielst. Die App ergänzt zu jeder Linie die wichtigsten Abweichungen des Gegners (mit Stockfish berechnet) und fragt alle Stellungen in wachsenden Abständen ab – bis du dein Repertoire sicher beherrschst.'),
      h('section', { class: 'card' }, ['white', 'vsE4', 'vsD4'].map((slot) => h('label', { class: 'switch-row' },
        h('div', {}, h('b', {}, SLOT_LABEL[slot])),
        h('select', {
          class: 'select', onchange: (e) => { rep[slot] = e.target.value || null; saveRep(rep); location.reload(); },
        }, h('option', { value: '' }, '— nicht festgelegt —'), slotOptions(slot).map((l) => h('option', { value: l.id, selected: rep[slot] === l.id }, l.name)))))),
      fromGamesCard(rep),
      cards.length ? h('section', { class: 'card' },
        h('div', { class: 'stat-row' },
          h('div', { class: 'stat' }, h('b', {}, cards.length), h('span', {}, 'Stellungen')),
          h('div', { class: 'stat' }, h('b', {}, due.length), h('span', {}, 'fällig')),
          h('div', { class: 'stat' }, h('b', {}, mastered), h('span', {}, 'gemeistert'))),
        h('div', { class: 'row-btns' },
          h('a', { class: 'btn primary', href: '#/repertoire/train' }, icon('play', 18), due.length ? `Training starten (${Math.min(due.length, 15)})` : 'Freies Training'),
          h('a', { class: 'btn', href: '#/play', onclick: () => store.saveSettings({ ...store.settings(), lastOpening: 'rep', lastHelp: true }) }, icon('knight', 18), 'Gegen Computer üben'))) : null,
      ...['white', 'vsE4', 'vsD4'].filter((s) => rep[s]).map((slot) => treeCard(slot, rep[slot], devs)));
  });
}

/**
 * „Aus deinen Partien“: wertet die eigenen Partien nur auf Knopfdruck aus und schlägt je Seite eine Linie vor.
 * Ins Repertoire kommt nur, was man ausdrücklich übernimmt.
 */
function fromGamesCard(rep) {
  const body = h('div', {});
  const card = h('section', { class: 'card from-games' }, h('h3', {}, icon('search', 18), 'Aus deinen Partien'), body);
  const intro = () => body.replaceChildren(
    h('p', { class: 'muted small' }, 'Die App kann deine gespeicherten Partien durchsehen: Welche Eröffnungen spielst du wirklich, wo verlässt du die Linie, und wie gut läuft es? Sie schlägt dann je Seite eine Linie vor – übernommen wird nur, was du auswählst.'),
    h('button', { class: 'btn', onclick: run }, icon('search', 18), 'Meine Partien auswerten'));
  function run() {
    const r = analyseRepertoire(store.games());
    if (!r.games) {
      body.replaceChildren(h('p', {}, 'Noch keine passenden Partien. Gezählt werden eigene Partien aus der Grundstellung (gegen den Computer, online oder importiert) mit mindestens zwei Zügen.'),
        h('div', { class: 'row-btns' }, h('a', { class: 'btn small', href: '#/games' }, 'Partien importieren'), h('button', { class: 'btn small ghost', onclick: intro }, 'Schließen')));
      return;
    }
    const rows = ['white', 'vsE4', 'vsD4'].map((slot) => slotResult(slot, r.slots[slot]));
    body.replaceChildren(h('p', { class: 'muted small' }, `${r.games} eigene Partien ausgewertet.`), ...rows,
      h('div', { class: 'row-btns' }, h('button', { class: 'btn small ghost', onclick: intro }, 'Schließen')));
  }
  function slotResult(slot, s) {
    const head = h('b', {}, SLOT_LABEL[slot]);
    if (!s.games) return h('div', { class: 'from-games-slot' }, head, h('div', { class: 'muted small' }, 'Keine Partien.'));
    const first = s.firstMoves.slice(0, 3).map((m) => `${sanDe(m.san)} (${m.n}×)`).join(', ');
    const sug = s.suggestion;
    if (!sug) {
      return h('div', { class: 'from-games-slot' }, head,
        h('div', { class: 'muted small' }, `${s.games} ${s.games === 1 ? 'Partie' : 'Partien'} · deine Züge: ${first}. ${s.lines.length ? 'Noch zu wenige Partien in einer der Trainingslinien für einen Vorschlag.' : 'Keine der Trainingslinien passt zu diesen Partien.'}`));
    }
    const chosen = rep[slot] === sug.id;
    const facts = [
      `${sug.games} von ${s.games} Partien`, sug.score !== null ? `${sug.score} % Punkte` : null,
      `im Schnitt ${Math.floor(sug.depth / 2)} Züge in der Linie`,
    ].filter(Boolean).join(' · ');
    const leave = sug.leave ? `Du verlässt die Linie meist bei Zug ${sug.leave.moveNo} mit ${sanDe(sug.leave.played)} statt ${sanDe(sug.leave.book)} (${sug.leave.count}×).` : null;
    const errs = sug.analysed ? (sug.errors ? `In der Eröffnung (bis Zug 8) ${sug.errors} Fehler in ${sug.analysed} analysierten Partien.` : `In ${sug.analysed} analysierten Partien keine Fehler in der Eröffnung.`) : null;
    return h('div', { class: 'from-games-slot' }, head,
      h('div', {}, 'Du spielst meist ', h('b', {}, sug.name), '.'),
      h('div', { class: 'muted small' }, facts), leave ? h('div', { class: 'small' }, leave) : null, errs ? h('div', { class: 'muted small' }, errs) : null,
      h('div', { class: 'row-btns' },
        chosen ? h('span', { class: 'muted small' }, '✓ schon in deinem Repertoire')
          : h('button', { class: 'btn small primary', onclick: () => { rep[slot] = sug.id; saveRep(rep); location.reload(); } }, icon('plus', 16), rep[slot] ? 'Stattdessen übernehmen' : 'Ins Repertoire übernehmen'),
        h('a', { class: 'btn small', href: `#/opening/${sug.id}` }, icon('book', 16), 'Linie üben')));
  }
  intro();
  return card;
}

function treeCard(slot, id, devs) {
  const line = getLine(id);
  const side = slotSide(slot);
  const dv = (devs[`${id}:${side}`] || []).filter((d) => !(side === 'b' && d.ply === 0));
  const rows = [];
  line.moves.forEach(([san], i) => {
    const no = Math.floor(i / 2) + 1;
    const mine = (i % 2 === 0 ? 'w' : 'b') === side;
    const branch = dv.filter((d) => d.ply === i);
    rows.push(h('div', { class: 'tree-row' + (mine ? ' mine' : '') },
      h('span', { class: 'mno' }, `${no}${i % 2 === 0 ? '.' : '…'}`), h('b', {}, sanDe(san)),
      branch.length ? h('div', { class: 'tree-devs' }, branch.map((d) => h('div', { class: 'tree-dev' }, `Falls ${no}${i % 2 === 0 ? '.' : '…'} ${sanDe(d.san)}: `, h('b', {}, sanDe(d.reply)), h('span', { class: 'muted small' }, ` (${formatScore(d.score)} aus deiner Sicht)`)))) : null));
  });
  return h('section', { class: 'card' }, h('h3', {}, icon('book', 18), `${SLOT_LABEL[slot]}: ${line.name}`), h('div', { class: 'tree' }, rows));
}

export function renderRepertoireTrain(root) {
  let destroyed = false;
  const rep = loadRep();
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { onMove });
  const info = h('div', { class: 'card' });
  const bar = progressBar();
  const head = h('div', { class: 'muted small' });
  let queue = []; let cur = null; let idx = 0; let firstTry = true; const tally = { right: 0, wrong: 0 };
  root.append(header('Repertoire-Training', { back: '#/repertoire' }),
    h('main', { class: 'game-layout' },
      h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)),
      h('div', { class: 'side-col' }, h('div', { class: 'card' }, head, bar.el), info)));

  loadDeviations().then((devs) => {
    if (destroyed) return;
    const cards = buildCards(rep, devs);
    if (!cards.length) { info.replaceChildren(h('p', {}, 'Noch kein Repertoire festgelegt.'), h('a', { class: 'btn primary', href: '#/repertoire' }, 'Repertoire wählen')); return; }
    let due = dueCards(rep, cards);
    if (!due.length) due = cards.slice().sort(() => Math.random() - 0.5); // freies Training
    queue = due.sort((a, b) => a.slot.localeCompare(b.slot) || a.order - b.order).slice(0, 15);
    next();
  });

  function next() {
    if (idx >= queue.length) { finish(); return; }
    cur = queue[idx]; firstTry = true;
    bar.set(idx / queue.length);
    head.textContent = `${SLOT_LABEL[cur.slot]} · ${cur.line.name} · Karte ${idx + 1}/${queue.length}`;
    const c = new Chess();
    for (const s of cur.prefix) c.move(s);
    const hist = c.history({ verbose: true });
    const last = hist.at(-1);
    board.setOrientation(cur.side);
    board.set(c, { lastMove: last ? [last.from, last.to] : undefined, interactive: cur.side });
    const moveList = cur.prefix.map((s, i) => `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}.` : ''}${sanDe(s)}`).join(' ');
    info.replaceChildren(
      h('div', { class: 'lesson-q' }, h('span', { class: 'turn-dot ' + cur.side }), h('b', {}, cur.kind === 'dev' ? 'Der Gegner weicht ab. Was spielst du?' : 'Dein Repertoire-Zug?')),
      h('p', { class: 'muted small' }, moveList || 'Ausgangsstellung'),
      h('div', { class: 'task-msg' }), h('div', { class: 'task-expl' }),
      h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: reveal }, icon('eye', 16), 'Zeigen')));
  }

  const $ = (s) => info.querySelector(s);
  const answerMove = () => { const c = new Chess(); for (const s of cur.prefix) c.move(s); return c.move(cur.answer); };

  function explainHtml() {
    if (cur.kind === 'main') return `<p>${cur.explain}</p>`;
    const c = new Chess(); for (const s of cur.prefix) c.move(s);
    const r = describeMove(c.fen(), cur.dev.replyUci);
    return `<p>${r.length ? sentence(r, 2) : 'Die stärkste Antwort laut Stockfish.'}</p><p class="muted small">Typische Fortsetzung: ${pvToSan(c.fen(), cur.dev.pv, 6)}</p>`;
  }

  async function onMove({ from, to, promotion }) {
    if (!cur) return;
    const c = new Chess(); for (const s of cur.prefix) c.move(s);
    const fen = c.fen();
    let m;
    try { m = c.move({ from, to, promotion }); } catch { return; }
    playMoveSound(m);
    const am = answerMove();
    if (strip(m.san) === strip(am.san)) { done('right', m); return; }
    // gleichwertiger Zug?
    $('.task-msg').innerHTML = '<p class="muted">Prüfe …</p>';
    const ac = new Chess(fen); ac.move(am.san);
    const [a, b] = await Promise.all([evalPosition(c.fen(), { depth: 12, multipv: 1 }), evalPosition(ac.fen(), { depth: 12, multipv: 1 })]);
    if (destroyed || !cur) return;
    if (a && b && winPctFor(a.score, cur.side) >= winPctFor(b.score, cur.side) - 4) {
      done('ok', m);
      $('.task-msg').innerHTML = `<p><b style="color:var(--gold)">${sanDe(m.san)} ist auch gut</b> – dein Repertoire-Zug ist aber <b>${sanDe(am.san)}</b>.</p>`;
      return;
    }
    firstTry = false;
    sound.bad();
    $('.task-msg').innerHTML = `<p><b style="color:var(--danger)">${sanDe(m.san)}</b> gehört nicht zu deinem Repertoire. Versuch es noch einmal oder tippe auf „Zeigen“.</p>`;
    setTimeout(() => { if (!destroyed && cur) { const cc = new Chess(); for (const s of cur.prefix) cc.move(s); board.set(cc, { interactive: cur.side }); } }, 800);
  }

  function reveal() { firstTry = false; done('wrong', null); }

  function done(result, played) {
    const am = answerMove();
    const res = result === 'right' && !firstTry ? 'wrong' : result;
    gradeCard(rep, cur.key, res);
    if (res === 'right') { tally.right++; sound.good(); } else if (res === 'wrong') tally.wrong++;
    store.logActivity('opening');
    const c = new Chess(); for (const s of cur.prefix) c.move(s);
    c.move(am.san);
    board.set(c, { lastMove: [am.from, am.to], shapes: played && strip(played.san) !== strip(am.san) ? [arrow(am.from + am.to, 'green')] : [] });
    if (res === 'right') $('.task-msg').innerHTML = `<p><b style="color:var(--accent)">Richtig: ${sanDe(am.san)}</b></p>`;
    else if (res === 'wrong') $('.task-msg').innerHTML = `<p>Dein Repertoire-Zug: <b>${sanDe(am.san)}</b></p>`;
    $('.task-expl').innerHTML = explainHtml();
    const st = cardState(rep, cur.key);
    info.append(h('p', { class: 'muted small' }, res === 'right' ? `Nächste Wiederholung in ${REP_INTERVALS[st.box]} Tag(en).` : 'Diese Stellung kommt bald wieder.'),
      h('button', { class: 'btn primary', onclick: () => { idx++; next(); } }, 'Weiter', icon('next', 18)));
    cur = null;
  }

  function finish() {
    bar.set(1);
    sound.end();
    info.replaceChildren(h('div', { class: 'result-ico g-green' }, icon('check', 32)), h('h2', { class: 'center' }, 'Training abgeschlossen'),
      h('p', { class: 'center' }, `${tally.right} sicher gewusst, ${tally.wrong} noch zu üben.`),
      h('div', { class: 'row-btns', style: { justifyContent: 'center' } }, h('a', { class: 'btn primary', href: '#/repertoire' }, 'Zur Übersicht'), h('a', { class: 'btn', href: '#/play' }, 'Jetzt eine Partie spielen')));
  }

  return () => { destroyed = true; getEngine().cancelAll(); board.destroy(); };
}
