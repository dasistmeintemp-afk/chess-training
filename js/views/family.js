// Familie: Rangliste, Verwaltung (Einladung, Konten) und Beitritt per Einladungslink.
import { h, icon, toast, modal, fmtDate } from '../ui.js';
import { header } from '../components.js';
import qrcode from '../vendor/qrcode.js';
import {
  syncState, login, checkServer, getLeaderboard, getProfile, adminUsers, adminDeleteUser, adminInvite, adminNewInvite, inviteLink, syncNow, adminOperator,
} from '../sync.js';

const fmtDur = (ms) => { const s = Math.round(ms / 1000); const hh = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); const ss = s % 60; return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
const notLoggedIn = () => h('section', { class: 'card' },
  h('h3', {}, icon('user', 18), 'Nicht angemeldet'),
  h('p', { class: 'muted small' }, 'Die Rangliste vergleicht alle, die auf deinem Schachtrainer-Server ein Konto haben. Melde dich dafür unter Einstellungen → Synchronisierung an.'),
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
  const main = h('main', { class: 'page' });
  root.append(header('Rangliste', { back: '#/' }), main);
  if (!syncState().token) { main.append(notLoggedIn()); return; }
  let board = 'puzzles'; let rows = null; let error = null;
  const list = h('div', { class: 'list rank-list' });
  const seg = h('div', { class: 'seg' }, Object.entries(BOARDS).map(([k, b]) => h('button', { class: k === board ? 'active' : '', onclick: (e) => { board = k; [...seg.children].forEach((x) => x.classList.toggle('active', x === e.currentTarget)); draw(); } }, b.label)));
  const draw = () => {
    if (error) { list.replaceChildren(h('p', { class: 'muted' }, error)); return; }
    if (!rows) { list.replaceChildren(h('p', { class: 'muted' }, 'Lade …')); return; }
    if (!rows.length) { list.replaceChildren(h('p', { class: 'muted small' }, 'Noch niemand in der Rangliste. Sobald sich Familienmitglieder synchronisieren, erscheinen sie hier.')); return; }
    const b = BOARDS[board];
    const sorted = rows.slice().sort((x, y) => b.value(y) - b.value(x));
    list.replaceChildren(...sorted.map((r, i) => h('div', { class: 'list-item rank-row' + (r.me ? ' me' : '') },
      h('div', { class: 'rank-pos' + (i < 3 ? ` top${i + 1}` : '') }, i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`),
      h('div', { class: 'grow' }, h('b', {}, r.displayName, r.me ? ' (du)' : ''), h('div', { class: 'muted small' }, b.sub(r))),
      h('div', { class: 'rank-val' }, b.show(r)))));
  };
  main.append(
    h('section', { class: 'card' }, h('p', { class: 'muted small', style: 'margin-top:0' }, 'Alle mit einem Konto auf deinem Schachtrainer-Server, die der Anzeige zugestimmt haben (Einstellungen → Synchronisierung). Verglichen werden nur diese Zahlen – keine Partien und keine Fehler.'), seg),
    list);
  draw();
  // erst eigenen Stand senden, dann laden
  syncNow().catch(() => {}).finally(() => getLeaderboard().then((r) => { rows = r; draw(); }).catch((e) => { error = e.message; draw(); }));
}

// ---------- Verwaltung ----------
export function renderAdmin(root) {
  const main = h('main', { class: 'page' });
  root.append(header('Verwaltung', { back: '#/settings' }), main);
  if (!syncState().token) { main.append(notLoggedIn()); return; }
  const inviteCard = h('section', { class: 'card invite-card' }, h('p', { class: 'muted' }, 'Lade …'));
  const usersCard = h('section', { class: 'card' }, h('p', { class: 'muted' }, 'Lade …'));
  main.append(h('div', { class: 'section-title' }, 'Familie einladen'), inviteCard, h('div', { class: 'section-title' }, 'Konten'), usersCard);

  const drawInvite = (code) => {
    if (!code) {
      inviteCard.replaceChildren(h('p', {}, 'Die Registrierung ist ausgeschaltet – niemand kann ein neues Konto anlegen.'),
        h('button', { class: 'btn primary', onclick: () => adminNewInvite().then((r) => drawInvite(r.code)).catch((e) => toast(e.message)) }, icon('refresh', 16), 'Einladungscode erzeugen'));
      return;
    }
    const link = inviteLink(code);
    const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
    const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); toast(`${what} kopiert`); } catch { prompt(`${what} zum Kopieren:`, text); } };
    inviteCard.replaceChildren(
      h('p', { class: 'muted small', style: 'margin-top:0' }, 'Schicke diesen Link (oder lass den QR-Code scannen). Wer ihn öffnet, landet direkt bei „Konto erstellen“ – der Code ist schon eingetragen.'),
      h('div', { class: 'invite-qr', html: qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true }) }),
      h('div', { class: 'invite-link' }, link),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn primary small', onclick: () => copy(link, 'Link') }, icon('copy', 16), 'Link kopieren'),
        navigator.share ? h('button', { class: 'btn small', onclick: () => navigator.share({ title: 'Schachtrainer', text: 'Komm in unseren Schachtrainer!', url: link }).catch(() => {}) }, 'Teilen') : null,
        h('button', { class: 'btn small', onclick: () => copy(code, 'Code') }, `Code: ${code}`)),
      h('div', { class: 'row-btns' },
        h('button', { class: 'btn small', onclick: async () => {
          if (!(await modal('Neuen Code erzeugen?', 'Der bisherige Link und Code funktionieren danach nicht mehr. Bestehende Konten bleiben unverändert.', [{ label: 'Abbrechen', value: false }, { label: 'Neuer Code', value: true, class: 'primary' }]))) return;
          adminNewInvite().then((r) => { drawInvite(r.code); toast('Neuer Einladungscode erzeugt'); }).catch((e) => toast(e.message));
        } }, icon('refresh', 16), 'Neuen Code erzeugen'),
        h('button', { class: 'btn small', onclick: async () => {
          const own = prompt('Eigenen Einladungscode festlegen (6–40 Zeichen, Buchstaben, Ziffern, - _):', '');
          if (!own) return;
          adminNewInvite(false, own.trim()).then((r) => { drawInvite(r.code); toast('Einladungscode geändert'); }).catch((e) => toast(e.message));
        } }, 'Eigenen Code festlegen'),
        h('button', { class: 'btn small ghost', onclick: async () => {
          if (!(await modal('Registrierung ausschalten?', 'Dann kann niemand ein neues Konto anlegen, bis du wieder einen Code erzeugst.', [{ label: 'Abbrechen', value: false }, { label: 'Ausschalten', value: true, class: 'danger' }]))) return;
          adminNewInvite(true).then((r) => drawInvite(r.code)).catch((e) => toast(e.message));
        } }, 'Registrierung ausschalten')));
  };
  const drawUsers = (users) => {
    usersCard.replaceChildren(...users.map((u) => h('div', { class: 'admin-user' },
      h('div', { class: 'grow' }, h('b', {}, u.displayName, u.displayName !== u.name ? h('span', { class: 'muted' }, ` (${u.name})`) : null, u.admin ? h('span', { class: 'admin-badge' }, 'Admin') : null),
        h('div', { class: 'muted small' }, `seit ${fmtDate(u.created)} · ${u.lastSync ? `zuletzt synchronisiert ${fmtDate(u.lastSync)}` : 'noch nie synchronisiert'}`)),
      u.me ? null : h('button', { class: 'btn small ghost', onclick: async () => {
        if (!(await modal(`Konto „${u.displayName}“ löschen?`, 'Das Konto wird entfernt und abgemeldet. Der Fortschritt wird auf dem Server beiseitegelegt (nicht sofort gelöscht).', [{ label: 'Abbrechen', value: false }, { label: 'Löschen', value: true, class: 'danger' }]))) return;
        adminDeleteUser(u.id).then(() => { toast('Konto gelöscht'); return adminUsers().then(drawUsers); }).catch((e) => toast(e.message));
      } }, icon('trash', 16)))));
  };
  getProfile().then((p) => {
    if (!p.admin) { main.replaceChildren(h('section', { class: 'card' }, h('p', {}, 'Die Verwaltung ist nur für den Administrator des Servers (das zuerst angelegte Konto).'))); return null; }
    // Betreiberangabe für die Datenschutz-Seite
    const server = String(syncState().server || location.origin);
    const op = h('textarea', { class: 'select', rows: 2, maxlength: 500, placeholder: 'z. B. Familie Muster · schach@example.org' });
    checkServer(server).then((hh) => { op.value = hh.operator || ''; }).catch(() => {});
    main.append(h('div', { class: 'section-title' }, 'Betreiber (für die Datenschutz-Seite)'),
      h('section', { class: 'card' },
        h('p', { class: 'muted small', style: 'margin-top:0' }, 'Wer betreibt diesen Server und wie erreicht man dich? Erscheint auf der Seite „Datenschutz“, die alle sehen – auch vor der Anmeldung.'),
        op, h('div', { class: 'row-btns' }, h('button', { class: 'btn small primary', onclick: () => adminOperator(op.value).then(() => toast('Gespeichert')).catch((e) => toast(e.message)) }, 'Speichern'),
          h('a', { class: 'btn small', href: '#/datenschutz' }, 'Seite ansehen'))));
    return Promise.all([adminInvite().then((r) => drawInvite(r.code)), adminUsers().then(drawUsers)]);
  }).catch((e) => { main.replaceChildren(h('section', { class: 'card' }, h('p', {}, e.message))); });
}

// ---------- Beitreten per Einladungslink ----------
export function renderJoin(root, query = '') {
  const code = new URLSearchParams(query).get('code') || '';
  const isApp = location.hostname === 'appassets.androidplatform.net';
  const server = syncState().server || location.origin;
  const main = h('main', { class: 'page' });
  root.append(header('Willkommen!', { back: '#/' }), main);
  if (syncState().token) {
    main.append(h('section', { class: 'card' }, h('h3', {}, `Du bist schon angemeldet (${syncState().name}).`), h('a', { class: 'btn primary', href: '#/rangliste' }, 'Zur Rangliste')));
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
  const main = h('main', { class: 'page privacy-page' });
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
