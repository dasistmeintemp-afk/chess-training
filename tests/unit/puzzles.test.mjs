// Puzzles in Häppchen (js/puzzles.js): Aufteilen nach Wertung, Themen, Laden nur der nötigen Teile.
import './_browser.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THEMES, hasTheme, bucketOf, bucketFile, splitPuzzles, puzzleIndex, loadPuzzleRange, loadPuzzles, puzzlesById, pickRated, markSeen, recentSeen } from '../../js/puzzles.js';

const pz = (id, rating, themes = ['fork']) => ({ id, rating, themes, fen: 'x', moves: [] });

test('Themen: Sammelthemen für Matt', () => {
  assert.equal(hasTheme(pz(1, 1000, ['mateIn2']), 'mate'), true);
  assert.equal(hasTheme(pz(1, 1000, ['mateIn4']), 'mateIn3'), true);
  assert.equal(hasTheme(pz(1, 1000, ['fork']), 'mate'), false);
  assert.equal(hasTheme(pz(1, 1000, ['fork']), 'all'), true);
  assert.ok(THEMES.fork);
});

test('Aufteilen nach Wertung: Teile je 50 Punkte, Verzeichnis mit Anzahl je Thema', () => {
  assert.equal(bucketOf(399), 400, 'sehr leichte in den untersten Teil');
  assert.equal(bucketOf(1475), 1450);
  assert.equal(bucketFile(800), 'data/puzzles-r0800.json');
  const { index, files } = splitPuzzles([pz(1, 1410), pz(2, 1590, ['mateIn1']), pz(3, 1600), pz(4, 350)]);
  assert.deepEqual(index.buckets.map((b) => [b.min, b.max, b.n]), [[400, 449, 1], [1400, 1449, 1], [1550, 1599, 1], [1600, 1649, 1]]);
  assert.equal(index.total, 4);
  assert.equal(index.themes.mate, 1);
  assert.equal(index.themes.fork, 3);
  assert.deepEqual(files['data/puzzles-r1550.json'].map((p) => p.id), [2]);
});

test('Die mitgelieferten Teile passen zu den Quelldateien', () => {
  const all = [...JSON.parse(readFileSync('data/puzzles.json', 'utf8')), ...JSON.parse(readFileSync('data/puzzles-lichess.json', 'utf8'))];
  const { index } = splitPuzzles(all);
  assert.deepEqual(JSON.parse(readFileSync('data/puzzles-index.json', 'utf8')), index);
});

test('Laden: nur die Teile im Wertungsbereich, jeder Teil nur einmal, IDs notfalls über alle', async () => {
  const { index, files } = splitPuzzles([pz(1, 500), pz(2, 900), pz(3, 1450), pz(4, 1500), pz(5, 2100)]);
  const fetched = [];
  globalThis.fetch = /** @type {any} */ (async (u) => {
    fetched.push(u);
    const body = u === 'data/puzzles-index.json' ? index : files[u];
    return new Response(JSON.stringify(body ?? null), { status: body ? 200 : 404 });
  });
  assert.equal((await puzzleIndex()).total, 5);
  const near = await loadPuzzleRange(1300, 1550);
  assert.deepEqual(near.map((p) => p.id), [3, 4]);
  assert.deepEqual(fetched, ['data/puzzles-index.json', 'data/puzzles-r1450.json', 'data/puzzles-r1500.json']);
  await loadPuzzleRange(1400, 1500);
  assert.equal(fetched.length, 3, 'schon geladen');
  assert.deepEqual((await puzzlesById([4, 3])).map((p) => p.id), [4, 3], 'aus geladenen Teilen');
  assert.equal(fetched.length, 3);
  assert.deepEqual((await puzzlesById([5, 1])).map((p) => p.id), [5, 1], 'fehlende: alles laden');
  assert.equal((await loadPuzzles()).length, 5);
  assert.equal(new Set(fetched).size, fetched.length, 'keine doppelten Abrufe');
});

test('Auswahl: nie gespielte zuerst, kürzlich gezeigte und verpatzte nicht sofort wieder', async () => {
  const list = [pz(1, 1000), pz(2, 1010), pz(3, 1020), pz(4, 1030), pz(5, 1500), pz(6, 1510), pz(7, 1520)];
  const load = async (min, max) => list.filter((p) => p.rating >= min && p.rating <= max);
  const first = () => 0;
  // drei nie gespielte in der Nähe
  let r = await pickRated({ rating: 1000, theme: 'all', done: {}, seen: [], load, rnd: first });
  assert.deepEqual([r.puzzle.id, r.tier], [1, 'new']);
  // 1 gelöst, 2 verpatzt, 3 gerade gesehen -> in der Nähe nur noch 4 neu; weiter weg gibt es mehr neue
  r = await pickRated({ rating: 1000, theme: 'all', done: { 1: 1, 2: 0 }, seen: [3], load, rnd: first });
  assert.equal(r.tier, 'new');
  assert.ok([4, 5, 6, 7].includes(r.puzzle.id), 'nie das verpatzte oder das gerade gezeigte');
  // alles gespielt: nicht kürzlich gezeigte vor allen anderen
  const done = Object.fromEntries(list.map((p) => [p.id, 1]));
  r = await pickRated({ rating: 1000, theme: 'all', done, seen: [1, 2, 3, 4, 5, 6], load, rnd: first });
  assert.deepEqual([r.puzzle.id, r.tier], [7, 'unseen']);
  r = await pickRated({ rating: 1000, theme: 'all', done, seen: list.map((p) => p.id), load, rnd: first });
  assert.equal(r.tier, 'any');
  assert.equal(await pickRated({ rating: 1000, theme: 'pin', done: {}, seen: [], load }), null, 'kein Puzzle zum Thema');
});

test('Gezeigte Puzzles werden gemerkt (ohne Doppelte, neueste zuletzt)', () => {
  markSeen(5); markSeen(6); markSeen(5);
  assert.deepEqual(recentSeen().slice(-2), [6, 5]);
});
