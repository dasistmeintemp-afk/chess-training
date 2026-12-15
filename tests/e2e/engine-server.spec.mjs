// Server-Engine: angemeldet rechnen Coach, Analysebrett und Partieanalyse auf dem Server.
import { test, expect, INVITE, playMove, settle } from './helpers.mjs';

test('angemeldet: Analysebrett und Coach nutzen die Server-Engine, abschaltbar', async ({ page }) => {
  const name = `Engine${Date.now() % 100000}`;
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.locator('.sync-form input[placeholder="Name"]').fill(name);
  await page.locator('.sync-form input[type=password]').fill('geheim1234');
  await page.locator('.sync-form input[placeholder="Einladungscode"]').fill(INVITE);
  await page.locator('.sync-form button[type=submit]').click();
  await expect(page.locator('.sync-card')).toContainText(`Angemeldet als ${name}`);
  await page.reload();
  await expect(page.locator('.engine-card')).toContainText('Aktiv: Stockfish 19 auf dem Server', { timeout: 15000 });

  // Analysebrett: rechnet auf dem Server
  const calls = [];
  page.on('request', (r) => { if (r.url().includes('/api/engine/eval')) calls.push(r.url()); });
  await page.goto('/#/analysis'); await settle(page);
  await expect(page.locator('main')).toContainText('Stockfish 19 · Server', { timeout: 15000 });

  // Coach-Partie: Bewertung kommt vom Server
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('sct.settings') || '{}'); localStorage.setItem('sct.settings', JSON.stringify({ ...s, lastBot: 'b3', lastColor: 'w', lastHelp: true, lastRated: false })); });
  await page.goto('/#/play'); await settle(page);
  await page.getByRole('button', { name: 'Partie starten' }).click(); await settle(page);
  await playMove(page, 'e2e4');
  await expect(page.locator('.coach-msg.fb')).not.toContainText('bewertet', { timeout: 15000 });
  expect(calls.length).toBeGreaterThan(0);

  // abschalten: Einstellung bleibt, Gerät rechnet
  await page.goto('/#/settings');
  const box = page.locator('.engine-card label.switch-row', { hasText: 'Engine auf dem Server nutzen' }).locator('input');
  await box.uncheck();
  await expect(page.locator('.engine-card')).toContainText('Verfügbar: Stockfish 19');
  await page.goto('/#/analysis'); await settle(page);
  await expect(page.locator('main')).not.toContainText('· Server', { timeout: 5000 });
});
