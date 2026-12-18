// Mini-Turniere in Gruppen: Jeder gegen jeden (einfach oder doppelt), als Fernschach-Partien.
// Beim Start werden alle Partien auf einmal angelegt; jeder spielt sie in seinem Tempo. Die Tabelle ergibt sich aus den Ergebnissen.
//
// API (angemeldet, nur Mitglieder der Gruppe):
//   GET  /api/tournaments                       -> [Turnier-Übersicht]  (aus meinen Gruppen)
//   POST /api/tournaments { group, name, days, double, rated } -> Turnier (Anmeldung offen, Ersteller ist dabei)
//   GET  /api/tournaments/<id>                  -> Turnier mit Tabelle und Partien
//   POST /api/tournaments/<id>/join|leave|start|cancel
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;
const validName = (n) => typeof n === 'string' && /^[\p{L}\p{N} _.&'!?-]{2,40}$/u.test(n.trim());

/** Rundenplan Jeder gegen jeden (Kreismethode); Weiß bekommt, wer bisher seltener Weiß hatte. */
export function roundRobin(ids, double = false) {
  const list = [...ids];
  if (list.length % 2) list.push(null); // spielfrei
  const n = list.length; const rounds = []; const whites = new Map(ids.map((id) => [id, 0]));
  let arr = list.slice();
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i]; const b = arr[n - 1 - i];
      if (a === null || b === null) continue;
      const wa = whites.get(a); const wb = whites.get(b);
      const p = wa < wb ? [a, b] : wb < wa ? [b, a] : (r + i) % 2 ? [b, a] : [a, b];
      whites.set(p[0], whites.get(p[0]) + 1);
      pairs.push(p);
    }
    rounds.push(pairs);
    arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
  }
  if (double) for (const r of rounds.slice()) rounds.push(r.map(([w, b]) => [b, w]));
  return rounds;
}

export function createTournaments({ dataDir, readJson, writeJson, send, readBody, online, getAccounts, groupsOf, groupById, isGroupAdmin }) {
  const FILE = join(dataDir, 'tournaments.json');
  const data = readJson(FILE, { tournaments: [] });
  if (!Array.isArray(data.tournaments)) data.tournaments = [];
  const save = () => writeJson(FILE, data, true);
  const userById = (id) => getAccounts().users.find((u) => u.id === id);
  const nameOf = (id) => { const u = userById(id); return u ? u.displayName || u.name : 'Gelöschtes Konto'; };
  const byId = (id) => data.tournaments.find((t) => t.id === id);

  function table(t) {
    const rows = new Map(t.players.map((id) => [id, { id, name: nameOf(id), points: 0, played: 0, w: 0, d: 0, l: 0, sb: 0 }]));
    const results = [];
    for (const p of t.games) {
      const g = online.getGame(p.id);
      if (!g || g.status !== 'finished' || !g.result) continue;
      const W = rows.get(p.white); const B = rows.get(p.black);
      if (!W || !B) continue;
      const sw = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
      W.points += sw; B.points += 1 - sw; W.played++; B.played++;
      if (sw === 1) { W.w++; B.l++; } else if (sw === 0) { B.w++; W.l++; } else { W.d++; B.d++; }
      results.push([p.white, p.black, sw]);
    }
    // Sonneborn-Berger: Punkte der besiegten Gegner + halbe Punkte der Remis-Gegner
    for (const [w, b, sw] of results) { rows.get(w).sb += sw * rows.get(b).points; rows.get(b).sb += (1 - sw) * rows.get(w).points; }
    return [...rows.values()].sort((a, b) => b.points - a.points || b.sb - a.sb || b.w - a.w || a.name.localeCompare(b.name));
  }

  function view(t, user) {
    const g = groupById(t.group);
    const admin = t.createdBy === user.id || isGroupAdmin(user, g);
    const games = t.games.map((p) => {
      const og = online.getGame(p.id);
      return { id: p.id, round: p.round, white: { id: p.white, name: nameOf(p.white) }, black: { id: p.black, name: nameOf(p.black) },
        status: og?.status || 'aborted', result: og?.result || null, turn: og ? (og.moves.length % 2 ? 'b' : 'w') : null, plies: og?.moves.length || 0, mine: p.white === user.id || p.black === user.id };
    });
    return {
      id: t.id, name: t.name, group: t.group, groupName: g?.name || '', status: t.status, days: t.tc.days, double: !!t.double, rated: !!t.rated,
      createdBy: { id: t.createdBy, name: nameOf(t.createdBy) }, created: t.created, started: t.started || null, ended: t.ended || null,
      players: t.players.map((id) => ({ id, name: nameOf(id), me: id === user.id })), joined: t.players.includes(user.id),
      canStart: admin && t.status === 'open' && t.players.length >= MIN_PLAYERS, canCancel: admin && (t.status === 'open' || t.status === 'running'),
      canJoin: t.status === 'open' && !t.players.includes(user.id) && t.players.length < MAX_PLAYERS,
      table: table(t), games, done: games.filter((x) => x.status === 'finished' || x.status === 'aborted').length,
    };
  }

  /** Partie beendet: ist das Turnier damit fertig? */
  function gameFinished(g) {
    const t = g?.tournament && byId(g.tournament.id);
    if (!t || t.status !== 'running') return;
    const open = t.games.some((p) => { const og = online.getGame(p.id); return og && (og.status === 'active' || og.status === 'challenge'); });
    if (!open) { t.status = 'finished'; t.ended = Date.now(); save(); }
  }

  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/tournaments')) return false;
    const mine = groupsOf(user);
    if (path === '/api/tournaments' && req.method === 'GET') {
      const list = data.tournaments.filter((t) => mine.includes(t.group) && groupById(t.group) && t.status !== 'cancelled')
        .sort((a, b) => Number(a.status === 'finished') - Number(b.status === 'finished') || b.created - a.created).slice(0, 30).map((t) => view(t, user));
      return send(res, 200, list), true;
    }
    if (path === '/api/tournaments' && req.method === 'POST') {
      const b = await readBody(req, 4096);
      const group = String(b.group || '');
      if (!mine.includes(group) || !groupById(group)) return send(res, 404, { error: 'Diese Gruppe gibt es nicht.' }), true;
      const name = String(b.name || '').trim();
      if (!validName(name)) return send(res, 400, { error: 'Name: 2–40 Zeichen.' }), true;
      const days = Math.round(+b.days || 3);
      if (!(days >= 1 && days <= 14)) return send(res, 400, { error: 'Bedenkzeit: 1 bis 14 Tage pro Zug.' }), true;
      const running = data.tournaments.filter((t) => t.group === group && (t.status === 'open' || t.status === 'running')).length;
      if (running >= 5) return send(res, 429, { error: 'In dieser Gruppe laufen schon 5 Turniere.' }), true;
      const t = { id: randomBytes(8).toString('hex'), group, name, createdBy: user.id, created: Date.now(), status: 'open', tc: { mode: 'corr', days }, rated: b.rated === true, double: b.double === true, players: [user.id], games: [] };
      data.tournaments.push(t); save();
      return send(res, 200, view(t, user)), true;
    }
    const m = /^\/api\/tournaments\/([0-9a-f]{16})(?:\/(join|leave|start|cancel))?$/.exec(path);
    const t = m && byId(m[1]);
    if (!t || !mine.includes(t.group) || !groupById(t.group)) return send(res, 404, { error: 'Turnier nicht gefunden.' }), true;
    if (!m[2] && req.method === 'GET') return send(res, 200, view(t, user)), true;
    if (!m[2] || req.method !== 'POST') return send(res, 405, { error: 'Methode nicht erlaubt' }), true;
    const v = view(t, user);
    const fail = (status, error) => (send(res, status, { error }), true);
    if (m[2] === 'join') {
      if (!v.canJoin) return fail(409, t.status !== 'open' ? 'Die Anmeldung ist geschlossen.' : t.players.length >= MAX_PLAYERS ? `Höchstens ${MAX_PLAYERS} Spieler.` : 'Du bist schon dabei.');
      t.players.push(user.id);
    } else if (m[2] === 'leave') {
      if (t.status !== 'open' || !t.players.includes(user.id)) return fail(409, 'Abmelden geht nur vor dem Start.');
      t.players = t.players.filter((x) => x !== user.id);
      if (!t.players.length) t.status = 'cancelled';
    } else if (m[2] === 'start') {
      if (!v.canStart) return fail(t.players.length < MIN_PLAYERS ? 409 : 403, t.players.length < MIN_PLAYERS ? 'Mindestens zwei Spieler.' : 'Starten darf, wer das Turnier angelegt hat, oder ein Gruppen-Admin.');
      t.players = t.players.filter((id) => userById(id) && !userById(id).blocked);
      if (t.players.length < MIN_PLAYERS) return fail(409, 'Mindestens zwei Spieler.');
      const rounds = roundRobin(t.players, t.double);
      t.games = [];
      rounds.forEach((pairs, r) => { for (const [w, b] of pairs) { const g = online.createActive(w, b, t.tc, t.rated, { tournament: { id: t.id, name: t.name } }); t.games.push({ id: g.id, white: w, black: b, round: r + 1 }); } });
      t.status = 'running'; t.started = Date.now();
    } else if (m[2] === 'cancel') {
      if (!v.canCancel) return fail(403, 'Abbrechen darf, wer das Turnier angelegt hat, oder ein Gruppen-Admin.');
      for (const p of t.games) online.abortGame(p.id, 'Turnier abgebrochen');
      t.status = 'cancelled'; t.ended = Date.now();
    }
    save();
    return send(res, 200, view(t, user)), true;
  }

  const stats = () => ({ open: data.tournaments.filter((t) => t.status === 'open').length, running: data.tournaments.filter((t) => t.status === 'running').length });
  return { handle, gameFinished, stats };
}
