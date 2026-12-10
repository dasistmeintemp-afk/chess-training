// Puzzles: lösen, falscher Zug mit Widerlegung, Weiterspielen.
import { test, expect, playMove, currentPuzzle } from './helpers.mjs';

async function solve(page, pz) {
  for (let i = 1; i < pz.moves.length; i += 2) {
    await page.waitForTimeout(900); // Gegnerzug abwarten
    await playMove(page, pz.moves[i]);
  }
}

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
  await page.waitForTimeout(900);
  await playMove(page, wrong);
  await expect(page.locator('.puzzle-msg')).toContainText('ist nicht die Lösung');
  await page.getByRole('button', { name: 'Ab hier weiterspielen' }).click();
  await expect(page.locator('.explore-line')).toContainText('Gespielt:', { timeout: 30_000 }); // Gegner widerlegt
  await expect(page.locator('.explore-eval')).toContainText(/Bewertung|Matt|Remis/, { timeout: 30_000 });
  await page.locator('.explore button', { hasText: 'Beenden' }).click();
  await page.getByRole('button', { name: 'Nochmal versuchen' }).click();
  await playMove(page, pz.moves[1]);
  for (let i = 3; i < pz.moves.length; i += 2) { await page.waitForTimeout(900); await playMove(page, pz.moves[i]); }
  await expect(page.locator('.puzzle-msg')).toContainText('Gelöst');
});

test('nach der Lösung weiterspielen: Gegner antwortet', async ({ page }) => {
  await page.goto('/#/puzzles');
  await page.locator('.row-btns button', { hasText: 'Lösung' }).click();
  await page.getByRole('button', { name: 'Weiterspielen' }).click();
  await expect(page.locator('.explore')).toBeVisible();
  await expect(page.locator('.explore-eval')).toContainText(/Bewertung|Matt|Remis/, { timeout: 30_000 });
});
