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
