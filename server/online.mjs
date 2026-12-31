// Online-Partien zwischen Konten desselben Servers: Fernschach (Tage pro Zug) und Partien mit Uhr.
// Der Server prüft jeden Zug (chess.js aus der Web-App), führt die Uhren und erkennt das Partieende.
//
// API (angemeldet):
//   GET  /api/online/players                     -> [{ id, displayName, rating, games, online, me }]
//   GET  /api/online/list?v=N                    -> { v, games: [...] }   (wartet bis zu 25 s auf Änderungen)
//   POST /api/online/challenge { opponent, color: 'w'|'b'|'random', tc, rated } -> Partie (Herausforderung)
//   POST /api/online/challenge { open: <Gruppe>, … } -> offene Herausforderung: wer aus der Gruppe zuerst annimmt, spielt
//        tc = { mode: 'live', base: ms, inc: ms } | { mode: 'corr', days } | { mode: 'free' } (ohne Uhr, ohne Frist)
//   GET  /api/online/game/<id>?rev=N             -> Partie (wartet bis zu 25 s auf eine neue Version)
//   POST /api/online/game/<id>/accept|decline|cancel|resign|abort
//   POST /api/online/game/<id>/move { uci, ply } · POST /api/online/game/<id>/draw { action: 'offer'|'accept'|'decline' }
//   POST /api/online/game/<id>/takeback { action: 'offer'|'accept'|'decline' }   (nur ungewertete Partien)
//   POST /api/online/game/<id>/rematch          -> neue Herausforderung (Farben getauscht) oder Annahme der Gegen-Revanche
//   POST /api/online/game/<id>/react { e }      -> kurze Reaktion (Emoji aus fester Liste)
//   POST /api/online/game/<id>/conditional { lines: [[uci…]] } -> bedingte Züge (Fernschach/ohne Uhr):
//        jede Zeile beginnt mit einem Gegnerzug, danach abwechselnd die eigene Antwort; nur für den Spieler sichtbar
//   GET  /api/online/live                        -> laufende Partien anderer aus meinen Gruppen (zum Zuschauen)
//   GET  /api/online/stats?user=<id>             -> Wertungen je Bedenkzeit, Verlauf (nur eigener) und beendete Partien
//        (eigene: alle; bei anderen nur die gemeinsamen Partien – fürs Duell)
// Wertungen: eine Gesamtwertung (onlineRating) und je Bedenkzeit (onlineRatings.blitz|rapid|corr).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import {
  START_RATING, REACTIONS, PHRASES, categoryOf, validTc, tcText, turnOf as turn, colorOf, other, clockRuns, clocksAt, eloChange, kFactor, scoreOf,
  record as recordOf, takebackCount, reasonCode,
} from './online-rules.mjs';

const LONG_POLL_MS = 25000;
const ONLINE_MS = 45000;            // so lange gilt jemand nach der letzten Anfrage als „online“
const FIRST_MOVE_MS = 3 * 60000;    // Partie mit Uhr: ohne ersten Zug in dieser Zeit -> abgebrochen
const LIVE_CHALLENGE_MS = 30 * 60000;
const CORR_CHALLENGE_MS = 7 * 86400000;
const MAX_OPEN = 40;                // offene Herausforderungen + laufende Partien pro Konto
export { REACTIONS, categoryOf } from './online-rules.mjs';

/**
 * @param {{ storage: import('./storage.mjs').Storage, publicDir: string, getAccounts: Function, saveAccounts: Function, send: Function, readBody: Function,
 *   shareGroup?: Function, groupsOf?: Function, groupById?: Function, onFinish?: Function, notify?: Function, listening?: (uid: string) => boolean }} deps
 */
export async function createOnline({ storage, publicDir, getAccounts, saveAccounts, send, readBody, shareGroup = () => true, groupsOf = () => [], groupById = () => null, onFinish = () => {}, notify = () => {}, listening = (_uid) => false }) {
  // Schachregeln aus der Web-App (derselbe Code wie im Browser)
  const { replay: replayMoves, gameEnd, timeoutEnd, toMove, START_FEN } = await import(pathToFileURL(join(publicDir, 'js', 'game.js')).href);
  const key = (id) => `online/${id}.json`;

  /** @type {Map<string, any>} */
  const games = new Map();
  for (const k of storage.list('online')) {
    if (!/^online\/[0-9a-f]{16}\.json$/.test(k)) continue;
    try { const g = storage.read(k, null); if (g?.id) games.set(g.id, g); } catch (e) { console.error(`Online-Partie ${k} beschädigt: ${e.message}`); }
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

  function wake(map, key) {
    const set = map.get(key);
    if (!set) return;
    map.delete(key);
    for (const fn of set) fn();
  }
  function save(g) {
    g.rev = (g.rev || 0) + 1;
    storage.write(key(g.id), g);
    const notify = new Set([g.white, g.black].filter(Boolean));
    // offene Herausforderung: alle aus der Gruppe sehen sie (und dass sie weg ist)
    if (g.open && (g.status === 'challenge' || g.moves.length === 0)) for (const u of getAccounts().users) if (groupsOf(u).includes(g.open)) notify.add(u.id);
    for (const uid of notify) { userVer.set(uid, (userVer.get(uid) || 0) + 1); wake(userWaiters, uid); }
    wake(gameWaiters, g.id);
  }

  const clocks = (g, now = Date.now()) => clocksAt(g, now);
  const replay = (g) => replayMoves(START_FEN, g.moves);

  // ---------- Wertung ----------
  function rate(g) {
    if (!g.rated || !g.result || g.moves.length < 2) return;
    const w = userById(g.white); const b = userById(g.black);
    if (!w || !b) return;
    const rw = ratingOf(w); const rb = ratingOf(b);
    const sw = scoreOf(g.result, 'w');
    const { a: dw, b: db } = eloChange(rw, rb, sw, kFactor(w.onlineGames || 0), kFactor(b.onlineGames || 0));
    w.onlineRating = rw + dw; b.onlineRating = rb + db;
    w.onlineGames = (w.onlineGames || 0) + 1; b.onlineGames = (b.onlineGames || 0) + 1;
    g.ratingChange = { w: dw, b: db };
    g.ratingAfter = { w: w.onlineRating, b: b.onlineRating };
    // dieselbe Rechnung für die Bedenkzeit-Klasse
    const cat = g.category || categoryOf(g.tc);
    const cw = catRating(w, cat); const cb = catRating(b, cat);
    const { a: cdw, b: cdb } = eloChange(cw, cb, sw, kFactor(catGames(w, cat)), kFactor(catGames(b, cat)));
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
    // Ergebnis an alle, die gerade nicht in der App sind (z. B. Zeit/Frist abgelaufen, Gegner hat aufgegeben)
    for (const [c, id] of [['w', g.white], ['b', g.black]]) {
      if (!id || !away(id)) continue;
      const oppName = nameOf(c === 'w' ? g.black : g.white);
      const res = result === '1/2-1/2' ? 'Remis' : (result === '1-0') === (c === 'w') ? 'Gewonnen' : 'Verloren';
      push(id, { title: `Partie beendet: ${res}`, body: `gegen ${oppName} (${reason})`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
    }
  }
  /** gerade nicht in der App (letzte Anfrage länger her) */
  // (oder die Android-Dauerverbindung wartet gerade – dann ist die App sicher im Hintergrund)
  const away = (uid) => listening(uid) || Date.now() - (lastSeen.get(uid) || 0) > ONLINE_MS;
  function abort(g, reason = 'abgebrochen') {
    g.status = 'aborted'; g.reason = reason; g.ended = Date.now(); g.drawOffer = null; g.takebackOffer = null;
    save(g);
  }
  /** Zeit abgelaufen? (Uhr oder Fernschach-Frist) */
  function checkTime(g, now = Date.now()) {
    if (g.status === 'challenge' && now > g.expires) { g.status = 'expired'; g.ended = now; save(g); return true; }
    if (g.status !== 'active') return false;
    if (g.tc.mode === 'free') return false; // ohne Uhr: keine Zeitüberschreitung
    const t = turn(g);
    if (g.tc.mode === 'live') {
      if (g.moves.length < 2) { if (now - g.lastMoveAt > FIRST_MOVE_MS) { abort(g, 'kein erster Zug'); return true; } return false; }
      if (clocks(g, now)[t] > 0) return false;
    } else if (now <= g.deadline) return false;
    if (g.moves.length < 2) { abort(g, 'kein erster Zug'); return true; }
    const chess = replay(g);
    finish(g, timeoutEnd(chess, t).result, g.tc.mode === 'live' ? 'Zeit' : 'Frist', now);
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
      conditional: (colorOf(g, uid) && g.cond?.[/** @type {string} */ (colorOf(g, uid))]) || [], // eigene bedingte Züge (der Gegner sieht sie nicht)
      category: g.category || categoryOf(g.tc), reactions: (g.reactions || []).slice(-8),
      created: g.created, started: g.started || null, ended: g.ended || null,
    };
  }
  const record = (a, b) => recordOf(games.values(), a, b);
  const involved = (uid) => [...games.values()].filter((g) => g.white === uid || g.black === uid);
  /** Zuschauen erlaubt, wenn man mit beiden Spielern eine Gruppe teilt. */
  const watchable = (g, user) => { const w = userById(g.white); const b = userById(g.black); return !!(w && b && shareGroup(user, w) && shareGroup(user, b)); };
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
    else if (g.tc.mode === 'corr') g.deadline = now + g.tc.days * 86400000;
    delete g.expires;
  }

  /** Bearbeitet /api/online/…; gibt false zurück, wenn der Pfad nicht dazugehört. */
  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/online/')) return false;
    // App geht in den Hintergrund (iPhone friert Web-Apps sofort ein): ab jetzt als abwesend melden,
    // damit „Du bist am Zug“ sofort per Push kommt statt erst nach 45 Sekunden
    if (path === '/api/online/away' && req.method === 'POST') { lastSeen.delete(user.id); return send(res, 200, { ok: true }), true; }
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
      const v = q.has('v') ? Number(q.get('v')) : NaN;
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
          const c = /** @type {'w'|'b'} */ (colorOf(g, target.id)); const o = other(c);
          return {
            id: g.id, ended: g.ended, cat: g.category || categoryOf(g.tc), tc: g.tc, color: c, rated: !!g.rated, result: g.result, reason: g.reason,
            score: scoreOf(g.result, c),
            opp: { id: c === 'w' ? g.black : g.white, name: nameOf(c === 'w' ? g.black : g.white, g.names?.[o]) },
            sans: g.sans.slice(0, 16), moves: g.moves.length,
            after: self && g.rated ? g.catAfter?.[c] ?? g.ratingAfter?.[c] ?? null : null,
          };
        }),
      }), true;
    }

    const m = /^\/api\/online\/game\/([0-9a-f]{16})(?:\/(accept|decline|cancel|move|resign|draw|abort|takeback|rematch|react|conditional))?$/.exec(path);
    if (!m) { send(res, 404, { error: 'Unbekannt' }); return true; }
    const g = games.get(m[1]);
    let me = g && colorOf(g, user.id);
    const action = m[2];
    // Zuschauen: Mitglieder gemeinsamer Gruppen dürfen laufende und beendete Partien ansehen (nur lesen)
    if (g && !me && !action && req.method === 'GET' && (g.status === 'active' || (g.status === 'finished' && Date.now() - (g.ended || 0) < 30 * 60000)) && watchable(g, user)) {
      checkTime(g);
      const rev = q.has('rev') ? Number(q.get('rev')) : NaN;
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
      const rev = q.has('rev') ? Number(q.get('rev')) : NaN;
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
      if (!REACTIONS.includes(e) && !PHRASES.includes(e)) return fail(400, 'Unbekannte Reaktion.');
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
      try { mv = chess.move(toMove(uci)); } catch { mv = null; }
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
      if (g.cond) g.cond[me] = []; // eigene bedingte Züge verfallen, sobald man selbst zieht
      let end = gameEnd(chess);
      // Bedingte Züge des Gegners: passt mein Zug zu einer seiner Zeilen, spielt der Server seine Antwort sofort
      const opp = other(me);
      const lines = !end && g.cond?.[opp]?.length ? g.cond[opp] : null;
      if (lines) {
        const played = g.moves.at(-1);
        const hit = lines.find((l) => l[0] === played && l.length >= 2);
        let auto = null;
        if (hit) { try { auto = chess.move(toMove(hit[1])); } catch { auto = null; } }
        if (auto) {
          g.moves.push(auto.from + auto.to + (auto.promotion || '')); g.sans.push(auto.san); g.times.push(0); g.lastMoveAt = now;
          if (g.tc.mode === 'corr') g.deadline = now + g.tc.days * 86400000;
          g.cond[opp] = lines.filter((l) => l[0] === played && l[1] === hit[1] && l.length >= 4).map((l) => l.slice(2));
          end = gameEnd(chess);
          push(oppId, { title: 'Bedingter Zug gespielt', body: `${nameOf(user.id)}: ${mv.san} – deine Antwort ${auto.san} wurde gespielt`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
          if (end) { finish(g, end.result, reasonCode(end.reason), now); return ok(); }
          save(g);
          return ok(); // ich bin gleich wieder am Zug (bin ja gerade in der App)
        }
        g.cond[opp] = []; // abgewichen: Zeilen verfallen
      }
      // Partieende meldet finish() selbst
      if (!end && (g.tc.mode !== 'live' || away(oppId))) {
        push(oppId, { title: 'Du bist am Zug', body: `${nameOf(user.id)}: ${mv.san}`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
      }
      if (end) { finish(g, end.result, reasonCode(end.reason), now); return ok(); }
      save(g);
      return ok();
    }
    if (action === 'conditional') {
      if (g.tc.mode === 'live') return fail(409, 'Bedingte Züge gibt es nur ohne Uhr und im Fernschach.');
      if (turn(g) === me) return fail(409, 'Du bist selbst am Zug – zieh einfach.');
      const raw = Array.isArray(b.lines) ? b.lines.slice(0, 20) : [];
      const valid = [];
      for (const l of raw) {
        if (!Array.isArray(l) || l.length < 2 || l.length > 12 || l.length % 2) return fail(400, 'Jede Zeile: Gegnerzug und deine Antwort, abwechselnd (höchstens 6 Paare).');
        const c = replay(g);
        for (const u of l) {
          if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(String(u))) return fail(400, 'Ungültiger Zug.');
          let m; try { m = c.move(toMove(String(u))); } catch { m = null; }
          if (!m) return fail(400, 'Eine Zeile enthält einen Zug, der so nicht möglich ist.');
        }
        valid.push(l.map(String));
      }
      g.cond = g.cond || {}; g.cond[me] = valid;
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
        g.takebackOffer = me; save(g);
        const oppId = me === 'w' ? g.black : g.white;
        if (g.tc.mode !== 'live' || away(oppId)) push(oppId, { title: 'Bitte um Zurücknahme', body: `${nameOf(user.id)} möchte einen Zug zurücknehmen`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
        return ok();
      }
      if (a === 'accept') {
        const by = g.takebackOffer;
        if (by !== other(me)) return fail(409, 'Es liegt keine Bitte um Zurücknahme vor.');
        // bis vor den letzten Zug des Bittenden zurück (1 oder 2 Halbzüge)
        const n = takebackCount(g, by);
        if (g.moves.length < n) return fail(409, 'Nichts zum Zurücknehmen.');
        if (clockRuns(g)) g.clock = clocks(g, now); // verbrauchte Zeit des Spielers am Zug bleiben abgezogen
        g.moves.splice(-n); g.sans.splice(-n); g.times.splice(-n);
        g.takebackOffer = null; g.drawOffer = null; g.lastMoveAt = now; g.cond = {}; // zurückgenommen: bedingte Züge verfallen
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
        g.drawOffer = me; save(g);
        const oppId = me === 'w' ? g.black : g.white;
        if (g.tc.mode !== 'live' || away(oppId)) push(oppId, { title: 'Remisangebot', body: `${nameOf(user.id)} bietet Remis an`, url: `#/online/${g.id}`, tag: `g-${g.id}` });
        return ok();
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
      const c = /** @type {'w'|'b'} */ (colorOf(g, uid));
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
  return { handle, exportFor, forget, count: () => games.size, activeCount: (uid) => involved(uid).filter((g) => g.status === 'active').length, getGame: (id) => games.get(id) || null, createActive, abortGame, stats, isOnline: (uid) => Date.now() - (lastSeen.get(uid) || 0) < ONLINE_MS, lastSeen: (uid) => lastSeen.get(uid) || 0 };
}
