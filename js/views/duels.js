// Puzzle-Duell in der Gruppe: alle spielen dieselben Puzzles gegen die Uhr (steigend schwerer, 3 Fehler und
// Schluss), jeder wann er will – innerhalb von 48 Stunden. Wer mehr löst, gewinnt. Ein geöffnetes Duell lässt
// sich auch offline spielen; das Ergebnis wird nachgemeldet.
import { Chess } from '../vendor/chess.js';
import { Board } from '../board.js';
import { h, icon, toast, fmtTime, fmtDate, loading } from '../ui.js';
import { header } from '../components.js';
import { solveSequence } from './puzzles.js';
import { competitionApi, getGroups, syncState } from '../sync.js';
import { cacheDuel, loadDuel, submitDuelResult, pendingDuelResult, flushCompetitions, rankResults } from '../competitions.js';

const SECONDS = [[120, '2 Min.'], [180, '3 Min.'], [300, '5 Min.']];
const left = (d) => { const ms = d.expires - Date.now(); return ms <= 0 ? 'beendet' : ms > 3600000 ? `noch ${Math.round(ms / 3600000)} Std.` : `noch ${Math.max(1, Math.round(ms / 60000))} Min.`; };
const scoreText = (r) => `${r.solved} gelöst${r.errors ? ` · ${r.errors} Fehler` : ''}`;

function needLogin(main) {
  main.replaceChildren(h('section', { class: 'card' }, h('p', {}, 'Puzzle-Duelle gibt es mit eurem CoaChess-Server: Melde dich unter Einstellungen → Synchronisierung an und tritt einer Gruppe bei.'),
    h('a', { class: 'btn primary', href: '#/settings' }, 'Zu den Einstellungen')));
}

/** Liste der Duelle und neues Duell starten */
export function renderDuels(root) {
  const main = h('main', { class: 'page narrow duels-page' }, loading(3));
  root.append(header('Puzzle-Duelle', { back: '#/freunde' }), main);
  if (!syncState().token) { needLogin(main); return; }
  let seconds = 180; let group = ''; let live = false;
  (async () => {
    await flushCompetitions();
    let groups = []; let duels = [];
    try { [groups, { duels }] = await Promise.all([getGroups().then((g) => g.filter((x) => x.member)), competitionApi.duels()]); } catch (e) { main.replaceChildren(h('p', { class: 'muted' }, navigator.onLine === false ? 'Offline – die Duelle erscheinen, sobald du wieder online bist.' : e.message)); return; }
    group = groups[0]?.id || '';
    const segBtns = (list, get, set) => h('div', { class: 'seg' }, list.map(([v, label]) => h('button', { class: get() === v ? 'active' : '', onclick: (e) => { set(v); for (const b of e.currentTarget.parentElement.children) b.classList.toggle('active', b === e.currentTarget); } }, label)));
    const startBtn = h('button', { class: 'btn primary', onclick: async () => {
      startBtn.disabled = true;
      try { const d = await competitionApi.createDuel(group, seconds, live); cacheDuel(d); location.hash = `#/puzzleduell/${d.id}`; } catch (e) { toast(e.message, 4000); startBtn.disabled = false; }
    } }, icon('zap', 18), 'Duell starten');
    const create = groups.length ? h('section', { class: 'card duel-create' },
      h('h3', {}, 'Neues Duell'),
      h('p', { class: 'muted small' }, 'Alle bekommen dieselben 40 Puzzles, steigend schwerer. Nach 3 Fehlern ist Schluss.'),
      segBtns([[true, 'Live – alle gleichzeitig'], [false, 'Jederzeit (48 Std.)']], () => live, (v) => { live = v; }),
      h('p', { class: 'muted small' }, 'Live: Die anderen treten deinem Warteraum bei, du startest für alle gleichzeitig – den Punktestand der anderen siehst du während des Spiels.'),
      groups.length > 1 ? segBtns(groups.map((g) => [g.id, g.name]), () => group, (v) => { group = v; }) : null,
      segBtns(SECONDS, () => seconds, (v) => { seconds = v; }), startBtn)
      : h('p', { class: 'muted' }, 'Tritt erst einer Gruppe bei, dann kannst du sie herausfordern.');
    const row = (d) => h('a', { class: 'list-item' + (d.open && !d.played ? ' attention' : ''), href: `#/puzzleduell/${d.id}` },
      h('div', { class: 'lead ' + (d.played ? 'g-green' : d.open ? 'g-gold' : 'g-grey') }, icon(d.played ? 'check' : 'zap', 18)),
      h('div', { class: 'grow' }, h('b', {}, `${d.live ? '⚡ Live · ' : ''}${d.createdBy} · ${d.seconds / 60} Min.`),
        h('div', { class: 'muted small' }, `${d.groupName} · ${fmtDate(d.created)} · ${left(d)} · ${d.results.length} gespielt`)),
      d.results[0] ? h('span', { class: 'chip' }, `🏆 ${d.results[0].name} ${d.results[0].solved}`) : null, icon('next', 18, 'chev'));
    main.replaceChildren(create,
      h('div', { class: 'section-title' }, 'Duelle'),
      duels.length ? h('div', { class: 'list' }, duels.map(row)) : h('p', { class: 'muted' }, 'Noch keine Duelle – fordere deine Gruppe heraus!'));
  })();
}

/** Ein Duell: Start, Spiel gegen die Uhr, Ergebnisse */
export function renderPuzzleDuel(root, id) {
  let destroyed = false; let timer = null; let solver = null; let run = null;
  const main = h('main', { class: 'game-layout fit fit-puzzle' }, h('div', { class: 'page' }, loading(3)));
  root.append(header('Puzzle-Duell', { back: '#/puzzleduelle' }), main);
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, {});
  const bar = h('div', { class: 'rush-bar' });
  const info = h('div', { class: 'card duel-card' });
  const boardCol = h('div', { class: 'board-col', hidden: true }, bar, h('div', { class: 'board-row' }, boardHost)); // Brett erst ab dem Start (keine Vorschau)

  const results = (d) => {
    const list = rankResults(d.results || []);
    return list.length ? h('div', { class: 'list compact-rank' }, list.map((r, i) => h('div', { class: 'list-item rank-row' + (r.me ? ' me' : '') },
      h('span', { class: 'rank-pos' }, `${i + 1}.`), h('b', { class: 'grow' }, r.name), h('span', { class: 'muted small' }, scoreText(r)))))
      : h('p', { class: 'muted small' }, 'Noch hat niemand gespielt.');
  };
  const drawBar = () => bar.replaceChildren(h('span', { class: 'big-num' }, `${run.solved} gelöst`),
    h('span', { class: 'lives' }, [0, 1, 2].map((i) => h('span', { class: i < run.errors ? 'lost' : '' }))), h('span', { class: 'clock running' }, fmtTime(run.left)));

  const showInfo = (d) => {
    const mine = pendingDuelResult(id) || d.results?.find((r) => r.me);
    info.replaceChildren(
      h('h3', {}, d.mine ? `Du forderst „${d.groupName}“ heraus` : `${d.createdBy} fordert „${d.groupName}“ heraus`),
      h('p', { class: 'muted small' }, `${d.count} Puzzles · ${d.seconds / 60} Minuten · ${left(d)}`),
      mine ? h('p', {}, h('b', {}, `Dein Ergebnis: ${scoreText(mine)}`), pendingDuelResult(id) ? h('span', { class: 'muted small' }, ' (wird gemeldet, sobald du online bist)') : null)
        : d.open ? h('div', {}, h('p', {}, 'Löse so viele Puzzles wie möglich, bevor die Uhr abläuft. Nach 3 Fehlern ist Schluss. Du hast nur einen Versuch!'),
          h('button', { class: 'btn primary big', onclick: () => start(d) }, icon('zap', 18), 'Start'))
          : h('p', { class: 'muted' }, 'Dieses Duell ist vorbei.'),
      h('div', { class: 'section-title' }, 'Ergebnisse'), mine || !d.open || !d.results.length ? results(d) : h('p', { class: 'muted small' }, `${d.results.length === 1 ? 'Eine Person hat' : `${d.results.length} haben`} schon gespielt – die Ergebnisse siehst du nach deinem Versuch.`),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/puzzleduelle' }, 'Alle Duelle')));
  };

  // ---------- Live-Battle: Warteraum, gemeinsamer Start, Punktestand der anderen ----------
  let poll = null; let lastLive = null; let offset = 0; let sentAt = 0;
  const liveBoard = h('div', { class: 'live-score' });
  const drawLiveScore = (d) => liveBoard.replaceChildren(...(d.progress || []).map((p, i) => h('div', { class: 'live-row' + (p.me ? ' me' : '') },
    h('span', { class: 'rank-pos' }, `${i + 1}.`), h('b', { class: 'grow' }, p.name), h('span', {}, `${p.solved}`), h('span', { class: 'lives small' }, [0, 1, 2].map((k) => h('span', { class: k < p.errors ? 'lost' : '' }))), p.done ? h('span', { class: 'muted small' }, '✓') : null)));
  function lobby(d) {
    const can = d.mine && d.players.length >= 2;
    info.replaceChildren(
      h('h3', {}, '⚡ Live-Puzzle-Battle'),
      h('p', { class: 'muted small' }, `${d.count} Puzzles · ${d.seconds / 60} Minuten · alle gleichzeitig · nach 3 Fehlern ist Schluss`),
      h('div', { class: 'section-title' }, `Im Warteraum (${d.players.length})`),
      h('div', { class: 'list compact-rank' }, d.players.map((p) => h('div', { class: 'list-item rank-row' + (p.me ? ' me' : '') }, icon('user', 16), h('b', { class: 'grow' }, p.name)))),
      d.joined ? null : h('button', { class: 'btn primary big', onclick: async () => { try { const x = await competitionApi.joinDuel(id); cacheDuel(x); liveTick(x); } catch (e) { toast(e.message); } } }, icon('users', 18), 'Mitmachen'),
      d.mine ? h('button', { class: 'btn primary big', disabled: !can, onclick: async () => { try { liveTick(await competitionApi.startDuel(id)); } catch (e) { toast(e.message); } } }, icon('zap', 18), can ? 'Für alle starten' : 'Warte auf Mitspieler …')
        : d.joined ? h('p', {}, h('span', { class: 'spinner-inline' }), ` Warte, bis ${d.createdBy} startet …`) : null,
      h('div', { class: 'row-btns' }, h('a', { class: 'btn', href: '#/puzzleduelle' }, 'Alle Duelle')));
  }
  function liveTick(d) {
    if (destroyed) return;
    lastLive = d;
    offset = (d.serverNow || Date.now()) - Date.now();
    drawLiveScore(d);
    const now = Date.now() + offset;
    if (!d.startAt) { lobby(d); return; }
    if (now < d.startAt) {
      info.replaceChildren(h('h3', {}, '⚡ Gleich geht es los!'), h('p', { class: 'big-num center' }, String(Math.ceil((d.startAt - now) / 1000))), liveBoard);
      if (d.joined && !run) setTimeout(() => { if (!destroyed && !run) start(d); }, d.startAt - now);
      return;
    }
    if (d.joined && !run && !d.played && !pendingDuelResult(id)) { start(d); return; }
    if (run && !run.over) return; // während des Spiels: Punktestand steht neben dem Brett
    if (!d.joined) info.replaceChildren(h('h3', {}, '⚡ Live-Puzzle-Battle läuft'), h('p', { class: 'muted small' }, 'Du schaust zu.'), liveBoard);
  }
  function startPolling() {
    clearInterval(poll);
    poll = setInterval(async () => { try { const d = await competitionApi.duel(id); if (!destroyed) { if (!run || run.over) liveTick(d); else { lastLive = d; drawLiveScore(d); } } } catch { /* offline */ } }, 1500);
  }
  const sendProgress = () => { if (!lastLive?.live || !run || Date.now() - sentAt < 400) return; sentAt = Date.now(); competitionApi.duelProgress(id, { solved: run.solved, errors: run.errors }).then((d) => { if (!destroyed) { lastLive = d; drawLiveScore(d); } }).catch(() => {}); };

  async function end(d) {
    if (!run || run.over) return;
    run.over = true; clearInterval(timer); solver?.stop();
    const r = { solved: run.solved, errors: run.errors, ms: Math.min(d.seconds * 1000, Date.now() - run.start) };
    const after = await submitDuelResult(id, r);
    if (destroyed) return;
    toast(`${r.solved} gelöst!`);
    bar.replaceChildren();
    showInfo(after || d);
  }
  function next(d) {
    if (destroyed || run.over) return;
    const p = d.puzzles[run.idx++];
    if (!p) { end(d); return; }
    solver = solveSequence({
      board, fen: p.fen, moves: p.moves,
      onSolved: () => { run.solved++; drawBar(); sentAt = 0; sendProgress(); setTimeout(() => next(d), 350); },
      onFail: () => { run.errors++; drawBar(); sentAt = 0; sendProgress(); if (run.errors >= 3) end(d); else setTimeout(() => next(d), 700); },
    });
  }
  function start(d) {
    boardCol.hidden = false;
    run = { idx: 0, solved: 0, errors: 0, left: d.seconds * 1000, start: Date.now(), over: false };
    info.replaceChildren(h('h3', {}, 'Los!'), h('p', { class: 'muted small' }, 'Finde jeweils den besten Zug. Die Puzzles werden immer schwerer.'), d.live ? liveBoard : null);
    let last = Date.now();
    timer = setInterval(() => {
      const now = Date.now(); run.left -= now - last; last = now;
      if (run.left <= 0) { run.left = 0; drawBar(); end(d); return; }
      drawBar();
    }, 250);
    drawBar();
    next(d);
  }

  (async () => {
    const d = await loadDuel(id);
    if (destroyed) return;
    if (!d?.puzzles) { main.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'muted' }, navigator.onLine === false ? 'Offline – dieses Duell wurde auf dem Gerät noch nicht geöffnet.' : 'Dieses Duell gibt es nicht (mehr).'))); return; }
    main.replaceChildren(boardCol, h('div', { class: 'side-col' }, info));
    boardCol.hidden = !pendingDuelResult(id) && !d.played && d.open;
    if (d.live && d.open && !d.played && !pendingDuelResult(id)) {
      let fresh = d; try { fresh = await competitionApi.duel(id); } catch { /* offline: gespeicherter Stand */ }
      if (destroyed) return;
      liveTick(fresh); startPolling();
      main.cleanupDuel = () => { if (run && !run.over) end(fresh); };
      return;
    }
    if (!boardCol.hidden && d.puzzles[0]) board.set(new Chess(d.puzzles[0].fen), {});
    showInfo(d);
    main.cleanupDuel = () => { if (run && !run.over) end(d); }; // Seite verlassen zählt als beendet
  })();
  return () => { main.cleanupDuel?.(); destroyed = true; clearInterval(timer); clearInterval(poll); solver?.stop(); board.destroy(); };
}
