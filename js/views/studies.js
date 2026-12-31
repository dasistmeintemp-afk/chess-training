// Studien: Übersicht (eigene und von der Gruppe geteilte), Anlegen, PGN-Import, Teilen; Bearbeiten im Analysebrett.
import { Chess } from '../vendor/chess.js';
import { h, icon, toast, modal, fmtDate, loading } from '../ui.js';
import { header } from '../components.js';
import { listStudies, getStudy, newStudy, deleteStudy, saveStudy, countMoves, START_FEN } from '../studies.js';
import { studyApi, getGroups, syncState } from '../sync.js';
import { renderAnalysisBoard } from './analysisBoard.js';

/** PGN (Hauptlinie mit Kommentaren) als Kapitel */
export function pgnToChapter(text, name = 'Kapitel 1') {
  const c = new Chess();
  c.loadPgn(text);
  const hdr = c.header();
  const startFen = hdr.FEN || START_FEN;
  const comments = new Map((c.getComments?.() || []).map((x) => [x.fen, x.comment]));
  const replay = new Chess(startFen);
  const root = { u: null, c: [] };
  if (comments.get(replay.fen())) root.m = comments.get(replay.fen());
  let at = root;
  for (const m of c.history({ verbose: true })) {
    replay.move(m);
    const n = { u: m.from + m.to + (m.promotion || ''), c: [] };
    const cm = comments.get(replay.fen()); if (cm) n.m = cm;
    at.c.push(n); at = n;
  }
  const title = hdr.White && hdr.Black && hdr.White !== '?' ? `${hdr.White} – ${hdr.Black}` : name;
  return { name: title.slice(0, 60), fen: startFen, tree: root };
}

async function askName(title, value) {
  const input = h('input', { class: 'select', type: 'text', maxlength: 60, value });
  return (await modal(title, h('div', {}, h('label', { class: 'muted small' }, 'Name'), input), [{ label: 'Abbrechen', value: false }, { label: 'OK', value: true, class: 'primary' }])) ? input.value.trim() : null;
}

export function renderStudies(root) {
  const main = h('main', { class: 'page narrow studies-page' });
  root.append(header('Studien', { back: '#/train' }), main);
  let groups = []; let shared = null;
  const draw = () => {
    const own = listStudies();
    const row = (s) => h('div', { class: 'list-item study-row' },
      h('a', { class: 'grow', href: `#/studie/${s.id}/0` }, h('b', {}, s.name),
        h('div', { class: 'muted small' }, `${s.chapters.length} ${s.chapters.length === 1 ? 'Kapitel' : 'Kapitel'} · ${s.chapters.reduce((n, c) => n + countMoves(c.tree), 0)} Züge · ${fmtDate(s.updated)}${s.sharedTo ? ` · geteilt mit ${groups.find((g) => g.id === s.sharedTo)?.name || 'Gruppe'}` : ''}`)),
      syncState().token ? h('button', { class: 'btn small', onclick: () => share(s) }, icon('users', 16), s.sharedTo ? 'Aktualisieren' : 'Teilen') : null,
      h('button', { class: 'icon-btn', 'aria-label': 'Studie löschen', onclick: async () => { if (await modal('Studie löschen?', `„${s.name}“ mit allen Kapiteln.`, [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { if (s.sharedTo) studyApi.unshare(s.id).catch(() => {}); deleteStudy(s.id); draw(); } } }, icon('trash', 16)));
    main.replaceChildren(
      h('section', { class: 'card' },
        h('p', { class: 'muted small', style: 'margin-top:0' }, 'Eigene Sammlungen aus Stellungen und Partien: Kapitel mit Varianten, Kommentaren und Pfeilen – zum Lernen, Wiederholen und Teilen mit der Familie. Bearbeitet wird im Analysebrett (mit Engine und Coach).'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn primary', onclick: async () => { const v = await askName('Neue Studie', 'Meine Studie'); if (v === null) return; const s = newStudy(v || 'Meine Studie'); location.hash = `#/studie/${s.id}/0`; } }, icon('plus', 16), 'Neue Studie'),
          h('button', { class: 'btn', onclick: importPgn }, icon('upload', 16), 'PGN importieren'))),
      h('div', { class: 'section-title' }, 'Meine Studien'),
      own.length ? h('div', { class: 'list' }, own.map(row)) : h('p', { class: 'muted small' }, 'Noch keine Studie. Tipp: Im Analysebrett gibt es „Als Studie speichern“.'),
      syncState().token ? h('div', { class: 'section-title' }, 'Von deiner Gruppe geteilt') : null,
      syncState().token ? (shared === null ? loading() : shared.filter((x) => !x.mine).length ? h('div', { class: 'list' }, shared.filter((x) => !x.mine).map((x) => h('a', { class: 'list-item', href: `#/studie/geteilt/${x.id}/0` },
        h('div', { class: 'grow' }, h('b', {}, x.name), h('div', { class: 'muted small' }, `von ${x.owner} · ${x.groupName} · ${x.chapters} Kapitel · ${fmtDate(x.updated)}`)), icon('next', 18, 'chev'))))
        : h('p', { class: 'muted small' }, 'Noch nichts geteilt.')) : null);
  };
  async function importPgn() {
    const ta = h('textarea', { class: 'textarea', rows: 7, placeholder: 'PGN einfügen (mit Kommentaren in { })' });
    if (!(await modal('PGN importieren', ta, [{ label: 'Abbrechen', value: false }, { label: 'Importieren', value: true, class: 'primary' }]))) return;
    try { const ch = pgnToChapter(ta.value); const s = newStudy(ch.name, ch); toast('Studie angelegt'); location.hash = `#/studie/${s.id}/0`; } catch { toast('Diese PGN konnte ich nicht lesen.'); }
  }
  async function share(s) {
    if (!groups.length) { toast('Du bist in keiner Gruppe.'); return; }
    let group = s.sharedTo || groups[0].id;
    const seg = h('div', { class: 'seg' }); const drawSeg = () => seg.replaceChildren(...groups.map((g) => h('button', { class: g.id === group ? 'active' : '', onclick: () => { group = g.id; drawSeg(); } }, g.name))); drawSeg();
    const v = await modal(s.sharedTo ? 'Geteilte Studie aktualisieren' : 'Studie teilen', h('div', {}, h('p', { class: 'muted small' }, 'Alle in der Gruppe können die Studie ansehen und als eigene Kopie übernehmen. Spätere Änderungen teilst du mit „Aktualisieren“.'), seg),
      [{ label: 'Abbrechen', value: null }, ...(s.sharedTo ? [{ label: 'Nicht mehr teilen', value: 'stop', class: 'danger' }] : []), { label: s.sharedTo ? 'Aktualisieren' : 'Teilen', value: 'share', class: 'primary' }]);
    try {
      if (v === 'share') { await studyApi.share({ id: s.id, name: s.name, group, chapters: getStudy(s.id).chapters }); saveStudy({ ...getStudy(s.id), sharedTo: group }); toast('Geteilt'); }
      else if (v === 'stop') { await studyApi.unshare(s.id); saveStudy({ ...getStudy(s.id), sharedTo: null }); toast('Nicht mehr geteilt'); }
    } catch (e) { toast(e.message); }
    loadShared();
  }
  const loadShared = () => {
    if (!syncState().token) { draw(); return; }
    Promise.all([getGroups().then((g) => g.filter((x) => x.member)).catch(() => []), studyApi.list().catch(() => [])]).then(([g, l]) => { groups = g; shared = l; draw(); });
  };
  draw(); loadShared();
}

/** Eigene Studie im Analysebrett */
export function renderStudyBoard(root, id, chapter) {
  const s = getStudy(id);
  if (!s) { location.hash = '#/studien'; return () => {}; }
  return renderAnalysisBoard(root, null, { id, chapter: Math.min(+chapter || 0, s.chapters.length - 1), data: s });
}

/** Geteilte Studie (nur ansehen, als Kopie übernehmen) */
export function renderSharedStudy(root, id, chapter) {
  const holder = h('div', {}, h('main', { class: 'page' }, loading(3)));
  root.append(holder);
  let cleanup = null; let gone = false;
  studyApi.get(id).then((x) => {
    if (gone) return;
    holder.remove();
    cleanup = renderAnalysisBoard(root, null, { id, chapter: Math.min(+chapter || 0, x.chapterList.length - 1), data: { name: x.name, owner: x.owner, chapters: x.chapterList }, readonly: true });
  }).catch((e) => { if (!gone) holder.replaceChildren(header('Studie', { back: '#/studien' }), h('main', { class: 'page' }, h('p', {}, e.message))); });
  return () => { gone = true; cleanup?.(); };
}
