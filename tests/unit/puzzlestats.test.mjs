// Stärken und Schwächen bei Puzzles (js/puzzlestats.js): zählen, nachtragen, glätten, Schwäche wählen, synchronisieren.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { recordThemeResult, themeStats, backfillThemeStats, rankThemes, weakThemes, pickWeakTheme, MIN_N } from '../../js/puzzlestats.js';
import { __test } from '../../js/sync.js';

beforeEach(() => localStorage.clear());
const P = (id, themes, rating = 1000) => ({ id, themes, rating });

test('Ergebnisse je Thema zählen (Matt in 4/5 zählt als „Matt in 3+“, Phasen außer Endspiel nicht)', () => {
  recordThemeResult(P(1, ['fork', 'middlegame']), true);
  recordThemeResult(P(2, ['fork', 'mateIn4']), false);
  const t = themeStats().themes;
  assert.deepEqual(t.fork, { n: 2, ok: 1, recent: '10' });
  assert.deepEqual(t.mateIn3, { n: 1, ok: 0, recent: '0' });
  assert.equal(t.middlegame, undefined);
});

test('Schwächen: erst ab genug Versuchen, geglättet zum eigenen Schnitt, schwächste zuerst', () => {
  const themes = {
    fork: { n: 30, ok: 12, recent: '' },     // 40 %
    pin: { n: 30, ok: 27, recent: '' },      // 90 %
    skewer: { n: 30, ok: 21, recent: '' },   // 70 %
    backRank: { n: MIN_N - 1, ok: 0, recent: '' }, // zu wenig
    hanging: { n: 6, ok: 3, recent: '' },    // 50 % aus wenigen Versuchen
  };
  const r = rankThemes(themes);
  assert.deepEqual(r.map((x) => x.theme), ['fork', 'hanging', 'skewer', 'pin']);
  assert.equal(r[0].weak, true);
  assert.equal(r.at(-1).strong, true);
  assert.ok(r[1].score > r[0].score, 'wenige Versuche zählen weniger stark');
  assert.deepEqual(weakThemes(themes).map((x) => x.theme), ['fork', 'hanging']);
  assert.equal(pickWeakTheme(() => 0, themes), 'fork');
  assert.equal(pickWeakTheme(() => 0.99, themes), 'hanging');
  assert.equal(pickWeakTheme(() => 0.5, {}), null, 'ohne Daten keine Schwäche');
});

test('Nachtragen: bisher gespielte Puzzles einmalig, schon gezählte bleiben dazu', async () => {
  recordThemeResult(P(9, ['pin']), true);
  const parts = [P(1, ['fork'], 900), P(2, ['fork'], 950), P(3, ['pin'], 1000), P(4, ['skewer'], 3000)];
  let asked = null;
  const did = await backfillThemeStats({ done: { 1: 1, 2: 0, 3: 0, 4: 1 }, history: [{ r: 900 }, { r: 1100 }], rating: 1000 }, async (min, max) => { asked = [min, max]; return parts.filter((p) => p.rating >= min && p.rating <= max); });
  assert.equal(did, true);
  assert.deepEqual(asked, [500, 1500], 'nur die Teile rund um die bisherigen Wertungen');
  const t = themeStats().themes;
  assert.deepEqual([t.fork.n, t.fork.ok, t.pin.n, t.pin.ok, t.skewer], [2, 1, 2, 1, undefined]);
  assert.equal(await backfillThemeStats({ done: { 1: 1 }, history: [], rating: 1000 }, async () => parts), false, 'nur einmal');
});

test('Sync: je Thema die Seite mit mehr Versuchen', () => {
  const l = { themes: { fork: { n: 10, ok: 5, recent: 'a' }, pin: { n: 2, ok: 1, recent: 'b' } }, backfilled: true };
  const r = { themes: { fork: { n: 8, ok: 8, recent: 'c' }, pin: { n: 4, ok: 0, recent: 'd' } } };
  const out = __test.MERGERS['sct.puzzlethemes'](l, r);
  assert.deepEqual([out.themes.fork.recent, out.themes.pin.recent, out.backfilled], ['a', 'd', true]);
});
