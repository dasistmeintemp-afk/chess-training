import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { itemOf, buildCandidateRound, judge, cpOf, recordCandidate, finishCandidateRound, candidateStats, foundRate, QUIET_LESSONS, ROUND } from '../../js/candidates.js';

const practice = JSON.parse(readFileSync(new URL('../../data/lesson-practice.json', import.meta.url), 'utf8'));
const puzzles = practice.fork.concat(practice.pin); // taktische Puzzles

test('Stellung nach dem gegnerischen Zug, bester Zug = Lösung; Runde wechselt Taktik und ruhige Meisterstellung', () => {
  const p = practice.fork[0];
  const it = itemOf(p, 'tactic');
  assert.equal(it.best, p.moves[1]);
  assert.notEqual(it.fen, p.fen);
  assert.equal(itemOf({ id: 1, fen: p.fen, moves: [p.moves[0]] }, 'tactic'), null);
  for (const l of QUIET_LESSONS) assert.ok(practice[l]?.length, l);
  let x = 0; const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  const r = buildCandidateRound(puzzles, practice, { rnd });
  assert.equal(r.length, ROUND);
  assert.deepEqual(r.map((i) => i.kind), ['tactic', 'quiet', 'tactic', 'quiet', 'tactic', 'quiet', 'tactic', 'quiet']);
  assert.ok(r.filter((i) => i.kind === 'quiet').every((i) => i.note && i.src?.w));
  assert.equal(new Set(r.map((i) => i.key)).size, r.length);
  // ohne Strategie-Daten nur Taktik; gesehene werden gemieden
  const t = buildCandidateRound(puzzles, {}, { rnd, seen: r.map((i) => i.key) });
  assert.ok(t.every((i) => i.kind === 'tactic'));
  assert.ok(t.every((i) => !r.some((j) => j.key === i.key)));
});

test('Bewertung der Kandidaten und Statistik', () => {
  assert.equal(cpOf({ cp: 35 }), 35);
  assert.ok(cpOf({ mate: 2 }) > 9000 && cpOf({ mate: -1 }) < -9000);
  const res = judge([{ uci: 'e2e4', cp: 80 }, { uci: 'd2d4', cp: 60 }, { uci: 'g1f3', cp: 0 }, { uci: 'a2a4', cp: -300 }], 'e2e4', 80);
  assert.deepEqual(res.map((r) => r.grade), ['best', 'best', 'good', 'bad']);
  assert.equal(res[3].loss, 380);
  for (let k = 0; k < 10; k++) recordCandidate({ found: k % 2 === 0, chosen: k % 4 === 0 });
  finishCandidateRound();
  const s = candidateStats();
  assert.equal(s.items, 10); assert.equal(s.found, 5); assert.equal(s.chosen, 3); assert.equal(s.rounds, 1);
  assert.equal(foundRate(s), 50);
});
