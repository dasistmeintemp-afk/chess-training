// Regeln der Online-Partien: Server (Wertung, Bedenkzeit, Uhren, Bilanz) und Browser (Uhren, eigener Zug, Meldungen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  categoryOf, validTc, tcText, clocksAt, clockRuns, eloChange, kFactor, scoreOf, record, takebackCount, reasonCode,
} from '../../server/online-rules.mjs';
import { tcLabel, fmtLeft, resultFor, recordText, ratingsText, clockAt, optimisticMove, positionOf } from '../../js/onlinegame.js';
import { announcements, reasonText } from '../../js/online.js';

const live = (extra = {}) => ({ status: 'active', tc: { mode: 'live', base: 300000, inc: 2000 }, moves: ['e2e4', 'e7e5'], sans: ['e4', 'e5'], clock: { w: 100000, b: 90000 }, lastMoveAt: 1000, ...extra });

test('Bedenkzeit: Klasse, Prüfung, Texte', () => {
  assert.equal(categoryOf({ mode: 'live', base: 180000, inc: 2000 }), 'blitz');
  assert.equal(categoryOf({ mode: 'live', base: 600000, inc: 0 }), 'rapid');
  assert.equal(categoryOf({ mode: 'corr', days: 3 }), 'corr');
  assert.deepEqual(validTc({ mode: 'live', base: '60000', inc: 0 }), { mode: 'live', base: 60000, inc: 0 });
  assert.equal(validTc({ mode: 'live', base: 1000 }), null, 'zu kurz');
  assert.equal(validTc({ mode: 'corr', days: 30 }), null);
  assert.equal(validTc(null), null);
  assert.equal(tcText({ mode: 'corr', days: 1 }), 'Fernschach, 1 Tag pro Zug');
  assert.equal(tcText({ mode: 'live', base: 300000, inc: 3000 }), '5 Min + 3 s');
  assert.equal(tcLabel({ mode: 'live', base: 180000, inc: 2000 }), 'Blitz · 3 | 2');
  assert.equal(tcLabel({ mode: 'live', base: 30000, inc: 0 }), 'Bullet · 30 s Min');
  assert.equal(tcLabel({ mode: 'corr', days: 3 }), 'Fernschach · 3 Tage pro Zug');
  assert.equal(fmtLeft(26 * 3600000), '1 Tag 2 Std');
  assert.equal(fmtLeft(-1), 'abgelaufen');
  assert.equal(fmtLeft(30000), '1 Min');
});

test('Uhren: läuft erst ab dem ersten Zugpaar, Server und Browser rechnen gleich', () => {
  assert.equal(clockRuns(live({ moves: ['e2e4'] })), false);
  const g = live();
  assert.deepEqual(clocksAt(g, 11000), { w: 90000, b: 90000 }, 'Weiß am Zug: 10 s abgezogen');
  assert.equal(clocksAt({ ...g, tc: { mode: 'corr', days: 1 } }, 0), null);
  const view = { ...g, turn: 'w' };
  assert.equal(clockAt(view, 'w', 1000, 11000), 90000);
  assert.equal(clockAt(view, 'b', 1000, 11000), 90000, 'Schwarz läuft nicht');
  assert.equal(clockAt(view, 'w', 0, 1e9), 0, 'nie negativ');
});

test('Wertung: Elo-Änderung, K-Faktor, Punkte', () => {
  assert.deepEqual(eloChange(1200, 1200, 1, 40, 40), { a: 20, b: -20 });
  assert.deepEqual(eloChange(1200, 1200, 0.5, 24, 24), { a: 0, b: 0 });
  const upset = eloChange(1000, 1400, 1, 24, 24);
  assert.ok(upset.a > 20, 'Überraschungssieg bringt viel');
  assert.equal(kFactor(3), 40);
  assert.equal(kFactor(10), 24);
  assert.equal(scoreOf('0-1', 'b'), 1);
  assert.equal(scoreOf('1/2-1/2', 'w'), 0.5);
});

test('Bilanz, Zurücknahme, Endgrund-Kürzel', () => {
  const games = [
    { status: 'finished', result: '1-0', white: 'a', black: 'b' },
    { status: 'finished', result: '1/2-1/2', white: 'b', black: 'a' },
    { status: 'finished', result: '1-0', white: 'b', black: 'a' },
    { status: 'active', white: 'a', black: 'b' },
    { status: 'finished', result: '1-0', white: 'a', black: 'c' },
  ];
  assert.deepEqual(record(games, 'a', 'b'), { w: 1, d: 1, l: 1 });
  assert.deepEqual(record(games, 'a', 'a'), { w: 0, d: 0, l: 0 });
  assert.equal(recordText({ w: 1, d: 1, l: 1 }), ' · Bilanz 1½ : 1½');
  assert.equal(recordText({ w: 0, d: 0, l: 0 }), '');
  assert.equal(takebackCount({ moves: ['e2e4', 'e7e5'] }, 'w'), 2, 'Weiß bittet, Weiß ist am Zug');
  assert.equal(takebackCount({ moves: ['e2e4'] }, 'w'), 1);
  assert.equal(reasonCode('dreifache Stellungswiederholung'), 'Wiederholung');
  assert.equal(reasonText({ reason: reasonCode('Schachmatt'), result: '1-0' }), 'Schachmatt');
  assert.equal(reasonText({ reason: 'Zeit', result: '0-1' }), 'Weiß: Zeit abgelaufen');
});

test('Eigener Zug: sofort anzeigen, Uhr mit Zuschlag, nicht am Zug / illegal', () => {
  const g = { ...live(), turn: 'w', you: 'w', drawOffer: 'b' };
  const r = optimisticMove(g, { from: 'g1', to: 'f3' }, 1000, 6000);
  assert.equal(r.uci, 'g1f3');
  assert.equal(r.ply, 2);
  assert.deepEqual(r.game.sans, ['e4', 'e5', 'Nf3']);
  assert.equal(r.game.turn, 'b');
  assert.equal(r.game.drawOffer, null, 'ziehen lehnt das Remisangebot ab');
  assert.equal(r.game.clock.w, 100000 - 5000 + 2000);
  assert.equal(optimisticMove(g, { from: 'e1', to: 'e3' }, 0), null, 'illegal');
  assert.equal(optimisticMove({ ...g, turn: 'b' }, { from: 'g1', to: 'f3' }, 0), null, 'nicht am Zug');
  assert.equal(positionOf(r.game).turn(), 'b');
});

test('Ergebnis, Wertungen und Meldungen für den Nutzer', () => {
  assert.equal(resultFor({ result: '0-1', you: 'b' }), 'won');
  assert.equal(resultFor({ result: '1/2-1/2', you: 'w' }), 'draw');
  assert.equal(ratingsText({ rating: 1200, ratings: { blitz: { r: 1300, n: 4 }, rapid: { r: 1200, n: 0 } } }), 'Blitz 1300');
  assert.equal(ratingsText({ rating: 1200, ratings: {} }), 'Wertung 1200');

  const side = (name) => ({ id: name, name });
  const g = (id, extra) => ({ id, white: side('Ich'), black: side('Ben'), you: 'w', mine: false, moves: [], ...extra });
  const prev = { loaded: true, games: [g('a', { status: 'challenge', mine: true }), g('b', { status: 'active', turn: 'b', moves: ['e2e4'] }), g('c', { status: 'active' })] };
  const next = { games: [
    g('a', { status: 'active', mine: true, turn: 'w' }),
    g('b', { status: 'active', turn: 'w', moves: ['e2e4', 'e7e5'] }),
    g('c', { status: 'finished' }),
    g('d', { status: 'challenge' }),
    g('e', { status: 'challenge', you: null, white: { id: null, name: 'offen' }, black: side('Carl'), openGroup: 'Verein' }),
  ] };
  const msgs = announcements(prev, next);
  assert.deepEqual(msgs.map((m) => m.text), [
    'Ben hat deine Herausforderung angenommen', 'Ben hat gezogen – du bist am Zug', 'Partie gegen Ben beendet',
    'Ben fordert dich heraus', 'Carl sucht einen Gegner (Verein)',
  ]);
  assert.deepEqual(msgs.map((m) => m.alert), [false, false, false, true, true]);
  assert.equal(announcements(prev, next, 'b').length, 4, 'offene Partie meldet sich selbst');
  assert.deepEqual(announcements({ loaded: false, games: [] }, next), [], 'erster Stand: keine Meldungen');
});
