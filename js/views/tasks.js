// Aufgaben in der Familie/Gruppe: erhaltene Aufgaben lösen, eigene verschicken und Ergebnisse sehen.
// Gelöst ist eine Aufgabe, wenn der Zug der beste ist oder kaum schlechter (laut Engine).
import { Chess } from '../vendor/chess.js';
import { Board, arrow } from '../board.js';
import { h, icon, toast, modal, fmtDate, sanDe, loading, playMoveSound, sound } from '../ui.js';
import { header } from '../components.js';
import { taskApi, getGroups, groupDetail, syncState } from '../sync.js';
import { getEngine, winPctFor } from '../engine.js';
import { evalPosition } from '../analysis.js';
import { pvToSan } from '../explain.js';

let cache = null; // letzte Liste (für die Lösen-Ansicht und den Hinweis auf offene Aufgaben)
export const openTaskCount = () => (cache?.received || []).filter((t) => !t.result?.solved).length;
export async function refreshTasks() {
  if (!syncState().token) return null;
  try { cache = await taskApi.list(); } catch { /* offline */ }
  return cache;
}

const status = (r) => (r?.solved ? h('span', { class: 'verdict v-punish' }, `✓ gelöst${r.tries > 1 ? ` (${r.tries}. Versuch)` : ''}`) : r ? h('span', { class: 'verdict v-edge' }, `${r.tries}× versucht`) : h('span', { class: 'verdict v-equal' }, 'offen'));
const turnOf = (fen) => (fen.split(' ')[1] === 'b' ? 'Schwarz' : 'Weiß');

/** Liste: erhaltene (offen zuerst) und verschickte Aufgaben. */
export function renderTasks(root) {
  const main = h('main', { class: 'page narrow tasks-page' }, loading(3));
  root.append(header('Aufgaben', { back: '#/freunde' }), main);
  if (!syncState().token) {
    main.replaceChildren(h('section', { class: 'card' }, h('p', {}, 'Aufgaben gibt es mit deinem CoaChess-Server: Melde dich unter Einstellungen → Synchronisierung an.'), h('a', { class: 'btn primary', href: '#/settings' }, 'Zu den Einstellungen')));
    return;
  }
  const draw = (d) => {
    const recv = (d.received || []).slice().sort((a, b) => Number(!!a.result?.solved) - Number(!!b.result?.solved) || b.created - a.created);
    main.replaceChildren(
      h('div', { class: 'section-title' }, 'Für dich'),
      recv.length ? h('div', { class: 'list' }, recv.map((t) => h('a', { class: 'list-item' + (t.result?.solved ? '' : ' attention'), href: `#/aufgabe/${t.id}` },
        h('div', { class: 'lead ' + (t.result?.solved ? 'g-green' : 'g-gold') }, icon(t.result?.solved ? 'check' : 'target', 18)),
        h('div', { class: 'grow' }, h('b', {}, t.title), h('div', { class: 'muted small' }, `von ${t.from.name} · ${fmtDate(t.created)} · ${turnOf(t.fen)} am Zug`)),
        status(t.result), icon('next', 20, 'chev'))))
        : h('p', { class: 'muted' }, 'Noch keine Aufgaben. Wer in deiner Gruppe ist, kann dir Stellungen schicken.'),
      h('div', { class: 'section-title' }, 'Von dir verschickt'),
      (d.sent || []).length ? h('div', { class: 'list' }, d.sent.map((t) => h('div', { class: 'list-item task-sent' },
        h('div', { class: 'grow' }, h('b', {}, t.title), h('div', { class: 'muted small' }, fmtDate(t.created)),
          h('div', { class: 'task-results' }, t.to.map((r) => h('span', { class: 'task-person' }, r.name, ' ', status(r.result))))),
        h('button', { class: 'icon-btn', 'aria-label': 'Aufgabe löschen', onclick: async () => { if (await modal('Aufgabe löschen?', h('p', {}, `„${t.title}“ verschwindet auch bei den Empfängern.`), [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { await taskApi.remove(t.id).catch((e) => toast(e.message)); draw(await refreshTasks() || d); } } }, icon('trash', 18)))))
        : h('p', { class: 'muted' }, 'Stellung im Analysebrett aufbauen und „Als Aufgabe schicken“ wählen.'),
      h('a', { class: 'btn', href: '#/analysis' }, icon('plus', 18), 'Neue Aufgabe im Analysebrett'));
  };
  refreshTasks().then((d) => draw(d || { received: [], sent: [] })).catch((e) => main.replaceChildren(h('p', { class: 'muted' }, e.message)));
}

/** Aufgabe lösen: Zug spielen, Engine prüft. */
export function renderTask(root, id) {
  let destroyed = false;
  const main = h('main', { class: 'game-layout fit fit-puzzle' });
  root.append(header('Aufgabe', { back: '#/aufgaben' }), main);
  (async () => {
    const d = cache?.received?.some((x) => x.id === id) ? cache : await refreshTasks();
    const t = d?.received?.find((x) => x.id === id);
    if (destroyed) return;
    if (!t) { main.replaceChildren(h('p', { class: 'page muted' }, 'Diese Aufgabe gibt es nicht (mehr).')); return; }
    const c = new Chess(t.fen);
    const me = c.turn();
    let tries = t.result?.tries || 0; let solved = !!t.result?.solved;
    const msg = h('div', { class: 'puzzle-msg' });
    const info = h('div', { class: 'card' }, h('h3', {}, t.title), t.note ? h('p', { class: 'task-note' }, `„${t.note}“ – ${t.from.name}`) : h('p', { class: 'muted small' }, `von ${t.from.name}`), msg);
    const boardHost = h('div', { class: 'board-host' });
    const board = new Board(boardHost, { orientation: me, onMove });
    main.append(h('div', { class: 'board-col' }, h('div', { class: 'board-row' }, boardHost)), h('div', { class: 'side-col' }, info));
    const reset = () => board.set(new Chess(t.fen), { interactive: solved ? null : me });
    msg.replaceChildren(h('span', { class: `turn-dot ${me}` }), solved ? ' Schon gelöst – du kannst sie dir nochmal ansehen.' : ` ${turnOf(t.fen)} am Zug – finde den besten Zug!`);
    reset();
    if (solved) showBest();

    async function evalFen(fen) { return evalPosition(fen, { depth: 16, multipv: 1, engine: getEngine('analysis') }); }
    async function onMove({ from, to, promotion }) {
      const pos = new Chess(t.fen);
      let m; try { m = pos.move({ from, to, promotion }); } catch { reset(); return; }
      playMoveSound(m);
      board.set(pos, { lastMove: [m.from, m.to] });
      msg.replaceChildren(h('span', { class: 'spinner-inline' }), ' Der Coach prüft deinen Zug …');
      tries++;
      const before = await evalFen(t.fen);
      const after = pos.isCheckmate() ? { score: { mate: 0 }, terminal: true } : await evalFen(pos.fen());
      if (destroyed || !before) return;
      const uci = m.from + m.to + (m.promotion || '');
      // Gewinnwahrscheinlichkeit vorher (bester Zug) gegen nachher (dein Zug), aus deiner Sicht
      const best = before.best;
      const winBefore = winPctFor(before.score, me);
      const winAfter = after.terminal && pos.isCheckmate() ? 100 : after ? winPctFor(after.score, me) : 0;
      const ok = uci === best || pos.isCheckmate() || winBefore - winAfter <= 6;
      taskApi.result(t.id, { solved: ok, tries, move: uci }).then((r) => { t.result = r.result; }).catch(() => {});
      if (ok) {
        solved = true; sound.good();
        msg.replaceChildren(h('b', {}, '✓ Gelöst!'), ` ${sanDe(m.san)} ist ${uci === best ? 'der beste Zug' : 'ein sehr guter Zug'}.${tries > 1 ? ` (${tries}. Versuch)` : ''} ${t.from.name} sieht dein Ergebnis.`);
        showBest(before);
      } else {
        sound.bad();
        msg.replaceChildren(h('b', {}, 'Nicht ganz.'), ` ${sanDe(m.san)} lässt zu viel liegen – versuch es nochmal!`,
          h('div', { class: 'row-btns' }, h('button', { class: 'btn small primary', onclick: () => { reset(); msg.replaceChildren(h('span', { class: `turn-dot ${me}` }), ' Neuer Versuch – finde den besten Zug!'); } }, 'Nochmal'),
            h('button', { class: 'btn small', onclick: () => { solved = true; showBest(before); board.set(new Chess(t.fen), {}); } }, 'Lösung zeigen')));
      }
    }
    async function showBest(e) {
      e = e || await evalFen(t.fen);
      if (destroyed || !e?.best) return;
      board.setShapes([arrow(e.best, 'green')]);
      info.append(h('p', { class: 'muted small task-best' }, `Beste Fortsetzung: ${pvToSan(t.fen, e.lines?.[0]?.pv || [e.best], 6)}`));
    }
    main.cleanupBoard = () => board.destroy();
  })();
  return () => { destroyed = true; main.cleanupBoard?.(); };
}

/** Dialog „Als Aufgabe schicken“ (aus dem Analysebrett). */
export async function sendTaskDialog(fen) {
  if (!syncState().token) { toast('Aufgaben gehen über deinen CoaChess-Server – bitte zuerst unter Einstellungen → Synchronisierung anmelden.', 4000); return; }
  let groups;
  try { groups = await getGroups(); } catch (e) { toast(e.message); return; }
  const people = new Map();
  for (const g of groups.filter((x) => x.member)) {
    try { for (const m of (await groupDetail(g.id)).list || []) if (!m.me) people.set(m.id, m.displayName); } catch { /* egal */ }
  }
  if (!people.size) { toast('In deinen Gruppen ist noch niemand anderes.'); return; }
  const title = h('input', { class: 'select', placeholder: 'Titel, z. B. „Matt in 2“', maxlength: 60 });
  const note = h('textarea', { class: 'textarea', rows: 2, placeholder: 'Hinweis (freiwillig), z. B. „Schau auf die Grundreihe“', maxlength: 300 });
  const boxes = [...people].map(([id, name]) => h('label', { class: 'switch-row task-to' }, h('b', {}, name), h('input', { type: 'checkbox', value: id })));
  const body = h('div', { class: 'task-dialog' }, h('p', { class: 'muted small' }, `${turnOf(fen)} ist am Zug. Die Empfänger sollen den besten Zug finden; die App prüft mit der Engine.`), title, note, h('div', { class: 'eyebrow' }, 'An wen?'), boxes);
  const ok = await modal('Als Aufgabe schicken', body, [{ label: 'Schicken', value: true, class: 'primary' }, { label: 'Abbrechen', value: false }]);
  if (!ok) return;
  const to = boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value);
  if (!to.length) { toast('Bitte mindestens eine Person auswählen.'); return; }
  try {
    await taskApi.create({ to, fen, title: title.value, note: note.value });
    toast(`Aufgabe an ${to.length === 1 ? people.get(to[0]) : `${to.length} Personen`} geschickt`);
  } catch (e) { toast(e.message, 4000); }
}
