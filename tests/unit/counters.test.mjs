// Konter-Training: Aufbau und Legalität aller Linien (die Engine-Prüfung macht tools/check-counters.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { COUNTERS, COUNTER_GROUPS, counterStats } from '../../js/counters.js';
import { LINES, getLine, detectOpening } from '../../js/openings.js';

test('jede Konter-Linie ist vollständig, legal und endet mit einem eigenen Zug', () => {
  const ids = new Set(); const groups = new Set(COUNTER_GROUPS.map(([g]) => g));
  assert.ok(COUNTERS.length >= 50, `nur ${COUNTERS.length} Eröffnungen`);
  for (const c of COUNTERS) {
    assert.ok(c.id.startsWith('k-') && !ids.has(c.id), `id ${c.id}`); ids.add(c.id);
    assert.ok(!LINES.some((l) => l.id === c.id), `id ${c.id} kollidiert mit Eröffnungen`);
    assert.ok(groups.has(c.group), `${c.id}: Gruppe ${c.group}`);
    assert.ok(['w', 'b'].includes(c.side) && c.by !== c.side, `${c.id}: Seiten`);
    for (const f of ['name', 'eco', 'summary', 'plan']) assert.ok(c[f], `${c.id}: ${f} fehlt`);
    assert.ok(c.pros.length && c.cons.length, `${c.id}: Vor-/Nachteile`);
    assert.ok(c.key >= 1 && c.key <= c.moves.length, `${c.id}: key`);
    const ch = new Chess();
    for (const [san, expl] of c.moves) { assert.ok(expl, `${c.id}: Erklärung zu ${san}`); ch.move(san); }
    const lastMover = c.moves.length % 2 === 1 ? 'w' : 'b';
    assert.equal(lastMover, c.side, `${c.id}: letzter Zug sollte deiner sein`);
    assert.equal(getLine(c.id), c, 'Trainer findet die Linie');
  }
});

test('Erkennung in eigenen Partien und Eröffnungsname', () => {
  const g = { userColor: 'b', result: '0-1', sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'Bxf7+', 'Kxf7', 'Nxe5+'] };
  const st = counterStats([g]);
  assert.deepEqual(st['k-jerome'], { games: 1, points: 1 });
  assert.equal(detectOpening(['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6']), 'Stafford-Gambit');
});
