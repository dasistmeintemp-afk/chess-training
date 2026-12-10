// Trainingsbereiche: Explorer, Fallen-Kurs, „Was droht?“, Stufen-Pfad.
import { test, expect, playMove } from './helpers.mjs';

test('Eröffnungs-Explorer: Statistik und Training gegen die Datenbank', async ({ page }) => {
  await page.goto('/#/explorer');
  await expect(page.locator('.explorer-name')).toContainText('Partien');
  await expect(page.locator('.explorer-row:not(.head)').first()).toBeVisible();
  await page.getByRole('button', { name: 'Als Weiß üben' }).click();
  await playMove(page, 'e2e4');
  await expect(page.locator('.side-col')).toContainText('Meisterzug', { timeout: 30_000 });
});

test('Fallen-Kurs: Schäfermatt stellen und erkennen', async ({ page }) => {
  await page.goto('/#/trap/schaefer/set');
  for (const mv of ['e2e4', 'f1c4', 'd1h5', 'h5f7']) { await playMove(page, mv); await page.waitForTimeout(1100); }
  await expect(page.locator('.task-msg')).toContainText('Falle gestellt');
  await page.goto('/#/trap/schaefer/avoid');
  await expect(page.locator('.task-msg')).toContainText('Achtung', { timeout: 15_000 });
  await playMove(page, 'g7g6');
  await expect(page.locator('.task-msg')).toContainText('nicht in die Falle getappt', { timeout: 30_000 });
});

test('„Was droht?“: mehrfach „Lösung zeigen“ ergibt genau einen Weiter-Knopf', async ({ page }) => {
  await page.goto('/#/threats');
  await page.getByRole('button', { name: 'Drohung zeigen' }).click();
  const show = page.getByRole('button', { name: 'Lösung zeigen' });
  await show.click();
  await expect(page.getByRole('button', { name: 'Nächste Übung' })).toHaveCount(1);
  await expect(show).toHaveCount(0);
});

test('Stufen-Pfad zeigt die Stufen und startet die Prüfung', async ({ page }) => {
  await page.goto('/#/path');
  await expect(page.locator('.path-stage')).toHaveCount(4);
  await page.goto('/#/path/exam/s1');
  await expect(page.locator('.side-col')).toContainText('Aufgabe 1/10');
});
