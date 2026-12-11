// Alle Bereiche öffnen sich ohne Fehler.
import { test, expect } from './helpers.mjs';

const ROUTES = ['', 'play', 'puzzles', 'rush', 'train', 'lessons', 'lesson/fork', 'threats', 'classics', 'vision', 'program', 'calc',
  'repertoire', 'path', 'traps', 'trap/schaefer', 'explorer', 'mistakes', 'openings', 'opening/italian', 'endgames', 'endgame/kq',
  'analysis', 'games', 'stats', 'settings'];

test('alle Bereiche laden ohne JavaScript-Fehler', async ({ page }) => {
  for (const r of ROUTES) {
    await page.goto(`/#/${r}`);
    await expect(page.locator('main').first(), `Bereich #/${r}`).toBeVisible();
    await page.waitForTimeout(250);
  }
});

test('erster Start: Willkommenskarte, verschwindet mit „Verstanden“', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage(); // ohne „Was ist neu“-Unterdrückung = wirklich erster Start
  await page.goto('/');
  await expect(page.locator('.welcome-card')).toContainText('Willkommen im Schachtrainer');
  await page.getByRole('button', { name: 'Verstanden' }).click();
  await expect(page.locator('.welcome-card')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.welcome-card')).toHaveCount(0);
});
