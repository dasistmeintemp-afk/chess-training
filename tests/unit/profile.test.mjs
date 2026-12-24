// Spielerprofil (js/profile.js): Bereiche aus Partien und Übungen, Stärken/Schwächen, Fokus-Blöcke, Wochenverlauf.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { computeProfile, focusBlocks, trackProfile } from '../../js/profile.js';
import { todaySession } from '../../js/leitplan.js';
import { store } from '../../js/storage.js';

beforeEach(() => localStorage.clear());
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// 20 Halbzüge Eröffnung (Springer hin und her); Weiß macht in der Eröffnung keine Fehler, lässt aber Figuren hängen
const MOVES = ['e2e4', 'e7e5', ...Array.from({ length: 6 }, () => ['g1f3', 'g8f6', 'f3g1', 'f6g8']).flat()].slice(0, 22);
const game = (k, motifAt = {}) => ({
  id: `g${k}`, startFen: START, moves: MOVES, userColor: 'w', result: '0-1', startedAt: k,
  analysis: { v: 2, evals: [], moves: MOVES.map((_, i) => ({ color: i % 2 ? 'b' : 'w', cls: motifAt[i] ? 'blunder' : 'good', accuracy: motifAt[i] ? 20 : 95, motif: motifAt[i] || undefined })) },
});

test('ohne Daten: keine Bewertung, keine Fokus-Blöcke', () => {
  const p = computeProfile([]);
  assert.ok(p.areas.every((a) => a.score == null && a.level == null));
  assert.deepEqual([p.strengths, p.weaknesses], [[], []]);
  assert.deepEqual(focusBlocks(p, 60), []);
});

test('Wachsamkeit schwach (hängende Figuren), Eröffnung trotzdem sauber -> passende Stärken und Schwächen', () => {
  const games = Array.from({ length: 6 }, (_, k) => game(k, { 10: 'hanging', 14: 'hanging' }));
  const p = computeProfile(games);
  const by = Object.fromEntries(p.areas.map((a) => [a.id, a]));
  assert.equal(by.vigilance.score, 20, '2 hängende Figuren je Partie');
  assert.equal(by.vigilance.level, 'ausbaufähig');
  assert.match(by.vigilance.reasons[0], /2,0 hängende Figuren/);
  assert.equal(by.endgame.score, null, 'kein Endspiel gespielt');
  assert.ok(p.weaknesses.some((a) => a.id === 'vigilance'));
  assert.ok(!p.strengths.some((a) => a.id === 'vigilance'));
  // Fokus-Block: „Was droht?“ – erledigt nach 5 Aufgaben heute
  const [b] = focusBlocks(p, 40, { threat: 5 });
  assert.deepEqual([b.id, b.href, b.have >= b.need], ['focus-vigilance', '#/threats', true]);
  // Sicherheits-Check fließt ein
  localStorage.setItem('sct.safetycheck', JSON.stringify({ n: 20, correct: 18, refuted: 5, recent: '1111111111111111111111111111111111111111' }));
  assert.equal(computeProfile(games).areas.find((a) => a.id === 'vigilance').score, 60, 'Mittel aus 20 (Partien) und 100 (Checks)');
});

test('Leitplan: Schwäche bekommt einen eigenen Block in der Einheit; Wochenverlauf', () => {
  for (const g of Array.from({ length: 6 }, (_, k) => game(k, { 10: 'hanging', 14: 'hanging' }))) store.saveGame(g);
  const ids = todaySession({ minutes: 40 }).map((b) => b.id);
  assert.ok(ids.includes('focus-vigilance'));
  const p = computeProfile(store.games());
  assert.equal(trackProfile(p, '2026-12-14').vigilance, null, 'erste Woche: kein Vergleich');
  const p2 = { ...p, areas: p.areas.map((a) => (a.id === 'vigilance' ? { ...a, score: 35 } : a)) };
  assert.equal(trackProfile(p2, '2026-12-21').vigilance, 15, 'besser als in der Vorwoche');
});
