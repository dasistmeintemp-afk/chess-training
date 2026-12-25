// Erklär-Coach (js/coachtalk.js): Fragen zuordnen, Antworten aus den eigenen Daten, ehrlich bei zu wenig Daten.
import { localStorage } from './_browser.mjs';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { matchQuestion, answer, coachContext, biggestMistakes, QUESTIONS, AREA_HELP } from '../../js/coachtalk.js';
import { AREAS } from '../../js/profile.js';

beforeEach(() => localStorage.clear());
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MOVES = ['e2e4', 'e7e5', ...Array.from({ length: 6 }, () => ['g1f3', 'g8f6', 'f3g1', 'f6g8']).flat()].slice(0, 22);
const game = (k, result = '0-1') => ({
  id: `g${k}`, startFen: START, moves: MOVES, userColor: 'w', result, reason: 'Schachmatt', startedAt: k,
  analysis: { v: 2, evals: [], moves: MOVES.map((_, i) => ({ color: i % 2 ? 'b' : 'w', cls: i === 10 ? 'blunder' : i === 14 ? 'mistake' : 'good', accuracy: 80, winBefore: i === 10 ? 80 : 50, winAfter: i === 10 ? 15 : 40, motif: i === 10 ? 'hanging' : i === 14 ? 'missedFork' : undefined })) },
});

test('Fragen werden über Stichworte zugeordnet', () => {
  assert.equal(matchQuestion('Warum verliere ich immer?'), 'losing');
  assert.equal(matchQuestion('Was soll ich heute üben'), 'next');
  assert.equal(matchQuestion('mein größter Fehler in der letzten Partie?'), 'lastgame');
  assert.equal(matchQuestion('Bin ich gut im Endspiel?'), 'area:endgame');
  assert.equal(matchQuestion('Welche Eröffnung soll ich spielen'), 'openings');
  assert.equal(matchQuestion('Wie wird das Wetter?'), null);
  assert.ok(AREAS.every((a) => AREA_HELP[a.id] && QUESTIONS.some((x) => x.id === `area:${a.id}`)), 'jeder Bereich hat Erklärung und Frage');
});

test('ohne Partien: ehrliche Antwort mit Weg zu Daten; unbekannte Frage bietet Vorschläge', () => {
  const ctx = coachContext([]);
  const a = answer('overview', ctx);
  assert.match(a.text[0], /mindestens 3 analysierte Partien/);
  assert.ok(a.links.some((l) => l.href === '#/play'));
  const u = answer('unknown', ctx);
  assert.match(u.text[0], /nicht beantworten/);
  assert.ok(u.followups.length >= 3);
  assert.ok(answer('next', ctx).text.length >= 1, '„Was üben?“ geht auch ohne Partien');
});

test('mit Partien: Überblick, größter Fehler, Niederlagen, Fehlerroutine, Bereich', () => {
  const games = Array.from({ length: 6 }, (_, k) => game(k));
  const ctx = coachContext(games);
  const o = answer('overview', ctx);
  assert.match(o.text[0], /2,0 Fehlern je Partie/);
  const [m] = biggestMistakes(games.at(-1));
  assert.deepEqual([m.ply, m.cls], [10, 'blunder'], 'größter Verlust an Gewinnchance');
  const lg = answer('lastgame', ctx);
  assert.match(lg.text[0], /6\. .*65 Prozentpunkte/);
  assert.match(lg.text.join(' '), /Figur hängen gelassen/);
  assert.equal(lg.links[0].href, '#/review/g5');
  const ls = answer('losing', ctx);
  assert.match(ls.text.join(' '), /In 6 davon standest du zwischendurch klar besser/);
  const fw = answer('fewer', ctx);
  assert.match(fw.text.join(' '), /Figur hängen gelassen \(6×/);
  const ar = answer('area:vigilance', ctx);
  assert.match(ar.text.join(' '), /Bei dir: solide \(60 von 100\) – 1,0 hängende Figuren/);
  assert.ok(ar.text.some((t) => t.startsWith('• ')), 'konkrete Tipps');
  // gezielt eine bestimmte Partie
  assert.equal(answer('lastgame', ctx, { gameId: 'g2' }).links[0].href, '#/review/g2');
});

test('KI-Daten: kompakte Zusammenfassung ohne Namen; Antwort ohne Markdown', async () => {
  const { aiContext, aiParagraphs } = await import('../../js/coachtalk.js');
  const games = Array.from({ length: 6 }, (_, k) => ({ ...game(k), external: k === 5 ? 'lichess' : undefined, imported: k === 5, opponent: 'GeheimerGegner (1500)' }));
  const txt = aiContext(coachContext(games));
  assert.match(txt, /Fehler \(Fehler, Patzer, verpasste Chancen\) je Partie, letzte 10: 2,0/);
  assert.match(txt, /Wachsamkeit: \d+ \(/);
  assert.match(txt, /Häufigste Fehlerursachen .*Figur hängen gelassen 6×/);
  assert.match(txt, /verloren auf Lichess als Weiß/);
  assert.match(txt, /Größte Fehler der letzten Partie/);
  assert.ok(!txt.includes('GeheimerGegner'), 'keine Namen von Gegnern');
  assert.ok(txt.length <= 8000);
  assert.deepEqual(aiParagraphs('**Tipp:** Übe täglich.\n\n- erstens\n* zweitens\n## Fazit'), ['Tipp: Übe täglich.', '• erstens', '• zweitens', 'Fazit']);
});
