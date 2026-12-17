// Online: Zuschauen, Reaktionen, Wertung je Bedenkzeit, Statistik und Duell-Seite.
import { test, expect, INVITE, settle, playMove } from './helpers.mjs';

const suffix = Math.random().toString(36).slice(2, 7);
async function account(request, browser, baseURL, name) {
  const res = await request.post('/api/register', { data: { name, password: 'geheim1234', invite: INVITE } });
  expect(res.ok()).toBeTruthy();
  const { token } = await res.json();
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 860 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const server = new URL(baseURL).origin;
  await page.addInitScript(([t, n, s]) => {
    localStorage.setItem('sct.seenVersion', '99.0.0');
    if (!localStorage.getItem('sct.sync')) localStorage.setItem('sct.sync', JSON.stringify({ server: s, token: t, name: n }));
  }, [token, name, server]);
  page.errors = errors;
  return page;
}

test('Zuschauen, Reaktion, Blitz-Wertung, Statistik und Duell', async ({ request, browser, baseURL }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  const ana = await account(request, browser, baseURL, `Ana-${suffix}`);
  const bob = await account(request, browser, baseURL, `Bob-${suffix}`);
  const zoe = await account(request, browser, baseURL, `Zoe-${suffix}`);
  await bob.goto('/#/online');
  await ana.goto('/#/online');
  await ana.locator('.player-row', { hasText: `Bob-${suffix}` }).getByRole('button', { name: 'Herausfordern' }).click();
  await ana.locator('.modal .tc-btn', { hasText: '3 Min' }).click();
  await ana.locator('.modal .seg button', { hasText: 'Weiß' }).click();
  await ana.locator('.modal .btn.primary').click();
  await bob.locator('.online-row.attention').getByRole('button', { name: 'Annehmen' }).click({ timeout: 15000 });
  await ana.locator('a.online-row', { hasText: `Bob-${suffix}` }).click();
  await settle(ana); await settle(bob);
  await playMove(ana, 'f2f3');
  await expect(bob.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });

  // Zoe sieht die Partie in der Lobby und schaut zu
  await zoe.goto('/#/online');
  await zoe.locator('.online-row', { hasText: `Ana-${suffix} – Bob-${suffix}` }).click({ timeout: 15000 });
  await expect(zoe.locator('.status')).toContainText(`Bob-${suffix} ist am Zug`);
  await expect(zoe.locator('.watch-tag')).toBeVisible();
  await expect(zoe.locator('.react-bar')).toBeHidden();
  await expect(zoe.locator('.controls')).not.toContainText('Aufgeben');

  // Bob schickt eine Reaktion, Ana sieht sie als Sprechblase
  await bob.locator('.react-btn', { hasText: '🔥' }).click();
  await expect(ana.locator('.react-bubble', { hasText: '🔥' })).toBeVisible({ timeout: 10000 });

  await playMove(bob, 'e7e5');
  await expect(zoe.locator('.status')).toContainText(`Ana-${suffix} ist am Zug`, { timeout: 10000 });
  await expect(ana.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(ana, 'g2g4');
  await expect(bob.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(bob, 'd8h4');
  await expect(zoe.locator('.status')).toContainText(`Bob-${suffix} gewinnt`, { timeout: 10000 });
  await expect(ana.locator('.modal')).toContainText('Blitz-Wertung', { timeout: 10000 });

  // Statistik von Bob: Blitz-Wertung über 1200, ein Sieg
  await bob.goto('/#/online/statistik');
  const blitz = bob.locator('.rating-tiles .stat-tile', { hasText: 'Blitz' });
  await expect(blitz).toContainText('1 Partie');
  expect(+(await blitz.locator('b').textContent())).toBeGreaterThan(1200);
  await expect(bob.locator('main')).toContainText(`Ana-${suffix}`);
  // Duell-Seite aus Sicht von Ana: 0 : 1
  await ana.goto('/#/online');
  await ana.locator('.player-row', { hasText: `Bob-${suffix}` }).locator('a.grow').click();
  await expect(ana.locator('.duel-num')).toContainText('0');
  await expect(ana.locator('.duel-num')).toContainText('1');
  await expect(ana.locator('.duel-hero')).toContainText('1 Niederlage in Folge');
  await expect(ana.locator('.duel-form .f-l')).toHaveCount(1);
  for (const p of [ana, bob, zoe]) expect(p.errors).toEqual([]);
});
