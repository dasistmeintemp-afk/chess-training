// Familie: Verwaltung mit Einladungslink/QR-Code, Beitritt per Link, Rangliste, neuer Code.
import { test, expect, INVITE } from './helpers.mjs';

async function newPage(browser) {
  const p = await (await browser.newContext()).newPage();
  await p.addInitScript(() => localStorage.setItem('sct.seenVersion', '99.0.0'));
  return p;
}

test('Einladen per Link, Beitreten, Rangliste und neuer Code', async ({ browser }) => {
  // Administrator legt sein Konto an
  const admin = await newPage(browser);
  await admin.goto('/#/settings');
  await admin.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await admin.locator('.sync-form input[placeholder="Name"]').fill('Admin-E2E');
  await admin.locator('.sync-form input[type=password]').fill('geheim1234');
  await admin.locator('.sync-form input[placeholder="Einladungscode"]').fill(INVITE);
  await admin.locator('.sync-form button[type=submit]').click();
  await admin.getByRole('link', { name: 'Konto & Gruppen' }).click();
  await expect(admin.locator('.profile-box')).toContainText('Verwaltung & Einladen');
  await admin.getByRole('link', { name: 'Verwaltung & Einladen' }).click();
  // Gruppe „Familie“ (andere Tests legen evtl. weitere Gruppen an – dann ist die Einladung eingeklappt)
  const fam = admin.locator('.group-card', { has: admin.locator('h3', { hasText: /^Familie$/ }) });
  await fam.locator('details').evaluate((d) => { d.open = true; });
  await expect(fam.locator('.invite-qr svg')).toBeVisible();
  const link = (await fam.locator('.invite-link').textContent()).trim();
  expect(link).toContain('#/beitreten?code=');

  // Familienmitglied öffnet den Link: Code ist eingetragen
  const kid = await newPage(browser);
  await kid.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  await expect(kid.locator('input[placeholder="Einladungscode"]')).toHaveValue(INVITE);
  await kid.locator('input[placeholder^="Dein Name"]').fill('Kind-E2E');
  await kid.locator('input[type=password]').fill('geheim1234');
  await kid.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(kid.locator('main')).toContainText('Hallo Kind-E2E');

  // Rangliste zeigt beide
  await kid.evaluate(() => localStorage.setItem('sct.puzzles', JSON.stringify({ rating: 1234, done: { 1: 1 }, history: [{ t: Date.now(), r: 1234 }] })));
  await kid.goto('/#/rangliste');
  await expect(kid.locator('.rank-list')).toContainText('Kind-E2E (du)');
  await expect(kid.locator('.rank-list')).toContainText('1234');
  await admin.goto('/#/rangliste');
  await expect(admin.locator('.rank-list')).toContainText('Admin-E2E (du)');
  await expect(admin.locator('.rank-list')).toContainText('Kind-E2E');

  // Verwaltung: Konten sichtbar; neuer Code macht den alten Link ungültig.
  // Geprüft an einer eigenen Gruppe – den gemeinsamen Code der „Familie“ brauchen andere Tests gleichzeitig.
  await admin.goto('/#/verwaltung');
  await expect(fam.locator('.admin-user', { hasText: 'Kind-E2E' })).toBeVisible();
  const own = `Codetest-${Date.now() % 100000}`;
  await admin.evaluate(async (name) => { const m = await import('/js/sync.js'); await m.createGroup(name); }, own);
  await admin.reload();
  const grp = admin.locator('.group-card', { hasText: own });
  await grp.locator('details').evaluate((d) => { d.open = true; });
  const oldLink = (await grp.locator('.invite-link').textContent()).trim();
  await grp.getByRole('button', { name: 'Neuen Code erzeugen' }).click();
  await admin.locator('.modal button.primary').click();
  await expect(grp.locator('.invite-link')).not.toHaveText(oldLink);
  const late = await newPage(browser);
  await late.goto(oldLink.replace(/^https?:\/\/[^/]+/, ''));
  await late.locator('input[placeholder^="Dein Name"]').fill('Zu-Spaet');
  await late.locator('input[type=password]').fill('geheim1234');
  await late.getByRole('button', { name: 'Konto erstellen' }).click();
  await expect(late.locator('main')).toContainText('Einladungscode stimmt nicht');
});

test('Datenschutz: Seite ohne Anmeldung, Daten herunterladen und Konto löschen', async ({ page, request }) => {
  await page.goto('/#/datenschutz');
  await expect(page.locator('main')).toContainText('Keine Werbung, keine Tracker');
  const name = `Weg${Date.now() % 100000}`;
  const { token } = await (await request.post('/api/register', { data: { name, password: 'geheim1234', invite: INVITE } })).json();
  await page.evaluate(([t, n]) => localStorage.setItem('sct.sync', JSON.stringify({ server: location.origin, token: t, name: n })), [token, name]);
  await page.goto('/#/settings');
  await expect(page.locator('.sync-card')).toContainText(`Angemeldet als ${name}`);
  await page.getByRole('link', { name: 'Konto & Gruppen' }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Meine Daten herunterladen' }).click();
  expect((await dl).suggestedFilename()).toMatch(/schachtrainer-meine-daten/);
  await page.getByRole('button', { name: 'Konto löschen' }).click();
  await page.locator('.modal input[type=password]').fill('geheim1234');
  await page.locator('.modal .btn.danger').click();
  await expect(page.locator('.sync-card')).not.toContainText('Angemeldet als');
  expect((await request.post('/api/login', { data: { name, password: 'geheim1234' } })).status()).toBe(401);
});
