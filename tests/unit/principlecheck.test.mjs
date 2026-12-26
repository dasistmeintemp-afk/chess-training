import './_browser.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../../js/vendor/chess.js';
import { principleViolations, principleStats } from '../../js/principlecheck.js';
import { PRINCIPLES } from '../../js/principles.js';

const ucis = (sans) => { const c = new Chess(); return sans.map((s) => { const m = c.move(s); return m.from + m.to + (m.promotion || ''); }); };

test('frühe Dame, die gejagt wird, und späte Rochade werden erkannt', () => {
  const moves = ucis(['e4', 'e5', 'Qh5', 'Nc6', 'Qf3', 'Nf6', 'Qb3', 'd5', 'exd5', 'Nd4', 'Qd3', 'Bf5', 'Qc4', 'b5', 'Qc3', 'Bb4', 'Qxb4', 'Nc2+',
    'Kd1', 'Nxb4', 'a3', 'Nbxd5', 'Nf3', 'e4', 'Nd4', 'Bg6', 'Bxb5+', 'c6', 'Bc4', 'O-O', 'Nc3', 'Re8', 'b4', 'Qd6']);
  const v = principleViolations({ moves }, 'w');
  const ids = v.map((x) => x.id);
  assert.ok(ids.includes('queen-early'), JSON.stringify(v));
  assert.match(v.find((x) => x.id === 'queen-early').text, /2\./);
  assert.ok(!ids.includes('castle'), 'König ist gezogen – keine Rochade-Meldung');
  for (const x of v) assert.ok(PRINCIPLES.some((p) => p.id === x.id), x.id);
  assert.deepEqual(v.map((x) => x.ply), [...v.map((x) => x.ply)].sort((a, b) => a - b));
});

test('sauber gespielte Eröffnung: keine Meldung; Randbauern und Figuren zu Hause werden gemeldet', () => {
  const clean = ucis(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O', 'Re1', 'a6', 'Nbd2', 'Ba7', 'Nf1', 'h6', 'Ng3', 'Re8',
    'h3', 'Be6', 'Bb3', 'Qd7', 'Be3', 'Bxe3', 'Rxe3', 'Bxb3', 'Qxb3', 'Na5', 'Qc2', 'c5']);
  assert.deepEqual(principleViolations({ moves: clean }, 'w'), []);
  const slow = ucis(['a3', 'e5', 'h3', 'd5', 'g4', 'Nf6', 'f3', 'Bd6', 'e3', 'O-O', 'd3', 'Re8', 'c3', 'c5', 'b3', 'Nc6', 'a4', 'Be6', 'h4', 'Qd7', 'b4', 'Rac8', 'c4', 'e4']);
  const ids = principleViolations({ moves: slow }, 'w').map((x) => x.id);
  assert.ok(ids.includes('pawn-moves'));
  assert.ok(ids.includes('develop'));
  assert.deepEqual(principleViolations({ moves: slow, startFen: '8/8/8/8/8/8/8/K6k w - - 0 1' }, 'w'), []); // eigene Startstellung: nicht prüfen
  const st = principleStats([{ moves: slow, userColor: 'w' }, { moves: clean, userColor: 'w' }, { moves: ['e2e4'], userColor: 'w' }]);
  assert.equal(st.games, 2);
  assert.equal(st.counts['pawn-moves'], 1);
});
