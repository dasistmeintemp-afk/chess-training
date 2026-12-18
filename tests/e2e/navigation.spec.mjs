// Alle Bereiche öffnen sich ohne Fehler.
import { test, expect } from './helpers.mjs';

const ROUTES = ['', 'play', 'puzzles', 'rush', 'train', 'lessons', 'basics', 'lesson/fork', 'lesson/r-rook', 'threats', 'classics', 'vision', 'program', 'calc',
  'repertoire', 'path', 'traps', 'trap/schaefer', 'explorer', 'mistakes', 'openings', 'opening/italian', 'endgames', 'endgame/kq',
  'analysis', 'games', 'stats', 'freunde', 'settings'];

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
  await expect(page.locator('.welcome-card')).toContainText('Kennst du die Schachregeln schon?');
  await page.getByRole('button', { name: 'Ja, ich kenne die Regeln' }).click();
  await expect(page.locator('.welcome-card')).toContainText('So findest du dich zurecht');
  await page.getByRole('button', { name: 'Verstanden' }).click();
  await expect(page.locator('.welcome-card')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.welcome-card')).toHaveCount(0);
});

test('Klänge des Standard-Sets lassen sich laden und dekodieren', async ({ page }) => {
  await page.goto('/#/settings');
  const ok = await page.evaluate(async () => {
    const c = new AudioContext();
    const out = [];
    for (const f of ['move', 'capture', 'check', 'castle', 'invalid', 'success', 'win', 'loss', 'lowtime']) {
      const b = await c.decodeAudioData(await (await fetch(`sounds/mix/${f}.mp3`)).arrayBuffer());
      out.push(b.duration > 0);
    }
    return out.every(Boolean);
  });
  expect(ok).toBe(true);
  await page.getByRole('button', { name: 'Rochade' }).click(); // Vorhören ohne Fehler
});

test('Start lädt nur die Startseite; andere Seiten erst beim Öffnen', async ({ page }) => {
  const views = new Set();
  page.on('request', (r) => { const m = /\/js\/views\/(\w+)\.js/.exec(r.url()); if (m) views.add(m[1]); });
  await page.goto('/');
  await expect(page.locator('.hero')).toBeVisible();
  await page.waitForTimeout(500); // vor dem Vorladen im Leerlauf (nach 2,5 s)
  expect([...views]).toEqual(['home']);
  await page.goto('/#/stats');
  await expect(page.locator('.topbar')).toContainText('Statistik');
  await expect.poll(() => views.has('stats')).toBe(true);
});
