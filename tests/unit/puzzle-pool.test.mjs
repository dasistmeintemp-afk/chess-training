// Puzzle-Vorrat in der App (js/puzzles.js): Stapel vom Server, Melden gespielter Puzzles, offline weiter nutzbar,
// Wiederholungen von Server-Puzzles auch ohne Verbindung.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadPool, refillPool, takeFromPool, rememberShown, flushPlayed, anyPuzzlesById, serverPoolStatus } from '../../js/puzzles.js';

const srv = { enabled: true, served: new Set(), played: [], calls: [], fail: false };
const P = (id, rating, themes = ['fork']) => ({ id, rating, themes, fen: '8/8/8/8/8/8/8/K6k w - - 0 1', moves: ['a1a2', 'h1h2'], server: true });
const ALL = Array.from({ length: 200 }, (_, i) => P(900000 + i, 1000 + (i % 40) * 10, i % 2 ? ['fork'] : ['pin']));
globalThis.fetch = /** @type {any} */ (async (url, opts = {}) => {
  if (srv.fail) throw new TypeError('offline');
  const u = new URL(String(url));
  srv.calls.push(u.pathname);
  const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/api/puzzles/status') return json({ enabled: srv.enabled, count: ALL.length, themes: { all: ALL.length } });
  if (u.pathname === '/api/puzzles/next') {
    const r = +u.searchParams.get('rating'); const t = u.searchParams.get('theme'); const n = +u.searchParams.get('n');
    const out = ALL.filter((p) => !srv.served.has(p.id) && (t === 'all' || p.themes.includes(t))).sort((a, b) => Math.abs(a.rating - r) - Math.abs(b.rating - r)).slice(0, n);
    out.forEach((p) => srv.served.add(p.id));
    return json({ puzzles: out });
  }
  if (u.pathname === '/api/puzzles/played') { const ids = JSON.parse(opts.body).ids; srv.played.push(...ids); ids.forEach((x) => srv.served.add(x)); return json({ ok: true }); }
  if (u.pathname === '/api/puzzles/byid') return json({ puzzles: ALL.filter((p) => u.searchParams.get('ids').split(',').map(Number).includes(p.id)) });
  return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sct.sync', JSON.stringify({ server: 'http://srv', token: 'a'.repeat(64), name: 'Kind' }));
  Object.assign(srv, { enabled: true, served: new Set(), played: [], calls: [], fail: false });
});

test('Stapel vom Server: auffüllen, passende nehmen, keine schon gespielten', async () => {
  localStorage.setItem('sct.puzzles', JSON.stringify({ done: { 1: 1, 2: 0 } }));
  await refillPool(1100, 'all');
  assert.deepEqual(srv.played.sort(), [1, 2], 'beim ersten Mal: bisher gespielte gemeldet');
  assert.equal(loadPool().queue.length, 60);
  const want = { rating: 1100, theme: 'fork', done: {}, seen: [] };
  const p = takeFromPool(want);
  assert.ok(p.themes.includes('fork') && Math.abs(p.rating - 1100) <= 60);
  assert.equal(loadPool().queue.some((x) => x.id === p.id), false, 'aus dem Stapel genommen');
  assert.equal(takeFromPool({ ...want, done: Object.fromEntries(ALL.map((x) => [x.id, 1])) }), null, 'gespielte nicht noch einmal');
  // genug da: kein weiterer Abruf
  srv.calls = [];
  await refillPool(1100, 'all');
  assert.ok(!srv.calls.includes('/api/puzzles/next'));
});

test('Offline: Stapel bleibt nutzbar, Gespieltes wird später gemeldet, Wiederholungen aus dem Gerät', async () => {
  await refillPool(1200, 'all');
  srv.fail = true; // ab jetzt keine Verbindung
  const p = takeFromPool({ rating: 1200, theme: 'all', done: {}, seen: [] });
  assert.ok(p, 'offline aus dem Stapel');
  rememberShown(p);
  assert.ok(loadPool().outbox.includes(p.id));
  await refillPool(1200, 'all'); // offline: nichts passiert, kein Fehler
  assert.deepEqual((await anyPuzzlesById([p.id])).map((x) => x.id), [p.id], 'Wiederholung offline aus dem Gerät');
  srv.fail = false;
  await flushPlayed();
  assert.ok(srv.played.includes(p.id), 'später gemeldet');
  assert.equal(loadPool().outbox.length, 0);
});

test('Wiederholung eines unbekannten Server-Puzzles: online vom Server holen; ohne Vorrat oder Anmeldung: nichts', async () => {
  await serverPoolStatus(true);
  assert.deepEqual((await anyPuzzlesById([ALL[5].id])).map((x) => x.id), [ALL[5].id]);
  srv.enabled = false;
  assert.equal((await serverPoolStatus(true)).enabled, false);
  await refillPool(1200, 'all');
  assert.equal(loadPool().queue.length, 0, 'Server ohne Vorrat: nur die Puzzles der App');
  assert.equal(takeFromPool({ rating: 1200, theme: 'all', done: {}, seen: [] }), null);
  localStorage.removeItem('sct.sync');
  assert.equal(await serverPoolStatus(true), null, 'nicht angemeldet');
});
