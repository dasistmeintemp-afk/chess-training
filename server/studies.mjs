// Geteilte Studien: Jeder hat seine Studien auf dem Gerät (mit dem Konto synchronisiert). Mit „Teilen“ legt er
// eine Kopie für eine seiner Gruppen hier ab; Mitglieder können sie ansehen und als eigene Kopie übernehmen.
//
// API (angemeldet):
//   GET    /api/studies              -> [{ id, name, owner, mine, group, groupName, chapters, updated }] (meine Gruppen)
//   GET    /api/studies/<id>         -> geteilte Studie mit Kapiteln
//   POST   /api/studies { id, name, group, chapters } -> teilen bzw. aktualisieren (nur der Besitzer)
//   DELETE /api/studies/<id>         -> nicht mehr teilen (Besitzer)
const FILE = 'studies.json';
const MAX_CHAPTERS = 64;
const MAX_BYTES = 400 * 1024;
const ID_RE = /^[0-9a-z]{6,24}$/;

/** Kapitel prüfen: Name, Startstellung (FEN-Grundform), Baum { u, c, m?, s? } ohne fremde Felder */
export function cleanChapters(chapters) {
  if (!Array.isArray(chapters) || !chapters.length || chapters.length > MAX_CHAPTERS) return null;
  const node = (n, depth) => {
    if (!n || typeof n !== 'object' || depth > 400) return null;
    /** @type {{ u: string|null, c: any[], m?: string, s?: any[] }} */
    const out = { u: n.u == null ? null : String(n.u).slice(0, 5), c: [] };
    if (out.u !== null && !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(out.u)) return null;
    if (typeof n.m === 'string' && n.m.trim()) out.m = n.m.slice(0, 2000);
    if (Array.isArray(n.s)) out.s = n.s.slice(0, 20).filter((x) => x && /^[a-h][1-8]$/.test(x.orig) && (x.dest === undefined || /^[a-h][1-8]$/.test(x.dest))).map((x) => ({ orig: x.orig, ...(x.dest ? { dest: x.dest } : {}), brush: ['green', 'red', 'blue', 'yellow'].includes(x.brush) ? x.brush : 'green' }));
    for (const c of Array.isArray(n.c) ? n.c.slice(0, 20) : []) { const k = node(c, depth + 1); if (!k) return null; out.c.push(k); }
    return out;
  };
  const res = [];
  for (const ch of chapters) {
    const fen = String(ch?.fen || '');
    if (!/^[1-8pnbrqkPNBRQK/]{15,90} [wb] [KQkq-]{1,4} [a-h1-8-]{1,2} \d+ \d+$/.test(fen)) return null;
    const tree = node(ch.tree || { u: null, c: [] }, 0);
    if (!tree) return null;
    res.push({ name: String(ch.name || 'Kapitel').slice(0, 60), fen, tree });
  }
  return res;
}

export function createStudies({ storage, send, readBody, getAccounts, groupsOf, groupById }) {
  const data = storage.readSafe(FILE, { studies: [] });
  if (!Array.isArray(data.studies)) data.studies = [];
  const save = () => storage.write(FILE, data, { backup: true });
  const nameOf = (id) => { const u = getAccounts().users.find((x) => x.id === id); return u ? u.displayName || u.name : 'Gelöschtes Konto'; };
  const meta = (s, user) => ({ id: s.id, name: s.name, owner: nameOf(s.owner), mine: s.owner === user.id, group: s.group, groupName: groupById(s.group)?.name || '', chapters: s.chapters.length, updated: s.updated });

  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/studies')) return false;
    const mine = groupsOf(user);
    const visible = (s) => mine.includes(s.group) && groupById(s.group);
    if (path === '/api/studies' && req.method === 'GET') {
      return send(res, 200, data.studies.filter(visible).sort((a, b) => b.updated - a.updated).slice(0, 100).map((s) => meta(s, user))), true;
    }
    if (path === '/api/studies' && req.method === 'POST') {
      const b = await readBody(req, MAX_BYTES);
      const id = String(b.id || '');
      if (!ID_RE.test(id)) return send(res, 400, { error: 'Ungültige Studie.' }), true;
      const group = String(b.group || '');
      if (!mine.includes(group) || !groupById(group)) return send(res, 404, { error: 'Diese Gruppe gibt es nicht.' }), true;
      const name = String(b.name || '').trim().slice(0, 60);
      if (name.length < 2) return send(res, 400, { error: 'Name: mindestens 2 Zeichen.' }), true;
      const chapters = cleanChapters(b.chapters);
      if (!chapters) return send(res, 400, { error: 'Die Kapitel sind ungültig.' }), true;
      const ex = data.studies.find((s) => s.id === id);
      if (ex && ex.owner !== user.id) return send(res, 403, { error: 'Diese Studie gehört jemand anderem.' }), true;
      if (!ex && data.studies.filter((s) => s.owner === user.id).length >= 50) return send(res, 429, { error: 'Höchstens 50 geteilte Studien.' }), true;
      const s = { id, owner: user.id, group, name, chapters, updated: Date.now() };
      if (ex) Object.assign(ex, s); else data.studies.push(s);
      save();
      return send(res, 200, meta(s, user)), true;
    }
    const m = /^\/api\/studies\/([0-9a-z]{6,24})$/.exec(path);
    const s = m && data.studies.find((x) => x.id === m[1]);
    if (!s || !visible(s)) return send(res, 404, { error: 'Studie nicht gefunden.' }), true;
    if (req.method === 'GET') return send(res, 200, { ...meta(s, user), chapterList: s.chapters }), true;
    if (req.method === 'DELETE') {
      if (s.owner !== user.id) return send(res, 403, { error: 'Nur wer geteilt hat, kann das Teilen beenden.' }), true;
      data.studies = data.studies.filter((x) => x !== s); save();
      return send(res, 200, { ok: true }), true;
    }
    return send(res, 405, { error: 'Methode nicht erlaubt' }), true;
  }
  return {
    handle,
    forget(uid) { data.studies = data.studies.filter((s) => s.owner !== uid); save(); },
    exportFor: (uid) => data.studies.filter((s) => s.owner === uid).map((s) => ({ id: s.id, name: s.name, group: s.group, chapters: s.chapters })),
  };
}
