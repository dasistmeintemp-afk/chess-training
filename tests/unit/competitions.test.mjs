// Tagespuzzle und Puzzle-Duell in der App (js/competitions.js): Auswahl nach Datum, erster Versuch zählt,
// Serie, Ergebnisse offline merken und später melden.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dailyPuzzle, dayKey, saveDailyResult, dailyResult, dailyStreak, flushCompetitions, cacheDuel, submitDuelResult, pendingDuelResult, loadDuel, rankResults } from '../../js/competitions.js';
import { __test } from '../../js/sync.js';

const srv = { fail: false, daily: [], duel: [], status: 200 };
globalThis.fetch = /** @type {any} */ (async (url, opts = {}) => {
  if (srv.fail) throw new TypeError('offline');
  const u = new URL(String(url));
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/api/daily' && opts.method === 'POST') { srv.daily.push(JSON.parse(opts.body)); return json({ ok: true }); }
  const m = /^\/api\/duels\/(\w+)(\/result)?$/.exec(u.pathname);
  if (m && m[2]) { if (srv.status !== 200) return json({ error: 'vorbei' }, srv.status); srv.duel.push(JSON.parse(opts.body)); return json({ id: m[1], created: 1, results: [{ name: 'Kind', me: true, ...JSON.parse(opts.body) }], played: true }); }
  if (m) return json({ id: m[1], created: 2, puzzles: [{ id: 1 }], results: [] });
  return json({}, 404);
});

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('sct.sync', JSON.stringify({ server: 'http://srv', token: 'a'.repeat(64), name: 'Kind' }));
  Object.assign(srv, { fail: false, daily: [], duel: [], status: 200 });
});

const P = (id, rating) => ({ id, rating, fen: 'x', moves: ['a', 'b'], themes: [] });
const LIST = Array.from({ length: 300 }, (_, i) => P(100000 + i * 7, 900 + (i % 70) * 10));

test('Tagespuzzle: für alle dasselbe, unabhängig von der Reihenfolge, jeden Tag ein anderes, nur im Bereich', async () => {
  const a = await dailyPuzzle('2026-12-19', async () => LIST);
  const b = await dailyPuzzle('2026-12-19', async () => LIST.slice().reverse());
  assert.equal(a.id, b.id);
  assert.ok(a.rating >= 1000 && a.rating <= 1449);
  const days = new Set();
  for (let d = 1; d <= 20; d++) days.add((await dailyPuzzle(`2026-11-${String(d).padStart(2, '0')}`, async () => LIST)).id);
  assert.ok(days.size >= 15, 'verschiedene Tage, verschiedene Puzzles');
  assert.equal(await dailyPuzzle('2026-12-19', async () => []), null);
  assert.match(dayKey(new Date(2026, 0, 5)), /^2026-01-05$/);
});

test('Tagespuzzle: erster Versuch zählt, offline gemerkt und später gemeldet, Serie', async () => {
  const today = dayKey();
  srv.fail = true;
  await saveDailyResult(today, { id: 5, ok: true, ms: 12345 });
  await saveDailyResult(today, { id: 5, ok: false, ms: 1 });
  assert.deepEqual([dailyResult(today).ok, dailyResult(today).ms, !!dailyResult(today).sent], [true, 12345, false]);
  srv.fail = false;
  await flushCompetitions();
  assert.deepEqual(srv.daily, [{ day: today, id: 5, ok: true, ms: 12345 }]);
  assert.equal(dailyResult(today).sent, true);
  await flushCompetitions();
  assert.equal(srv.daily.length, 1, 'nicht doppelt melden');
  // Serie: gestern und vorgestern gelöst, heute auch
  const all = JSON.parse(localStorage.getItem('sct.daily'));
  const d = new Date(); d.setDate(d.getDate() - 1); all[dayKey(d)] = { ok: true, sent: true };
  d.setDate(d.getDate() - 1); all[dayKey(d)] = { ok: true, sent: true };
  localStorage.setItem('sct.daily', JSON.stringify(all));
  assert.equal(dailyStreak(), 3);
});

test('Puzzle-Duell: Ergebnis offline merken, später melden; abgelaufene Duelle verwerfen', async () => {
  cacheDuel({ id: 'd1', created: 1, results: [{ name: 'Papa', solved: 5, errors: 0, ms: 1 }] });
  srv.fail = true;
  const local = await submitDuelResult('d1', { solved: 8, errors: 1, ms: 170000 });
  assert.equal(local.played, true);
  assert.deepEqual(rankResults(local.results).map((r) => r.solved), [8, 5]);
  assert.ok(pendingDuelResult('d1'));
  assert.equal((await loadDuel('d1')).id, 'd1', 'offline: das gemerkte Duell');
  srv.fail = false;
  await flushCompetitions();
  assert.deepEqual(srv.duel, [{ solved: 8, errors: 1, ms: 170000 }]);
  assert.equal(pendingDuelResult('d1'), null);
  srv.status = 409;
  srv.fail = true; await submitDuelResult('d2', { solved: 1, errors: 3, ms: 9 }); srv.fail = false;
  await flushCompetitions();
  assert.equal(pendingDuelResult('d2'), null, 'vorbei: nicht ewig erneut versuchen');
  assert.equal((await loadDuel('d3')).puzzles.length, 1);
});

test('Sync: beim Tagespuzzle gewinnt der frühere Versuch', () => {
  const l = { '2026-12-19': { id: 1, ok: false, ms: 5, at: 200, sent: true } };
  const r = { '2026-12-19': { id: 1, ok: true, ms: 9, at: 100 }, '2026-12-18': { id: 2, ok: true, ms: 3, at: 50 } };
  const out = __test.MERGERS['sct.daily'](l, r);
  assert.deepEqual(out['2026-12-19'], { id: 1, ok: true, ms: 9, at: 100, sent: true });
  assert.ok(out['2026-12-18']);
});
