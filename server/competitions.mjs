// Gemeinsam rätseln in der Gruppe: Tagespuzzle (für alle dasselbe, Rangliste der Gruppe) und Puzzle-Duell
// (gleiche Aufgaben gegen die Uhr, jeder spielt, wann er will – wer mehr löst, gewinnt).
//
// API (angemeldet):
//   GET  /api/daily?day=JJJJ-MM-TT            -> { results: [{ name, me, ok, ms }] } (Leute aus gemeinsamen Gruppen)
//   POST /api/daily { day, id, ok, ms }       -> Ergebnis des Tagespuzzles (der erste Versuch zählt)
//   GET  /api/duels                           -> { duels: [...] } offene und kürzlich beendete Duelle meiner Gruppen
//   POST /api/duels { group, seconds }        -> neues Duell (Puzzles wählt der Server, steigend schwerer)
//   GET  /api/duels/<id>                      -> Duell mit Puzzles und Ergebnissen
//   POST /api/duels/<id>/result { solved, errors, ms } -> eigenes Ergebnis (nur einmal)
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const KEEP_DAYS = 40;
const DUEL_HOURS = 48;
const DUEL_KEEP_DAYS = 7;
const DUEL_COUNT = 40;
const SECONDS = [120, 180, 300];

/**
 * @param {{ storage: import('./storage.mjs').Storage, publicDir: string, send: Function, readBody: Function, getAccounts: Function,
 *   groupsOf: Function, groupById: Function, shareGroup: Function, notify?: Function }} deps
 */
export function createCompetitions({ storage, publicDir, send, readBody, getAccounts, groupsOf, groupById, shareGroup, notify = () => {} }) {
  const daily = storage.readSafe('daily.json', { days: {} });
  const duels = storage.readSafe('duels.json', { duels: [] });
  const saveDaily = () => storage.write('daily.json', daily);
  const saveDuels = () => storage.write('duels.json', duels);
  const userById = (id) => getAccounts().users.find((u) => u.id === id);
  const nameOf = (id) => { const u = userById(id); return u ? u.displayName || u.name : 'Gelöschtes Konto'; };

  // ---------- Puzzles für Duelle: aus den Puzzle-Teilen der App (gleiche Daten wie im Browser) ----------
  let parts = null;
  function puzzlePool() {
    if (parts) return parts;
    try {
      const idx = JSON.parse(readFileSync(join(publicDir, 'data', 'puzzles-index.json'), 'utf8'));
      parts = idx.buckets.map((b) => ({ ...b, load: () => JSON.parse(readFileSync(join(publicDir, b.file), 'utf8')) }));
    } catch { parts = []; }
    return parts;
  }
  /** count Puzzles mit steigender Schwierigkeit (ab etwa 700), je eins aus dem passenden Wertungsteil */
  function pickDuelPuzzles(count = DUEL_COUNT) {
    const out = []; const have = new Set();
    const cache = new Map();
    for (let i = 0; i < count; i++) {
      const target = 700 + i * 45;
      const part = puzzlePool().find((b) => target >= b.min && target <= b.max) || puzzlePool().at(-1);
      if (!part) break;
      if (!cache.has(part.file)) cache.set(part.file, part.load());
      const list = cache.get(part.file).filter((p) => !have.has(p.id) && p.moves.length <= 8);
      if (!list.length) continue;
      const p = list[randomBytes(4).readUInt32LE(0) % list.length];
      have.add(p.id);
      out.push({ id: p.id, fen: p.fen, moves: p.moves, rating: p.rating, themes: p.themes });
    }
    return out;
  }

  function prune(now = Date.now()) {
    const cutoff = new Date(now - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
    for (const d of Object.keys(daily.days)) if (d < cutoff) delete daily.days[d];
    duels.duels = duels.duels.filter((d) => now - d.expires < DUEL_KEEP_DAYS * 86400000);
  }
  const canSee = (user, d) => groupsOf(user).includes(d.group);
  const duelView = (d, user, full = false) => {
    const results = Object.entries(d.results).map(([uid, r]) => ({ name: nameOf(uid), me: uid === user.id, ...r }))
      .sort((a, b) => b.solved - a.solved || a.errors - b.errors || a.ms - b.ms);
    return {
      id: d.id, group: d.group, groupName: groupById(d.group)?.name || '', createdBy: nameOf(d.createdBy), mine: d.createdBy === user.id,
      created: d.created, expires: d.expires, open: Date.now() < d.expires, seconds: d.seconds, count: d.puzzles.length,
      played: !!d.results[user.id], results, ...(full ? { puzzles: d.puzzles } : {}),
    };
  };

  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/daily') && !path.startsWith('/api/duels')) return false;
    const url = new URL(req.url, 'http://x');
    // ---------- Tagespuzzle ----------
    if (path === '/api/daily' && req.method === 'GET') {
      const day = String(url.searchParams.get('day') || '');
      if (!DAY_RE.test(day)) return send(res, 400, { error: 'Ungültiger Tag.' }), true;
      const entries = Object.entries(daily.days[day] || {}).filter(([uid]) => { const u = userById(uid); return u && !u.blocked && shareGroup(user, u); });
      const results = entries.map(([uid, r]) => ({ name: nameOf(uid), me: uid === user.id, ok: r.ok, ms: r.ms }))
        .sort((a, b) => Number(b.ok) - Number(a.ok) || a.ms - b.ms);
      return send(res, 200, { results }), true;
    }
    if (path === '/api/daily' && req.method === 'POST') {
      const b = await readBody(req, 2048);
      const day = String(b.day || '');
      if (!DAY_RE.test(day) || !Number.isInteger(b.id)) return send(res, 400, { error: 'Ungültige Angaben.' }), true;
      // höchstens gestern bis morgen (Zeitzonen), sonst würde man alte Tage nachtragen
      const now = Date.now();
      if (Math.abs(Date.parse(`${day}T12:00:00Z`) - now) > 2 * 86400000) return send(res, 400, { error: 'Dieser Tag ist vorbei.' }), true;
      daily.days[day] = daily.days[day] || {};
      if (!daily.days[day][user.id]) {
        daily.days[day][user.id] = { id: b.id, ok: !!b.ok, ms: Math.max(0, Math.min(3600000, Math.round(+b.ms || 0))), at: now };
        prune(now); saveDaily();
      }
      return send(res, 200, { ok: true }), true;
    }
    // ---------- Puzzle-Duell ----------
    if (path === '/api/duels' && req.method === 'GET') {
      prune();
      const list = duels.duels.filter((d) => canSee(user, d)).sort((a, b) => b.created - a.created).slice(0, 30).map((d) => duelView(d, user));
      return send(res, 200, { duels: list }), true;
    }
    if (path === '/api/duels' && req.method === 'POST') {
      const b = await readBody(req, 2048);
      const group = String(b.group || '');
      if (!groupById(group) || !groupsOf(user).includes(group)) return send(res, 404, { error: 'Diese Gruppe gibt es nicht.' }), true;
      const seconds = SECONDS.includes(+b.seconds) ? +b.seconds : 180;
      const mineOpen = duels.duels.filter((d) => d.createdBy === user.id && Date.now() < d.expires).length;
      if (mineOpen >= 5) return send(res, 429, { error: 'Höchstens 5 offene Duelle gleichzeitig.' }), true;
      const puzzles = pickDuelPuzzles();
      if (puzzles.length < 10) return send(res, 500, { error: 'Keine Puzzles auf dem Server gefunden.' }), true;
      const now = Date.now();
      const d = { id: randomBytes(8).toString('hex'), group, createdBy: user.id, created: now, expires: now + DUEL_HOURS * 3600000, seconds, puzzles, results: {} };
      duels.duels.push(d);
      prune(now); saveDuels();
      const groupName = groupById(group)?.name || '';
      for (const u of getAccounts().users) {
        if (u.id !== user.id && !u.blocked && groupsOf(u).includes(group)) {
          try { notify(u.id, { title: 'Puzzle-Duell', body: `${nameOf(user.id)} fordert „${groupName}“ heraus: ${seconds / 60} Minuten, wer löst mehr?`, url: `#/puzzleduell/${d.id}`, tag: `duel-${d.id}` }); } catch { /* egal */ }
        }
      }
      return send(res, 200, duelView(d, user, true)), true;
    }
    const m = /^\/api\/duels\/([0-9a-f]{16})(\/result)?$/.exec(path);
    if (!m) return send(res, 404, { error: 'Unbekannt' }), true;
    const d = duels.duels.find((x) => x.id === m[1]);
    if (!d || !canSee(user, d)) return send(res, 404, { error: 'Duell nicht gefunden.' }), true;
    if (!m[2] && req.method === 'GET') return send(res, 200, duelView(d, user, true)), true;
    if (m[2] && req.method === 'POST') {
      if (Date.now() > d.expires) return send(res, 409, { error: 'Das Duell ist schon vorbei.' }), true;
      const b = await readBody(req, 2048);
      if (!d.results[user.id]) {
        const n = (v, max) => Math.max(0, Math.min(max, Math.round(+v || 0)));
        d.results[user.id] = { solved: n(b.solved, d.puzzles.length), errors: n(b.errors, 99), ms: n(b.ms, d.seconds * 1000 + 5000), at: Date.now() };
        saveDuels();
      }
      return send(res, 200, duelView(d, user, true)), true;
    }
    return send(res, 405, { error: 'Methode nicht erlaubt' }), true;
  }

  return {
    handle,
    /** Konto gelöscht: Ergebnisse entfernen, eigene Duelle bleiben (ohne Namen) */
    forget(uid) {
      for (const day of Object.values(daily.days)) delete day[uid];
      for (const d of duels.duels) delete d.results[uid];
      saveDaily(); saveDuels();
    },
    exportFor: (uid) => ({
      dailyPuzzles: Object.entries(daily.days).filter(([, day]) => day[uid]).map(([day, v]) => ({ day, ...v[uid] })),
      puzzleDuels: duels.duels.filter((d) => d.results[uid] || d.createdBy === uid).map((d) => ({ id: d.id, created: d.created, result: d.results[uid] || null })),
    }),
  };
}
