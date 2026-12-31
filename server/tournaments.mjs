// Mini-Turniere in Gruppen: Jeder gegen jeden (einfach oder doppelt), als Fernschach-Partien.
// Beim Start werden alle Partien auf einmal angelegt; jeder spielt sie in seinem Tempo. Die Tabelle ergibt sich aus den Ergebnissen.
//
// API (angemeldet, nur Mitglieder der Gruppe):
//   GET  /api/tournaments                       -> [Turnier-Übersicht]  (aus meinen Gruppen)
//   POST /api/tournaments { group, name, days, double, rated } -> Turnier (Anmeldung offen, Ersteller ist dabei)
//   GET  /api/tournaments/<id>                  -> Turnier mit Tabelle und Partien
//   POST /api/tournaments/<id>/join|leave|start|cancel|pause
// Arena (kind: 'arena'): feste Turnierzeit, Live-Bedenkzeit; freie Spieler werden laufend neu gepaart.
// Sieg 2, Remis 1 – nach zwei Siegen in Folge zählt jeder weitere Sieg doppelt (🔥), bis zur nächsten Nicht-Sieg-Partie.
import { randomBytes } from 'node:crypto';

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 10;
const ARENA_TC = { '3+2': { base: 180000, inc: 2000 }, '5+0': { base: 300000, inc: 0 }, '5+3': { base: 300000, inc: 3000 }, '10+0': { base: 600000, inc: 0 } };
const ARENA_MINUTES = [15, 30, 45, 60];
const PRESENT_MS = 20000; // auf der Arena-Seite gesehen = bereit für die nächste Partie

/** Arena-Wertung aus den Ergebnissen eines Spielers in zeitlicher Reihenfolge (1, 0.5, 0) */
export function arenaScore(results) {
  let points = 0; let wins = 0; const sheet = [];
  for (const r of results) {
    const fire = wins >= 2;
    const p = r === 1 ? (fire ? 4 : 2) : r === 0.5 ? (fire ? 2 : 1) : 0;
    points += p; sheet.push(p);
    wins = r === 1 ? wins + 1 : 0;
  }
  return { points, sheet, fire: wins >= 2 };
}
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

export function createTournaments({ storage, send, readBody, online, getAccounts, groupsOf, groupById, isGroupAdmin }) {
  const FILE = 'tournaments.json';
  const data = storage.readSafe(FILE, { tournaments: [] });
  if (!Array.isArray(data.tournaments)) data.tournaments = [];
  const save = () => storage.write(FILE, data, { backup: true });
  const userById = (id) => getAccounts().users.find((u) => u.id === id);
  const nameOf = (id) => { const u = userById(id); return u ? u.displayName || u.name : 'Gelöschtes Konto'; };
  const byId = (id) => data.tournaments.find((t) => t.id === id);

  const activeGameOf = (t, uid) => t.games.find((p) => (p.white === uid || p.black === uid) && online.getGame(p.id)?.status === 'active') || null;
  function arenaTable(t) {
    const rows = t.players.map((id) => {
      const res = []; let w = 0; let d = 0; let l = 0;
      for (const p of t.games) {
        if (p.white !== id && p.black !== id) continue;
        const g = online.getGame(p.id);
        if (!g || g.status !== 'finished' || !g.result) continue;
        const r = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (p.white === id) ? 1 : 0;
        res.push(r); if (r === 1) w++; else if (r === 0.5) d++; else l++;
      }
      const s = arenaScore(res);
      return { id, name: nameOf(id), points: s.points, sheet: s.sheet, fire: s.fire, played: res.length, w, d, l, sb: 0, playing: !!activeGameOf(t, id) };
    });
    return rows.sort((a, b) => b.points - a.points || b.w - a.w || a.played - b.played || a.name.localeCompare(b.name));
  }

  function table(t) {
    if (t.kind === 'arena') return arenaTable(t);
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
    const arena = t.kind === 'arena' ? {
      kind: 'arena', minutes: t.minutes, tcLabel: t.tcLabel, endsAt: t.endsAt || null, serverNow: Date.now(),
      paused: (t.paused || []).includes(user.id), myGame: activeGameOf(t, user.id)?.id || null,
    } : { kind: 'rr' };
    return {
      ...arena,
      id: t.id, name: t.name, group: t.group, groupName: g?.name || '', status: t.status, days: t.tc.days, double: !!t.double, rated: !!t.rated,
      createdBy: { id: t.createdBy, name: nameOf(t.createdBy) }, created: t.created, started: t.started || null, ended: t.ended || null,
      players: t.players.map((id) => ({ id, name: nameOf(id), me: id === user.id })), joined: t.players.includes(user.id),
      canStart: admin && t.status === 'open' && t.players.length >= MIN_PLAYERS, canCancel: admin && (t.status === 'open' || t.status === 'running'),
      canJoin: (t.status === 'open' || (t.kind === 'arena' && t.status === 'running' && Date.now() < t.endsAt)) && !t.players.includes(user.id) && t.players.length < MAX_PLAYERS,
      table: table(t), games, done: games.filter((x) => x.status === 'finished' || x.status === 'aborted').length,
    };
  }

  /** Partie beendet: ist das Turnier damit fertig? */
  function gameFinished(g) {
    const t = g?.tournament && byId(g.tournament.id);
    if (!t || t.status !== 'running') return;
    if (t.kind === 'arena') { arenaCheckEnd(t); return; }
    const open = t.games.some((p) => { const og = online.getGame(p.id); return og && (og.status === 'active' || og.status === 'challenge'); });
    if (!open) { t.status = 'finished'; t.ended = Date.now(); save(); }
  }

  /** Arena vorbei, wenn die Zeit um ist und keine Partie mehr läuft (begonnene Partien zählen noch) */
  function arenaCheckEnd(t, now = Date.now()) {
    if (t.status !== 'running' || now < t.endsAt) return;
    if (t.games.some((p) => online.getGame(p.id)?.status === 'active')) return;
    t.status = 'finished'; t.ended = now; save();
  }
  /** Freie, anwesende Spieler paaren (möglichst nicht zweimal hintereinander gegeneinander) */
  function arenaPair(t, now = Date.now()) {
    if (t.status !== 'running' || now >= t.endsAt - 60000) return; // in der letzten Minute keine neuen Partien
    const seen = t.seen || {};
    const free = t.players.filter((id) => !(t.paused || []).includes(id) && now - (seen[id] || 0) < PRESENT_MS && !activeGameOf(t, id) && userById(id) && !userById(id).blocked);
    const lastOpp = (id) => { const p = [...t.games].reverse().find((x) => x.white === id || x.black === id); return p ? (p.white === id ? p.black : p.white) : null; };
    const whites = (id) => t.games.filter((x) => x.white === id).length - t.games.filter((x) => x.black === id).length;
    const pool = free.map((id) => [Math.random(), id]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    let made = false;
    while (pool.length >= 2) {
      const a = pool.shift();
      let i = pool.findIndex((b) => lastOpp(a) !== b || pool.length === 1);
      if (i < 0) i = 0;
      const b = pool.splice(i, 1)[0];
      const [w, bl] = whites(a) <= whites(b) ? [a, b] : [b, a];
      const g = online.createActive(w, bl, t.tc, t.rated, { tournament: { id: t.id, name: t.name, arena: true } });
      t.games.push({ id: g.id, white: w, black: bl, round: t.games.length + 1 });
      made = true;
    }
    if (made) save();
  }
  setInterval(() => {
    const now = Date.now();
    for (const t of data.tournaments) if (t.kind === 'arena' && t.status === 'running') { try { arenaPair(t, now); arenaCheckEnd(t, now); } catch (e) { console.error('Arena:', e); } }
  }, 3000).unref();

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
      const running = data.tournaments.filter((t) => t.group === group && (t.status === 'open' || t.status === 'running')).length;
      if (running >= 5) return send(res, 429, { error: 'In dieser Gruppe laufen schon 5 Turniere.' }), true;
      if (b.kind === 'arena') {
        const tcLabel = Object.keys(ARENA_TC).includes(b.tc) ? b.tc : '3+2';
        const minutes = ARENA_MINUTES.includes(+b.minutes) ? +b.minutes : 30;
        const t = { id: randomBytes(8).toString('hex'), group, name, createdBy: user.id, created: Date.now(), status: 'open', kind: 'arena', tc: { mode: 'live', ...ARENA_TC[tcLabel] }, tcLabel, minutes, rated: b.rated === true, players: [user.id], games: [], paused: [] };
        data.tournaments.push(t); save();
        return send(res, 200, view(t, user)), true;
      }
      const days = Math.round(+b.days || 3);
      if (!(days >= 1 && days <= 14)) return send(res, 400, { error: 'Bedenkzeit: 1 bis 14 Tage pro Zug.' }), true;
      const t = { id: randomBytes(8).toString('hex'), group, name, createdBy: user.id, created: Date.now(), status: 'open', tc: { mode: 'corr', days }, rated: b.rated === true, double: b.double === true, players: [user.id], games: [] };
      data.tournaments.push(t); save();
      return send(res, 200, view(t, user)), true;
    }
    const m = /^\/api\/tournaments\/([0-9a-f]{16})(?:\/(join|leave|start|cancel|pause))?$/.exec(path);
    const t = m && byId(m[1]);
    if (!t || !mine.includes(t.group) || !groupById(t.group)) return send(res, 404, { error: 'Turnier nicht gefunden.' }), true;
    if (!m[2] && req.method === 'GET') {
      if (t.kind === 'arena' && t.players.includes(user.id)) { t.seen = t.seen || {}; t.seen[user.id] = Date.now(); } // anwesend = bereit
      return send(res, 200, view(t, user)), true;
    }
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
      if (t.kind === 'arena') {
        t.status = 'running'; t.started = Date.now(); t.endsAt = t.started + t.minutes * 60000;
        save(); arenaPair(t);
        return send(res, 200, view(t, user)), true;
      }
      const rounds = roundRobin(t.players, t.double);
      t.games = [];
      rounds.forEach((pairs, r) => { for (const [w, b] of pairs) { const g = online.createActive(w, b, t.tc, t.rated, { tournament: { id: t.id, name: t.name } }); t.games.push({ id: g.id, white: w, black: b, round: r + 1 }); } });
      t.status = 'running'; t.started = Date.now();
    } else if (m[2] === 'pause') {
      if (t.kind !== 'arena' || !t.players.includes(user.id)) return fail(409, 'Pause gibt es nur in der Arena.');
      t.paused = (t.paused || []).includes(user.id) ? t.paused.filter((x) => x !== user.id) : [...(t.paused || []), user.id];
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
