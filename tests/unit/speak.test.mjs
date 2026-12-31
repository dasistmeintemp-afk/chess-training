import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sanToSpeech } from '../../js/speak.js';

test('Züge ansagen: Figuren, Schlagen, Rochade, Umwandlung, Schach und Matt auf Deutsch', () => {
  assert.equal(sanToSpeech('Nf3'), 'Springer f3');
  assert.equal(sanToSpeech('e4'), 'e4');
  assert.equal(sanToSpeech('exd5'), 'e schlägt d5');
  assert.equal(sanToSpeech('Qxf7#'), 'Dame schlägt f7, Schachmatt');
  assert.equal(sanToSpeech('O-O'), 'kurze Rochade');
  assert.equal(sanToSpeech('O-O-O+'), 'lange Rochade, Schach');
  assert.equal(sanToSpeech('e8=Q+'), 'e8 wandelt in Dame um, Schach');
  assert.equal(sanToSpeech('Nbd2'), 'Springer b d2'); // Herkunft wird mitgesagt
  assert.equal(sanToSpeech('R1e2'), 'Turm 1 e2');
});
