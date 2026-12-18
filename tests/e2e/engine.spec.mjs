// Engine: Mehrkern über den Server, offline nutzbar.
import { test, expect } from './helpers.mjs';

test('Seite ist isoliert und nutzt die Mehrkern-Engine', async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(() => self.crossOriginIsolated)).toBe(true);
  await page.goto('/#/analysis');
  await expect(page.locator('.engine-lines .muted').first()).toContainText(/Tiefe \d+/, { timeout: 30_000 });
  const cores = await page.evaluate(() => navigator.hardwareConcurrency);
  if (cores > 1) await expect(page.locator('.engine-lines .muted').first()).toContainText('Kerne');
});

test('offline: Engine, Puzzles und Explorer funktionieren ohne Netz', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // Puzzles rund um die eigene Wertung holt die App kurz nach dem Start im Hintergrund (danach auch offline)
  await expect.poll(() => page.evaluate(async () => { for (const k of await caches.keys()) if (await (await caches.open(k)).match('/data/puzzles-r0800.json', { ignoreSearch: true })) return true; return false; }), { timeout: 20_000 }).toBe(true);
  await context.setOffline(true);
  await page.goto('/#/analysis');
  await expect(page.locator('.engine-lines .muted').first()).toContainText(/Tiefe \d+/, { timeout: 30_000 });
  await page.goto('/#/puzzles');
  await expect(page.locator('.puzzle-msg')).toContainText('am Zug');
  await page.goto('/#/explorer');
  await expect(page.locator('.explorer-name')).toContainText('Partien');
  await context.setOffline(false);
});
