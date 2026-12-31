// Online spielen gegen Familie & Freunde (eigener Server, Gruppen): Lobby mit Herausforderungen und Partie-Ansicht.
// Fernschach (ein bis 14 Tage pro Zug) und Partien mit Uhr (Bullet bis Klassisch).
import { Board, onlineConfirm } from '../board.js';
import { h, icon, toast, modal, avatar, userAvatar, fmtTime, playMoveSound, sound, COLOR_NAME, fmtDate, keyed, loading } from '../ui.js';
import { header, playerBar, renderCaptured, MoveList } from '../components.js';
import { syncState, onlineApi, getGroups } from '../sync.js';
import { onlineState, onOnlineChange, refreshOnline, opponentOf, saveFinished, localGameId, reasonText } from '../online.js';
import { store } from '../storage.js';
import { tcLabel, fmtLeft, resultFor, recordText, ratingsText, clockAt, clockRunning, positionOf, optimisticMove, CAT_SHORT } from '../onlinegame.js';
import { toMove } from '../game.js';
import { sanDe } from '../ui.js';

export { tcLabel, recordText }; // für Familie und Statistik

export const TIME_CONTROLS = [
  { id: '1+0', label: '1 Min', group: 'Bullet', tc: { mode: 'live', base: 60000, inc: 0 } },
  { id: '2+1', label: '2 | 1', group: 'Bullet', tc: { mode: 'live', base: 120000, inc: 1000 } },
  { id: '3+0', label: '3 Min', group: 'Blitz', tc: { mode: 'live', base: 180000, inc: 0 } },
  { id: '3+2', label: '3 | 2', group: 'Blitz', tc: { mode: 'live', base: 180000, inc: 2000 } },
  { id: '5+0', label: '5 Min', group: 'Blitz', tc: { mode: 'live', base: 300000, inc: 0 } },
  { id: '10+0', label: '10 Min', group: 'Schnellschach', tc: { mode: 'live', base: 600000, inc: 0 } },
  { id: '15+10', label: '15 | 10', group: 'Schnellschach', tc: { mode: 'live', base: 900000, inc: 10000 } },
  { id: '30+0', label: '30 Min', group: 'Klassisch', tc: { mode: 'live', base: 1800000, inc: 0 } },
  { id: '60+30', label: '60 | 30', group: 'Klassisch', tc: { mode: 'live', base: 3600000, inc: 30000 } },
  { id: 'free', label: 'Ohne Uhr', group: 'Ohne Uhr (in Ruhe, keine Frist)', tc: { mode: 'free' } },
  { id: 'd1', label: '1 Tag', group: 'Fernschach (pro Zug)', tc: { mode: 'corr', days: 1 } },
  { id: 'd3', label: '3 Tage', group: 'Fernschach (pro Zug)', tc: { mode: 'corr', days: 3 } },
  { id: 'd7', label: '7 Tage', group: 'Fernschach (pro Zug)', tc: { mode: 'corr', days: 7 } },
];
export const oppAvatar = (name, small = true) => avatar({ id: 'online', online: true, emoji: (name || '?').slice(0, 1).toUpperCase() }, small);
const notLoggedIn = () => h('section', { class: 'card' },
  h('h3', {}, icon('globe', 18), 'Online spielen'),
  h('p', { class: 'muted small' }, 'Online spielst du gegen die Mitglieder deiner Gruppen auf deinem CoaChess-Server – mit Uhr oder als Fernschach. Melde dich dafür unter Einstellungen → Synchronisierung an.'),
  h('a', { class: 'btn primary', href: '#/settings' }, 'Zu den Einstellungen'));

// ---------- Lobby ----------
export function renderOnline(root) {
  const main = h('main', { class: 'page narrow online-page' });
  root.append(header('Online spielen', { back: '#/play' }), main);
  if (!syncState().token) { main.append(notLoggedIn()); return; }
  let players = null; let playersError = null; let groups = []; let groupFilter = null;
  const groupSel = h('div', { class: 'seg group-seg', hidden: true });
  const drawGroupSel = () => {
    groupSel.hidden = groups.length < 2;
    groupSel.replaceChildren(...[[null, 'Alle'], ...groups.map((g) => [g.id, g.name])].map(([id, label]) => h('button', { class: id === groupFilter ? 'active' : '', onclick: () => { groupFilter = id; drawGroupSel(); drawPlayers(); } }, label)));
  };
  const seekBtn = h('button', { class: 'btn primary seek-btn', onclick: () => challengeDialog(null) }, icon('globe', 18), 'Offene Herausforderung – wer spielt?');
  const challengesEl = h('div', { class: 'list' });
  const activeEl = h('div', { class: 'list' });
  const playersEl = h('div', { class: 'list' });
  const doneEl = h('div', { class: 'list' });
  const liveEl = h('div', { class: 'list' });
  const liveTitle = h('div', { class: 'section-title' }, 'Zuschauen');
  const sec = (title, el) => [h('div', { class: 'section-title' }, title), el];
  main.append(...sec('Herausforderungen', challengesEl), ...sec('Laufende Partien', activeEl), h('div', { class: 'section-title' }, 'Neue Partie – wen forderst du heraus?'), seekBtn, groupSel, playersEl,
    liveTitle, liveEl,
    h('div', { class: 'section-title title-row' }, h('span', {}, 'Beendete Partien'), h('a', { class: 'more-link', href: '#/online/statistik' }, 'Statistik', icon('next', 14))), doneEl);
  // Laufende Partien anderer aus der Gruppe
  const loadLive = () => onlineApi.live().then((list) => {
    liveTitle.hidden = liveEl.hidden = !list.length;
    liveEl.replaceChildren(...list.map((g) => h('a', { class: 'list-item online-row', href: `#/online/${g.id}` }, h('div', { class: 'lead g-blue' }, icon('eye', 18)),
      h('div', { class: 'grow' }, h('b', {}, `${g.white.name} – ${g.black.name}`), h('div', { class: 'muted small' }, `${tcLabel(g.tc)} · Zug ${Math.ceil((g.moves.length + 1) / 2)}`)),
      h('span', { class: 'btn small' }, 'Zuschauen'))));
  }).catch(() => { liveTitle.hidden = liveEl.hidden = true; });
  liveTitle.hidden = liveEl.hidden = true;
  loadLive();

  const act = async (g, action, body) => {
    try { await onlineApi.act(g.id, action, body); } catch (e) { toast(e.message); }
    refreshOnline();
  };
  const draw = (s) => {
    const games = s.games || [];
    const ch = games.filter((g) => g.status === 'challenge');
    challengesEl.replaceChildren(...(ch.length ? ch.map((g) => {
      const opp = opponentOf(g);
      const seek = g.open && !g.you; // offene Herausforderung von jemand anderem
      const youPlay = seek ? (g.white.id ? 'Schwarz' : 'Weiß') : g.you === 'w' ? 'Weiß' : 'Schwarz';
      const title = seek ? `${opp.name} sucht einen Gegner` : g.mine && g.open ? `Offen in „${g.openGroup || 'Gruppe'}“ – wer nimmt an?` : g.mine ? `An ${opp.name}` : `${opp.name} fordert dich heraus`;
      return h('div', { class: 'list-item online-row' + (g.mine ? '' : ' attention') + (seek ? ' seek-row' : '') },
        oppAvatar(g.mine && g.open ? '?' : opp.name),
        h('div', { class: 'grow' }, h('b', {}, title),
          h('div', { class: 'muted small' }, `${tcLabel(g.tc)} · du spielst ${youPlay}${g.rated ? ' · gewertet' : ''}${seek && g.openGroup ? ` · ${g.openGroup}` : ''}`)),
        g.mine ? h('button', { class: 'btn small', onclick: () => act(g, 'cancel') }, 'Zurückziehen')
          : h('div', { class: 'row-btns', style: 'margin:0' },
            h('button', { class: 'btn small primary', onclick: async () => { try { await onlineApi.act(g.id, 'accept'); location.hash = `#/online/${g.id}`; } catch (e) { toast(e.message); refreshOnline(); } } }, 'Annehmen'),
            seek ? null : h('button', { class: 'btn small', onclick: () => act(g, 'decline') }, 'Ablehnen')));
    }) : [h('p', { class: 'muted small' }, 'Keine offenen Herausforderungen.')]));

    const active = games.filter((g) => g.status === 'active').sort((a, b) => Number(b.turn === b.you) - Number(a.turn === a.you) || (b.lastMoveAt || 0) - (a.lastMoveAt || 0));
    activeEl.replaceChildren(...(active.length ? active.map((g) => {
      const opp = opponentOf(g); const mine = g.turn === g.you;
      const left = g.tc.mode === 'corr' ? `noch ${fmtLeft(g.deadline - g.serverNow)}` : g.clock ? `Uhr ${fmtTime(g.clock[g.you])}` : '';
      return h('a', { class: 'list-item online-row' + (mine ? ' attention' : ''), href: `#/online/${g.id}` },
        oppAvatar(opp.name),
        h('div', { class: 'grow' }, h('b', {}, opp.name, opp.online ? h('span', { class: 'online-dot', title: 'online' }) : null),
          h('div', { class: 'muted small' }, `${tcLabel(g.tc)} · Zug ${Math.floor(g.moves.length / 2) + 1}`)),
        h('div', { class: 'online-turn' + (mine ? ' mine' : '') }, mine ? 'Du bist am Zug' : 'Gegner am Zug', h('div', { class: 'muted small' }, left)));
    }) : [h('p', { class: 'muted small' }, 'Keine laufenden Partien.')]));

    const done = games.filter((g) => g.status === 'finished');
    doneEl.replaceChildren(...(done.length ? done.map((g) => {
      const opp = opponentOf(g); const r = resultFor(g);
      const rc = g.rated && g.ratingChange ? g.ratingChange[g.you] : null;
      const local = store.games().some((x) => x.id === localGameId(g.id));
      return h('div', { class: 'list-item online-row' },
        h('div', { class: `lead ${r === 'won' ? 'g-green' : r === 'lost' ? 'g-red' : 'g-grey'}` }, r === 'won' ? '1' : r === 'lost' ? '0' : '½'),
        h('div', { class: 'grow' }, h('b', {}, `gegen ${opp.name}`),
          h('div', { class: 'muted small' }, `${reasonText(g)} · ${tcLabel(g.tc)}`, rc != null ? h('span', { class: 'rc ' + (rc >= 0 ? 'up' : 'down') }, ` · ${rc >= 0 ? '+' : ''}${rc}`) : null)),
        h('div', { class: 'row-btns', style: 'margin:0' },
          h('a', { class: 'btn small', href: `#/online/${g.id}` }, 'Ansehen'),
          local ? h('a', { class: 'btn small primary', href: `#/review/${localGameId(g.id)}` }, 'Analysieren') : null));
    }) : [h('p', { class: 'muted small' }, 'Noch keine beendete Online-Partie. Beendete Partien landen automatisch in „Meine Partien“ und lassen sich dort analysieren.')]));
    drawPlayers();
  };
  const drawPlayers = () => {
    if (playersError) { playersEl.replaceChildren(h('p', { class: 'muted' }, playersError)); return; }
    if (!players) { playersEl.replaceChildren(loading()); return; }
    const others = players.filter((p) => !p.me && (!groupFilter || p.groups?.includes(groupFilter))).sort((a, b) => b.online - a.online || a.displayName.localeCompare(b.displayName));
    const me = players.find((p) => p.me);
    playersEl.replaceChildren(
      me ? h('a', { class: 'my-ratings', href: '#/online/statistik' }, h('span', { class: 'muted small' }, 'Deine Wertungen'),
        ...Object.entries(CAT_SHORT).map(([k, l]) => h('span', { class: 'mr' }, h('span', { class: 'muted small' }, l), h('b', {}, me.ratings?.[k]?.n ? me.ratings[k].r : '–'))), icon('next', 16, 'chev')) : null,
      ...(others.length ? others.map((p) => h('div', { class: 'list-item online-row player-row' },
        oppAvatar(p.displayName),
        h('a', { class: 'grow', href: `#/duell/${p.id}`, title: 'Duell: Bilanz und gemeinsame Partien' }, h('b', {}, p.displayName, p.online ? h('span', { class: 'online-dot', title: 'online' }) : null),
          h('div', { class: 'muted small' }, ratingsText(p), p.online ? ' · gerade online' : '', recordText(p.record))),
        h('button', { class: 'btn small primary', onclick: () => challengeDialog(p) }, 'Herausfordern')))
        : [h('p', { class: 'muted small' }, groups.length ? 'Noch niemand sonst in deinen Gruppen. Einladen: Einstellungen → Konto & Gruppen → Verwaltung (für Gruppen-Admins).' : 'Du bist in keiner Gruppe. Tritt einer Gruppe mit einem Einladungscode bei (Einstellungen → Synchronisierung).')]));
  };

  const challengeDialog = (p) => openChallengeDialog(p, groups, groupFilter);

  const off = onOnlineChange(draw);
  draw(onlineState());
  refreshOnline().then((s) => { if (s.error && !s.loaded) challengesEl.replaceChildren(h('p', { class: 'muted' }, s.error)); });
  getGroups().then((gs) => { groups = gs.filter((g) => g.member); drawGroupSel(); drawPlayers(); }).catch(() => {});
  const loadPlayers = () => onlineApi.players().then((p) => { players = p; playersError = null; drawPlayers(); }).catch((e) => { playersError = e.message; drawPlayers(); });
  loadPlayers();
  const timer = setInterval(loadPlayers, 30000); // Online-Status auffrischen
  return () => { off(); clearInterval(timer); };
}

/** Herausforderung an einen Spieler (p) oder offene Herausforderung (p = null) für eine Gruppe */
export async function openChallengeDialog(p, groups = [], groupFilter = null) {
  let tcId = store.settings().onlineTc || '10+0'; let color = 'random'; let rated = true;
  let openGroup = groupFilter || groups[0]?.id || null;
  if (!p && !openGroup) { toast('Du bist in keiner Gruppe.'); return; }
  const groupBox = !p && groups.length > 1 ? h('div', { class: 'seg' }, groups.map((g) => h('button', { class: g.id === openGroup ? 'active' : '', onclick: (e) => { openGroup = g.id; [...e.currentTarget.parentNode.children].forEach((x) => x.classList.toggle('active', x === e.currentTarget)); } }, g.name))) : null;
  const tcGroups = [...new Set(TIME_CONTROLS.map((t) => t.group))];
  const tcBox = h('div', { class: 'tc-grid' });
  const drawTc = () => tcBox.replaceChildren(...tcGroups.map((gr) => h('div', { class: 'tc-group' }, h('div', { class: 'muted small' }, gr),
    h('div', { class: 'tc-row' }, TIME_CONTROLS.filter((t) => t.group === gr).map((t) => h('button', { class: 'tc-btn' + (t.id === tcId ? ' active' : ''), onclick: () => { tcId = t.id; drawTc(); } }, t.label))))));
  drawTc();
  const colorSeg = h('div', { class: 'seg' }, [['w', 'Weiß'], ['random', 'Zufall'], ['b', 'Schwarz']].map(([c, l]) => h('button', { class: c === color ? 'active' : '', onclick: (e) => { color = c; [...colorSeg.children].forEach((x) => x.classList.toggle('active', x === e.currentTarget)); } }, l)));
  const body = h('div', {},
    p ? h('p', { class: 'muted small', style: 'margin-top:0' }, `Wertung ${p.rating}${p.online ? ' · gerade online' : ' · gerade nicht online – Fernschach passt dann besser'}`)
      : h('p', { class: 'muted small', style: 'margin-top:0' }, 'Alle in der Gruppe sehen die Herausforderung – wer zuerst annimmt, spielt gegen dich.'),
    groupBox ? h('div', { class: 'muted small' }, 'Gruppe') : null, groupBox,
    tcBox, h('div', { class: 'muted small', style: 'margin-top:10px' }, 'Deine Farbe'), colorSeg,
    h('label', { class: 'small' }, h('input', { type: 'checkbox', checked: rated, onchange: (e) => { rated = e.target.checked; } }), ' Gewertet (Online-Wertung)'));
  const ok = await modal(p ? `${p.displayName} herausfordern` : 'Offene Herausforderung', body, [{ label: 'Abbrechen', value: false }, { label: p ? 'Herausfordern' : 'Veröffentlichen', value: true, class: 'primary' }]);
  if (!ok) return;
  store.saveSettings({ ...store.settings(), onlineTc: tcId });
  try {
    const tc = TIME_CONTROLS.find((t) => t.id === tcId).tc;
    await onlineApi.challenge(p ? { opponent: p.id, color, rated, tc } : { open: openGroup, color, rated, tc });
    toast(p ? `Herausforderung an ${p.displayName} gesendet` : 'Offene Herausforderung veröffentlicht');
  } catch (e) { toast(e.message); }
  refreshOnline();
}


// ---------- Partie ----------
export function renderOnlineGame(root, id) {
  if (!syncState().token) { const main = h('main', { class: 'page' }); root.append(header('Online-Partie', { back: '#/online' }), main); main.append(notLoggedIn()); return; }
  /** @type {any} */
  let g = null; let recvAt = 0; let destroyed = false; let sending = false; let announced = false;
  const boardHost = h('div', { class: 'board-host' });
  const board = new Board(boardHost, { orientation: 'w', onMove, confirm: () => !plan && onlineConfirm(g) }); // beim Planen bedingter Züge nichts bestätigen
  const clockTop = h('div', { class: 'clock' }); const clockBottom = h('div', { class: 'clock' });
  let oppDot = null;
  let viewPly = null; // null = aktuelle Stellung, sonst angesehener Zug (Zurückblättern)
  let lowWarned = false;
  const moveList = new MoveList({ horizontal: true, onSelect: (i) => browse(i) });
  const browseEl = h('div', { class: 'browse-bar', hidden: true });
  /** Ältere Stellung ansehen (ohne die Partie zu verlassen); i = -1 Startstellung */
  function browse(i) {
    if (!g) return;
    viewPly = i >= g.moves.length - 1 ? null : Math.max(-1, i);
    redraw();
  }
  const statusEl = h('div', { class: 'status' });
  const offerEl = h('div', { class: 'online-offer', hidden: true });
  const infoEl = h('div', { class: 'muted small online-info' });
  const titleEl = h('h1', {}, 'Online-Partie');
  const topHost = h('div'); const bottomHost = h('div');
  let topBar = null; let bottomBar = null;
  const btn = (ic, label, fn, cls = '') => h('button', { class: 'btn ' + cls, onclick: fn }, icon(ic, 20), h('span', {}, label));
  const controls = h('div', { class: 'controls' });
  const REACTIONS = ['👍', '🤝', '😮', '😅', '🔥', '💪', '🙈', '👏'];
  // kurze Sätze (feste Liste wie auf dem Server – kein freier Chat); „Viel Glück!“ zu Beginn, der Rest vor allem am Ende
  const PHRASES = ['Gut gespielt!', 'Danke für die Partie!', 'Glückwunsch!', 'Revanche?', 'Viel Glück!', 'Uff, knapp!'];
  const sendReact = (e) => onlineApi.react(id, e).catch((err) => toast(err.message));
  const phraseEl = h('div', { class: 'react-phrases' }, PHRASES.map((p) => h('button', { class: 'chip ct-chip', type: 'button', title: 'An den Gegner senden', onclick: () => sendReact(p) }, p)));
  const reactEl = h('div', { class: 'react-bar', hidden: true, 'aria-label': 'Reaktion senden' },
    REACTIONS.map((e) => h('button', { class: 'react-btn', type: 'button', title: 'An den Gegner senden', onclick: () => sendReact(e) }, e)), phraseEl);
  let seenReact = Date.now() - 4000;
  /** Neue Reaktionen als Sprechblase an der Spielerleiste zeigen */
  function showReactions() {
    const fresh = (g.reactions || []).filter((r) => r.t > seenReact);
    if (!fresh.length) return;
    seenReact = Math.max(...fresh.map((r) => r.t));
    for (const r of fresh) {
      const bar = (watching() ? r.by === 'w' : r.by === myColor()) ? bottomBar : topBar;
      if (!bar) continue;
      const bubble = h('span', { class: 'react-bubble' + (r.e.length > 3 ? ' text' : '') }, r.e);
      bar.append(bubble);
      setTimeout(() => bubble.remove(), 3200);
    }
  }
  const moveStrip = h('div', { class: 'move-strip' }, moveList.el);
  const movesCard = h('div', { class: 'card moves-card' });
  const boardCol = h('div', { class: 'board-col' }, moveStrip, topHost, h('div', { class: 'board-row' }, boardHost), browseEl, bottomHost, offerEl, controls);
  // Bedingte Züge (Fernschach/ohne Uhr): während der Gegner am Zug ist, Antworten vorab festlegen
  const condEl = h('div', { class: 'card cond-card', hidden: true });
  let plan = null; // { moves: [uci…] } während des Planens
  const condSan = (line) => { const c = positionOf(g); return line.map((u) => { try { return sanDe(c.move(toMove(u)).san); } catch { return '?'; } }); };
  const saveLines = async (lines) => { try { accept(await onlineApi.act(id, 'conditional', { lines })); toast(lines.length ? 'Bedingte Züge gespeichert' : 'Bedingte Züge gelöscht'); } catch (e) { toast(e.message); } };
  function drawCond() {
    const can = g && g.you && g.status === 'active' && g.tc.mode !== 'live' && g.turn !== g.you && viewPly === null;
    condEl.hidden = !can && !plan;
    if (condEl.hidden) return;
    const lines = g.conditional || [];
    if (plan) {
      const sans = condSan(plan.moves);
      const pairs = []; for (let i = 0; i < sans.length; i += 2) pairs.push(`wenn ${sans[i]}${sans[i + 1] ? ` → ${sans[i + 1]}` : ' → ?'}`);
      condEl.replaceChildren(h('h3', {}, icon('target', 18), 'Bedingte Züge planen'),
        h('p', { class: 'small' }, plan.moves.length % 2 === 0 ? 'Zieh auf dem Brett einen möglichen Zug des Gegners …' : '… und dann deine Antwort darauf.'),
        h('p', {}, pairs.length ? pairs.join(', ') : h('span', { class: 'muted' }, 'noch nichts')),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small primary', disabled: !plan.moves.length || plan.moves.length % 2 === 1, onclick: () => { const l = plan.moves; plan = null; saveLines([...lines, l]); } }, icon('check', 16), 'Zeile speichern'),
          h('button', { class: 'btn small', disabled: !plan.moves.length, onclick: () => { plan.moves.pop(); redraw(); } }, icon('undo', 16), 'Zurück'),
          h('button', { class: 'btn small ghost', onclick: () => { plan = null; redraw(); } }, 'Abbrechen')));
      return;
    }
    condEl.replaceChildren(h('h3', {}, icon('target', 18), 'Bedingte Züge'),
      h('p', { class: 'muted small' }, 'Lege fest, wie du auf einen Zug des Gegners antwortest – zieht er so, wird deine Antwort sofort gespielt. Weicht er ab, verfällt der Plan. Dein Gegner sieht das nicht.'),
      lines.length ? h('div', { class: 'list' }, lines.map((l, i) => { const s = condSan(l); const pairs = []; for (let k = 0; k < s.length; k += 2) pairs.push(`${s[k]} → ${s[k + 1]}`);
        return h('div', { class: 'list-item' }, h('span', { class: 'grow small' }, `wenn ${pairs.join(', dann wenn ')}`), h('button', { class: 'icon-btn', 'aria-label': 'Zeile löschen', onclick: () => saveLines(lines.filter((_, k) => k !== i)) }, icon('x', 16))); })) : null,
      h('button', { class: 'btn small', onclick: () => { plan = { moves: [] }; redraw(); } }, icon('plus', 16), lines.length ? 'Weitere Zeile' : 'Bedingten Zug planen'));
  }
  const sideCol = h('div', { class: 'side-col' }, h('div', { class: 'card' }, statusEl, infoEl), condEl, movesCard);
  boardCol.append(reactEl);
  const head = header('Online-Partie', { back: '#/online' });
  head.querySelector('h1').replaceWith(titleEl);
  root.append(head, h('main', { class: 'game-layout fit fit-online' }, boardCol, sideCol));
  const wide = matchMedia('(min-width: 1024px)');
  const arrange = () => {
    const w = wide.matches;
    moveList.horizontal = !w; moveList.el.classList.toggle('strip', !w);
    if (w) { movesCard.append(moveList.el); sideCol.append(movesCard, offerEl, controls, reactEl); } else { moveStrip.append(moveList.el); boardCol.append(offerEl, controls, reactEl); }
    movesCard.hidden = !w; moveStrip.hidden = w;
    if (g) redraw();
  };
  arrange();
  wide.onchange = arrange;

  const myColor = () => g?.you || 'w';
  /** Zuschauer: weder Spieler noch offene Herausforderung */
  const watching = () => !!g && !g.you && g.status !== 'challenge';
  const nameOfColor = (c) => (c === 'w' ? g.white.name : g.black.name);
  const oppColor = () => (myColor() === 'w' ? 'b' : 'w');
  /** Restzeit jetzt (Serverstand + seit Empfang vergangene Zeit) */
  const clockNow = (c) => clockAt(g, c, recvAt);

  function buildBars() {
    if (watching()) {
      const live = g.tc.mode === 'live';
      topBar = playerBar(oppAvatar(g.black.name), g.black.name, g.black.rating != null ? `(${g.black.rating})` : '', live ? clockTop : null);
      bottomBar = playerBar(oppAvatar(g.white.name), g.white.name, g.white.rating != null ? `(${g.white.rating})` : '', live ? clockBottom : null);
      topHost.replaceChildren(topBar); bottomHost.replaceChildren(bottomBar);
      board.setOrientation('w');
      titleEl.textContent = `${g.white.name} – ${g.black.name}`;
      return;
    }
    const opp = opponentOf(g);
    const live = g.tc.mode === 'live';
    topBar = playerBar(oppAvatar(opp.id ? opp.name : '?'), opp.id ? opp.name : 'Noch offen', opp.rating != null ? `(${opp.rating})` : '', live ? clockTop : null);
    bottomBar = playerBar(userAvatar(true), 'Du', `${COLOR_NAME[myColor()]} (${(myColor() === 'w' ? g.white : g.black).rating})`, live ? clockBottom : null);
    oppDot = h('span', { class: 'online-dot' + (opp.online ? '' : ' off'), title: opp.online ? 'online' : 'nicht online' });
    if (opp.id) topBar.querySelector('b')?.append(oppDot);
    topHost.replaceChildren(topBar); bottomHost.replaceChildren(bottomBar);
    board.setOrientation(myColor());
    titleEl.textContent = opp.id ? `${tcLabel(g.tc).split(' · ')[0]} gegen ${opp.name}` : 'Offene Herausforderung';
  }

  function updateClocks() {
    if (!g?.clock) return;
    const top = oppColor(); const bottom = myColor();
    const running = (c) => clockRunning(g, c);
    for (const [el, c] of [[clockTop, top], [clockBottom, bottom]]) {
      const t = clockNow(c);
      el.textContent = t < 10000 && running(c) ? `${(t / 1000).toFixed(1)}` : fmtTime(t);
      el.classList.toggle('running', running(c));
      el.classList.toggle('low', t < 20000);
    }
    // Warnton, wenn die eigene Uhr unter 10 Sekunden fällt
    const mine = clockNow(bottom);
    if (g.you && running(bottom) && mine < 10000 && !lowWarned) { lowWarned = true; sound.lowTime(); }
    if (mine > 12000) lowWarned = false;
  }

  function redraw() {
    if (!g) return;
    const c = positionOf(g);
    if (viewPly !== null && viewPly >= g.moves.length - 1) viewPly = null;
    const shown = viewPly === null ? g.moves : g.moves.slice(0, viewPly + 1);
    const sc = viewPly === null ? c : positionOf({ moves: shown });
    const last = shown.length ? [shown.at(-1).slice(0, 2), shown.at(-1).slice(2, 4)] : null;
    const canMove = g.status === 'active' && g.turn === g.you && !sending && viewPly === null;
    if (plan && (g.status !== 'active' || g.turn === g.you)) plan = null; // Gegner hat inzwischen gezogen
    if (plan) { // Planen: beide Seiten ziehen ab der aktuellen Stellung
      const pc = positionOf({ moves: [...g.moves, ...plan.moves] });
      const pm = plan.moves.at(-1) || g.moves.at(-1);
      board.set(pc, { lastMove: pm ? [pm.slice(0, 2), pm.slice(2, 4)] : null, interactive: pc.turn() });
    } else board.set(sc, { lastMove: last, interactive: canMove ? g.you : null });
    drawCond();
    browseEl.hidden = viewPly === null;
    if (viewPly !== null) {
      browseEl.replaceChildren(h('span', {}, viewPly < 0 ? 'Startstellung' : `Du siehst Zug ${Math.floor(viewPly / 2) + 1}${viewPly % 2 ? '…' : '.'} ${g.sans[viewPly]}`),
        h('button', { class: 'btn small', onclick: () => browse(viewPly - 1) }, icon('back', 16)),
        h('button', { class: 'btn small', onclick: () => browse(viewPly + 1) }, icon('next', 16)),
        h('button', { class: 'btn small primary', onclick: () => browse(Infinity) }, g.status === 'active' && g.turn === g.you ? 'Zurück – du bist am Zug' : 'Zur aktuellen Stellung'));
    }
    // Vorzug: bei Partien mit Uhr schon während der Gegner überlegt den nächsten Zug eingeben
    const premove = !!g.you && g.status === 'active' && g.tc.mode === 'live' && g.turn !== g.you && viewPly === null;
    board.cg.set({ premovable: { enabled: premove } });
    if (premove) board.cg.set({ movable: { color: g.you === 'w' ? 'white' : 'black', dests: new Map() } });
    else if (g.status !== 'active') board.cg.cancelPremove();
    moveList.render(g.sans.map((san) => ({ san })), viewPly === null ? -1 : viewPly);
    if (topBar) { renderCaptured(topBar.captured, sc, oppColor()); renderCaptured(bottomBar.captured, sc, myColor()); }
    updateClocks();
    const opp = opponentOf(g);
    let st;
    if (watching()) {
      st = g.status === 'active' ? [h('span', { class: 'turn-dot ' + g.turn }), `${nameOfColor(g.turn)} ist am Zug${c.inCheck() ? ' – Schach!' : ''}`, h('span', { class: 'watch-tag' }, icon('eye', 14), ' Zuschauen')]
        : [h('b', {}, g.result === '1/2-1/2' ? 'Remis' : `${nameOfColor(g.result === '1-0' ? 'w' : 'b')} gewinnt`), ` (${reasonText(g)})`];
    } else if (g.status === 'challenge') st = g.mine ? [icon('clock', 16), g.open ? ` Warte, bis jemand aus „${g.openGroup || 'der Gruppe'}“ annimmt …` : ` Warte, bis ${opp.name} annimmt …`] : [`${opp.name} ${g.open ? 'sucht einen Gegner' : 'fordert dich heraus'}.`];
    else if (g.status === 'active') st = g.turn === g.you ? [h('span', { class: 'turn-dot ' + g.you }), 'Du bist am Zug' + (c.inCheck() ? ' – Schach!' : '')] : [h('span', { class: 'spinner' }), `${opp.name} ist am Zug …`];
    else if (g.status === 'finished') { const r = resultFor(g); st = [h('b', {}, r === 'draw' ? 'Remis' : r === 'won' ? 'Du hast gewonnen' : 'Du hast verloren'), ` (${reasonText(g)})`]; }
    else st = [{ aborted: 'Partie abgebrochen', declined: 'Herausforderung abgelehnt', cancelled: 'Herausforderung zurückgezogen', expired: 'Herausforderung abgelaufen' }[g.status] || g.status, g.reason && g.status === 'aborted' ? ` (${g.reason})` : ''];
    statusEl.replaceChildren(...st);
    const info = [tcLabel(g.tc), g.rated ? 'gewertet' : 'ungewertet'];
    if (g.status === 'active' && g.tc.mode === 'corr') info.push(`${g.turn === g.you ? 'Deine Zeit' : 'Zeit des Gegners'} für diesen Zug: noch ${fmtLeft(g.deadline - g.serverNow - (Date.now() - recvAt))}`);
    if (g.status === 'active' && g.tc.mode === 'live' && g.moves.length < 2) info.push('Die Uhr startet nach dem ersten Zugpaar.');
    if (g.you && g.status === 'finished' && g.rated && g.ratingChange) { const d = g.ratingChange[g.you]; info.push(`${{ blitz: 'Blitz', rapid: 'Schnellschach', corr: 'Fernschach' }[g.category] || 'Online'}-Wertung ${d >= 0 ? '+' : ''}${d}`); }
    if (g.started) info.push(`begonnen ${fmtDate(g.started)}`);
    infoEl.textContent = info.join(' · ');

    // Angebote und Bitten (Remis, Zurücknehmen, Revanche, Herausforderung)
    const rows = [];
    const row = (cls, ...kids) => rows.push(h('div', { class: 'offer-row ' + cls }, ...kids));
    const yesNo = (yes, no) => [h('button', { class: 'btn small primary', onclick: yes }, 'Annehmen'), h('button', { class: 'btn small', onclick: no }, 'Ablehnen')];
    if (g.status === 'active' && g.you) {
      if (g.drawOffer && g.drawOffer !== g.you) row('draw', h('span', {}, `${opp.name} bietet Remis an.`), ...yesNo(() => action('draw', { action: 'accept' }), () => action('draw', { action: 'decline' })));
      else if (g.drawOffer === g.you) row('draw', h('span', { class: 'muted' }, 'Du hast Remis angeboten.'));
      if (g.takebackOffer && g.takebackOffer !== g.you) row('takeback', h('span', {}, `${opp.name} möchte den letzten Zug zurücknehmen.`), ...yesNo(() => action('takeback', { action: 'accept' }), () => action('takeback', { action: 'decline' })));
      else if (g.takebackOffer === g.you) row('takeback', h('span', { class: 'muted' }, 'Du hast um Zurücknahme gebeten.'));
    }
    if (g.status === 'challenge') {
      if (g.mine) row('challenge', h('span', { class: 'muted' }, 'Herausforderung gesendet.'), h('button', { class: 'btn small', onclick: () => action('cancel') }, 'Zurückziehen'));
      else row('challenge', h('span', {}, `${tcLabel(g.tc)}`), ...yesNo(() => action('accept'), () => action('decline')));
    }
    const rm = g.you ? rematchGame() : null;
    if (rm && rm.status === 'challenge' && !rm.mine) row('rematch', h('span', {}, `${opp.name} möchte eine Revanche.`), ...yesNo(rematch, () => onlineApi.act(rm.id, 'decline').then(refreshOnline).catch((e) => toast(e.message))));
    else if (rm && rm.status === 'challenge') row('rematch', h('span', { class: 'muted' }, 'Revanche angeboten – warte auf Antwort …'));
    offerEl.replaceChildren(...rows);
    offerEl.hidden = !rows.length;

    // Steuerung
    const flip = keyed(btn('flip', 'Drehen', () => board.flip()), 'f');
    reactEl.hidden = !g.you || !(g.status === 'active' || g.status === 'finished');
    // Sätze: zu Beginn nur „Viel Glück!“, nach der Partie alle
    for (const b of phraseEl.children) /** @type {HTMLElement} */ (b).hidden = g.status === 'finished' ? b.textContent === 'Viel Glück!' : !(b.textContent === 'Viel Glück!' && g.moves.length < 4);
    if (watching()) {
      controls.replaceChildren(flip, h('a', { class: 'btn', href: '#/online' }, icon('globe', 20), h('span', {}, 'Lobby')));
    } else if (g.status === 'active') {
      const myMoves = g.moves.filter((_, i) => (i % 2 === 0) === (g.you === 'w')).length;
      controls.replaceChildren(flip,
        !g.rated && myMoves && !g.takebackOffer ? btn('undo', 'Zurück', () => action('takeback', { action: 'offer' })) : null,
        g.moves.length >= 2 ? btn('handshake', 'Remis', () => action('draw', { action: 'offer' })) : null,
        g.moves.length < 2 ? btn('x', 'Abbrechen', confirmAbort) : btn('flag', 'Aufgeben', confirmResign, 'danger'));
    } else if (g.status === 'finished' || g.status === 'aborted') {
      const local = store.games().some((x) => x.id === localGameId(g.id));
      controls.replaceChildren(flip, local ? h('a', { class: 'btn primary', href: `#/review/${localGameId(g.id)}` }, icon('flask', 20), h('span', {}, 'Analysieren')) : null,
        rm?.status === 'active' ? h('a', { class: 'btn', href: `#/online/${rm.id}` }, icon('play', 20), h('span', {}, 'Zur Revanche'))
          : rm?.status === 'challenge' ? null : btn('refresh', 'Revanche', rematch),
        h('a', { class: 'btn', href: '#/online' }, icon('globe', 20), h('span', {}, 'Lobby')));
    } else controls.replaceChildren(flip, h('a', { class: 'btn', href: '#/online' }, icon('globe', 20), h('span', {}, 'Lobby')));
  }

  function accept(next) {
    const prev = g;
    const first = !prev;
    g = next; recvAt = Date.now();
    if (first || prev.you !== g.you || (prev.status === 'challenge' && g.status !== 'challenge')) buildBars();
    showReactions();
    if (!first && g.moves.length > prev.moves.length && (g.turn === g.you || watching())) {
      try { playMoveSound(positionOf({ moves: g.moves.slice(0, -1) }).move(toMove(g.moves.at(-1)))); } catch { /* egal */ }
    }
    if (!first && prev.drawOffer !== g.drawOffer && g.drawOffer && g.drawOffer !== g.you) toast(`${opponentOf(g).name} bietet Remis an`);
    if (!first && prev.takebackOffer !== g.takebackOffer && g.takebackOffer && g.takebackOffer !== g.you) toast(`${opponentOf(g).name} möchte einen Zug zurücknehmen`);
    if (!first && g.moves.length < prev.moves.length) toast('Zug zurückgenommen');
    redraw();
    if (!first && g.status === 'active' && g.turn === g.you && board.cg.state.premovable.current) board.cg.playPremove();
    if (g.status === 'finished') finished(first);
  }

  async function finished(silent) {
    if (announced) return;
    announced = true;
    if (!g.you) { redraw(); return; } // Zuschauer: nichts speichern
    saveFinished(g);
    redraw();
    if (silent) return;
    const r = resultFor(g);
    sound.end(r === 'won' ? 'win' : r === 'lost' ? 'loss' : 'draw');
    const d = g.rated && g.ratingChange ? g.ratingChange[g.you] : null;
    const v = await modal(r === 'draw' ? 'Remis' : r === 'won' ? 'Gewonnen!' : 'Verloren',
      `<p class="center muted">${reasonText(g)}</p>${d != null ? `<p class="center rating-change ${d >= 0 ? 'up' : 'down'}"><b>${d >= 0 ? '+' : ''}${d}</b> ${{ blitz: 'Blitz', rapid: 'Schnellschach', corr: 'Fernschach' }[g.category] || 'Online'}-Wertung</p>` : ''}<p class="center">Die Partie ist in „Meine Partien“ gespeichert. Besprich die wichtigsten Momente oder sieh dir die ganze Analyse an.</p>`,
      g.tournament?.arena ? [{ label: 'Zurück zur Arena', value: 'arena', class: 'primary' }, { label: 'Analysieren', value: 'review' }, { label: 'Schließen', value: null }] // Arena: gleich die nächste Partie
        : [{ label: 'Partie besprechen', value: 'guide', class: 'primary' }, { label: 'Analysieren', value: 'review' }, { label: 'Revanche', value: 'rematch' }, { label: 'Zur Lobby', value: 'lobby' }, { label: 'Schließen', value: null }],
      { icon: r === 'draw' ? 'handshake' : r === 'won' ? 'trophy' : 'flag', iconClass: r === 'draw' ? 'g-grey' : r === 'won' ? 'g-gold' : 'g-red' });
    if (destroyed) return;
    const saved = store.games().some((x) => x.id === localGameId(g.id));
    if (v === 'review' && saved) location.hash = `#/review/${localGameId(g.id)}`;
    else if (v === 'guide' && saved) location.hash = `#/review/${localGameId(g.id)}?besprechen`;
    else if (v === 'rematch') rematch();
    else if (v === 'lobby') location.hash = '#/online';
    else if (v === 'arena') location.hash = `#/turnier/${g.tournament.id}`;
  }

  const rematchGame = () => (g?.rematch ? onlineState().games.find((x) => x.id === g.rematch) || { id: g.rematch, status: 'unknown' } : null);
  async function rematch() {
    try {
      const r = await onlineApi.act(id, 'rematch');
      refreshOnline();
      if (r.status === 'challenge') toast(`Revanche an ${opponentOf(r).name} gesendet`);
      location.hash = `#/online/${r.id}`;
    } catch (e) { toast(e.message); }
  }

  async function onMove({ from, to, promotion }) {
    if (plan) { // Zug für den Plan merken (beide Seiten im Wechsel)
      const pc = positionOf({ moves: [...g.moves, ...plan.moves] });
      let m; try { m = pc.move({ from, to, promotion }); } catch { m = null; }
      if (m && plan.moves.length < 12) plan.moves.push(m.from + m.to + (m.promotion || ''));
      redraw(); return;
    }
    if (sending) return;
    // sofort anzeigen, der Server bestätigt
    const r = optimisticMove(g, { from, to, promotion }, recvAt);
    if (!r) { redraw(); return; }
    playMoveSound(r.move);
    const { uci, ply } = r;
    g = r.game; recvAt = Date.now();
    sending = true; redraw();
    try { const next = await onlineApi.act(id, 'move', { uci, ply }); sending = false; if (!destroyed) accept(next); } catch (e) {
      sending = false;
      if (destroyed) return;
      toast(e.message);
      if (e.data?.game) accept(e.data.game); else load(null).catch(() => {});
    }
  }

  async function action(name, body) {
    try { const next = await onlineApi.act(id, name, body); if (!destroyed) accept(next); } catch (e) { toast(e.message); if (e.data?.game && !destroyed) accept(e.data.game); }
  }
  async function confirmResign() {
    if (await modal('Aufgeben?', 'Die Partie wird als verloren gewertet.', [{ label: 'Weiterspielen', value: false }, { label: 'Aufgeben', value: true, class: 'danger' }])) action('resign');
  }
  async function confirmAbort() {
    if (await modal('Partie abbrechen?', 'Vor dem ersten Zugpaar kann eine Partie ohne Wertung abgebrochen werden.', [{ label: 'Weiterspielen', value: false }, { label: 'Abbrechen', value: true, class: 'danger' }])) action('abort');
  }

  // Long-Polling: der Server antwortet sofort bei einem neuen Zug, sonst nach 25 s
  async function load(rev) {
    const next = await onlineApi.game(id, rev);
    if (!destroyed && !sending && (!g || next.rev !== g.rev || rev == null)) accept(next);
  }
  (async () => {
    let fails = 0;
    // destroyed wird beim Verlassen der Seite gesetzt (Aufräumfunktion) – ESLint sieht das über die awaits hinweg nicht
    // eslint-disable-next-line no-unmodified-loop-condition
    while (!destroyed) {
      try {
        await load(g && !sending ? g.rev : null);
        fails = 0;
        if (g && ['declined', 'cancelled', 'expired'].includes(g.status)) break; // nichts mehr zu erwarten
        if (sending) await new Promise((r) => setTimeout(r, 300));
      } catch (e) {
        if (destroyed) break;
        fails++;
        if (!g) { statusEl.replaceChildren(e.status === 404 ? 'Diese Partie gibt es nicht (oder sie gehört nicht zu deinem Konto).' : e.message); if (e.status === 404) break; }
        else if (fails === 2) toast('Verbindung zum Server unterbrochen – versuche es weiter …');
        await new Promise((r) => setTimeout(r, Math.min(15000, 2000 * fails)));
      }
    }
  })();
  const ticker = setInterval(() => { if (g?.status === 'active') updateClocks(); }, 100);
  const corrTicker = setInterval(() => { if (g?.status === 'active' && g.tc.mode === 'corr' && !sending) redraw(); }, 60000);
  // Pfeiltasten: in der Partie vor- und zurückblättern
  document.onkeydown = (e) => {
    if (!g || /** @type {Element} */ (e.target).closest?.('input, textarea')) return;
    const cur = viewPly ?? g.moves.length - 1;
    if (e.key === 'ArrowLeft') browse(cur - 1);
    else if (e.key === 'ArrowRight') browse(cur + 1);
  };
  // Online-Status des Gegners auffrischen (sonst nur bei neuen Zügen)
  const presence = setInterval(() => {
    if (!g || document.hidden || !['active', 'challenge'].includes(g.status)) return;
    const opp = opponentOf(g);
    if (!opp.id) return;
    onlineApi.players().then((ps) => { const p = ps.find((x) => x.id === opp.id); if (p && oppDot) { oppDot.classList.toggle('off', !p.online); oppDot.title = p.online ? 'online' : 'nicht online'; } }).catch(() => {});
  }, 30000);
  const offWatch = onOnlineChange(() => { if (g && !sending && g.rematch) redraw(); });
  const onVisible = () => { if (!document.hidden && !destroyed) load(null).catch(() => {}); };
  document.addEventListener('visibilitychange', onVisible);
  return () => { destroyed = true; offWatch(); clearInterval(presence); document.onkeydown = null; clearInterval(ticker); clearInterval(corrTicker); wide.onchange = null; document.removeEventListener('visibilitychange', onVisible); board.destroy(); };
}
