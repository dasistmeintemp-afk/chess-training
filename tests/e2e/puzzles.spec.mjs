// Puzzles: lösen, falscher Zug mit Widerlegung, Weiterspielen.
import { test, expect, playMove, currentPuzzle, playSolution, waitForFen } from './helpers.mjs';
import { Chess } from 'chess.js';

const solve = (page, pz) => playSolution(page, pz);
/** Stellung nach dem ersten Gegnerzug (dann ist man selbst dran) */
const afterSetup = (pz) => { const c = new Chess(pz.fen); c.move({ from: pz.moves[0].slice(0, 2), to: pz.moves[0].slice(2, 4), promotion: pz.moves[0][4] }); return c.fen(); };

test('Puzzle richtig lösen', async ({ page }) => {
  await page.goto('/#/puzzles');
  const pz = await currentPuzzle(page);
  await solve(page, pz);
  await expect(page.locator('.puzzle-msg')).toContainText('Gelöst');
  await expect(page.locator('.puzzle-expl')).toContainText('Erklärung');
});

test('falscher Zug: Widerlegung ansehen, dann richtig lösen', async ({ page }) => {
  await page.goto('/#/puzzles');
  // ein Puzzle mit einem legalen, aber falschen Zug suchen (über chess.js im Browser)
  let pz; let wrong = null;
  for (let tries = 0; tries < 8 && !wrong; tries++) {
    if (tries) { await page.getByRole('button', { name: 'Überspringen' }).click(); await page.waitForTimeout(400); }
    pz = await currentPuzzle(page);
    wrong = await page.evaluate(async ({ fen, first, sol }) => {
      const { Chess } = await import('/js/vendor/chess.js');
      const c = new Chess(fen); c.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] });
      const m = c.moves({ verbose: true }).find((x) => x.from + x.to !== sol.slice(0, 4) && !x.san.includes('#') && !x.promotion);
      return m ? m.from + m.to : null;
    }, { fen: pz.fen, first: pz.moves[0], sol: pz.moves[1] });
  }
  expect(wrong, 'Puzzle mit falschem Zug gefunden').toBeTruthy();
  await waitForFen(page, afterSetup(pz));
  await playMove(page, wrong);
  await expect(page.locator('.puzzle-msg')).toContainText('ist nicht die Lösung');
  await page.getByRole('button', { name: 'Ab hier weiterspielen' }).click();
  await expect(page.locator('.explore-line')).toContainText('Gespielt:', { timeout: 30_000 }); // Gegner widerlegt
  await expect(page.locator('.explore-eval')).toContainText(/Bewertung|Matt|Remis/, { timeout: 30_000 });
  await page.locator('.explore button', { hasText: 'Beenden' }).click();
  await page.getByRole('button', { name: 'Nochmal versuchen' }).click();
  await playSolution(page, pz);
  await expect(page.locator('.puzzle-msg')).toContainText('Gelöst');
});

test('nach der Lösung weiterspielen: Gegner antwortet', async ({ page }) => {
  await page.goto('/#/puzzles');
  await page.locator('.row-btns button', { hasText: 'Lösung' }).click();
  await page.getByRole('button', { name: 'Weiterspielen' }).click();
  await expect(page.locator('.explore')).toBeVisible();
  await expect(page.locator('.explore-eval')).toContainText(/Bewertung|Matt|Remis/, { timeout: 30_000 });
});

test('Schwächen: Statistik zeigt schwache Themen, „Schwächen üben“ bringt passende Puzzles, Ergebnis wird gezählt', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('sct.puzzlethemes')) return;
    localStorage.setItem('sct.puzzlethemes', JSON.stringify({ backfilled: true, themes: {
      fork: { n: 30, ok: 9, recent: '' }, pin: { n: 30, ok: 27, recent: '' }, skewer: { n: 30, ok: 24, recent: '' }, hanging: { n: 30, ok: 25, recent: '' } } }));
  });
  await page.goto('/#/stats');
  const card = page.locator('.theme-card');
  await expect(card).toContainText('Am meisten Luft nach oben: Gabel');
  await expect(card.locator('.theme-row.weak')).toContainText('30 %');
  await page.mouse.move(800, 400); // Maus weg vom linken Rand (sonst klappt die Seitenleiste auf)
  await card.getByRole('link', { name: 'Schwächen üben' }).click();
  await expect(page.locator('.weak-tag')).toContainText('Deine Schwäche: Gabel');
  const pz = await currentPuzzle(page);
  expect(pz.themes).toContain('fork');
  await solve(page, pz);
  await expect(page.locator('.puzzle-msg')).toContainText('Gelöst');
  const fork = await page.evaluate(() => JSON.parse(localStorage.getItem('sct.puzzlethemes')).themes.fork);
  expect(fork).toEqual({ n: 31, ok: 10, recent: '1' });
});
