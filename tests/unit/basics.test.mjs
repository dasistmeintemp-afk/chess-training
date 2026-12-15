// Kurs „Schach von null“: Aufbau, lösbare Sterne-Aufgaben, legale Aufgaben, Bauernspiel, Stufe „Neuling“.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { RULE_LESSONS, RULES_CATEGORY } from '../../js/basics.js';
import { LESSONS, getLesson } from '../../js/lessons.js';
import { freeDests, applyFree, minMoves, destsFrom, attackedByBlack, pawnStart, pawnMoves, pawnApply, pawnWinner, pawnAi } from '../../js/freeboard.js';

test('Regelkurs: jede Lektion ist vollständig, jede Aufgabe lösbar', () => {
  assert.equal(RULES_CATEGORY.id, 'rules');
  const ids = new Set();
  for (const l of RULE_LESSONS) {
    assert.ok(!ids.has(l.id) && !LESSONS.some((x) => x.id === l.id), `id ${l.id}`); ids.add(l.id);
    assert.equal(l.cat, 'rules');
    assert.equal(getLesson(l.id), l);
    for (const [i, st] of l.steps.entries()) {
      const where = `${l.id} #${i + 1}`;
      if (st.stars) {
        assert.ok(st.hint && st.explain, `${where}: Tipp/Erklärung`);
        assert.ok((st.targets || []).length || st.capture, `${where}: kein Ziel`);
        assert.ok(minMoves(st) > 0, `${where}: unlösbar`);
      } else if (st.task) {
        const c = new Chess(st.fen);
        for (const san of st.solution) c.move(san);
        assert.ok(st.hint && st.explain, `${where}: Tipp/Erklärung`);
      } else if (st.quiz) {
        assert.ok(st.answer >= 0 && st.answer < st.options.length, `${where}: Antwort`);
      } else if (!st.game) {
        assert.ok(st.text, `${where}: Text`);
      }
    }
  }
});

test('freies Brett: Turm blockiert, Springer springt, König meidet angegriffene Felder, Umwandlung', () => {
  assert.deepEqual(destsFrom({ a1: 'R', a3: 'P' }, 'a1').sort(), ['a2', 'b1', 'c1', 'd1', 'e1', 'f1', 'g1', 'h1'].sort());
  assert.ok(destsFrom({ a1: 'R', a3: 'p' }, 'a1').includes('a3'));
  assert.deepEqual(destsFrom({ g1: 'N', f2: 'P', g2: 'P', h2: 'P' }, 'g1').sort(), ['e2', 'f3', 'h3']);
  const kd = destsFrom({ e1: 'K', a2: 'r' }, 'e1', { safe: true });
  assert.ok(!kd.includes('e2') && kd.includes('d1'));
  assert.ok(attackedByBlack({ a2: 'r' }).has('h2'));
  assert.deepEqual(destsFrom({ e2: 'P', d3: 'p' }, 'e2').sort(), ['d3', 'e3', 'e4']);
  assert.equal(applyFree({ b7: 'P' }, 'b7', 'b8').pieces.b8, 'Q');
  assert.equal(freeDests({ a1: 'R', b1: 'N' }, { only: 'R' }).has('b1'), false);
});

test('Bauernspiel: Züge, Sieg durch Durchbruch, Computer zieht legal und nimmt einen Sieg mit', () => {
  const start = pawnStart();
  assert.equal(pawnMoves(start, 'w').length, 16);
  assert.equal(pawnWinner(pawnApply({ a7: 'P', h2: 'p' }, ['a7', 'a8']), 'w'), 'w');
  // Schwarz kann sofort durchbrechen
  const m = pawnAi({ c2: 'p', h2: 'P', a5: 'P' }, 'b');
  assert.deepEqual(m, ['c2', 'c1']);
  // ganze Partie Computer gegen Computer endet
  let p = start; let turn = 'w'; let winner = null;
  for (let i = 0; i < 200 && !winner; i++) {
    const mv = pawnAi(p, turn, { level: 1 });
    assert.ok(pawnMoves(p, turn).some(([a, b]) => a === mv[0] && b === mv[1]));
    p = pawnApply(p, mv); winner = pawnWinner(p, turn); turn = turn === 'w' ? 'b' : 'w';
  }
  assert.ok(winner);
});
