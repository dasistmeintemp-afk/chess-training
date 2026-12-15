// Robustheit: Engine-Absturz, voller Speicher, beschädigte Daten.
import { test, expect } from './helpers.mjs';

test('Engine stürzt mitten in der Analyse ab: Aufgabe endet, Engine läuft danach wieder', async ({ page }) => {
  await page.goto('/');
  const res = await page.evaluate(async () => {
    const { getEngine } = await import('/js/engine.js');
    const h = getEngine('analysis'); const e = h.local || h; // Engine im Gerät (nicht die Server-Weiche)
    await e.ready;
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const long = e.analyse({ fen: start, depth: 60 });
    await new Promise((r) => setTimeout(r, 800));
    e.dead = true; // Absturz des Workers simulieren
    const t0 = performance.now();
    const first = await long;
    const waited = performance.now() - t0;
    const second = await e.analyse({ fen: start, depth: 8 });
    return { first, waited, second: second?.bestmove };
  });
  expect(res.first).toBeNull();
  expect(res.waited).toBeLessThan(5000);
  expect(res.second).toMatch(/^[a-h][1-8][a-h][1-8]/);
});

test('voller Speicher: verständliche Meldung statt Absturz', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(page.locator('.switch-row').first()).toBeVisible();
  const filled = await page.evaluate(() => {
    const chunk = 'x'.repeat(512 * 1024); let i = 0;
    try { for (; i < 200; i++) localStorage.setItem(`junk.${i}`, chunk); } catch { /* voll */ }
    // Rest auffüllen
    try { for (let j = 0; j < 2000; j++) localStorage.setItem(`junk.s${j}`, 'x'.repeat(4096)); } catch { /* voll */ }
    return i;
  });
  expect(filled).toBeGreaterThan(0);
  // wie ein größerer Fortschritt (z. B. viele Partien): darf nicht abstürzen
  const saved = await page.evaluate(async () => (await import('/js/storage.js')).safeSetItem('sct.test-gross', 'x'.repeat(200 * 1024)));
  expect(saved).toBe(false);
  await expect(page.locator('.toast').last()).toContainText('Speicher ist voll');
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('junk.')) localStorage.removeItem(k); });
});

test('beschädigte Daten: alle Bereiche bleiben bedienbar', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const bad = {
      'sct.puzzles': { rating: 'kaputt', done: null, history: 5 }, 'sct.rating': { r: null, games: 'x' }, 'sct.mistakes': { kein: 'array' },
      'sct.activity': [1, 2], 'sct.lessons': 'text', 'sct.program': [1], 'sct.path': { exams: 'x' }, 'sct.traps': 7, 'sct.repertoire': 'x',
      'sct.threats': [], 'sct.calc': 'x', 'sct.classics': 3, 'sct.achievements': { a: 1 }, 'sct.current': { moves: 'x' }, 'sct.openings': [], 'sct.endgames': 'x',
    };
    for (const [k, v] of Object.entries(bad)) localStorage.setItem(k, JSON.stringify(v));
    localStorage.setItem('sct.vision', '{ kaputt');
  });
  for (const r of ['', 'puzzles', 'stats', 'mistakes', 'lessons', 'program', 'path', 'traps', 'repertoire', 'threats', 'calc', 'classics', 'vision', 'train', 'openings', 'endgames', 'play', 'games', 'settings']) {
    await page.goto(`/#/${r}`);
    await expect(page.locator('main').first(), `#/${r}`).toBeVisible();
    await expect(page.locator('main').first(), `#/${r}`).not.toContainText('schiefgegangen');
  }
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('sct.') && k !== 'sct.seenVersion') localStorage.removeItem(k); });
});
