import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { listStudies, getStudy, newStudy, addChapter, updateChapter, removeChapter, deleteStudy, copyStudy, countMoves, START_FEN } from '../../js/studies.js';
import { cleanChapters } from '../../server/studies.mjs';

test('Studien: anlegen, Kapitel, Kommentare im Baum, löschen als Grabstein, Kopie', () => {
  const s = newStudy('Meine Fallen');
  assert.equal(s.chapters.length, 1); assert.equal(s.chapters[0].fen, START_FEN);
  const i = addChapter(s.id, { name: 'Schäfermatt', fen: START_FEN });
  assert.equal(i, 1);
  updateChapter(s.id, 1, { tree: { u: null, c: [{ u: 'e2e4', m: 'Zentrum!', s: [{ orig: 'e4', dest: 'd5', brush: 'green' }], c: [{ u: 'e7e5', c: [] }] }] } });
  assert.equal(countMoves(getStudy(s.id).chapters[1].tree), 2);
  assert.equal(getStudy(s.id).chapters[1].tree.c[0].m, 'Zentrum!');
  removeChapter(s.id, 0);
  assert.equal(getStudy(s.id).chapters[0].name, 'Schäfermatt');
  assert.equal(removeChapter(s.id, 0), null, 'letztes Kapitel bleibt');
  const c = copyStudy(getStudy(s.id));
  assert.match(c.name, /Kopie/); assert.notEqual(c.id, s.id);
  deleteStudy(s.id);
  assert.equal(getStudy(s.id), null);
  assert.ok(!listStudies().some((x) => x.id === s.id));
  assert.ok(JSON.parse(localStorage.getItem('sct.studies'))[s.id].deleted, 'Grabstein für die Synchronisierung');
});

test('Server prüft geteilte Kapitel: nur Züge, Kommentare, Pfeile – nichts anderes', () => {
  const ok = cleanChapters([{ name: 'A', fen: START_FEN, tree: { u: null, c: [{ u: 'e2e4', m: 'gut', s: [{ orig: 'e4', dest: 'e5', brush: 'pink' }, { orig: '<x>' }], c: [], evil: 1 }] } }]);
  assert.deepEqual(ok[0].tree.c[0], { u: 'e2e4', c: [], m: 'gut', s: [{ orig: 'e4', dest: 'e5', brush: 'green' }] });
  assert.equal(cleanChapters([{ name: 'A', fen: 'kaputt', tree: { c: [] } }]), null);
  assert.equal(cleanChapters([{ name: 'A', fen: START_FEN, tree: { c: [{ u: 'e2e4; rm', c: [] }] } }]), null);
  assert.equal(cleanChapters([]), null);
});
