// Gruppen: anlegen, per Link beitreten, Sichtbarkeit nur innerhalb der Gruppe, offene Herausforderung.
import { test, expect, INVITE } from './helpers.mjs';

const sfx = Math.random().toString(36).slice(2, 6);
async function signedIn(browser, baseURL, request, name, invite, existing = false) {
  let res = await request.post('/api/register', { data: { name, password: 'geheim1234', invite } });
  if (res.status() === 409 && existing) res = await request.post('/api/login', { data: { name, password: 'geheim1234' } });
  expect(res.ok(), `${name}: ${res.status()} ${await res.text()}`).toBeTruthy();
  const { token } = await res.json();
  const page = await (await browser.newContext()).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.addInitScript(([t, n, s]) => {
    localStorage.setItem('sct.seenVersion', '99.0.0');
    if (!localStorage.getItem('sct.sync')) localStorage.setItem('sct.sync', JSON.stringify({ server: s, token: t, name: n }));
  }, [token, name, new URL(baseURL).origin]);
  return page;
}

test('Gruppe anlegen, per Link beitreten, nur die eigene Gruppe sehen, offene Herausforderung', async ({ browser, baseURL, request }) => {
  const admin = await signedIn(browser, baseURL, request, 'Admin-Gruppen', INVITE, true); // in ADMIN_NAMES
  await request.post('/api/register', { data: { name: `Fam-${sfx}`, password: 'geheim1234', invite: INVITE } });
  await admin.goto('/#/verwaltung');
  await admin.locator('input[placeholder^="Name der neuen Gruppe"]').fill(`Freunde-${sfx}`);
  await admin.getByRole('button', { name: 'Anlegen' }).click();
  const card = admin.locator('.group-card', { hasText: `Freunde-${sfx}` });
  await expect(card.locator('.invite-link')).toBeVisible();
  const link = (await card.locator('.invite-link').textContent()).trim();

  // Freund registriert sich über den Link der neuen Gruppe
  const friendCtx = await browser.newContext();
  const friend = await friendCtx.newPage();
  await friend.addInitScript(() => localStorage.setItem('sct.seenVersion', '99.0.0'));
  await friend.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  await friend.locator('input[placeholder^="Dein Name"]').fill(`Freund-${sfx}`);
  await friend.locator('input[type=password]').fill('geheim1234');
  await friend.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(friend.locator('main')).toContainText(`Hallo Freund-${sfx}`);

  // Freund sieht den Admin (gemeinsame Gruppe), aber niemanden aus der Familie
  await friend.goto('/#/online');
  await expect(friend.locator('.player-row', { hasText: 'Admin-Gruppen' })).toBeVisible();
  await expect(friend.locator('.player-row', { hasText: `Fam-${sfx}` })).toHaveCount(0);
  // Admin ist in zwei Gruppen: Filter vorhanden
  await admin.goto('/#/online');
  await expect(admin.locator('.group-seg button', { hasText: `Freunde-${sfx}` })).toBeVisible();

  // offene Herausforderung des Freundes erscheint beim Admin
  await friend.getByRole('button', { name: /Offene Herausforderung/ }).click();
  await friend.locator('.modal .tc-btn', { hasText: '5 Min' }).click();
  await friend.locator('.modal .btn.primary').click();
  await expect(friend.locator('main')).toContainText(`Offen in „Freunde-${sfx}“`);
  const seek = admin.locator('.seek-row', { hasText: `Freund-${sfx} sucht einen Gegner` });
  await expect(seek).toBeVisible({ timeout: 15000 });
  await seek.getByRole('button', { name: 'Annehmen' }).click();
  await expect(admin).toHaveURL(/#\/online\/[0-9a-f]{16}$/);
  await expect(admin.locator('.topbar h1')).toContainText(`gegen Freund-${sfx}`);
  await expect(friend.locator('a.online-row', { hasText: 'Admin-Gruppen' })).toBeVisible({ timeout: 15000 });

  // Einstellungen des Freundes: Gruppe in der Liste
  await friend.goto('/#/konto');
  await expect(friend.locator('.group-list')).toContainText(`Freunde-${sfx}`);
  expect(admin.errors).toEqual([]);
});

test('Tab „Freunde“: Rangliste, Mitglieder, Herausfordern, Code eingeben', async ({ browser, baseURL, request }) => {
  const a = await signedIn(browser, baseURL, request, `Fa-${sfx}`, INVITE);
  await request.post('/api/register', { data: { name: `Fb-${sfx}`, password: 'geheim1234', invite: INVITE } });
  await a.goto('/');
  await a.locator('.tab', { hasText: 'Freunde' }).click();
  await expect(a).toHaveURL(/#\/freunde$/);
  await expect(a.locator('.compact-rank')).toBeVisible();
  const row = a.locator('.member-row', { hasText: `Fb-${sfx}` });
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.getByRole('button', { name: 'Spielen' }).click();
  await expect(a.locator('.modal')).toContainText(`Fb-${sfx} herausfordern`);
  await a.locator('.modal .tc-btn', { hasText: '3 Tage' }).click();
  await a.locator('.modal .btn.primary').click();
  await expect(a.locator('.toast')).toContainText('Herausforderung');
  await a.getByRole('button', { name: 'Code eingeben' }).click();
  await expect(a.locator('.modal')).toContainText('Gruppe beitreten');
  await a.locator('.modal button', { hasText: 'Abbrechen' }).click();
  expect(a.errors).toEqual([]);
});
