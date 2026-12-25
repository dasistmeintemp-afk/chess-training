// Gruppen: Rangliste, Verwaltung (Gruppen, Einladung, Konten), Beitritt per Einladungslink, Datenschutz.
import { h, icon, toast, modal, fmtDate, loading } from '../ui.js';
import { header } from '../components.js';
import { onlineState, onOnlineChange, refreshOnline, opponentOf } from '../online.js';
import { openChallengeDialog, tcLabel, oppAvatar, recordText } from './online.js';
import { tournamentsSection } from './tournaments.js';
import { openTaskCount, refreshTasks } from '../due.js';
import { dailyResult, dayKey } from '../competitions.js';
import qrcode from '../vendor/qrcode.js';
import {
  onlineApi, syncState, login, checkServer, getLeaderboard, getProfile, adminUsers, adminDeleteUser, inviteLink, syncNow, adminOperator,
  getGroups, createGroup, joinGroup, groupDetail, updateGroup, deleteGroup, setGroupAdmin, removeGroupMember, adminResetPassword, adminBlock,
  adminStats, adminBackupCreate, adminBackupRestore, adminBackupDownload, puzzleApi, tablebaseApi, aiCoachApi,
} from '../sync.js';

const fmtDur = (ms) => { const s = Math.round(ms / 1000); const hh = Math.floor(s / 3600); const mm = Math.floor((s % 3600) / 60); const ss = s % 60; return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`; };
const notLoggedIn = () => h('section', { class: 'card' },
  h('h3', {}, icon('user', 18), 'Nicht angemeldet'),
  h('p', { class: 'muted small' }, 'Die Rangliste vergleicht dich mit den Mitgliedern deiner Gruppen auf deinem CoaChess-Server. Melde dich dafür unter Einstellungen → Synchronisierung an.'),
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
    if (!rows) { list.replaceChildren(loading()); return; }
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
        navigator.share ? h('button', { class: 'btn small', onclick: () => navigator.share({ title: 'CoaChess', text: `Komm in die Gruppe „${g.name}“ bei CoaChess!`, url: link }).catch(() => {}) }, 'Teilen') : null,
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
  main.append(loading());
  let profile = null; let users = []; let justCreated = null;
  const load = () => Promise.all([getProfile(), getGroups(), adminUsers().catch(() => [])]).then(([p, gs, us]) => { profile = p; users = us; draw(gs); })
    .catch((e) => main.replaceChildren(h('section', { class: 'card' }, h('p', {}, e.message))));

  function groupCard(g, groups) {
    const members = h('div', { class: 'admin-members' }, loading(2));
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
      profile.admin ? serverSection() : null,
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

  /** Server-Übersicht und Backups (nur Administrator) */
  function serverSection() {
    const box = h('div', {}, loading(3));
    const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} kB` : `${b} Byte`);
    const dur = (s) => (s >= 86400 ? `${Math.floor(s / 86400)} T ${Math.floor((s % 86400) / 3600)} Std` : s >= 3600 ? `${Math.floor(s / 3600)} Std ${Math.floor((s % 3600) / 60)} Min` : `${Math.floor(s / 60)} Min`);
    const tile = (label, value, sub) => h('div', { class: 'stat-tile' }, h('div', { class: 'muted small' }, label), h('b', {}, value), sub ? h('div', { class: 'muted small' }, sub) : null);
    const draw = () => adminStats().then((s) => {
      const e = s.engine;
      box.replaceChildren(
        h('section', { class: 'card' },
          h('div', { class: 'stat-grid' },
            tile('Konten', `${s.users.total}`, `${s.users.online} online · ${s.users.active24h} heute · ${s.users.active7d} diese Woche`),
            tile('Online-Partien', `${s.games.active} laufend`, `${s.games.challenges} Herausforderungen · ${s.tournaments.running} Turniere`),
            tile('Server-Engine', e.available ? `${e.threads} Kerne` : 'aus', e.available ? `${e.processes} Prozesse · ${e.busy} rechnen · ${e.queue + e.background} warten${e.avgMs ? ` · Ø ${e.avgMs} ms` : ''}` : 'kein Stockfish oder ENGINE_THREADS=0'),
            tile('Server-Analysen', `${s.analysis.stored}`, `${s.analysis.queued} warten · Tiefe ${s.analysis.depth}${s.analysis.failed ? ` · ${s.analysis.failed} fehlgeschlagen` : ''}`),
            tile('Daten', mb(s.data.total), `Fortschritt ${mb(s.data.users)} · Partien ${mb(s.data.online)} · Analysen ${mb(s.data.analysis)} · Backups ${mb(s.data.backups)}`),
            tile('System', `${s.system.cpus} Kerne · Last ${s.system.load[0]}`, `Speicher frei ${mb(s.system.memFree)} von ${mb(s.system.memTotal)} · App ${mb(s.system.rss)} · läuft seit ${dur(s.uptime)} · Version ${s.version}`)),
          h('div', { class: 'row-btns' }, h('button', { class: 'btn small', onclick: draw }, icon('refresh', 16), 'Aktualisieren'))),
        puzzleCard(s.puzzles),
        s.tablebase ? tablebaseCard(s.tablebase) : null,
        aiCard,
        h('div', { class: 'section-title' }, 'Backups'),
        h('section', { class: 'card' },
          h('p', { class: 'muted small', style: 'margin-top:0' }, s.backups.keep ? `Jeden Tag automatisch, die letzten ${s.backups.keep} bleiben (Ordner „backups“ im Datenordner). Enthält Konten, Fortschritt, Online-Partien und Turniere. Zusätzlich eine Kopie herunterladen und woanders aufbewahren schadet nie.` : 'Automatische Backups sind ausgeschaltet (BACKUP_KEEP=0).'),
          h('div', { class: 'row-btns' }, h('button', { class: 'btn small primary', onclick: () => adminBackupCreate().then((b) => { toast(`Backup ${b.name} erstellt`); draw(); }).catch((err) => toast(err.message)) }, icon('download', 16), 'Backup jetzt erstellen')),
          ...(s.backups.list.length ? s.backups.list.map((b) => h('div', { class: 'admin-user' },
            h('div', { class: 'grow' }, h('b', {}, fmtDate(b.created)), h('div', { class: 'muted small' }, `${mb(b.size)}${/-vor-/.test(b.name) ? ' · automatisch vor einer Wiederherstellung' : ''}`)),
            h('button', { class: 'btn small ghost', title: 'Herunterladen', onclick: () => adminBackupDownload(b.name).catch((err) => toast(err.message)) }, icon('download', 16)),
            h('button', { class: 'btn small ghost', onclick: async () => {
              if (!(await confirmBox('Backup wiederherstellen?', `Der Server springt auf den Stand vom ${fmtDate(b.created)} zurück. Alles, was danach passiert ist (neue Konten, Fortschritt, Partien), wird beiseitegelegt. Der aktuelle Stand wird vorher automatisch gesichert. Der Server startet danach neu (Docker startet ihn automatisch wieder).`, 'Wiederherstellen'))) return;
              try { await adminBackupRestore(b.name); toast('Wiederhergestellt – der Server startet neu …', 5000); setTimeout(() => location.reload(), 6000); } catch (err) { toast(err.message); }
            } }, 'Wiederherstellen')))
            : [h('p', { class: 'muted small' }, 'Noch kein Backup.')])));
    }).catch((err) => box.replaceChildren(h('section', { class: 'card' }, h('p', { class: 'muted small' }, err.message))));
    /** Puzzle-Vorrat: aus der Lichess-Datenbank laden oder ergänzen (Download ~250 MB, nur auf Knopfdruck) */
    let poll = null;
    function puzzleCard(p) {
      clearTimeout(poll);
      if (!p) return h('section', { class: 'card' }, h('h3', {}, icon('puzzle', 18), 'Puzzle-Vorrat'), h('p', { class: 'muted small' }, 'Braucht SQLite auf dem Server (Node 22.13 oder neuer).'));
      const run = p.importing && !p.importing.finished;
      if (run) poll = setTimeout(draw, 3000); // Fortschritt verfolgen
      const fmt = (n) => Number(n || 0).toLocaleString('de-DE');
      return h('section', { class: 'card puzzle-pool' },
        h('h3', {}, icon('puzzle', 18), 'Puzzle-Vorrat'),
        h('p', { class: 'muted small' }, p.enabled
          ? `${fmt(p.count)} Puzzles auf dem Server (${mb(p.bytes)}). Angemeldete bekommen daraus Aufgaben, die sie noch nicht kennen; die App hält davon immer einen Stapel für unterwegs bereit. Ohne Verbindung gibt es weiter die 68.800 Puzzles der App.`
          : 'Noch kein Vorrat. Der Server kann die Lichess-Puzzle-Datenbank (frei nutzbar) laden: gut bewertete, oft gespielte Aufgaben – rund 3,6 Millionen. Download etwa 300 MB, Platzbedarf etwa 0,9 GB, Dauer etwa 20–30 Minuten; der Server bleibt dabei nutzbar.'),
        run ? h('p', { class: 'small' }, h('span', { class: 'spinner' }), ` Lädt … ${fmt(p.importing.read)} gelesen, ${fmt(p.importing.added)} übernommen`)
          : p.importing?.error ? h('p', { class: 'small', style: { color: 'var(--danger)' } }, `Letzter Versuch fehlgeschlagen: ${p.importing.error}`)
            : p.updated ? h('p', { class: 'muted small' }, `Zuletzt aktualisiert: ${fmtDate(p.updated)}`) : null,
        p.enabled ? h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Monatlich automatisch ergänzen'), h('div', { class: 'muted small' }, 'Holt alle 30 Tage die neuen Puzzles der Lichess-Datenbank (Download etwa 300 MB, im Hintergrund).')),
          h('input', { type: 'checkbox', class: 'toggle', checked: !!p.auto, onchange: async (e) => { try { await puzzleApi.setAuto(e.target.checked); toast(e.target.checked ? 'Wird monatlich ergänzt' : 'Automatische Ergänzung aus'); } catch (err) { toast(err.message); e.target.checked = !e.target.checked; } } })) : null,
        run ? null : h('div', { class: 'row-btns' }, h('button', { class: 'btn small primary', onclick: async () => {
          if (!p.enabled && !(await confirmBox('Puzzle-Vorrat laden?', 'Der Server lädt die Lichess-Puzzle-Datenbank (etwa 300 MB) und legt rund 3,6 Millionen Aufgaben in DATA_DIR/puzzles.sqlite ab (etwa 0,9 GB). Das dauert etwa 20–30 Minuten; der Server bleibt dabei nutzbar. Die Datenbank gehört nicht zu den Backups – sie lässt sich jederzeit neu laden.', 'Laden', 'primary'))) return;
          try { await puzzleApi.startImport(); toast('Puzzle-Vorrat wird geladen …'); draw(); } catch (err) { toast(err.message); }
        } }, icon('download', 16), p.enabled ? 'Neue Puzzles ergänzen' : 'Vorrat laden')));
    }
    /** KI-Coach: Sprach-KI über eine Chat-Schnittstelle (kostenlos z. B. mit Ollama auf dem eigenen Server) */
    const aiCard = h('section', { class: 'card ai-card' }, h('h3', {}, icon('sparkles', 18), 'KI-Coach'), loading(2));
    aiCoachApi.getConfig().then((c) => {
      const url = h('input', { class: 'select', placeholder: 'http://192.168.1.10:11434/v1', value: c.baseUrl || '', disabled: c.fromEnv });
      const model = h('input', { class: 'select', placeholder: 'z. B. qwen2.5:7b', value: c.model || '', disabled: c.fromEnv });
      const key = h('input', { class: 'select', type: 'password', autocomplete: 'off', placeholder: c.hasKey ? 'Schlüssel gespeichert – leer lassen zum Behalten' : 'API-Schlüssel (nur für Cloud-Anbieter)', disabled: c.fromEnv });
      const on = h('input', { type: 'checkbox', class: 'toggle', checked: !!c.enabled, disabled: c.fromEnv });
      const out = h('p', { class: 'small' });
      const save = async () => {
        const body = { baseUrl: url.value.trim(), model: model.value.trim(), enabled: on.checked };
        if (key.value) body.apiKey = key.value;
        try { const r = await aiCoachApi.setConfig(body); key.value = ''; key.placeholder = r.hasKey ? 'Schlüssel gespeichert – leer lassen zum Behalten' : 'API-Schlüssel (nur für Cloud-Anbieter)'; toast(r.available ? 'KI-Coach eingerichtet' : 'Gespeichert'); } catch (e) { toast(e.message); }
      };
      aiCard.replaceChildren(h('h3', {}, icon('sparkles', 18), 'KI-Coach'),
        h('p', { class: 'muted small' }, 'Beantwortet im Erklär-Coach freie Fragen zum Schach – auf Grundlage der Daten jedes Spielers (Profil, Fehler, Partien mit Stockfish-Bewertung). Kostenlos und privat mit Ollama: in Unraid unter „Apps“ nach „Ollama“ suchen und installieren, dann im Ollama-Container ein Modell laden (z. B. „ollama pull qwen2.5:7b“, braucht etwa 8 GB Arbeitsspeicher). Adresse: http://<IP-des-Servers>:11434/v1. Ohne Einrichtung antwortet der Erklär-Coach wie bisher.'),
        c.fromEnv ? h('p', { class: 'small' }, 'Eingestellt über Umgebungsvariablen (AI_BASE_URL, AI_MODEL).') : null,
        h('label', { class: 'field' }, h('span', { class: 'small' }, 'Adresse der Chat-Schnittstelle'), url),
        h('label', { class: 'field' }, h('span', { class: 'small' }, 'Modell'), model),
        h('label', { class: 'field' }, h('span', { class: 'small' }, 'API-Schlüssel (optional)'), key),
        h('p', { class: 'muted small' }, 'Hinweis: Bei Cloud-Anbietern gehen die Schachdaten der Spieler (ohne Namen) an den Anbieter – mit Ollama bleibt alles im eigenen Netz.'),
        h('label', { class: 'switch-row' }, h('b', {}, 'KI-Coach aktiv'), on),
        c.fromEnv ? null : h('div', { class: 'row-btns' },
          h('button', { class: 'btn small primary', onclick: save }, 'Speichern'),
          h('button', { class: 'btn small', onclick: async (e) => {
            const b = e.currentTarget; b.disabled = true; out.replaceChildren(h('span', { class: 'spinner-inline' }), ' Frage die KI … (kann ohne Grafikkarte bis zu einer Minute dauern)');
            await save();
            try { const r = await aiCoachApi.test(); out.replaceChildren(r.ok ? h('span', {}, h('b', { style: { color: 'var(--accent)' } }, `Funktioniert (${(r.ms / 1000).toFixed(1).replace('.', ',')} s): `), r.answer) : h('span', { style: { color: 'var(--danger)' } }, `Fehler: ${r.error}`)); } catch (err) { out.replaceChildren(err.message); }
            b.disabled = false;
          } }, 'Speichern & testen')),
        out);
    }).catch((e) => aiCard.replaceChildren(h('h3', {}, icon('sparkles', 18), 'KI-Coach'), h('p', { class: 'muted small' }, e.message)));

    /** Endspiel-Datenbank (Syzygy bis 5 Steine, etwa 1 GB): Download auf Knopfdruck */
    let tbPoll = null;
    function tablebaseCard(t) {
      clearTimeout(tbPoll);
      if (t.downloading) tbPoll = setTimeout(draw, 3000);
      const text = t.own ? `Eigenes Verzeichnis (SYZYGY_PATH) mit ${t.files} Dateien – die Server-Engine nutzt es.`
        : t.complete ? `Bereit: ${t.files} Dateien (${mb(t.bytes)}). Endspiele mit höchstens 5 Steinen rechnet die Server-Engine exakt – Gewinn, Remis oder Verlust stehen fest.`
          : 'Mit der Endspiel-Datenbank kennt die Server-Engine jedes Endspiel mit höchstens 5 Steinen (z. B. Turm + Bauer gegen Turm) exakt. Download etwa 1 GB (Syzygy-Tabellen von Lichess), Platzbedarf ebenso; der Server bleibt dabei nutzbar.';
      return h('section', { class: 'card tablebase-card' },
        h('h3', {}, icon('crown', 18), 'Endspiel-Datenbank'),
        h('p', { class: 'muted small' }, text),
        t.downloading ? h('p', { class: 'small' }, h('span', { class: 'spinner' }), ` Lädt … ${t.done} von ${t.total || '?'} Dateien (${mb(t.bytes)})`)
          : t.error ? h('p', { class: 'small', style: { color: 'var(--danger)' } }, `Letzter Versuch fehlgeschlagen: ${t.error}`) : null,
        t.own || t.downloading ? null : h('div', { class: 'row-btns' },
          t.complete ? null : h('button', { class: 'btn small primary', onclick: async () => {
            if (!t.files && !(await confirmBox('Endspiel-Datenbank laden?', 'Der Server lädt die Syzygy-Tabellen für Endspiele mit bis zu 5 Steinen (etwa 1 GB) nach DATA_DIR/syzygy. Je nach Leitung dauert das einige Minuten bis eine Stunde; ein Abbruch lässt sich später fortsetzen.', 'Laden', 'primary'))) return;
            try { await tablebaseApi.download(); toast('Endspiel-Datenbank wird geladen …'); draw(); } catch (err) { toast(err.message); }
          } }, icon('download', 16), t.files ? 'Download fortsetzen' : 'Laden'),
          t.files ? h('button', { class: 'btn small ghost', onclick: async () => {
            if (!(await confirmBox('Endspiel-Datenbank löschen?', 'Die Dateien werden entfernt (gibt etwa 1 GB frei). Sie lassen sich jederzeit neu laden.', 'Löschen'))) return;
            try { await tablebaseApi.remove(); toast('Gelöscht'); draw(); } catch (err) { toast(err.message); }
          } }, icon('trash', 16), 'Löschen') : null));
    }
    draw();
    return h('div', {}, h('div', { class: 'section-title' }, 'Server'), box);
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
      h('p', { class: 'muted small' }, 'CoaChess ist freie Software (GPL). Es gibt keinen zentralen Anbieter: Jeder Server wird von seinem Betreiber selbst betrieben.')),
    sec('Was wird mit Konto gespeichert?',
      ul('Name und Anzeigename; das Passwort nur als nicht umkehrbarer Hash (scrypt).',
        'Dein Trainingsstand: Partien und Analysen, Puzzles, Lektionen, Fehler-Training, Repertoire, Einstellungen zum Training, Serie und Erfolge.',
        'Eine Zusammenfassung für die Rangliste (Puzzle-Wertung, Serie, Puzzles der Woche, Elo, Woodpecker) und der Zeitpunkt der letzten Synchronisierung.',
        'Online-Partien: Züge, Zeiten, Ergebnis, Remis- und Revanche-Angebote; deine Online-Wertung. Turniere: Name, Teilnehmer und die zugehörigen Partien.',
        'Aufgaben: Stellung, Titel, Hinweis, Absender, Empfänger und deren Ergebnis (gelöst, Versuche, gespielter Zug).',
        'Benachrichtigungen (nur wenn eingeschaltet): die Abo-Adresse deines Browsers beim Push-Dienst (z. B. Google, Mozilla, Apple). Die Nachricht ist verschlüsselt, der Push-Dienst sieht nur, dass eine Meldung kommt.',
        'Für die Eltern-Ansicht (abschaltbar): Aktivität der letzten 14 Tage, Stand im Fehler-Training, Genauigkeit der letzten Partien und die häufigsten Fehlerarten.',
        'Mit der Engine auf dem Server: die Stellungen, die du rechnen lässt, nur während der Rechnung im Arbeitsspeicher; Server-Analysen deiner Partien (Züge und Engine-Bewertungen) bis du das Konto löschst.',
        'Backups: Der Server legt täglich eine Kopie aller Konten und Fortschritte an (standardmäßig 14 Tage aufbewahrt), damit bei einem Defekt nichts verloren geht.',
        'Technisch: Anmelde-Schlüssel deiner Geräte (nur als Hash). IP-Adressen werden nur kurz im Arbeitsspeicher gehalten, um das Durchprobieren von Passwörtern zu bremsen (höchstens eine Stunde), und nicht gespeichert.'),
      h('p', { class: 'muted small' }, 'Keine E-Mail-Adresse, keine Telefonnummer, kein Standort.')),
    sec('Wer sieht was?',
      ul('Andere mit einem Konto auf diesem Server: deinen Anzeigenamen, ob du gerade online bist, deine Online-Wertung und eure Bilanz – und, wenn du es nicht abschaltest, deine Zahlen in der Rangliste.',
        'Deine Gegner: die gemeinsamen Online-Partien.',
        'Gruppen-Admins (z. B. Eltern): in der Eltern-Ansicht deinen Trainingsstand – Details nur, solange „Fortschritt mit Gruppen-Admins teilen“ eingeschaltet ist.',
        'Wer dir eine Aufgabe schickt: ob und im wievielten Versuch du sie gelöst hast.',
        'Mitglieder gemeinsamer Gruppen: deine laufenden Online-Partien (zum Zuschauen) und deine Wertungen je Bedenkzeit. Eure gemeinsamen Partien sieht dein Gegner in der Duell-Ansicht.',
        'Niemand sonst sieht deine Partien, Fehler oder deinen Trainingsstand. Von Lichess oder chess.com importierte Partien holt dein Gerät direkt dort ab; sie liegen danach wie deine anderen Partien bei dir und auf deinem Server.',
        'Mitspieler eines Turniers: Tabelle und Ergebnisse dieses Turniers.',
        'Der Betreiber sieht in der App nur die Kontenliste (Name, angelegt, zuletzt synchronisiert) und Gesamtzahlen (z. B. wie viele gerade online sind). Technisch hat er als Besitzer des Servers Zugriff auf alle dort gespeicherten Daten.'),
      h('p', { class: 'muted small' }, 'Ist der Server über einen Dienst wie Cloudflare erreichbar, verarbeitet dieser die Verbindungsdaten (z. B. IP-Adresse). Die Android-App fragt bei GitHub nach Updates.')),
    sec('Deine Rechte',
      ul('Daten herunterladen: Einstellungen → Synchronisierung → „Meine Daten herunterladen“.',
        'Konto löschen: Einstellungen → Synchronisierung → „Konto löschen“. Dein Fortschritt wird sofort vom Server entfernt.',
        'Fragen oder Löschwunsch ohne Zugang: an den Betreiber wenden.'),
      h('a', { class: 'btn small', href: '#/settings' }, 'Zu den Einstellungen')));
}

// ---------- Freunde (Tab) ----------
// Alles Soziale an einem Ort: wartende Partien, Rangliste, Mitglieder, Einladen.
export function renderFriends(root) {
  const main = h('main', { class: 'page narrow friends-page' });
  root.append(header('Freunde', { back: null, right: syncState().token ? h('a', { class: 'icon-btn', href: '#/konto', 'aria-label': 'Konto & Gruppen' }, icon('settings', 22)) : null }), main);
  if (!syncState().token) {
    main.append(h('section', { class: 'card friends-intro' },
      h('div', { class: 'big-ico g-blue' }, icon('globe', 30)),
      h('h2', {}, 'Schach mit Familie & Freunden'),
      h('p', { class: 'muted' }, 'Spielt online gegeneinander – mit Uhr oder als Fernschach –, vergleicht euch in der Rangliste und ladet weitere Leute in eure Gruppe ein. Dafür brauchst du ein Konto auf eurem Server.'),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn primary', href: '#/settings' }, 'Anmelden oder Konto erstellen'))));
    return;
  }
  let groups = []; let group = null; let players = null; let rows = null; let error = null;
  const chips = h('div', { class: 'seg group-seg' });
  const pendingEl = h('div', { class: 'list' });
  const rankEl = h('div', { class: 'list compact-rank' });
  const membersEl = h('div', { class: 'list' });
  const inviteEl = h('div', { class: 'row-btns friends-actions' });
  const tourn = tournamentsSection(() => groups);
  const familyEl = h('div', { class: 'list family-links' });
  const drawFamily = () => {
    const open = openTaskCount();
    const adminOf = groups.filter((g) => g.admin);
    familyEl.replaceChildren(
      h('a', { class: 'list-item' + (open ? ' attention' : ''), href: '#/aufgaben' }, h('div', { class: 'lead g-gold' }, icon('target', 18)),
        h('div', { class: 'grow' }, h('b', {}, 'Aufgaben'), h('div', { class: 'muted small' }, open ? `${open} offen für dich` : 'Stellungen an die Familie schicken und lösen')), open ? h('span', { class: 'chip g-red' }, open) : null, icon('next', 18, 'chev')),
      h('a', { class: 'list-item', href: '#/puzzleduelle' }, h('div', { class: 'lead g-orange' }, icon('zap', 18)),
        h('div', { class: 'grow' }, h('b', {}, 'Puzzle-Duelle'), h('div', { class: 'muted small' }, 'Gleiche Puzzles gegen die Uhr – wer löst mehr?')), icon('next', 18, 'chev')),
      h('a', { class: 'list-item', href: '#/tagespuzzle' }, h('div', { class: 'lead g-blue' }, icon('puzzle', 18)),
        h('div', { class: 'grow' }, h('b', {}, 'Tagespuzzle'), h('div', { class: 'muted small' }, dailyResult(dayKey()) ? 'Heute gespielt – Rangliste ansehen' : 'Ein Puzzle für alle – wer ist am schnellsten?')), icon('next', 18, 'chev')),
      ...adminOf.map((g) => h('a', { class: 'list-item', href: `#/fortschritt/${g.id}` }, h('div', { class: 'lead g-blue' }, icon('chart', 18)),
        h('div', { class: 'grow' }, h('b', {}, `Fortschritt in „${g.name}“`), h('div', { class: 'muted small' }, 'Eltern-Ansicht: wer wie viel trainiert und woran es hakt')), icon('next', 18, 'chev'))));
  };
  refreshTasks().then(drawFamily);
  main.append(chips,
    h('div', { class: 'section-title pending-title' }, 'Wartet auf dich'), pendingEl,
    h('div', { class: 'section-title' }, 'Familie & Training'), familyEl,
    h('div', { class: 'section-title title-row' }, h('span', {}, 'Rangliste'), h('a', { class: 'more-link', href: '#/rangliste' }, 'Alle zeigen', icon('next', 14))), rankEl,
    h('div', { class: 'section-title title-row' }, h('span', {}, 'Mitglieder'), h('a', { class: 'more-link', href: '#/online' }, 'Online-Lobby', icon('next', 14))), membersEl,
    tourn.el,
    inviteEl);

  const inGroup = (p) => !group || (p.groups || []).includes(group);
  const drawChips = () => {
    chips.hidden = groups.length < 2;
    chips.replaceChildren(...[[null, 'Alle'], ...groups.map((g) => [g.id, g.name])].map(([id, label]) => h('button', { class: id === group ? 'active' : '', onclick: () => { group = id; drawChips(); loadRank(); drawMembers(); drawInvite(); } }, label)));
  };
  const drawPending = (s = onlineState()) => {
    const games = s.games || [];
    const items = [
      ...games.filter((g) => g.status === 'active' && g.turn === g.you).map((g) => h('a', { class: 'list-item online-row attention', href: `#/online/${g.id}` },
        oppAvatar(opponentOf(g).name), h('div', { class: 'grow' }, h('b', {}, `Du bist am Zug gegen ${opponentOf(g).name}`), h('div', { class: 'muted small' }, tcLabel(g.tc))), icon('next', 18, 'chev'))),
      ...games.filter((g) => g.status === 'challenge' && !g.mine).map((g) => {
        const opp = opponentOf(g); const seek = g.open && !g.you;
        return h('div', { class: 'list-item online-row attention' + (seek ? ' seek-row' : '') }, oppAvatar(opp.name),
          h('div', { class: 'grow' }, h('b', {}, seek ? `${opp.name} sucht einen Gegner` : `${opp.name} fordert dich heraus`), h('div', { class: 'muted small' }, tcLabel(g.tc))),
          h('button', { class: 'btn small primary', onclick: async () => { try { await onlineApi.act(g.id, 'accept'); location.hash = `#/online/${g.id}`; } catch (e) { toast(e.message); refreshOnline(); } } }, 'Annehmen'));
      }),
    ];
    pendingEl.replaceChildren(...items);
    pendingEl.hidden = !items.length;
    main.querySelector('.pending-title').hidden = !items.length;
  };
  const drawRank = () => {
    if (error) { rankEl.replaceChildren(h('p', { class: 'muted small' }, error)); return; }
    if (!rows) { rankEl.replaceChildren(loading()); return; }
    const top = rows.slice().sort((a, b) => b.puzzleRating - a.puzzleRating).slice(0, 5);
    rankEl.replaceChildren(...(top.length ? top.map((r, i) => h('a', { class: 'list-item rank-row' + (r.me ? ' me' : ''), href: '#/rangliste' },
      h('div', { class: 'rank-pos' + (i < 3 ? ` top${i + 1}` : '') }, i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`),
      h('div', { class: 'grow' }, h('b', {}, r.displayName, r.me ? ' (du)' : ''), h('div', { class: 'muted small' }, `Serie ${r.streak} · ${r.puzzlesSolved} Puzzles gelöst`)),
      h('div', { class: 'rank-val' }, r.puzzleRating)))
      : [h('p', { class: 'muted small' }, 'Noch niemand in der Rangliste.')]));
  };
  const drawMembers = () => {
    if (!players) { membersEl.replaceChildren(loading()); return; }
    const others = players.filter((p) => !p.me && inGroup(p)).sort((a, b) => b.online - a.online || a.displayName.localeCompare(b.displayName));
    membersEl.replaceChildren(...(others.length ? others.map((p) => h('div', { class: 'list-item online-row member-row' },
      oppAvatar(p.displayName),
      h('div', { class: 'grow' }, h('b', {}, p.displayName, p.online ? h('span', { class: 'online-dot', title: 'online' }) : null),
        h('div', { class: 'muted small' }, `${p.online ? 'online · ' : ''}Wertung ${p.rating}`, recordText(p.record))),
      h('button', { class: 'btn small primary', onclick: () => openChallengeDialog(p, groups, group) }, 'Spielen')))
      : [h('p', { class: 'muted small' }, 'Noch niemand sonst hier – lade jemanden ein!')]));
  };
  const drawInvite = () => {
    const adminGroups = groups.filter((g) => g.admin && (!group || g.id === group));
    inviteEl.replaceChildren(
      adminGroups.length ? h('button', { class: 'btn primary', onclick: () => inviteDialog(adminGroups) }, icon('copy', 16), 'Freunde einladen') : null,
      h('button', { class: 'btn', onclick: joinDialog }, 'Code eingeben'),
      groups.length ? h('button', { class: 'btn', onclick: () => openChallengeDialog(null, groups, group) }, icon('globe', 16), 'Offene Herausforderung') : null,
      groups.some((g) => g.admin) ? h('a', { class: 'btn ghost', href: '#/verwaltung' }, 'Gruppen verwalten') : null);
  };
  async function inviteDialog(adminGroups) {
    let g = adminGroups[0];
    const box = h('div');
    const draw = () => box.replaceChildren(
      adminGroups.length > 1 ? h('div', { class: 'seg' }, adminGroups.map((x) => h('button', { class: x === g ? 'active' : '', onclick: () => { g = x; draw(); } }, x.name))) : null,
      inviteBlock(g, () => getGroups().then((gs) => { groups = gs.filter((x) => x.member); })));
    draw();
    await modal(`Einladen in „${g.name}“`, box, [{ label: 'Fertig', value: true, class: 'primary' }]);
  }
  async function joinDialog() {
    const code = h('input', { class: 'select', type: 'text', placeholder: 'Einladungscode', autocomplete: 'off' });
    const ok = await modal('Gruppe beitreten', h('div', {}, h('p', { class: 'muted small' }, 'Den Code bekommst du von jemandem aus der Gruppe (oder öffne einfach den Einladungslink).'), code),
      [{ label: 'Abbrechen', value: false }, { label: 'Beitreten', value: true, class: 'primary' }]);
    if (!ok || !code.value.trim()) return;
    try { const g = await joinGroup(code.value.trim()); toast(`Willkommen in „${g.name}“`); load(); } catch (e) { toast(e.message); }
  }
  const loadRank = () => getLeaderboard(group).then((r) => { rows = r; error = null; drawRank(); }).catch((e) => { error = e.message; drawRank(); });
  const loadPlayers = () => onlineApi.players().then((p) => { players = p; drawMembers(); }).catch(() => {});
  function load() {
    getGroups().then((gs) => { groups = gs.filter((g) => g.member); if (group && !groups.some((g) => g.id === group)) group = null; drawChips(); drawInvite(); drawMembers(); drawFamily(); }).catch(() => {});
    loadRank(); loadPlayers(); refreshOnline();
  }
  drawChips(); drawPending(); drawRank(); drawMembers(); drawInvite();
  load();
  const off = onOnlineChange(drawPending);
  const timer = setInterval(loadPlayers, 30000);
  return () => { off(); clearInterval(timer); };
}
