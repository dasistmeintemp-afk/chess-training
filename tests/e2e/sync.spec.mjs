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

test('laufende Partie: am einen Gerät anfangen, am anderen weiterspielen', async ({ browser }) => {
  const name = `Lauf${Date.now() % 100000}`;
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  for (const p of [a, b]) await p.addInitScript(() => localStorage.setItem('sct.seenVersion', '99.0.0'));
  await signIn(a, name, true);
  await signIn(b, name, false);
  // Gerät A: Partie mit zwei Zügen gespeichert
  await a.evaluate(() => {
    const g = { id: 'lauf-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: ['e2e4', 'e7e5'], sans: ['e4', 'e5'], userColor: 'w', botId: 'b3', rated: false, time: null, clocks: null, help: false, openingId: null, takebacks: 0, hintsUsed: 0, startedAt: Date.now(), result: null, savedAt: Date.now() };
    localStorage.setItem('sct.current', JSON.stringify(g));
  });
  await a.goto('/#/settings');
  await a.getByRole('button', { name: 'Jetzt synchronisieren' }).click();
  await expect.poll(() => a.evaluate(() => (localStorage.getItem('sct.syncbase') || '').includes('lauf-1'))).toBe(true);
  // Gerät B: holt den Stand und zeigt die laufende Partie an
  await b.goto('/#/settings');
  await expect(async () => {
    await b.getByRole('button', { name: 'Jetzt synchronisieren' }).click();
    expect(await b.evaluate(() => JSON.parse(localStorage.getItem('sct.current') || 'null')?.moves?.length)).toBe(2);
  }).toPass({ timeout: 15000 });
  await b.goto('/#/');
  await expect(b.locator('.hero')).toContainText('Partie läuft');
  await b.locator('.hero a', { hasText: 'Weiterspielen' }).click();
  await expect(b.locator('.movelist')).toContainText('e5');
});
