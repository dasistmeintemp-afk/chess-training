// Synchronisierung zwischen zwei Geräten (zwei getrennte Browser-Kontexte).
import { test, expect, INVITE } from './helpers.mjs';

async function signIn(page, name, register) {
  await page.goto('/#/settings');
  if (register) await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.locator('.sync-form input[placeholder="Name"]').fill(name);
  await page.locator('.sync-form input[type=password]').fill('geheim1234');
  if (register) await page.locator('.sync-form input[placeholder="Einladungscode"]').fill(INVITE);
  await page.locator('.sync-form button[type=submit]').click();
  await expect(page.locator('.sync-card')).toContainText(`Angemeldet als ${name}`);
}
const lessons = (page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('sct.lessons') || '{}')).sort().join(','));

test('Fortschritt von zwei Geräten wird zusammengeführt', async ({ browser }) => {
  const name = `Test${Date.now() % 100000}`;
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  for (const p of [a, b]) await p.addInitScript(() => localStorage.setItem('sct.seenVersion', '99.0.0'));
  await a.goto('/'); await a.evaluate(() => localStorage.setItem('sct.lessons', JSON.stringify({ fork: { done: true } })));
  await signIn(a, name, true);
  await b.goto('/'); await b.evaluate(() => localStorage.setItem('sct.lessons', JSON.stringify({ pin: { done: true } })));
  await signIn(b, name, false);
  expect(await lessons(b)).toBe('fork,pin');
  await a.getByRole('button', { name: 'Jetzt synchronisieren' }).click();
  await expect.poll(() => lessons(a)).toBe('fork,pin');
});

test('falsche Server-Adresse: verständliche Meldung', async ({ page }) => {
  await page.goto('/#/settings');
  await page.locator('.sync-form input[type=url]').fill('http://localhost:4173/keine-api');
  await page.locator('.sync-form input[placeholder="Name"]').fill('Irgendwer');
  await page.locator('.sync-form input[type=password]').fill('geheim1234');
  await page.locator('.sync-form button[type=submit]').click();
  await expect(page.locator('.sync-form')).toContainText('Kein Schachtrainer-Server');
});
