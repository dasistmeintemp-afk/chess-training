// Puzzle-Wiederholung und Woodpecker-Methode.
import { test, expect, playMove, currentPuzzle, PUZZLES } from './helpers.mjs';

async function solveFrom(page, pz) {
  for (let i = 1; i < pz.moves.length; i += 2) { await page.waitForTimeout(900); await playMove(page, pz.moves[i]); }
}

test('verpatztes Puzzle kommt zur Wiederholung und rückt nach richtiger Lösung weiter', async ({ page }) => {
  await page.goto('/#/puzzles');
  const pz = await currentPuzzle(page);
  await page.locator('.row-btns button', { hasText: 'Lösung' }).click(); // mit Hilfe = verpatzt
  const plan = () => page.evaluate(() => JSON.parse(localStorage.getItem('sct.puzzlereview') || '{}'));
  expect((await plan())[pz.id]?.box).toBe(0);
  // fällig machen (einen Tag vorspulen)
  await page.evaluate((id) => { const r = JSON.parse(localStorage.getItem('sct.puzzlereview')); r[id].due = Date.now() - 1000; localStorage.setItem('sct.puzzlereview', JSON.stringify(r)); }, pz.id);
  await page.goto('/#/train'); await page.goto('/#/puzzles/review');
  await expect(page.locator('.tab', { hasText: 'Puzzles' }).locator('.dot')).toHaveText('1');
  await expect(page.locator('.review-tag')).toBeVisible();
  const again = await currentPuzzle(page);
  expect(again.id).toBe(pz.id);
  const ratingBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('sct.puzzles')).rating);
  await solveFrom(page, again);
  await expect(page.locator('.puzzle-msg')).toContainText('nächste Wiederholung');
  const r = (await plan())[pz.id];
  expect(r.box).toBe(1);
  expect(r.due).toBeGreaterThan(Date.now() + 2 * 86400000);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.puzzles')).rating)).toBe(ratingBefore); // Wertung unverändert
});

test('Woodpecker: Satz anlegen, lösen, pausieren und Durchgang abschließen', async ({ page }) => {
  await page.goto('/#/woodpecker');
  await page.getByRole('button', { name: '50 Puzzles' }).click();
  await page.getByRole('button', { name: 'Leicht' }).click();
  await page.getByRole('button', { name: 'Satz anlegen' }).click();
  await expect(page.locator('main')).toContainText('Satz: 50 Puzzles');
  // für den Test auf zwei Puzzles verkleinern
  await page.evaluate(() => { const w = JSON.parse(localStorage.getItem('sct.woodpecker')); const s = w.sets[0]; s.ids = s.ids.slice(0, 2); s.size = 2; localStorage.setItem('sct.woodpecker', JSON.stringify(w)); });
  await page.goto('/#/train'); await page.goto('/#/woodpecker');
  await page.getByRole('button', { name: 'Durchgang 1 starten' }).click();
  await expect(page.locator('.wp-stats')).toContainText('0/2');
  const order = await page.evaluate(() => JSON.parse(localStorage.getItem('sct.woodpecker')).sets[0].cycles[0].order);
  const first = PUZZLES.find((p) => p.id === order[0]);
  await solveFrom(page, first);
  await expect(page.locator('.wp-stats')).toContainText('1/2');
  // zweites Puzzle: Pause, Fortschritt bleibt
  await page.getByRole('link', { name: 'Pause' }).click();
  await expect(page.locator('main')).toContainText('Weiter (1/2)');
  await page.getByRole('button', { name: 'Weiter (1/2)' }).click();
  const second = PUZZLES.find((p) => p.id === order[1]);
  await solveFrom(page, second);
  await expect(page.locator('.puzzle-msg')).toContainText('Durchgang 1 geschafft');
  await page.getByRole('link', { name: 'Zur Übersicht' }).click();
  await expect(page.locator('.wp-table')).toContainText('100 %');
  await expect(page.locator('main')).toContainText('Ziel für Durchgang 2');
});
