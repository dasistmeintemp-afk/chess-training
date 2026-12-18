// Aufgaben in der Familie/Gruppe: Jemand schickt eine Stellung („Finde den besten Zug“) an Mitglieder
// seiner Gruppen; die App prüft die Lösung mit der Engine und meldet das Ergebnis zurück.
//
// API (angemeldet):
//   GET    /api/tasks                         -> { received: [...], sent: [...] }
//   POST   /api/tasks { to: [uid], fen, title, note } -> Aufgabe   (nur an Mitglieder gemeinsamer Gruppen)
//   POST   /api/tasks/<id>/result { solved, tries, move }        (nur Empfänger)
//   DELETE /api/tasks/<id>                                       (nur Absender)
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { validFen } from './engine.mjs';

const MAX_TO = 20;
const MAX_PER_DAY = 40;
const MAX_KEEP = 300; // je Absender

/**
 * @param {{ dataDir: string, readJson: Function, writeJson: Function, send: Function, readBody: Function, getAccounts: Function, shareGroup: Function, notify?: Function }} deps
 */
export function createTasks({ dataDir, readJson, writeJson, send, readBody, getAccounts, shareGroup, notify = () => {} }) {
  const FILE = join(dataDir, 'tasks.json');
  const data = readJson(FILE, { tasks: [] });
  if (!Array.isArray(data.tasks)) data.tasks = [];
  const save = () => writeJson(FILE, data, true);
  const userById = (id) => getAccounts().users.find((u) => u.id === id);
  const nameOf = (id) => { const u = userById(id); return u ? u.displayName || u.name : 'Gelöschtes Konto'; };

  function view(t, user) {
    const mineSent = t.from === user.id;
    return {
      id: t.id, fen: t.fen, title: t.title, note: t.note, created: t.created, from: { id: t.from, name: nameOf(t.from) }, mine: mineSent,
      // Absender sieht alle Ergebnisse, Empfänger nur das eigene
      to: mineSent ? t.to.map((id) => ({ id, name: nameOf(id), result: t.results[id] || null })) : undefined,
      result: mineSent ? undefined : t.results[user.id] || null,
    };
  }

  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/tasks')) return false;
    if (path === '/api/tasks' && req.method === 'GET') {
      const received = data.tasks.filter((t) => t.to.includes(user.id)).sort((a, b) => b.created - a.created).slice(0, 100);
      const sent = data.tasks.filter((t) => t.from === user.id).sort((a, b) => b.created - a.created).slice(0, 100);
      return send(res, 200, { received: received.map((t) => view(t, user)), sent: sent.map((t) => view(t, user)) }), true;
    }
    if (path === '/api/tasks' && req.method === 'POST') {
      const b = await readBody(req, 8192);
      const fen = String(b.fen || '').trim();
      if (!validFen(fen)) return send(res, 400, { error: 'Ungültige Stellung.' }), true;
      const to = [...new Set((Array.isArray(b.to) ? b.to : []).map(String))].filter((id) => id !== user.id);
      if (!to.length || to.length > MAX_TO) return send(res, 400, { error: `Bitte 1 bis ${MAX_TO} Empfänger wählen.` }), true;
      for (const id of to) {
        const u = userById(id);
        if (!u || !shareGroup(user, u)) return send(res, 403, { error: 'Aufgaben gehen nur an Mitglieder deiner Gruppen.' }), true;
      }
      const day = Date.now() - 86400000;
      if (data.tasks.filter((t) => t.from === user.id && t.created > day).length >= MAX_PER_DAY) return send(res, 429, { error: 'Heute schon sehr viele Aufgaben verschickt – morgen geht es weiter.' }), true;
      const title = String(b.title || '').trim().slice(0, 60) || 'Finde den besten Zug';
      const note = String(b.note || '').trim().slice(0, 300);
      const t = { id: randomBytes(8).toString('hex'), from: user.id, to, fen, title, note, created: Date.now(), results: {} };
      data.tasks.push(t);
      // ältere Aufgaben desselben Absenders aufräumen
      const mine = data.tasks.filter((x) => x.from === user.id).sort((a, b2) => b2.created - a.created);
      if (mine.length > MAX_KEEP) { const drop = new Set(mine.slice(MAX_KEEP).map((x) => x.id)); data.tasks = data.tasks.filter((x) => !drop.has(x.id)); }
      save();
      for (const id of to) notify(id, { title: 'Neue Aufgabe', body: `${nameOf(user.id)}: ${title}`, url: `#/aufgabe/${t.id}`, tag: `t-${t.id}` });
      return send(res, 200, view(t, user)), true;
    }
    const m = /^\/api\/tasks\/([0-9a-f]{16})(?:\/(result))?$/.exec(path);
    const t = m && data.tasks.find((x) => x.id === m[1]);
    if (!t || (t.from !== user.id && !t.to.includes(user.id))) return send(res, 404, { error: 'Aufgabe nicht gefunden.' }), true;
    if (m[2] === 'result' && req.method === 'POST') {
      if (!t.to.includes(user.id)) return send(res, 403, { error: 'Nur für Empfänger.' }), true;
      const b = await readBody(req, 2048);
      const prev = t.results[user.id];
      if (prev?.solved) return send(res, 200, view(t, user)), true; // gelöst bleibt gelöst
      t.results[user.id] = {
        solved: !!b.solved, tries: Math.max(1, Math.min(99, +b.tries || 1)),
        move: /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(String(b.move || '')) ? b.move : null, at: Date.now(),
      };
      save();
      return send(res, 200, view(t, user)), true;
    }
    if (!m[2] && req.method === 'DELETE') {
      if (t.from !== user.id) return send(res, 403, { error: 'Nur der Absender kann löschen.' }), true;
      data.tasks = data.tasks.filter((x) => x !== t);
      save();
      return send(res, 200, { ok: true }), true;
    }
    return send(res, 405, { error: 'Nicht erlaubt.' }), true;
  }

  return {
    handle,
    /** Für Datenexport: eigene Aufgaben (gesendet und empfangen). */
    exportFor: (id) => data.tasks.filter((t) => t.from === id || t.to.includes(id)),
    /** Konto gelöscht: eigene Aufgaben weg, als Empfänger austragen. */
    forget: (id) => {
      data.tasks = data.tasks.filter((t) => t.from !== id);
      for (const t of data.tasks) { t.to = t.to.filter((x) => x !== id); delete t.results[id]; }
      data.tasks = data.tasks.filter((t) => t.to.length);
      save();
    },
    stats: () => ({ tasks: data.tasks.length }),
    /** Für die Eltern-Ansicht: erhaltene und gelöste Aufgaben eines Mitglieds. */
    statsFor: (id) => { const r = data.tasks.filter((t) => t.to.includes(id)); return { received: r.length, solved: r.filter((t) => t.results[id]?.solved).length }; },
  };
}
