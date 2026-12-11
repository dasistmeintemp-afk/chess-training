// Gruppen: Rangliste, Verwaltung (Gruppen, Einladung, Konten), Beitritt per Einladungslink, Datenschutz.
import { h, icon, toast, modal, fmtDate } from '../ui.js';
import { header } from '../components.js';
import qrcode from '../vendor/qrcode.js';
import {
  syncState, login, checkServer, getLeaderboard, getProfile, adminUsers, adminDeleteUser, inviteLink, syncNow, adminOperator,
  getGroups, createGroup, joinGroup, groupDetail, updateGroup, deleteGroup, setGroupAdmin, removeGroupMember, adminResetPassword, adminBlock,
} from '../sync.js';

const fmtDur = (ms) => { const s = Math.round(ms / 1000); const hh = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); const ss = s % 60; return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
const notLoggedIn = () => h('section', { class: 'card' },
  h('h3', {}, icon('user', 18), 'Nicht angemeldet'),
  h('p', { class: 'muted small' }, 'Die Rangliste vergleicht dich mit den Mitgliedern deiner Gruppen auf deinem Schachtrainer-Server. Melde dich dafür unter Einstellungen → Synchronisierung an.'),
  h('a', { class: 'btn primary', href: '#/settings' }, 'Zu den Einstellungen'));

// ---------- Rangliste ----------
const BOARDS = {
  puzzles: { label: 'Puzzle-Wertung', value: (r) => r.puzzleRating, show: (r) => `${r.puzzleRating}`, sub: (r) => `${r.puzzlesSolved} gelöst` },
  streak: { label: 'Serie', value: (r) => r.streak, show: (r) => `${r.streak} ${r.streak === 1 ? 'Tag' : 'Tage'}`, sub: () => 'Tage in Folge trainiert' },
  week: { label: 'Diese Woche', value: (r) => r.weekPuzzles, show: (r) => `${r.weekPuzzles}`, sub: () => 'Puzzles seit Montag' },
  elo: { label: 'Elo', value: (r) => (r.elo == null ? -1 : r.elo), show: (r) => (r.elo == null ? '–' : `${r.elo}`), sub: (r) => (r.eloGames ? `${r.eloGames} gewertete Partien` : 'noch keine gewertete Partie') },
  online: { label: 'Online', value: (r) => (r.onlineRating == null ? -1 : r.onlineRating), show: (r) => (r.onlineRating == null ? '–' : `${r.onlineRating}`), sub: (r) => (r.onlineGames ? `${r.onlineGames} gewertete Online-Partien` : 'noch keine Online-Partie') },
  woodpecker: { label: 'Woodpecker', value: (r) => (r.woodpeckerBest ? -r.woodpeckerBest / Math.max(1, r.woodpeckerSize) : -Infinity), show: (r) => (r.woodpeckerBest ? fmtDur(r.woodpeckerBest / Math.max(1, r.woodpeckerSize)) : '–'), sub: (r) => (r.woodpeckerBest ? `pro Puzzle (bester Durchgang, ${r.woodpeckerSize} Puzzles)` : 'noch kein Durchgang') },
};

export function renderLeaderboard(root) {
  const main = h('main', { class: 'page narrow' });
  root.append(header('Rangliste', { back: '#/' }), main);
  if (!syncState().token) { main.append(notLoggedIn()); return; }
  let board = 'puzzles'; let rows = null; let error = null; let group = null; let groups = [];
  const groupSel = h('div', { class: 'seg group-seg', hidden: true });
  const drawGroupSel = () => {
    groupSel.hidden = groups.length < 2;
    groupSel.replaceChildren(...[[null, 'Alle'], ...groups.map((g) => [g.id, g.name])].map(([id, label]) => h('button', { class: id === group ? 'active' : '', onclick: () => { group = id; drawGroupSel(); loadRows(); } }, label)));
  };
  const loadRows = () => getLeaderboard(group).then((r) => { rows = r; error = null; draw(); }).catch((e) => { error = e.message; draw(); });
  const list = h('div', { class: 'list rank-list' });
  const seg = h('div', { class: 'seg' }, Object.entries(BOARDS).map(([k, b]) => h('button', { class: k === board ? 'active' : '', onclick: (e) => { board = k; [...seg.children].forEach((x) => x.classList.toggle('active', x === e.currentTarget)); draw(); } }, b.label)));
  const draw = () => {
    if (error) { list.replaceChildren(h('p', { class: 'muted' }, error)); return; }
    if (!rows) { list.replaceChildren(h('p', { class: 'muted' }, 'Lade …')); return; }
    if (!rows.length) { list.replaceChildren(h('p', { class: 'muted small' }, 'Noch niemand in der Rangliste. Sobald sich Mitglieder deiner Gruppen synchronisieren, erscheinen sie hier.')); return; }
    const b = BOARDS[board];
    const sorted = rows.slice().sort((x, y) => b.value(y) - b.value(x));
    list.replaceChildren(...sorted.map((r, i) => h('div', { class: 'list-item rank-row' + (r.me ? ' me' : '') },
      h('div', { class: 'rank-pos' + (i < 3 ? ` top${i + 1}` : '') }, i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`),
      h('div', { class: 'grow' }, h('b', {}, r.displayName, r.me ? ' (du)' : ''), h('div', { class: 'muted small' }, b.sub(r))),
      h('div', { class: 'rank-val' }, b.show(r)))));
  };
  main.append(
    h('section', { class: 'card' }, h('p', { class: 'muted small', style: 'margin-top:0' }, 'Alle aus deinen Gruppen, die der Anzeige zugestimmt haben (Einstellungen → Synchronisierung). Verglichen werden nur diese Zahlen – keine Partien und keine Fehler.'), groupSel, seg),
    list);
  draw();
  // erst eigenen Stand senden, dann laden
  getGroups().then((gs) => { groups = gs.filter((g) => g.member); drawGroupSel(); }).catch(() => {});
  syncNow().catch(() => {}).finally(loadRows);
}

// ---------- Verwaltung ----------
const copyText = async (text, what) => { try { await navigator.clipboard.writeText(text); toast(`${what} kopiert`); } catch { prompt(`${what} zum Kopieren:`, text); } };
const confirmBox = (title, body, label, cls = 'danger') => modal(title, body, [{ label: 'Abbrechen', value: false }, { label, value: true, class: cls }]);

/** Einladung einer Gruppe: Link, QR-Code, Code erneuern/festlegen/ausschalten */
function inviteBlock(g, onChange) {
  const box = h('div', { class: 'invite-card' });
  const change = (body, msg) => updateGroup(g.id, body).then((r) => { g.invite = r.invite; draw(); if (msg) toast(msg); onChange?.(); }).catch((e) => toast(e.message));
  const draw = () => {
    if (!g.invite) {
      box.replaceChildren(h('p', { class: 'muted small' }, 'Einladung ausgeschaltet – niemand kann dieser Gruppe beitreten.'),
        h('button', { class: 'btn small primary', onclick: () => change({ newInvite: true }, 'Einladungscode erzeugt') }, icon('refresh', 16), 'Einladungscode erzeugen'));
      return;
    }
    const link = inviteLink(g.invite);
    const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
    box.replaceChildren(
      h('p', { class: 'muted small', style: 'margin-top:0' }, `Wer diesen Link öffnet (oder den QR-Code scannt), legt ein Konto an und ist in „${g.name}“ – wer schon ein Konto hat, tritt damit bei.`),
      h('div', { class: 'invite-qr', html: qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) }),
      h('div', { class: 'invite-link' }, link),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary small', onclick: () => copyText(link, 'Link') }, icon('copy', 16), 'Link kopieren'),
        navigator.share ? h('button', { class: 'btn small', onclick: () => navigator.share({ title: 'Schachtrainer', text: `Komm in die Gruppe „${g.name}“ im Schachtrainer!`, url: link }).catch(() => {}) }, 'Teilen') : null,
        h('button', { class: 'btn small', onclick: () => copyText(g.invite, 'Code') }, `Code: ${g.invite}`)),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn small', onclick: async () => { if (await confirmBox('Neuen Code erzeugen?', 'Der bisherige Link und Code funktionieren danach nicht mehr. Mitglieder bleiben in der Gruppe.', 'Neuer Code', 'primary')) change({ newInvite: true }, 'Neuer Einladungscode erzeugt'); } }, icon('refresh', 16), 'Neuen Code erzeugen'),
        h('button', { class: 'btn small', onclick: () => { const own = prompt('Eigenen Einladungscode festlegen (6–40 Zeichen, Buchstaben, Ziffern, - _):', ''); if (own) change({ code: own.trim() }, 'Einladungscode geändert'); } }, 'Eigenen Code festlegen'),
        h('button', { class: 'btn small ghost', onclick: async () => { if (await confirmBox('Einladung ausschalten?', 'Dann kann niemand mehr beitreten, bis du wieder einen Code erzeugst.', 'Ausschalten')) change({ disable: true }); } }, 'Einladung ausschalten')));
  };
  draw();
  return box;
}

export function renderAdmin(root) {
  const main = h('main', { class: 'page narrow' });
  root.append(header('Verwaltung', { back: '#/settings' }), main);
  if (!syncState().token) { main.append(notLoggedIn()); return; }
  main.append(h('p', { class: 'muted' }, 'Lade …'));
  let profile = null; let users = []; let justCreated = null;
  const load = () => Promise.all([getProfile(), getGroups(), adminUsers().catch(() => [])]).then(([p, gs, us]) => { profile = p; users = us; draw(gs); })
    .catch((e) => main.replaceChildren(h('section', { class: 'card' }, h('p', {}, e.message))));

  function groupCard(g, groups) {
    const members = h('div', { class: 'admin-members' }, h('p', { class: 'muted small' }, 'Lade Mitglieder …'));
    const drawMembers = () => groupDetail(g.id).then((d) => {
      members.replaceChildren(h('div', { class: 'muted small', style: 'margin:8px 0 4px' }, `${d.list.length} Mitglied${d.list.length === 1 ? '' : 'er'}`),
        ...d.list.map((m) => h('div', { class: 'admin-user' },
          h('div', { class: 'grow' }, h('b', {}, m.displayName, m.me ? ' (du)' : ''), m.admin ? h('span', { class: 'admin-badge' }, 'Gruppen-Admin') : null),
          m.me ? null : h('button', { class: 'btn small ghost', title: m.admin ? 'Admin-Rechte entziehen' : 'Zum Gruppen-Admin machen', onclick: () => setGroupAdmin(g.id, m.id, !m.admin).then(drawMembers).catch((e) => toast(e.message)) }, m.admin ? 'Admin entziehen' : 'Zum Admin'),
          m.me ? null : h('button', { class: 'btn small ghost', title: 'Aus der Gruppe entfernen', onclick: async () => {
            if (await confirmBox(`${m.displayName} aus „${g.name}“ entfernen?`, 'Das Konto bleibt bestehen, sieht diese Gruppe aber nicht mehr.', 'Entfernen')) removeGroupMember(g.id, m.id).then(drawMembers).catch((e) => toast(e.message));
          } }, icon('x', 16)))));
    }).catch((e) => members.replaceChildren(h('p', { class: 'muted small' }, e.message)));
    drawMembers();
    return h('section', { class: 'card group-card' },
      h('div', { class: 'group-head' }, h('h3', {}, icon('user', 18), g.name),
        h('button', { class: 'btn small ghost', onclick: () => { const n = prompt('Neuer Name der Gruppe:', g.name); if (n && n.trim() !== g.name) updateGroup(g.id, { name: n.trim() }).then(load).catch((e) => toast(e.message)); } }, 'Umbenennen'),
        profile.admin && groups.length > 1 ? h('button', { class: 'btn small ghost', onclick: async () => {
          if (await confirmBox(`Gruppe „${g.name}“ löschen?`, 'Die Konten bleiben bestehen; wer nur in dieser Gruppe war, sieht danach niemanden mehr, bis er einer anderen Gruppe beitritt.', 'Löschen')) deleteGroup(g.id).then(load).catch((e) => toast(e.message));
        } }, icon('trash', 16)) : null),
      h('details', { class: 'invite-details', open: groups.filter((x) => x.admin).length === 1 || g.id === justCreated },
        h('summary', {}, icon('copy', 16), ' Einladen: Link & QR-Code', g.invite ? '' : ' (ausgeschaltet)'), inviteBlock(g)), members);
  }

  function draw(groups) {
    const mine = groups.filter((g) => g.admin);
    if (!profile.admin && !mine.length) { main.replaceChildren(h('section', { class: 'card' }, h('p', {}, 'Die Verwaltung ist für den Administrator des Servers und für Gruppen-Admins.'))); return; }
    const name = h('input', { class: 'select', type: 'text', maxlength: 32, placeholder: 'Name der neuen Gruppe, z. B. Schachfreunde' });
    main.replaceChildren(
      h('div', { class: 'section-title' }, 'Gruppen'),
      h('p', { class: 'muted small' }, 'Jede Gruppe hat einen eigenen Einladungslink. Man sieht in Rangliste und Online-Lobby nur die Leute, mit denen man in einer Gruppe ist.'),
      ...mine.map((g) => groupCard(g, groups)),
      profile.admin ? h('section', { class: 'card' }, h('h3', {}, 'Neue Gruppe'),
        h('div', { class: 'profile-row' }, name, h('button', { class: 'btn small primary', onclick: () => createGroup(name.value.trim()).then((g) => { justCreated = g.id; toast('Gruppe angelegt'); load(); }).catch((e) => toast(e.message)) }, 'Anlegen'))) : null,
      profile.admin ? usersSection(groups) : null,
      profile.admin ? operatorSection() : null);
  }

  function usersSection(groups) {
    const gname = (id) => groups.find((g) => g.id === id)?.name || '?';
    return h('div', {}, h('div', { class: 'section-title' }, 'Alle Konten'),
      h('section', { class: 'card' }, ...users.map((u) => h('div', { class: 'admin-user' + (u.blocked ? ' blocked' : '') },
        h('div', { class: 'grow' }, h('b', {}, u.displayName, u.displayName !== u.name ? h('span', { class: 'muted' }, ` (${u.name})`) : null, u.admin ? h('span', { class: 'admin-badge' }, 'Admin') : null, u.blocked ? h('span', { class: 'admin-badge blocked' }, 'gesperrt') : null),
          h('div', { class: 'muted small' }, `${u.groups.length ? u.groups.map(gname).join(', ') : 'in keiner Gruppe'} · seit ${fmtDate(u.created)} · ${u.lastSync ? `zuletzt synchronisiert ${fmtDate(u.lastSync)}` : 'noch nie synchronisiert'}`)),
        u.me ? null : h('div', { class: 'row-btns', style: 'margin:0' },
          h('button', { class: 'btn small ghost', title: 'Vorläufiges Passwort erzeugen', onclick: async () => {
            if (!(await confirmBox(`Passwort von „${u.displayName}“ zurücksetzen?`, 'Es wird ein vorläufiges Passwort erzeugt, das du weitergibst. Alle Geräte des Kontos werden abgemeldet; beim nächsten Anmelden wird um ein neues Passwort gebeten.', 'Zurücksetzen', 'primary'))) return;
            adminResetPassword(u.id).then((r) => modal('Vorläufiges Passwort', h('div', {}, h('p', {}, `Für „${u.displayName}“ (Anmeldename ${u.name}):`), h('p', { class: 'temp-pw' }, r.password),
              h('button', { class: 'btn small', onclick: () => copyText(r.password, 'Passwort') }, icon('copy', 16), 'Kopieren')))).catch((e) => toast(e.message));
          } }, 'Passwort'),
          h('button', { class: 'btn small ghost', onclick: async () => {
            if (!u.blocked && !(await confirmBox(`„${u.displayName}“ sperren?`, 'Das Konto wird überall abgemeldet und kann sich nicht mehr anmelden, bis du es entsperrst. Daten bleiben erhalten.', 'Sperren'))) return;
            adminBlock(u.id, !u.blocked).then(load).catch((e) => toast(e.message));
          } }, u.blocked ? 'Entsperren' : 'Sperren'),
          h('button', { class: 'btn small ghost', title: 'Konto löschen', onclick: async () => {
            if (await confirmBox(`Konto „${u.displayName}“ löschen?`, 'Das Konto wird entfernt und abgemeldet. Der Fortschritt wird auf dem Server beiseitegelegt (nicht sofort gelöscht).', 'Löschen')) adminDeleteUser(u.id).then(() => { toast('Konto gelöscht'); load(); }).catch((e) => toast(e.message));
          } }, icon('trash', 16)))))));
  }

  function operatorSection() {
    const server = String(syncState().server || location.origin);
    const op = h('textarea', { class: 'select', rows: 2, maxlength: 500, placeholder: 'z. B. Familie Muster · schach@example.org' });
    checkServer(server).then((hh) => { op.value = hh.operator || ''; }).catch(() => {});
    return h('div', {}, h('div', { class: 'section-title' }, 'Betreiber (für die Datenschutz-Seite)'),
      h('section', { class: 'card' },
        h('p', { class: 'muted small', style: 'margin-top:0' }, 'Wer betreibt diesen Server und wie erreicht man dich? Erscheint auf der Seite „Datenschutz“, die alle sehen – auch vor der Anmeldung.'),
        op, h('div', { class: 'row-btns' }, h('button', { class: 'btn small primary', onclick: () => adminOperator(op.value).then(() => toast('Gespeichert')).catch((e) => toast(e.message)) }, 'Speichern'),
          h('a', { class: 'btn small', href: '#/datenschutz' }, 'Seite ansehen'))));
  }
  load();
}

// ---------- Beitreten per Einladungslink ----------
export function renderJoin(root, query = '') {
  const code = new URLSearchParams(query).get('code') || '';
  const isApp = location.hostname === 'appassets.androidplatform.net';
  const server = syncState().server || location.origin;
  const main = h('main', { class: 'page' });
  root.append(header('Willkommen!', { back: '#/' }), main);
  if (syncState().token) {
    // schon angemeldet: der Link ist eine Einladung in eine (weitere) Gruppe
    const out = h('div');
    main.append(h('section', { class: 'card' }, h('h3', {}, `Du bist angemeldet als ${syncState().name}.`),
      code ? h('p', {}, 'Mit diesem Link trittst du einer Gruppe bei. Danach siehst du ihre Mitglieder in Rangliste und Online-Lobby.') : h('p', { class: 'muted' }, 'Kein Einladungscode im Link.'),
      code ? h('button', { class: 'btn primary', onclick: (e) => { e.currentTarget.disabled = true; joinGroup(code).then((g) => out.replaceChildren(h('p', {}, `Willkommen in „${g.name}“!`), h('div', { class: 'row-btns' }, h('a', { class: 'btn primary', href: '#/online' }, 'Online spielen'), h('a', { class: 'btn', href: '#/rangliste' }, 'Rangliste')))).catch((err) => { out.replaceChildren(h('p', { class: 'muted' }, err.message)); e.target.disabled = false; }); } }, 'Gruppe beitreten') : null,
      out));
    return;
  }
  const name = h('input', { class: 'select', type: 'text', placeholder: 'Dein Name (z. B. Papa, Lena …)', autocomplete: 'username', maxlength: 24 });
  const pw = h('input', { class: 'select', type: 'password', placeholder: 'Passwort (mind. 8 Zeichen)', autocomplete: 'new-password' });
  const invite = h('input', { class: 'select', type: 'text', placeholder: 'Einladungscode', value: code, autocomplete: 'off' });
  const msg = h('div', { class: 'muted small' });
  const go = h('button', { class: 'btn primary big', type: 'submit' }, 'Konto erstellen');
  main.append(h('section', { class: 'card' },
    h('h3', {}, 'Konto erstellen'),
    h('p', { class: 'muted small' }, 'Mit deinem Konto wird dein Fortschritt gesichert und auf all deinen Geräten abgeglichen. Den Namen sehen die anderen in der Rangliste. ', h('a', { href: '#/datenschutz' }, 'Was wird gespeichert?')),
    h('form', { class: 'sync-form', onsubmit: async (e) => {
      e.preventDefault();
      go.disabled = true; msg.textContent = 'Verbinde …';
      try {
        await checkServer(server);
        await login(server, name.value.trim(), pw.value, invite.value.trim());
        toast('Willkommen! Dein Konto ist angelegt.');
        main.replaceChildren(h('section', { class: 'card' },
          h('h3', {}, `Hallo ${syncState().name}!`),
          h('p', {}, 'Dein Konto ist bereit.'),
          isApp ? null : h('p', { class: 'muted small' }, `Nutzt du auch die Android-App? Dort unter Einstellungen → Synchronisierung die Adresse ${server} eintragen und mit demselben Namen und Passwort anmelden.`),
          h('div', { class: 'row-btns' }, h('a', { class: 'btn primary', href: '#/' }, 'Los geht’s'), h('a', { class: 'btn', href: '#/rangliste' }, 'Rangliste'))));
      } catch (err) { msg.textContent = err.message; go.disabled = false; }
    } }, name, pw, invite, msg, go)));
}

// ---------- Datenschutz ----------
export function renderPrivacy(root) {
  const main = h('main', { class: 'page narrow privacy-page' });
  root.append(header('Datenschutz', { back: '#/settings' }), main);
  const opEl = h('p', {}, 'Diesen Server betreibt die Person, die dich eingeladen hat.');
  const server = String(syncState().server || (/^https?:$/.test(location.protocol) ? location.origin : ''));
  if (server) checkServer(server).then((x) => { if (x.operator) opEl.replaceChildren('Betreiber dieses Servers: ', h('b', {}, x.operator)); }).catch(() => {});
  const sec = (title, ...kids) => h('section', { class: 'card' }, h('h3', {}, title), ...kids);
  const ul = (...items) => h('ul', { class: 'privacy-list' }, items.map((i) => h('li', {}, i)));
  main.append(
    sec('Kurz gesagt',
      ul('Ohne Konto bleibt alles auf deinem Gerät. Die Engine (Stockfish) rechnet auf deinem Gerät.',
        'Keine Werbung, keine Tracker, keine Analyse-Dienste, kein Verkauf von Daten.',
        'Mit Konto liegt dein Fortschritt auf einem privaten Server – nicht bei einer Firma.',
        'Du kannst deine Daten jederzeit herunterladen und dein Konto selbst löschen.')),
    sec('Wer ist verantwortlich?', opEl,
      h('p', { class: 'muted small' }, 'Der Schachtrainer ist freie Software (GPL). Es gibt keinen zentralen Anbieter: Jeder Server wird von seinem Betreiber selbst betrieben.')),
    sec('Was wird mit Konto gespeichert?',
      ul('Name und Anzeigename; das Passwort nur als nicht umkehrbarer Hash (scrypt).',
        'Dein Trainingsstand: Partien und Analysen, Puzzles, Lektionen, Fehler-Training, Repertoire, Einstellungen zum Training, Serie und Erfolge.',
        'Eine Zusammenfassung für die Rangliste (Puzzle-Wertung, Serie, Puzzles der Woche, Elo, Woodpecker) und der Zeitpunkt der letzten Synchronisierung.',
        'Online-Partien: Züge, Zeiten, Ergebnis, Remis- und Revanche-Angebote; deine Online-Wertung.',
        'Technisch: Anmelde-Schlüssel deiner Geräte (nur als Hash). IP-Adressen werden nur kurz im Arbeitsspeicher gehalten, um das Durchprobieren von Passwörtern zu bremsen (höchstens eine Stunde), und nicht gespeichert.'),
      h('p', { class: 'muted small' }, 'Keine E-Mail-Adresse, keine Telefonnummer, kein Standort.')),
    sec('Wer sieht was?',
      ul('Andere mit einem Konto auf diesem Server: deinen Anzeigenamen, ob du gerade online bist, deine Online-Wertung und eure Bilanz – und, wenn du es nicht abschaltest, deine Zahlen in der Rangliste.',
        'Deine Gegner: die gemeinsamen Online-Partien.',
        'Niemand sonst sieht deine Partien, Fehler oder deinen Trainingsstand.',
        'Der Betreiber sieht in der App nur die Kontenliste (Name, angelegt, zuletzt synchronisiert). Technisch hat er als Besitzer des Servers Zugriff auf alle dort gespeicherten Daten.'),
      h('p', { class: 'muted small' }, 'Ist der Server über einen Dienst wie Cloudflare erreichbar, verarbeitet dieser die Verbindungsdaten (z. B. IP-Adresse). Die Android-App fragt bei GitHub nach Updates.')),
    sec('Deine Rechte',
      ul('Daten herunterladen: Einstellungen → Synchronisierung → „Meine Daten herunterladen“.',
        'Konto löschen: Einstellungen → Synchronisierung → „Konto löschen“. Dein Fortschritt wird sofort vom Server entfernt.',
        'Fragen oder Löschwunsch ohne Zugang: an den Betreiber wenden.'),
      h('a', { class: 'btn small', href: '#/settings' }, 'Zu den Einstellungen')));
}
