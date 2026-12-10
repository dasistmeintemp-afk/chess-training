// Großer Bildschirm: Seitenleiste; Handy: Tab-Leiste unten.
import { test, expect } from './helpers.mjs';

test('Navigation passend zur Bildschirmgröße', async ({ page }, info) => {
  await page.goto('/');
  if (info.project.name === 'handy') {
    await expect(page.locator('.tabbar')).toBeVisible();
    await expect(page.locator('.nav-logo')).toBeHidden();
    const box = await page.locator('.tabbar').boundingBox();
    expect(box.y + box.height).toBeGreaterThan(page.viewportSize().height - 5); // unten
  } else {
    await expect(page.locator('.nav-logo')).toBeVisible();
    await expect(page.locator('.tabbar .nav-extra', { hasText: 'Explorer' })).toBeVisible();
    const box = await page.locator('.tabbar').boundingBox();
    expect(box.x).toBe(0); expect(box.height).toBeGreaterThan(500); // links, volle Höhe
  }
});

test('Partie: Brett und Steuerung passen ohne Scrollen auf den Bildschirm (Desktop)', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'nur Desktop');
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('cg-board')).toBeVisible();
  const board = await page.locator('cg-board').boundingBox();
  const controls = await page.locator('.controls').boundingBox();
  const h = page.viewportSize().height;
  expect(board.y + board.height).toBeLessThanOrEqual(h);
  expect(controls.y + controls.height).toBeLessThanOrEqual(h);
});
