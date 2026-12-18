// Puzzles in Häppchen (js/puzzles.js): Aufteilen nach Wertung, Themen, Laden nur der nötigen Teile.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THEMES, hasTheme, bucketOf, bucketFile, splitPuzzles, puzzleIndex, loadPuzzleRange, loadPuzzles, puzzlesById } from '../../js/puzzles.js';

const pz = (id, rating, themes = ['fork']) => ({ id, rating, themes, fen: 'x', moves: [] });

test('Themen: Sammelthemen für Matt', () => {
  assert.equal(hasTheme(pz(1, 1000, ['mateIn2']), 'mate'), true);
  assert.equal(hasTheme(pz(1, 1000, ['mateIn4']), 'mateIn3'), true);
  assert.equal(hasTheme(pz(1, 1000, ['fork']), 'mate'), false);
  assert.equal(hasTheme(pz(1, 1000, ['fork']), 'all'), true);
  assert.ok(THEMES.fork);
});

test('Aufteilen nach Wertung: Teile je 200 Punkte, Verzeichnis mit Anzahl je Thema', () => {
  assert.equal(bucketOf(399), 400, 'sehr leichte in den untersten Teil');
  assert.equal(bucketOf(1450), 1400);
  assert.equal(bucketFile(800), 'data/puzzles-r0800.json');
  const { index, files } = splitPuzzles([pz(1, 1410), pz(2, 1590, ['mateIn1']), pz(3, 1600), pz(4, 350)]);
  assert.deepEqual(index.buckets.map((b) => [b.min, b.max, b.n]), [[400, 599, 1], [1400, 1599, 2], [1600, 1799, 1]]);
  assert.equal(index.total, 4);
  assert.equal(index.themes.mate, 1);
  assert.equal(index.themes.fork, 3);
  assert.deepEqual(files['data/puzzles-r1400.json'].map((p) => p.id), [1, 2]);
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
  assert.deepEqual(fetched, ['data/puzzles-index.json', 'data/puzzles-r1400.json']);
  await loadPuzzleRange(1400, 1500);
  assert.equal(fetched.length, 2, 'schon geladen');
  assert.deepEqual((await puzzlesById([4, 3])).map((p) => p.id), [4, 3], 'aus geladenen Teilen');
  assert.equal(fetched.length, 2);
  assert.deepEqual((await puzzlesById([5, 1])).map((p) => p.id), [5, 1], 'fehlende: alles laden');
  assert.equal((await loadPuzzles()).length, 5);
  assert.equal(new Set(fetched).size, fetched.length, 'keine doppelten Abrufe');
});
