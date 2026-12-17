// Aufgaben schicken und lösen, Eltern-Ansicht (Gruppen-Admin sieht den Fortschritt).
import { test, expect, INVITE, settle, playMove } from './helpers.mjs';

async function account(request, browser, baseURL, name, viewport) {
  const res = await request.post('/api/register', { data: { name, password: 'geheim1234', invite: INVITE } });
  expect(res.ok()).toBeTruthy();
  const { token } = await res.json();
  const page = await (await browser.newContext({ viewport })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const server = new URL(baseURL).origin;
  await page.addInitScript(([t, n, s]) => {
    localStorage.setItem('sct.seenVersion', '99.0.0');
    if (!localStorage.getItem('sct.sync')) localStorage.setItem('sct.sync', JSON.stringify({ server: s, token: t, name: n }));
  }, [token, name, server]);
  page.errors = errors; page.token = token;
  return page;
}

test('Aufgabe schicken, lösen und in der Eltern-Ansicht sehen', async ({ request, browser, baseURL }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  const vp = { width: 1366, height: 860 };
  const kindName = `Kind-${Date.now() % 100000}`;
  const kind = await account(request, browser, baseURL, kindName, vp);
  const eltern = await account(request, browser, baseURL, 'admin-eltern', vp);
  // Kind öffnet die App einmal (synchronisiert seinen Stand)
  await kind.goto('/#/');
  // Eltern: Stellung (Matt in 1) im Analysebrett laden und als Aufgabe schicken
  await eltern.goto('/#/analysis');
  await settle(eltern);
  await eltern.getByRole('button', { name: 'FEN / PGN laden' }).click();
  await eltern.locator('.modal textarea').fill('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
  await eltern.locator('.modal').getByRole('button', { name: 'Laden' }).click();
  await eltern.getByRole('button', { name: 'Als Aufgabe schicken' }).click();
  const dlg = eltern.locator('.modal');
  await dlg.locator('input.select').fill('Matt in 1');
  await dlg.locator('.task-to', { hasText: kindName }).locator('input').check();
  await dlg.getByRole('button', { name: 'Schicken' }).click();
  await expect(eltern.locator('.toast')).toContainText('Aufgabe an');
  // Kind: Aufgabe sehen und lösen (erst falsch, dann richtig)
  await kind.goto('/#/freunde');
  await expect(kind.locator('.family-links')).toContainText('1 offen');
  await kind.goto('/#/aufgaben');
  await kind.locator('.list-item', { hasText: 'Matt in 1' }).click();
  await settle(kind);
  await playMove(kind, 'a1a2');
  await expect(kind.locator('.puzzle-msg')).toContainText('Nicht ganz', { timeout: 30_000 });
  await kind.getByRole('button', { name: 'Nochmal' }).click();
  await playMove(kind, 'a1a8');
  await expect(kind.locator('.puzzle-msg')).toContainText('Gelöst', { timeout: 30_000 });
  // Eltern: Ergebnis und Eltern-Ansicht
  await eltern.goto('/#/aufgaben');
  await expect(eltern.locator('.task-sent')).toContainText('gelöst (2. Versuch)');
  await eltern.goto('/#/freunde');
  await eltern.locator('.family-links a', { hasText: 'Fortschritt in' }).first().click();
  const card = eltern.locator('.member-card', { hasText: kindName });
  await expect(card).toContainText('Aufgaben');
  await expect(card).toContainText('1/1');
  expect(kind.errors).toEqual([]); expect(eltern.errors).toEqual([]);
});
