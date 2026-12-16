// Großer Bildschirm: Seitenleiste; Handy: Tab-Leiste unten.
import { test, expect } from './helpers.mjs';

test('Navigation passend zur Bildschirmgröße', async ({ page }, info) => {
  await page.goto('/');
  if (info.project.name === 'handy') {
    await expect(page.locator('.tabbar')).toBeVisible();
    await expect(page.locator('.nav-logo')).toBeHidden();
    const box = await page.locator('.tabbar').boundingBox();
    expect(box.y + box.height).toBeGreaterThan(page.viewportSize().height - 20); // unten (schwebend, mit kleinem Abstand)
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

test('Puzzle und Partie passen ohne Scrollen auf den Bildschirm (Handy)', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'nur Handy');
  await page.goto('/#/puzzles');
  await expect(page.locator('.side-col')).toContainText('Puzzle #');
  const fit = () => page.evaluate(() => {
    const vis = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); const tab = document.querySelector('.tabbar'); const limit = document.body.classList.contains('no-tabs') || !tab ? innerHeight : tab.getBoundingClientRect().top; return b.bottom <= limit + 1; };
    return { scroll: document.documentElement.scrollHeight - innerHeight, hint: vis('.side-col .row-btns'), coach: vis('.coach-msg') };
  });
  let r = await fit();
  expect(r.scroll).toBeLessThanOrEqual(2);
  expect(r.hint).toBe(true);
  await page.evaluate(() => localStorage.setItem('sct.current', JSON.stringify({ id: 'fit1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5'], sans: ['e4', 'e5'], userColor: 'w', botId: 'b5', rated: false, time: null, clocks: null, help: true, openingId: null, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null })));
  await page.goto('/#/game');
  await expect(page.locator('.coach-msg').first()).toBeVisible({ timeout: 20000 });
  r = await fit();
  expect(r.scroll).toBeLessThanOrEqual(2);
  expect(r.coach).toBe(true);
});

test('Fenster „Neu in Version“ lässt sich bei langen Listen scrollen', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 600 } })).newPage();
  await page.addInitScript(() => localStorage.setItem('sct.seenVersion', '2.9.0'));
  await page.goto('/');
  const body = page.locator('.modal .modal-body');
  await expect(body).toBeVisible();
  const m = await body.evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
  expect(m.sh).toBeGreaterThan(m.ch);
  await body.hover();
  await page.mouse.wheel(0, 400);
  await expect.poll(() => body.evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  await expect(page.locator('.modal .modal-buttons .btn')).toBeInViewport();
});
