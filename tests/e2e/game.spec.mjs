// Partie gegen den Computer mit Coach, Aufgeben und Partieanalyse.
import { test, expect, playMove } from './helpers.mjs';

test('Partie spielen, aufgeben und analysieren', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.coach')).toBeVisible();
  await playMove(page, 'e2e4');
  // der Bot antwortet: zweiter Halbzug erscheint in der Zugliste
  await expect(page.locator('.movelist .mv')).toHaveCount(2, { timeout: 30_000 });
  await playMove(page, 'g1f3');
  await expect(page.locator('.movelist .mv')).toHaveCount(4, { timeout: 30_000 });
  // Coach: Hinweise und Einstellungen hinter dem Zahnrad
  await expect(page.locator('.coach-toggles')).toBeHidden();
  await page.locator('.coach-gear').click();
  await expect(page.locator('.coach-toggles')).toBeVisible();
  // aufgeben -> Analyse
  await page.locator('.controls button', { hasText: 'Aufgeben' }).click();
  await page.locator('.modal button.danger').click();
  await page.locator('.modal button.primary').click();
  await expect(page).toHaveURL(/#\/review\//);
  await expect(page.locator('main')).toContainText('Genauigkeit', { timeout: 90_000 });
});

test('Coach zeigt nie „undefined“, auch während er noch rechnet', async ({ page }) => {
  // So trat der Fehler auf: Neuzeichnen, während der Tipp noch berechnet wurde (Engine im Browser, ohne Server-Engine)
  await page.route('**/api/engine**', (r) => r.abort());
  await page.addInitScript(() => localStorage.setItem('sct.settings', JSON.stringify({ appearance: 'light' })));
  await page.goto('/#/');
  await page.waitForTimeout(1500);
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.coach')).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await expect(page.locator('.coach')).not.toContainText('undefined');
    await page.waitForTimeout(150);
  }
  await playMove(page, 'e2e4');
  for (let i = 0; i < 12; i++) {
    await expect(page.locator('.coach')).not.toContainText('undefined');
    await page.waitForTimeout(150);
  }
});
