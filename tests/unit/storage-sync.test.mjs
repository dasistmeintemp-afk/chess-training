// Lokaler Speicher (js/storage.js) und Synchronisierung (js/sync.js) in einer nachgebauten Browser-Umgebung
// mit einem Sync-Server im Arbeitsspeicher (gleiches Verhalten wie /api/sync: Revisionen, 304, 409).
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initStorage, readJSON, safeSetItem, store, localDay, DEFAULT_SETTINGS } from '../../js/storage.js';
import { login, logout, syncNow, syncState, computeSummary, weekStartDay } from '../../js/sync.js';

// ---------- Sync-Server im Arbeitsspeicher ----------
const server = { rev: 0, data: null, puts: 0, conflictOnce: false, expired: false };
const json = (status, obj, headers = {}) => new Response(obj === undefined ? null : JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...headers } });
globalThis.fetch = async (url, opts = {}) => {
  const path = new URL(String(url)).pathname;
  const method = opts.method || 'GET';
  const body = opts.body ? JSON.parse(String(opts.body)) : null;
  if (path === '/api/login') return json(200, { token: 'a'.repeat(64), name: body.name });
  if (path === '/api/logout') return json(200, { ok: true });
  if (path !== '/api/sync') return json(404, { error: 'Unbekannt' });
  if (server.expired) return json(401, { error: 'Nicht angemeldet.' });
  if (method === 'GET') {
    if (opts.headers?.['If-None-Match'] === `"${server.rev}"`) return new Response(null, { status: 304 });
    return json(200, { rev: server.rev, data: server.data, updated: 0 });
  }
  if (server.conflictOnce) { server.conflictOnce = false; server.rev++; return json(409, { error: 'Veraltet', rev: server.rev }); }
  if (body.baseRev !== server.rev) return json(409, { error: 'Veraltet', rev: server.rev });
  server.rev++; server.data = body.data; server.puts++;
  return json(200, { rev: server.rev });
};

beforeEach(async () => {
  localStorage.clear(); localStorage.quota = Infinity;
  Object.assign(server, { rev: 0, data: null, puts: 0, conflictOnce: false, expired: false });
  await store.resetAll();
  await initStorage();
});

const game = (id, startedAt, extra = {}) => ({ id, startedAt, startFen: 'x', moves: [], sans: [], userColor: 'w', result: '1-0', ...extra });

test('Gespeicherte Daten robust lesen: falsche Form oder kaputtes JSON -> Standardwert', () => {
  localStorage.setItem('k', '{"a":1}');
  assert.deepEqual(readJSON('k', {}), { a: 1 });
  assert.deepEqual(readJSON('k', []), [], 'Objekt statt Liste');
  localStorage.setItem('k', '{kaputt');
  assert.equal(readJSON('k', 5), 5);
  localStorage.setItem('k', '"text"');
  assert.equal(readJSON('k', 5), 5, 'Text statt Zahl');
  assert.equal(readJSON('fehlt', null), null);
});

test('Voller Speicher: erst die Sync-Basis opfern, sonst melden', () => {
  let full = 0;
  globalThis.self.addEventListener('storage-full', () => { full++; });
  localStorage.setItem('sct.syncbase', 'x'.repeat(500));
  localStorage.quota = 600;
  assert.equal(safeSetItem('sct.a', 'y'.repeat(200)), true, 'Platz durch die Sync-Basis');
  assert.equal(localStorage.getItem('sct.syncbase'), null);
  assert.equal(safeSetItem('sct.b', 'z'.repeat(1000)), false);
  assert.equal(full, 1);
});

test('Einstellungen, Wertung, Puzzles, laufende Partie', () => {
  assert.deepEqual(store.settings(), DEFAULT_SETTINGS);
  store.saveSettings({ ...store.settings(), sound: false });
  assert.equal(store.settings().sound, false);
  assert.equal(store.settings().theme, DEFAULT_SETTINGS.theme, 'fehlende Werte aus den Standards');

  assert.equal(store.playerRating().r, 800);
  const rc = store.updatePlayerRating(800, 1, 'g1');
  assert.deepEqual(rc, { delta: 24, rating: 824 }, 'anfangs K = 48');
  assert.equal(store.playerRating().history.length, 1);

  localStorage.setItem('sct.puzzles', JSON.stringify({ rating: 'kaputt', done: [] }));
  const ps = store.puzzleState();
  assert.equal(ps.rating, 800);
  assert.deepEqual(ps.done, {});

  assert.equal(store.currentGame(), null);
  store.saveCurrentGame({ id: 'c', moves: ['e2e4'] });
  assert.deepEqual(store.currentGame().moves, ['e2e4']);
  localStorage.setItem('sct.current', JSON.stringify({ moves: 'kaputt' }));
  assert.equal(store.currentGame(), null, 'ungültige laufende Partie wird ignoriert');
  store.clearCurrentGame();
});

test('Partien: neueste zuerst, Löschung wird gemerkt, Ersetzen nach der Synchronisierung', async () => {
  store.saveGame(game('a', 1)); store.saveGame(game('b', 3)); store.saveGame(game('c', 2));
  assert.deepEqual(store.games().map((g) => g.id), ['b', 'c', 'a']);
  store.saveGame({ ...game('c', 2), result: '0-1' });
  assert.equal(store.game('c').result, '0-1');
  store.deleteGame('a');
  assert.deepEqual(readJSON('sct.deleted', []), ['a']);
  await store.replaceGames([game('x', 9)]);
  assert.deepEqual(store.games().map((g) => g.id), ['x']);
  assert.ok(JSON.parse(localStorage.getItem('sct.games')).length === 1, 'ohne IndexedDB im localStorage');
});

test('Aktivität und Tages-Serie', () => {
  assert.equal(store.streak(), 0);
  store.logActivity('puzzle'); store.logActivity('puzzle');
  assert.equal(store.activity()[localDay()].puzzle, 2);
  const y = new Date(); y.setDate(y.getDate() - 1);
  const a = store.activity(); a[localDay(y)] = { game: 1 };
  localStorage.setItem('sct.activity', JSON.stringify(a));
  assert.equal(store.streak(), 2);
});

test('Sicherung exportieren und wieder einspielen', async () => {
  store.saveSettings({ ...store.settings(), coords: false });
  store.saveGame(game('g1', 5));
  const backup = store.exportAll();
  await store.resetAll();
  assert.equal(store.games().length, 0);
  assert.equal(store.settings().coords, true);
  await store.importAll(backup);
  assert.equal(store.settings().coords, false);
  assert.deepEqual(store.games().map((g) => g.id), ['g1']);
  await assert.rejects(store.importAll('{"app":"anders"}'), /Keine gültige Sicherungsdatei/);
});

test('Synchronisierung: Anmelden lädt hoch, Änderungen beider Seiten werden zusammengeführt', async () => {
  store.saveGame(game('lokal', 1));
  store.logActivity('puzzle');
  await login('http://srv/', 'Anna', 'geheim123');
  const st = syncState();
  assert.equal(st.name, 'Anna');
  assert.equal(st.server, 'http://srv');
  assert.equal(server.rev, 1);
  assert.deepEqual(server.data.games.map((g) => g.id), ['lokal']);
  assert.equal(server.data.summary.weekPuzzles >= 1, true, 'Zusammenfassung für die Rangliste');
  assert.equal('sct.settings' in server.data.kv, false, 'Geräte-Einstellungen bleiben lokal');

  // Nichts geändert: 304, kein Hochladen
  const puts = server.puts;
  assert.deepEqual(await syncNow(), { changed: false });
  assert.equal(server.puts, puts);

  // Anderes Gerät hat eine Partie und Lektionen hochgeladen
  server.data = { ...server.data, games: [...server.data.games, game('remote', 7)], kv: { ...server.data.kv, 'sct.lessons': { l1: { done: true } } } };
  server.rev++;
  store.saveGame(game('neu-lokal', 4));
  const r = await syncNow();
  assert.equal(r.changed, true);
  assert.deepEqual(store.games().map((g) => g.id).sort(), ['lokal', 'neu-lokal', 'remote']);
  assert.deepEqual(readJSON('sct.lessons', {}), { l1: { done: true } });
  assert.deepEqual(server.data.games.map((g) => g.id).sort(), ['lokal', 'neu-lokal', 'remote'], 'beide Seiten vereint');
});

test('Synchronisierung: Konflikt wird neu zusammengeführt, abgelaufene Anmeldung abgemeldet', async () => {
  await login('http://srv', 'Ben', 'geheim123');
  store.logActivity('game');
  server.conflictOnce = true;
  await syncNow();
  assert.equal(syncState().rev, server.rev, 'nach 409 erneut geladen und hochgeladen');

  server.expired = true;
  await assert.rejects(syncNow(), /Anmeldung abgelaufen/);
  assert.equal(syncState().token, undefined);
  server.expired = false;

  await login('http://srv', 'Ben', 'geheim123');
  await logout();
  assert.equal(syncState().token, undefined);
  assert.equal(localStorage.getItem('sct.syncbase'), null);
  assert.deepEqual(await syncNow(), { changed: false }, 'abgemeldet: nichts zu tun');
});

test('Zusammenfassung und Wochenbeginn', () => {
  assert.equal(weekStartDay(new Date(2026, 11, 18)), '2026-12-14', 'Freitag -> Montag');
  assert.equal(weekStartDay(new Date(2026, 11, 14)), '2026-12-14');
  store.logActivity('puzzle');
  const s = computeSummary();
  assert.equal(s.streak, 1);
  assert.equal(s.lastActiveDay, localDay());
  assert.equal(s.shareProgress, true);
  assert.equal(s.recent.length, 14);
  store.saveSettings({ ...store.settings(), shareProgress: false });
  assert.equal(computeSummary().shareProgress, false);
  assert.equal(computeSummary().recent, undefined, 'ohne Freigabe keine Details');
});
