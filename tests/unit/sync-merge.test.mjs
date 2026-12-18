// Zusammenführung bei der Synchronisierung (js/sync.js): Basis / lokal / Server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deepMerge, __test } from '../../js/sync.js';

const { mergeKV, mergeGames, MERGERS } = __test;

test('nur eine Seite geändert: diese gewinnt', () => {
  const base = { 'sct.x': { a: 1 } };
  assert.deepEqual(mergeKV(base, { 'sct.x': { a: 2 } }, base), { 'sct.x': { a: 2 } });
  assert.deepEqual(mergeKV(base, base, { 'sct.x': { a: 3 } }), { 'sct.x': { a: 3 } });
});

test('Löschungen werden übernommen, neue Schlüssel nicht verworfen', () => {
  const base = { 'sct.a': 1, 'sct.b': 2 };
  // lokal gelöscht, Server unverändert -> gelöscht
  assert.deepEqual(mergeKV(base, { 'sct.b': 2 }, base), { 'sct.b': 2 });
  // auf dem Server neu -> übernommen
  assert.deepEqual(mergeKV({}, {}, { 'sct.c': 5 }), { 'sct.c': 5 });
});

test('beide geändert: Lektionen vereinigt, „erledigt“ gewinnt', () => {
  const base = { 'sct.lessons': { fork: { done: false } } };
  const local = { 'sct.lessons': { fork: { done: true } } };
  const remote = { 'sct.lessons': { fork: { done: false }, pin: { done: true } } };
  assert.deepEqual(mergeKV(base, local, remote)['sct.lessons'], { fork: { done: true }, pin: { done: true } });
});

test('Puzzles: gelöste vereinigt, Wertung vom zuletzt aktiven Gerät', () => {
  const l = { rating: 900, history: [{ t: 1, r: 900 }], done: { 1: 1, 2: 0 }, best: 3, learnMode: true };
  const r = { rating: 1010, history: [{ t: 5, r: 1010 }], done: { 2: 1, 3: 1 }, best: 5 };
  const m = MERGERS['sct.puzzles'](l, r);
  assert.equal(m.rating, 1010);
  assert.deepEqual(m.done, { 1: 1, 2: 1, 3: 1 });
  assert.equal(m.best, 5);
  assert.deepEqual(m.history.map((x) => x.t), [1, 5]);
  assert.equal(m.learnMode, true); // Geräteeinstellung bleibt lokal
});

test('Tagesaktivität: Maximum je Tag und Art (nie doppelt)', () => {
  const m = MERGERS['sct.activity']({ '2026-12-01': { puzzle: 3 } }, { '2026-12-01': { puzzle: 5, game: 1 }, '2026-12-02': { lesson: 1 } });
  assert.deepEqual(m, { '2026-12-01': { puzzle: 5, game: 1 }, '2026-12-02': { lesson: 1 } });
});

test('Spielstärke: Seite mit mehr gewerteten Partien', () => {
  const m = MERGERS['sct.rating']({ r: 900, games: 3, history: [{ t: 1 }] }, { r: 1100, games: 7, history: [{ t: 2 }] });
  assert.equal(m.r, 1100);
  assert.equal(m.games, 7);
});

test('Partien: vereinigt, gelöschte bleiben gelöscht, vollständigere gewinnt', () => {
  const games = mergeGames(
    [{ id: 'a', moves: [] }, { id: 'b', moves: ['e2e4'], analysis: { x: 1 } }],
    [{ id: 'b', moves: ['e2e4'] }, { id: 'c', moves: [] }, { id: 'd', moves: [] }],
    ['d'],
  );
  assert.deepEqual(games.map((g) => g.id).sort(), ['a', 'b', 'c']);
  assert.ok(games.find((g) => g.id === 'b').analysis, 'Partie mit Analyse bleibt erhalten');
});

test('deepMerge: Listen mit id werden je Eintrag zusammengeführt', () => {
  const m = deepMerge([{ id: 1, due: 5 }, { id: 2, due: 1 }], [{ id: 1, due: 9 }, { id: 3, due: 2 }]);
  assert.deepEqual(m.map((x) => [x.id, x.due]), [[1, 9], [2, 1], [3, 2]]);
});

test('zuletzt gezeigte Puzzles: beide Geräte vereint', () => {
  const merged = MERGERS['sct.puzzleseen']([1, 2, 3], [3, 4]);
  assert.deepEqual([...merged].sort(), [1, 2, 3, 4]);
});
