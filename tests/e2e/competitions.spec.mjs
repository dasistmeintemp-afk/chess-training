// Tagespuzzle (Rangliste der Gruppe, erster Versuch zählt) und Puzzle-Duell (gleiche Puzzles gegen die Uhr).
import { test, expect, INVITE, playSolution, playMove, waitForFen } from './helpers.mjs';
import { Chess } from 'chess.js';

async function account(request, browser, baseURL, name) {
  const res = await request.post('/api/register', { data: { name, password: 'geheim1234', invite: INVITE } });
  expect(res.ok()).toBeTruthy();
  const { token } = await res.json();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const server = new URL(baseURL).origin;
  await page.addInitScript(([t, n, s]) => {
    localStorage.setItem('sct.seenVersion', '99.0.0');
    if (!localStorage.getItem('sct.sync')) localStorage.setItem('sct.sync', JSON.stringify({ server: s, token: t, name: n }));
  }, [token, name, server]);
  page.errors = errors;
  return page;
}
const afterSetup = (pz) => { const c = new Chess(pz.fen); c.move({ from: pz.moves[0].slice(0, 2), to: pz.moves[0].slice(2, 4), promotion: pz.moves[0][4] }); return c.fen(); };
/** ein legaler, aber falscher Zug nach dem ersten Gegnerzug */
function wrongMove(pz) {
  const c = new Chess(afterSetup(pz));
  const m = c.moves({ verbose: true }).find((x) => x.from + x.to !== pz.moves[1].slice(0, 4) && !x.san.includes('#') && !x.promotion);
  return m.from + m.to;
}

test('Tagespuzzle: lösen, verfehlen, Rangliste der Gruppe', async ({ request, browser, baseURL }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  const a = await account(request, browser, baseURL, `Tag-A-${Date.now() % 100000}`);
  const b = await account(request, browser, baseURL, `Tag-B-${Date.now() % 100000}`);
  await a.goto('/#/tagespuzzle');
  const pz = await a.evaluate(async () => { const m = await import('/js/competitions.js'); return m.dailyPuzzle(m.dayKey()); });
  expect(pz?.moves?.length).toBeGreaterThan(1);
  await expect(a.locator('.puzzle-msg')).toContainText('Der erste Versuch zählt');
  await playSolution(a, pz);
  await expect(a.locator('.puzzle-msg')).toContainText('Gelöst!');
  await expect(a.locator('.daily-rank')).toContainText('✓');
  // B: falscher Zug – zählt als verfehlt, auch wenn danach gelöst
  await b.goto('/#/tagespuzzle');
  await waitForFen(b, afterSetup(pz));
  await playMove(b, wrongMove(pz));
  await expect(b.locator('.puzzle-msg')).toContainText('Nicht ganz');
  await expect(b.locator('.daily-rank .rank-row').first()).toContainText('Tag-A-');
  await expect(b.locator('.daily-rank')).toContainText('verfehlt');
  // erneut geöffnet: Ergebnis steht schon
  await a.reload();
  await expect(a.locator('.puzzle-msg')).toContainText('Heute schon gelöst');
  await a.goto('/#/');
  await expect(a.locator('.plan-item.done', { hasText: 'Tagespuzzle' })).toBeVisible();
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]);
});

test('Puzzle-Duell: herausfordern, spielen bis 3 Fehler, Ergebnis für die Gruppe', async ({ request, browser, baseURL }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  const a = await account(request, browser, baseURL, `Duell-A-${Date.now() % 100000}`);
  const b = await account(request, browser, baseURL, `Duell-B-${Date.now() % 100000}`);
  await a.goto('/#/freunde');
  await a.locator('.family-links a', { hasText: 'Puzzle-Duelle' }).click();
  await a.getByRole('button', { name: '2 Min.' }).click();
  await a.getByRole('button', { name: 'Duell starten' }).click();
  await expect(a).toHaveURL(/#\/puzzleduell\/[0-9a-f]{16}$/);
  const id = a.url().split('/').pop();
  const duel = await a.evaluate((x) => JSON.parse(localStorage.getItem('sct.duelcache'))[x], id);
  expect(duel.puzzles.length).toBe(40);
  expect(duel.seconds).toBe(120);
  await a.getByRole('button', { name: 'Start' }).click();
  await expect(a.locator('.rush-bar')).toContainText('0 gelöst');
  await playSolution(a, duel.puzzles[0]);
  await expect(a.locator('.rush-bar')).toContainText('1 gelöst');
  for (let i = 1; i <= 3; i++) {
    await waitForFen(a, afterSetup(duel.puzzles[i]));
    await playMove(a, wrongMove(duel.puzzles[i]));
  }
  await expect(a.locator('.duel-card')).toContainText('Dein Ergebnis: 1 gelöst · 3 Fehler');
  await expect(a.locator('.duel-card .rank-row')).toContainText('Duell-A-');
  // B sieht das Duell, aber das Ergebnis erst nach dem eigenen Versuch
  await b.goto('/#/puzzleduelle');
  await b.locator('.list-item', { hasText: 'Duell-A-' }).first().click();
  await expect(b.locator('.duel-card')).toContainText('Eine Person hat schon gespielt');
  await expect(b.getByRole('button', { name: 'Start' })).toBeVisible();
  expect(a.errors).toEqual([]); expect(b.errors).toEqual([]);
});
