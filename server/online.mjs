// Online-Partien zwischen Konten desselben Servers: Fernschach (Tage pro Zug) und Partien mit Uhr.
// Der Server prüft jeden Zug (chess.js aus der Web-App), führt die Uhren und erkennt das Partieende.
//
// API (angemeldet):
//   GET  /api/online/players                     -> [{ id, displayName, rating, games, online, me }]
//   GET  /api/online/list?v=N                    -> { v, games: [...] }   (wartet bis zu 25 s auf Änderungen)
//   POST /api/online/challenge { opponent, color: 'w'|'b'|'random', tc, rated } -> Partie (Herausforderung)
//   POST /api/online/challenge { open: <Gruppe>, … } -> offene Herausforderung: wer aus der Gruppe zuerst annimmt, spielt
//        tc = { mode: 'live', base: ms, inc: ms } | { mode: 'corr', days }
//   GET  /api/online/game/<id>?rev=N             -> Partie (wartet bis zu 25 s auf eine neue Version)
//   POST /api/online/game/<id>/accept|decline|cancel|resign|abort
//   POST /api/online/game/<id>/move { uci, ply } · POST /api/online/game/<id>/draw { action: 'offer'|'accept'|'decline' }
//   POST /api/online/game/<id>/takeback { action: 'offer'|'accept'|'decline' }   (nur ungewertete Partien)
//   POST /api/online/game/<id>/rematch          -> neue Herausforderung (Farben getauscht) oder Annahme der Gegen-Revanche
//   POST /api/online/game/<id>/react { e }      -> kurze Reaktion (Emoji aus fester Liste)
//   GET  /api/online/live                        -> laufende Partien anderer aus meinen Gruppen (zum Zuschauen)
//   GET  /api/online/stats?user=<id>             -> Wertungen je Bedenkzeit, Verlauf (nur eigener) und beendete Partien
//        (eigene: alle; bei anderen nur die gemeinsamen Partien – fürs Duell)
// Wertungen: eine Gesamtwertung (onlineRating) und je Bedenkzeit (onlineRatings.blitz|rapid|corr).
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

const LONG_POLL_MS = 25000;
const ONLINE_MS = 45000;            // so lange gilt jemand nach der letzten Anfrage als „online“
const FIRST_MOVE_MS = 3 * 60000;    // Partie mit Uhr: ohne ersten Zug in dieser Zeit -> abgebrochen
const LIVE_CHALLENGE_MS = 30 * 60000;
const CORR_CHALLENGE_MS = 7 * 86400000;
const MAX_OPEN = 40;                // offene Herausforderungen + laufende Partien pro Konto
const START_RATING = 1200;
export const REACTIONS = ['👍', '🤝', '😮', '😅', '🔥', '💪', '🙈', '👏'];

/** Bedenkzeit-Klasse: Blitz (inkl. Bullet, geschätzte Dauer unter 8 Min), Schnell (länger), Fernschach. */
export function categoryOf(tc) {
  if (!tc || tc.mode === 'corr') return 'corr';
  return tc.base / 1000 + (40 * tc.inc) / 1000 < 480 ? 'blitz' : 'rapid';
}

/**
 * @param {{ dataDir: string, publicDir: string, getAccounts: Function, saveAccounts: Function, writeJson: Function, send: Function, readBody: Function,
 *   shareGroup?: Function, groupsOf?: Function, groupById?: Function, onFinish?: Function, notify?: Function }} deps
 */
export async function createOnline({ dataDir, publicDir, getAccounts, saveAccounts, writeJson, send, readBody, shareGroup = () => true, groupsOf = () => [], groupById = () => null, onFinish = () => {}, notify = () => {} }) {
  const { Chess } = await import(pathToFileURL(join(publicDir, 'js', 'vendor', 'chess.js')).href);
  const dir = join(dataDir, 'online');
  mkdirSync(dir, { recursive: true });
  const file = (id) => join(dir, `${id}.json`);

  /** @type {Map<string, any>} */
  const games = new Map();
  for (const f of readdirSync(dir)) {
    if (!/^[0-9a-f]{16}\.json$/.test(f)) continue;
    try { const g = JSON.parse(readFileSync(join(dir, f), 'utf8')); if (g?.id) games.set(g.id, g); } catch (e) { console.error(`Online-Partie ${f} beschädigt: ${e.message}`); }
  }

  const lastSeen = new Map();       // Konto -> Zeitpunkt
  const userVer = new Map();        // Konto -> Zähler (ändert sich bei jeder Änderung an seinen Partien)
  const gameWaiters = new Map();    // Partie -> Set(fn)
  const userWaiters = new Map();    // Konto -> Set(fn)

  const userById = (id) => getAccounts().users.find((u) => u.id === id);
  const nameOf = (id, fallback) => { const u = userById(id); return u ? u.displayName || u.name : fallback || '(gelöscht)'; };
  const ratingOf = (u) => (u && Number.isFinite(u.onlineRating) ? u.onlineRating : START_RATING);
  // Wertung je Bedenkzeit; ohne eigene Partien in der Klasse zählt die Gesamtwertung als Startwert
  const catRating = (u, cat) => (Number.isFinite(u?.onlineRatings?.[cat]?.r) ? u.onlineRatings[cat].r : ratingOf(u));
  const catGames = (u, cat) => u?.onlineRatings?.[cat]?.n || 0;
  const ratingsOf = (u) => Object.fromEntries(['blitz', 'rapid', 'corr'].map((c) => [c, { r: catRating(u, c), n: catGames(u, c) }]));
  const turn = (g) => (g.moves.length % 2 === 0 ? 'w' : 'b');
  const colorOf = (g, uid) => (g.white === uid ? 'w' : g.black === uid ? 'b' : null);
  const other = (c) => (c === 'w' ? 'b' : 'w');
  const clockRuns = (g) => g.status === 'active' && g.tc.mode === 'live' && g.moves.length >= 2;

  function wake(map, key) {
    const set = map.get(key);
    if (!set) return;
    map.delete(key);
    for (const fn of set) fn();
  }
  function save(g) {
    g.rev = (g.rev || 0) + 1;
    writeJson(file(g.id), g);
    const notify = new Set([g.white, g.black].filter(Boolean));
    // offene Herausforderung: alle aus der Gruppe sehen sie (und dass sie weg ist)
    if (g.open && (g.status === 'challenge' || g.moves.length === 0)) for (const u of getAccounts().users) if (groupsOf(u).includes(g.open)) notify.add(u.id);
    for (const uid of notify) { userVer.set(uid, (userVer.get(uid) || 0) + 1); wake(userWaiters, uid); }
    wake(gameWaiters, g.id);
  }

  function clocks(g, now = Date.now()) {
    if (g.tc.mode !== 'live') return null;
    const c = { ...g.clock };
    if (clockRuns(g)) c[turn(g)] = Math.max(0, c[turn(g)] - (now - g.lastMoveAt));
    return c;
  }

  /** Kann die Seite überhaupt noch mattsetzen? (für Zeitüberschreitung: sonst remis) */
  function canMate(chess, color) {
    const pieces = chess.board().flat().filter((p) => p && p.color === color && p.type !== 'k');
    if (pieces.length === 0) return false;
    if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return false;
    return true;
  }
  function replay(g) {
    const chess = new Chess();
    for (const u of g.moves) chess.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    return chess;
  }

  // ---------- Wertung ----------
  function rate(g) {
    if (!g.rated || !g.result || g.moves.length < 2) return;
    const w = userById(g.white); const b = userById(g.black);
    if (!w || !b) return;
    const rw = ratingOf(w); const rb = ratingOf(b);
    const sw = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
    const ew = 1 / (1 + 10 ** ((rb - rw) / 400));
    const k = (u) => ((u.onlineGames || 0) < 10 ? 40 : 24);
    const dw = Math.round(k(w) * (sw - ew)); const db = Math.round(k(b) * ((1 - sw) - (1 - ew)));
    w.onlineRating = rw + dw; b.onlineRating = rb + db;
    w.onlineGames = (w.onlineGames || 0) + 1; b.onlineGames = (b.onlineGames || 0) + 1;
    g.ratingChange = { w: dw, b: db };
    g.ratingAfter = { w: w.onlineRating, b: b.onlineRating };
    // dieselbe Rechnung für die Bedenkzeit-Klasse
    const cat = g.category || categoryOf(g.tc);
    const cw = catRating(w, cat); const cb = catRating(b, cat);
    const ecw = 1 / (1 + 10 ** ((cb - cw) / 400));
    const kc = (u) => (catGames(u, cat) < 10 ? 40 : 24);
    const cdw = Math.round(kc(w) * (sw - ecw)); const cdb = Math.round(kc(b) * ((1 - sw) - (1 - ecw)));
    for (const [u, r, d] of [[w, cw, cdw], [b, cb, cdb]]) {
      u.onlineRatings = { ...(u.onlineRatings || {}), [cat]: { r: r + d, n: catGames(u, cat) + 1 } };
    }
    g.category = cat;
    g.catRatings = { w: cw, b: cb };
    g.catChange = { w: cdw, b: cdb };
    g.catAfter = { w: cw + cdw, b: cb + cdb };
    saveAccounts();
  }
  function finish(g, result, reason, now = Date.now()) {
    if (g.tc.mode === 'live' && g.status === 'active') g.clock = clocks(g, now);
    g.status = 'finished'; g.result = result; g.reason = reason; g.ended = now; g.drawOffer = null; g.takebackOffer = null;
    rate(g);
    save(g);
    try { onFinish(g); } catch (e) { console.error('Partieende:', e); }
  }
  function abort(g, reason = 'abgebrochen') {
    g.status = 'aborted'; g.reason = reason; g.ended = Date.now(); g.drawOffer = null; g.takebackOffer = null;
    save(g);
  }
  /** Zeit abgelaufen? (Uhr oder Fernschach-Frist) */
  function checkTime(g, now = Date.now()) {
    if (g.status === 'challenge' && now > g.expires) { g.status = 'expired'; g.ended = now; save(g); return true; }
    if (g.status !== 'active') return false;
    const t = turn(g);
    if (g.tc.mode === 'live') {
      if (g.moves.length < 2) { if (now - g.lastMoveAt > FIRST_MOVE_MS) { abort(g, 'kein erster Zug'); return true; } return false; }
      if (clocks(g, now)[t] > 0) return false;
    } else if (now <= g.deadline) return false;
    if (g.moves.length < 2) { abort(g, 'kein erster Zug'); return true; }
    const chess = replay(g);
    finish(g, canMate(chess, other(t)) ? (t === 'w' ? '0-1' : '1-0') : '1/2-1/2', g.tc.mode === 'live' ? 'Zeit' : 'Frist', now);
    return true;
  }
  setInterval(() => { const now = Date.now(); for (const g of games.values()) if (g.status === 'active' || g.status === 'challenge') { try { checkTime(g, now); } catch (e) { console.error(e); } } }, 1000).unref();

  // ---------- Darstellung für den Client ----------
  function view(g, uid) {
    const now = Date.now();
    // Wertung der Bedenkzeit-Klasse (ältere Partien ohne Klasse: Gesamtwertung)
    const rOf = (id, c) => (g.catRatings || g.category
      ? g.catAfter?.[c] ?? (g.status === 'finished' ? g.catRatings?.[c] : catRating(userById(id), g.category || categoryOf(g.tc)))
      : g.ratingAfter?.[c] ?? (g.status === 'finished' ? g.ratings?.[c] : ratingOf(userById(id))));
    const side = (id, name, c) => (!id ? { id: null, name: 'offen', rating: null, online: false } : { id, name: nameOf(id, name), rating: rOf(id, c), online: now - (lastSeen.get(id) || 0) < ONLINE_MS });
    return {
      open: g.open || null, openGroup: g.open ? groupById(g.open)?.name || null : null,
      id: g.id, rev: g.rev, status: g.status, you: colorOf(g, uid), mine: g.createdBy === uid,
      white: side(g.white, g.names?.w, 'w'), black: side(g.black, g.names?.b, 'b'),
      tc: g.tc, rated: g.rated, moves: g.moves, sans: g.sans, times: g.times, turn: turn(g),
      clock: clocks(g, now), serverNow: now, lastMoveAt: g.lastMoveAt, deadline: g.deadline || null, expires: g.expires || null,
      drawOffer: g.drawOffer || null, takebackOffer: g.takebackOffer || null, rematch: g.rematch || null, rematchOf: g.rematchOf || null, result: g.result || null, reason: g.reason || null,
      ratings: g.catRatings || g.ratings || null, ratingChange: g.catChange || g.ratingChange || null, tournament: g.tournament || null,
      category: g.category || categoryOf(g.tc), reactions: (g.reactions || []).slice(-8),
      created: g.created, started: g.started || null, ended: g.ended || null,
    };
  }
  /** Bilanz von a gegen b (gewonnen, remis, verloren) */
  function record(a, b) {
    const r = { w: 0, d: 0, l: 0 };
    if (a === b) return r;
    for (const g of games.values()) {
      if (g.status !== 'finished' || !g.result) continue;
      const ca = colorOf(g, a);
      if (!ca || colorOf(g, b) !== other(ca)) continue;
      if (g.result === '1/2-1/2') r.d++; else if ((g.result === '1-0') === (ca === 'w')) r.w++; else r.l++;
    }
    return r;
  }
  const involved = (uid) => [...games.values()].filter((g) => g.white === uid || g.black === uid);
  /** Zuschauen erlaubt, wenn man mit beiden Spielern eine Gruppe teilt. */
  const watchable = (g, user) => { const w = userById(g.white); const b = userById(g.black); return !!(w && b && shareGroup(user, w) && shareGroup(user, b)); };
  const tcText = (tc) => (tc.mode === 'corr' ? `Fernschach, ${tc.days} ${tc.days === 1 ? 'Tag' : 'Tage'} pro Zug` : `${tc.base / 60000} Min${tc.inc ? ` + ${tc.inc / 1000} s` : ''}`);
  const push = (uid, msg) => { try { if (uid) notify(uid, msg); } catch (e) { console.error('Benachrichtigung:', e.message); } };
  function list(uid) {
    const now = Date.now();
    const mine = involved(uid);
    const open = mine.filter((g) => g.status === 'challenge' || g.status === 'active');
    const done = mine.filter((g) => g.status === 'finished' && now - (g.ended || 0) < 60 * 86400000).sort((a, b) => b.ended - a.ended).slice(0, 40);
    // offene Herausforderungen anderer aus meinen Gruppen
    const u = userById(uid); const gs = groupsOf(u);
    const seeks = [...games.values()].filter((g) => g.open && g.status === 'challenge' && g.createdBy !== uid && gs.includes(g.open) && !colorOf(g, uid));
    return { v: userVer.get(uid) || 0, games: [...open, ...seeks, ...done].map((g) => view(g, uid)) };
  }

  // ---------- Long-Polling ----------
  function waitFor(map, key, res, ready, respond) {
    if (ready()) return respond();
    let done = false;
    const fire = () => { if (done) return; done = true; clearTimeout(timer); set.delete(fire); respond(); };
    const set = map.get(key) || new Set();
    set.add(fire); map.set(key, set);
    const timer = setTimeout(fire, LONG_POLL_MS);
    res.on('close', () => { if (!done) { done = true; clearTimeout(timer); set.delete(fire); } });
  }

  function newChallenge(from, to, color, tc, rated, extra = {}) {
    const now = Date.now();
    /** @type {any} */
    const g = {
      id: randomBytes(8).toString('hex'), rev: 0, status: 'challenge', createdBy: from, created: now,
      white: color === 'w' ? from : to, black: color === 'w' ? to : from,
      tc, rated, moves: [], sans: [], times: [], drawOffer: null,
      expires: now + (tc.mode === 'live' ? LIVE_CHALLENGE_MS : CORR_CHALLENGE_MS), ...extra,
    };
    g.names = { w: nameOf(g.white), b: nameOf(g.black) };
    games.set(g.id, g);
    save(g);
    return g;
  }
  function startGame(g, now = Date.now()) {
    g.status = 'active'; g.started = now; g.lastMoveAt = now;
    g.ratings = { w: ratingOf(userById(g.white)), b: ratingOf(userById(g.black)) };
    g.category = categoryOf(g.tc);
    g.catRatings = { w: catRating(userById(g.white), g.category), b: catRating(userById(g.black), g.category) };
    g.names = { w: nameOf(g.white), b: nameOf(g.black) };
    if (g.tc.mode === 'live') g.clock = { w: g.tc.base, b: g.tc.base };
    else g.deadline = now + g.tc.days * 86400000;
    delete g.expires;
  }

  function validTc(tc) {
    if (!tc || typeof tc !== 'object') return null;
    if (tc.mode === 'live') {
      const base = Math.round(+tc.base); const inc = Math.round(+tc.inc || 0);
      if (!(base >= 30000 && base <= 3 * 3600000) || !(inc >= 0 && inc <= 180000)) return null;
      return { mode: 'live', base, inc };
    }
    if (tc.mode === 'corr') {
      const days = Math.round(+tc.days);
      if (!(days >= 1 && days <= 14)) return null;
      return { mode: 'corr', days };
    }
    return null;
  }

  /** Bearbeitet /api/online/…; gibt false zurück, wenn der Pfad nicht dazugehört. */
  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/online/')) return false;
    lastSeen.set(user.id, Date.now());
    const q = new URL(req.url, 'http://x').searchParams;

    if (path === '/api/online/players' && req.method === 'GET') {
      const now = Date.now();
      const mine = groupsOf(user);
      send(res, 200, getAccounts().users.filter((u) => !u.blocked && shareGroup(user, u)).map((u) => ({
        id: u.id, displayName: u.displayName || u.name, rating: ratingOf(u), games: u.onlineGames || 0, ratings: ratingsOf(u),
        online: now - (lastSeen.get(u.id) || 0) < ONLINE_MS, me: u.id === user.id, record: record(user.id, u.id),
        groups: groupsOf(u).filter((x) => mine.includes(x)),
      })));
      return true;
    }

    if (path === '/api/online/list' && req.method === 'GET') {
      const v = q.has('v') ? +q.get('v') : NaN;
      waitFor(userWaiters, user.id, res, () => (userVer.get(user.id) || 0) !== v, () => {
        lastSeen.set(user.id, Date.now());
        if (!res.writableEnded) send(res, 200, list(user.id));
      });
      return true;
    }

    if (path === '/api/online/challenge' && req.method === 'POST') {
      const b = await readBody(req, 4096);
      const openGroup = b.open ? String(b.open) : null;
      const opp = openGroup ? null : userById(String(b.opponent || ''));
      if (openGroup && (!groupById(openGroup) || !groupsOf(user).includes(openGroup))) return send(res, 404, { error: 'Diese Gruppe gibt es nicht.' }), true;
      if (!openGroup && (!opp || opp.blocked || !shareGroup(user, opp))) return send(res, 404, { error: 'Diesen Spieler gibt es nicht.' }), true;
      if (opp && opp.id === user.id) return send(res, 400, { error: 'Du kannst dich nicht selbst herausfordern.' }), true;
      const tc = validTc(b.tc);
      if (!tc) return send(res, 400, { error: 'Ungültige Bedenkzeit.' }), true;
      const open = involved(user.id).filter((g) => g.status === 'challenge' || g.status === 'active').length;
      if (open >= MAX_OPEN) return send(res, 429, { error: `Höchstens ${MAX_OPEN} offene Partien gleichzeitig.` }), true;
      const color = b.color === 'w' || b.color === 'b' ? b.color : randomBytes(1)[0] % 2 ? 'w' : 'b';
      const g = newChallenge(user.id, opp ? opp.id : null, color, tc, b.rated !== false, openGroup ? { open: openGroup } : {});
      if (opp) push(opp.id, { title: 'Neue Herausforderung', body: `${nameOf(user.id)} fordert dich heraus (${tcText(tc)})`, url: `#/online/${g.id}`, tag: `c-${g.id}` });
      send(res, 200, view(g, user.id));
      return true;
    }

    // Laufende Partien anderer aus meinen Gruppen (zum Zuschauen)
    if (path === '/api/online/live' && req.method === 'GET') {
      const list = [...games.values()].filter((g) => g.status === 'active' && !colorOf(g, user.id) && watchable(g, user))
        .sort((a, b) => b.lastMoveAt - a.lastMoveAt).slice(0, 20).map((g) => view(g, user.id));
      return send(res, 200, list), true;
    }
    // Statistik: Wertungen, Verlauf und beendete Partien (bei anderen nur die gemeinsamen)
    if (path === '/api/online/stats' && req.method === 'GET') {
      const target = userById(q.get('user') || user.id);
      if (!target || !shareGroup(user, target)) return send(res, 404, { error: 'Diesen Spieler gibt es nicht.' }), true;
      const self = target.id === user.id;
      const done = involved(target.id).filter((g) => g.status === 'finished' && g.result && (self || colorOf(g, user.id)))
        .sort((a, b) => (b.ended || 0) - (a.ended || 0)).slice(0, 1000);
      return send(res, 200, {
        user: { id: target.id, name: target.displayName || target.name }, me: self,
        rating: ratingOf(target), games: target.onlineGames || 0, ratings: ratingsOf(target),
        list: done.map((g) => {
          const c = colorOf(g, target.id); const o = other(c);
          return {
            id: g.id, ended: g.ended, cat: g.category || categoryOf(g.tc), tc: g.tc, color: c, rated: !!g.rated, result: g.result, reason: g.reason,
            score: g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (c === 'w') ? 1 : 0,
            opp: { id: c === 'w' ? g.black : g.white, name: nameOf(c === 'w' ? g.black : g.white, g.names?.[o]) },
            sans: g.sans.slice(0, 16), moves: g.moves.length,
            after: self && g.rated ? g.catAfter?.[c] ?? g.ratingAfter?.[c] ?? null : null,
          };
        }),
      }), true;
    }

    const m = /^\/api\/online\/game\/([0-9a-f]{16})(?:\/(accept|decline|cancel|move|resign|draw|abort|takeback|rematch|react))?$/.exec(path);
    if (!m) { send(res, 404, { error: 'Unbekannt' }); return true; }
    const g = games.get(m[1]);
    let me = g && colorOf(g, user.id);
    const action = m[2];
    // Zuschauen: Mitglieder gemeinsamer Gruppen dürfen laufende und beendete Partien ansehen (nur lesen)
    if (g && !me && !action && req.method === 'GET' && (g.status === 'active' || (g.status === 'finished' && Date.now() - (g.ended || 0) < 30 * 60000)) && watchable(g, user)) {
      checkTime(g);
      const rev = q.has('rev') ? +q.get('rev') : NaN;
      waitFor(gameWaiters, g.id, res, () => g.rev !== rev, () => { if (!res.writableEnded) send(res, 200, view(g, user.id)); });
      return true;
    }
    // offene Herausforderung: Mitglieder der Gruppe dürfen sie ansehen und annehmen
    const seekable = g && !me && g.open && g.status === 'challenge' && groupsOf(user).includes(g.open);
    if (seekable && action === 'accept' && req.method === 'POST') {
      if (!g.white) g.white = user.id; else g.black = user.id;
      me = colorOf(g, user.id);
    } else if (seekable && !action && req.method === 'GET') {
      send(res, 200, view(g, user.id)); return true;
    }
    if (!g || !me) { send(res, 404, { error: 'Partie nicht gefunden.' }); return true; }

    if (!action && req.method === 'GET') {
      checkTime(g);
      const rev = q.has('rev') ? +q.get('rev') : NaN;
      waitFor(gameWaiters, g.id, res, () => g.rev !== rev, () => {
        lastSeen.set(user.id, Date.now());
        if (!res.writableEnded) send(res, 200, view(g, user.id));
      });
      return true;
    }
    if (!action || req.method !== 'POST') { send(res, 405, { error: 'Methode nicht erlaubt' }); return true; }
    const b = await readBody(req, 4096);
    checkTime(g);
    const fail = (status, error) => { send(res, status, { error, game: view(g, user.id) }); return true; };
    const ok = () => { send(res, 200, view(g, user.id)); return true; };
    const now = Date.now();

    if (action === 'accept' || action === 'decline' || action === 'cancel') {
      if (g.status !== 'challenge') return fail(409, 'Die Herausforderung ist nicht mehr offen.');
      const creator = g.createdBy === user.id;
      if (action === 'cancel' ? !creator : creator) return fail(403, action === 'cancel' ? 'Nur wer herausfordert, kann zurückziehen.' : 'Die eigene Herausforderung kann man nicht annehmen.');
      if (action === 'accept') {
        startGame(g, now);
        const creator = g.createdBy;
        if (creator && creator !== user.id) push(creator, { title: 'Herausforderung angenommen', body: `${nameOf(user.id)} spielt gegen dich – ${g.white === creator ? 'du hast Weiß, du bist am Zug' : 'du hast Schwarz'}`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
      }
      else { g.status = action === 'decline' ? 'declined' : 'cancelled'; g.ended = now; }
      save(g);
      return ok();
    }

    if (action === 'rematch') {
      if (g.status !== 'finished' && g.status !== 'aborted') return fail(409, 'Revanche erst nach dem Ende der Partie.');
      const oppId = me === 'w' ? g.black : g.white;
      if (!userById(oppId)) return fail(404, 'Den Gegner gibt es nicht mehr.');
      const prev = g.rematch && games.get(g.rematch);
      if (prev && prev.status === 'challenge') {
        if (prev.createdBy === user.id) return fail(409, 'Revanche ist schon angeboten.');
        startGame(prev, now); save(prev); // Gegner hat schon Revanche angeboten -> annehmen
        send(res, 200, view(prev, user.id)); return true;
      }
      if (prev && prev.status === 'active') { send(res, 200, view(prev, user.id)); return true; }
      const r = newChallenge(user.id, oppId, other(me), g.tc, g.rated, { rematchOf: g.id });
      g.rematch = r.id; save(g);
      send(res, 200, view(r, user.id));
      return true;
    }

    if (action === 'react') {
      const e = String(b.e || '');
      if (!REACTIONS.includes(e)) return fail(400, 'Unbekannte Reaktion.');
      if (g.status !== 'active' && g.status !== 'finished') return fail(409, 'Die Partie läuft nicht.');
      const mineRecent = (g.reactions || []).filter((r) => r.by === me && now - r.t < 2500);
      if (mineRecent.length) return fail(429, 'Kurz warten …');
      g.reactions = [...(g.reactions || []), { by: me, e, t: now }].slice(-12);
      save(g);
      return ok();
    }

    if (g.status !== 'active') return fail(409, 'Die Partie ist schon beendet.');

    if (action === 'move') {
      const uci = String(b.uci || '');
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return fail(400, 'Ungültiger Zug.');
      if (turn(g) !== me) return fail(409, 'Du bist nicht am Zug.');
      if (Number.isInteger(b.ply) && b.ply !== g.moves.length) return fail(409, 'Die Partie hat sich inzwischen geändert.');
      const chess = replay(g);
      let mv;
      try { mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { mv = null; }
      if (!mv) return fail(400, 'Dieser Zug ist nicht erlaubt.');
      const elapsed = now - g.lastMoveAt;
      if (clockRuns(g)) {
        g.clock[me] -= elapsed;
        if (g.clock[me] <= 0) { g.clock[me] = 0; checkTime(g, now); return fail(409, 'Deine Zeit ist abgelaufen.'); }
        g.clock[me] += g.tc.inc;
      }
      g.moves.push(mv.from + mv.to + (mv.promotion || ''));
      g.sans.push(mv.san);
      g.times.push(elapsed);
      g.lastMoveAt = now;
      if (g.drawOffer && g.drawOffer !== me) g.drawOffer = null; // ziehen lehnt ein Remisangebot ab
      g.takebackOffer = null;
      if (g.tc.mode === 'corr') g.deadline = now + g.tc.days * 86400000;
      const oppId = me === 'w' ? g.black : g.white;
      if (g.tc.mode === 'corr' || now - (lastSeen.get(oppId) || 0) > ONLINE_MS) {
        push(oppId, { title: chess.isCheckmate() ? 'Partie beendet' : 'Du bist am Zug', body: `${nameOf(user.id)}: ${mv.san}${chess.isCheckmate() ? ' – Matt' : ''}`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
      }
      if (chess.isCheckmate()) { finish(g, me === 'w' ? '1-0' : '0-1', 'Matt', now); return ok(); }
      const draw = chess.isStalemate() ? 'Patt' : chess.isInsufficientMaterial() ? 'Material' : chess.isThreefoldRepetition() ? 'Wiederholung' : chess.isDrawByFiftyMoves() ? '50 Züge' : null;
      if (draw) { finish(g, '1/2-1/2', draw, now); return ok(); }
      save(g);
      return ok();
    }
    if (action === 'resign') {
      if (g.moves.length < 2) { abort(g); return ok(); }
      finish(g, me === 'w' ? '0-1' : '1-0', 'Aufgabe', now);
      return ok();
    }
    if (action === 'abort') {
      if (g.moves.length >= 2) return fail(409, 'Nach dem ersten Zugpaar kann man nicht mehr abbrechen – nur aufgeben.');
      abort(g);
      return ok();
    }
    if (action === 'takeback') {
      if (g.rated) return fail(409, 'Zurücknehmen gibt es nur in ungewerteten Partien.');
      const a = b.action;
      const mine = g.moves.filter((_, i) => (i % 2 === 0 ? 'w' : 'b') === me).length;
      if (a === 'offer') {
        if (!mine) return fail(409, 'Du hast noch keinen Zug gemacht.');
        g.takebackOffer = me; save(g); return ok();
      }
      if (a === 'accept') {
        const by = g.takebackOffer;
        if (by !== other(me)) return fail(409, 'Es liegt keine Bitte um Zurücknahme vor.');
        // bis vor den letzten Zug des Bittenden zurück (1 oder 2 Halbzüge)
        const n = turn(g) === by ? 2 : 1;
        if (g.moves.length < n) return fail(409, 'Nichts zum Zurücknehmen.');
        if (clockRuns(g)) g.clock = clocks(g, now); // verbrauchte Zeit des Spielers am Zug bleiben abgezogen
        g.moves.splice(-n); g.sans.splice(-n); g.times.splice(-n);
        g.takebackOffer = null; g.drawOffer = null; g.lastMoveAt = now;
        if (g.tc.mode === 'corr') g.deadline = now + g.tc.days * 86400000;
        save(g); return ok();
      }
      if (a === 'decline') {
        if (g.takebackOffer !== other(me)) return fail(409, 'Es liegt keine Bitte um Zurücknahme vor.');
        g.takebackOffer = null; save(g); return ok();
      }
      return fail(400, 'Unbekannte Aktion.');
    }
    if (action === 'draw') {
      const a = b.action;
      if (a === 'offer') {
        if (g.drawOffer === other(me)) { finish(g, '1/2-1/2', 'Einigung', now); return ok(); }
        if (g.moves.length < 2) return fail(409, 'Remis erst nach dem ersten Zugpaar.');
        g.drawOffer = me; save(g); return ok();
      }
      if (a === 'accept') {
        if (g.drawOffer !== other(me)) return fail(409, 'Es liegt kein Remisangebot vor.');
        finish(g, '1/2-1/2', 'Einigung', now); return ok();
      }
      if (a === 'decline') {
        if (g.drawOffer !== other(me)) return fail(409, 'Es liegt kein Remisangebot vor.');
        g.drawOffer = null; save(g); return ok();
      }
      return fail(400, 'Unbekannte Aktion.');
    }
    return fail(400, 'Unbekannte Aktion.');
  }

  /** Datenexport: alle Partien eines Kontos */
  const exportFor = (uid) => involved(uid).map((g) => view(g, uid));
  /** Konto wird gelöscht: offene Partien beenden, Namen in den Partien der anderen entfernen */
  function forget(uid) {
    for (const g of involved(uid)) {
      const c = colorOf(g, uid);
      if (g.status === 'challenge') { g.status = 'cancelled'; g.ended = Date.now(); }
      else if (g.status === 'active') { g.status = 'aborted'; g.reason = 'Konto gelöscht'; g.ended = Date.now(); g.drawOffer = null; g.takebackOffer = null; }
      g.names = { ...(g.names || {}), [c]: 'Gelöschtes Konto' };
      if (g.createdBy === uid) g.createdBy = null;
      save(g);
    }
    lastSeen.delete(uid);
  }
  /** Turnier: Partie direkt starten (Fernschach, ohne Herausforderung) */
  function createActive(white, black, tc, rated, extra = {}) {
    const g = newChallenge(white, black, 'w', tc, rated, extra);
    g.white = white; g.black = black;
    startGame(g);
    save(g);
    push(white, { title: 'Turnier: neue Partie', body: `Du hast Weiß gegen ${nameOf(black)} und bist am Zug`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
    return g;
  }
  /** Turnier abgebrochen: laufende Partien ohne Wertung beenden */
  function abortGame(id, reason) { const g = games.get(id); if (g && (g.status === 'active' || g.status === 'challenge')) abort(g, reason); }
  const stats = () => { const all = [...games.values()]; return { total: all.length, active: all.filter((g) => g.status === 'active').length, challenges: all.filter((g) => g.status === 'challenge').length }; };
  return { handle, exportFor, forget, count: () => games.size, getGame: (id) => games.get(id) || null, createActive, abortGame, stats, isOnline: (uid) => Date.now() - (lastSeen.get(uid) || 0) < ONLINE_MS, lastSeen: (uid) => lastSeen.get(uid) || 0 };
}
