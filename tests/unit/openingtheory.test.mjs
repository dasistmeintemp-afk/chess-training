// Eröffnungs-Theorie: jede Linie des Eröffnungstrainers hat Idee, Begründung, Pläne beider Seiten und Warnungen.
import './_browser.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINES } from '../../js/openings.js';
import { THEORY, theoryFor } from '../../js/openingtheory.js';

test('jede Eröffnungslinie hat vollständige Theorie (und keine Theorie ohne Linie)', () => {
  assert.deepEqual(Object.keys(THEORY).sort(), LINES.map((l) => l.id).sort());
  for (const l of LINES) {
    const t = theoryFor(l.id);
    assert.ok(t.idea.length > 80, `${l.id}: Idee`);
    assert.ok(t.why.length >= 2 && t.why.every((x) => x.length > 20), `${l.id}: warum gut`);
    for (const c of ['w', 'b']) assert.ok(t.plans[c].length >= 1 && t.plans[c].every((x) => x.length > 15), `${l.id}: Pläne ${c}`);
    assert.ok(t.watch.length >= 1, `${l.id}: Achtung`);
  }
  assert.equal(theoryFor('k-london'), null, 'Konter-Linien haben ihre eigene Übersicht');
});
