// Zu zweit an einem Gerät: Namen, Partie bis zum Matt, Partie in „Meine Partien“.
import { test, expect, settle, playMove } from './helpers.mjs';

test('Zu zweit: Narrenmatt mit drehendem Brett', async ({ page }) => {
  await page.goto('/#/play');
  await page.locator('.list-item', { hasText: 'Zu zweit an einem Gerät' }).click();
  await page.getByLabel('Name für Weiß').fill('Papa');
  await page.getByLabel('Name für Schwarz').fill('Lena');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await settle(page);
  await expect(page.locator('.local-status')).toContainText('Papa ist am Zug');
  for (const [u, next] of [['f2f3', 'Lena'], ['e7e5', 'Papa'], ['g2g4', 'Lena']]) {
    await playMove(page, u);
    await expect(page.locator('.local-status')).toContainText(`${next} ist am Zug`);
    await page.waitForTimeout(500); // Brett dreht sich
  }
  // Lena (Schwarz) sitzt jetzt unten
  await expect(page.locator('.cg-wrap.orientation-black')).toHaveCount(1);
  await playMove(page, 'd8h4');
  await expect(page.locator('.local-status')).toContainText('Lena gewinnt');
  await expect(page.locator('.local-status')).toContainText('Schachmatt');
  await page.goto('/#/games');
  await expect(page.locator('.list')).toContainText('Papa – Lena');
  await expect(page.locator('.list')).toContainText('Lena gewinnt');
});
