// Kurs „Schach von null“ und Anfänger-Modus
import { test, expect, playMove, settle } from './helpers.mjs';

test('erster Start als Neuling: Anfänger-Modus, Regelkurs, Sterne-Aufgabe mit dem Turm', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage(); // wirklich erster Start
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Nein – bring sie mir bei' }).click();
  await expect(page).toHaveURL(/#\/basics$/);
  await expect(page.locator('main')).toContainText('von 13 Lektionen geschafft');
  // Startseite zeigt jetzt den nächsten Schritt
  await page.goto('/#/');
  await expect(page.locator('.beginner-hero')).toContainText('Das Brett und das Ziel');
  await expect(page.locator('.plan')).toHaveCount(0);
  // Turm-Lektion: zweiter Schritt sind die Sterne
  await page.goto('/#/lesson/r-rook');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.lesson-card')).toContainText('Sammle mit dem Turm alle Sterne ein');
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeDisabled();
  for (const m of ['a1a6', 'a6f6', 'f6f2']) { await playMove(page, m); await page.waitForTimeout(300); }
  await expect(page.locator('.lesson-card')).toContainText('Geschafft in 3 Zügen');
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeEnabled();
  // Partie-Einstellung: Bruno vorgewählt, keine Wertungs-/Eröffnungsoptionen
  await page.goto('/#/play?bot=b1');
  await settle(page);
  await expect(page.locator('.bot-detail')).toContainText('Bruno');
  await expect(page.getByText('Gewertete Partie')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Bauernspiel startet, der Computer antwortet', async ({ page }) => {
  await page.goto('/#/lesson/r-pawngame');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.lesson-card')).toContainText('Gewinne das Bauernspiel');
  await playMove(page, 'e2e4');
  await expect(page.locator('.lesson-card')).toContainText('Du bist am Zug.');
  expect(await page.locator('cg-board piece.black').count()).toBe(8);
});

test('Konter-Training verlinkt die Grundlagen-Lektion', async ({ page }) => {
  await page.goto('/#/konter');
  await page.getByText('Erst die Grundlagen: worauf du achten musst').click();
  await expect(page).toHaveURL(/#\/lesson\/counter-principles$/);
  await expect(page.locator('.lesson-card')).toContainText('sicher auszugleichen');
});
