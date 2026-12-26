import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRINCIPLES, AREAS, matchPrinciples, principlesOf, theoryContext } from '../../js/principles.js';
import { getLesson } from '../../js/lessons.js';

test('Prinzipien: eindeutige IDs, jeder Bereich belegt, Lektionen existieren, Warum vorhanden', () => {
  assert.equal(new Set(PRINCIPLES.map((p) => p.id)).size, PRINCIPLES.length);
  for (const [a] of AREAS) assert.ok(principlesOf(a).length >= 4, a);
  for (const p of PRINCIPLES) {
    assert.ok(AREAS.some(([a]) => a === p.area), p.id);
    assert.ok(p.why.length > 60 && p.rule && p.keys.length, p.id);
    if (p.lesson) assert.ok(getLesson(p.lesson), `${p.id}: Lektion ${p.lesson} fehlt`);
  }
});

test('Frage „warum Dame früh“ findet das Damen-Prinzip; Schritt-Text und Lektion helfen bei allgemeinen Fragen', () => {
  assert.equal(matchPrinciples('Warum ist es schlecht, die Dame früh rauszuholen?')[0].id, 'queen-early');
  assert.equal(matchPrinciples('Warum soll ich rochieren?')[0].id, 'castle');
  const r = matchPrinciples('Warum ist das so?', { text: 'Ein typischer Prinzipienverstoß: Die Dame kommt früh heraus. Hier greift sie e5 an und schielt auf f7.', lesson: 'counter-principles' });
  assert.ok(r.some((p) => p.id === 'queen-early'));
  assert.deepEqual(matchPrinciples('Wie wird morgen das Wetter?'), []);
  assert.ok(['candidates', 'small-edges', 'endgame-skill'].includes(matchPrinciples('Wie denkt Magnus Carlsen?')[0].id));
  assert.equal(matchPrinciples('Was bedeutet Queenside?')[0].id, 'flank-terms');
  assert.equal(matchPrinciples('Was ist der Minoritätsangriff?')[0].id, 'minority-flank');
  const ctx = theoryContext({ title: 'Eröffnungen kontern', text: '<b>Die Dame kommt früh heraus.</b>', fen: '8/8/8/8/8/8/8/K6k w - - 0 1' });
  assert.match(ctx, /Eröffnungen kontern/);
  assert.match(ctx, /Die Dame kommt früh heraus\./);
  assert.doesNotMatch(ctx, /<b>/);
  assert.match(ctx, /FEN/);
  assert.match(ctx, /Die Dame nicht zu früh/);
});
