// Alle Bereiche öffnen sich ohne Fehler.
import { test, expect, playMove } from './helpers.mjs';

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

test('Erfolgs-Karte: wegwischen, Schließen-Knopf, daneben klicken, Esc; Antippen öffnet die Statistik', async ({ page }) => {
  await page.goto('/#/train');
  await expect(page.locator('main').first()).toBeVisible();
  const show = () => page.evaluate(async () => { const { revealAchievements } = await import('/js/celebrate.js'); revealAchievements([{ title: 'Testerfolg', desc: 'nur zum Testen' }]); });
  const pop = page.locator('.ach-pop');
  const swipe = async (dx, dy) => {
    const b = await pop.boundingBox();
    const x = b.x + b.width / 2; const y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  };
  // zu kurz gewischt: Karte springt zurück und bleibt
  await show(); await expect(pop).toBeVisible(); await page.waitForTimeout(800);
  await swipe(0, -15);
  await page.waitForTimeout(400);
  await expect(pop).toBeVisible();
  // nach oben weggewischt: weg, ohne zur Statistik zu springen
  await swipe(0, -90);
  await expect(pop).toHaveCount(0);
  expect(page.url()).toContain('#/train');
  // Schließen-Knopf
  await show(); await page.locator('.ach-close').click();
  await expect(pop).toHaveCount(0);
  expect(page.url()).toContain('#/train');
  // daneben klicken
  await show(); await expect(pop).toBeVisible();
  await page.mouse.click(5, 400);
  await expect(pop).toHaveCount(0);
  // Esc
  await show(); await expect(pop).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  // Antippen öffnet die Statistik
  await show(); await page.waitForTimeout(800);
  await pop.click();
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(pop).toHaveCount(0);
});

test('Handy: Einstellungen und Coach als Tabs unten, kein zweites Zahnrad in der Kopfzeile', async ({ page }, info) => {
  test.skip(info.project.name !== 'handy', 'Handy-Ansicht');
  await page.goto('/#/puzzles');
  await expect(page.locator('.topbar [href="#/settings"]:visible')).toHaveCount(0);
  await page.locator('.tabbar .tab-settings').click();
  await expect(page).toHaveURL(/#\/settings$/);
  await expect(page.locator('.tabbar .tab-settings')).toHaveClass(/active/);
  await page.locator('.tabbar .tab', { hasText: 'Coach' }).click();
  await expect(page).toHaveURL(/#\/coach$/);
  await expect(page.locator('.ct-log')).toContainText('Hallo');
  await page.goto('/#/');
  await expect(page.locator('.topbar [href="#/settings"]:visible')).toHaveCount(0); // auch nicht auf der Startseite
});

test('Figurensymbole sind Standard: Zugliste, Puzzle-Lösung und Analyse zeigen ♘ statt S', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('figDefault')) { sessionStorage.setItem('figDefault', '1'); localStorage.removeItem('sct.settings'); } });
  await page.goto('/#/analysis');
  await playMove(page, 'g1f3');
  await expect(page.locator('.main-line, .analysis-moves, .moves-card, main').first()).toContainText('♘f3');
  await page.goto('/#/settings');
  await expect(page.locator('.switch-row', { hasText: 'Figurensymbole' }).locator('input')).toBeChecked();
  // abgeschaltet: Buchstaben
  await page.locator('.switch-row', { hasText: 'Figurensymbole' }).locator('input').uncheck();
  await page.goto('/#/analysis');
  await playMove(page, 'g1f3');
  await expect(page.locator('main')).toContainText('Sf3');
});
