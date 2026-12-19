// Lernpartie, Jagdspiel, Turniere, Server-Übersicht und Analyse auf dem Server.
import { test, expect, INVITE, playMove, settle } from './helpers.mjs';

async function signUp(page, name) {
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.locator('.sync-form input[placeholder="Name"]').fill(name);
  await page.locator('.sync-form input[type=password]').fill('geheim1234');
  await page.locator('.sync-form input[placeholder="Einladungscode"]').fill(INVITE);
  await page.locator('.sync-form button[type=submit]').click();
  await expect(page.locator('.sync-card')).toContainText(`Angemeldet als ${name}`);
}
const api = async (page, method, path, body, token) => {
  const r = await page.request.fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, data: body ? JSON.stringify(body) : undefined });
  return r.json();
};

test('Lernpartie gegen Bruno: Coach leitet die Eröffnung an', async ({ page }) => {
  await page.goto('/#/play?bot=b1'); await settle(page);
  await page.getByRole('button', { name: 'Partie starten' }).click(); await settle(page);
  await expect(page.locator('.coach')).toContainText('Lernpartie', { timeout: 15000 });
  await expect(page.locator('.coach')).toContainText('Mittelbauern');
  await playMove(page, 'e2e4');
  await expect(page.locator('.movelist .mv')).toHaveCount(2, { timeout: 30000 });
  await expect(page.locator('.coach')).toContainText('Springer', { timeout: 15000 });
});

test('Jagdspiel: Dame gegen Bauern, der Computer zieht einen Bauern', async ({ page }) => {
  await page.goto('/#/lesson/r-games'); await settle(page);
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.lesson-card')).toContainText('Dame gegen sechs Bauern');
  await playMove(page, 'd1d4');
  await expect(page.locator('.lesson-card')).toContainText('noch 6 Bauern', { timeout: 5000 });
});

test('Turnier im Freunde-Tab: anlegen, andere melden sich an, starten, Tabelle', async ({ page }) => {
  const me = `Turnier${Date.now() % 100000}`;
  await signUp(page, me);
  const others = [];
  for (const n of ['A', 'B']) {
    const r = await api(page, 'POST', '/api/register', { name: `${me}${n}`, password: 'geheim1234', invite: INVITE });
    others.push(r.token);
  }
  await page.goto('/#/freunde'); await settle(page);
  await page.getByRole('button', { name: 'Neues Turnier' }).click();
  await page.locator('.modal input.select').fill(`Cup ${me}`);
  await page.locator('.modal button.primary').click();
  await expect(page).toHaveURL(/#\/turnier\/[0-9a-f]{16}$/);
  const id = page.url().split('/').pop();
  for (const t of others) await api(page, 'POST', `/api/tournaments/${id}/join`, {}, t);
  await page.reload(); await settle(page);
  await expect(page.locator('main')).toContainText('Angemeldet (3)');
  await page.getByRole('button', { name: 'Starten' }).click();
  await page.locator('.modal button.primary').click();
  await expect(page.locator('.tournament-table')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('.tournament-table tr')).toHaveCount(4);
  await expect(page.locator('main')).toContainText('Runde 3');
  await page.goto('/#/freunde'); await settle(page);
  await expect(page.locator('.tournament-row', { hasText: `Cup ${me}` })).toContainText('läuft');
});

test('Administrator: Server-Übersicht und Backup anlegen', async ({ page }) => {
  await signUp(page, 'admin-server');
  await page.goto('/#/verwaltung'); await settle(page);
  await expect(page.locator('.stat-grid')).toContainText('Server-Engine', { timeout: 10000 });
  await expect(page.locator('.stat-grid')).toContainText('2 Kerne');
  // Endspiel-Datenbank: noch nicht geladen, Knopf zum Laden (nicht gedrückt – wären 1 GB)
  await expect(page.locator('.tablebase-card')).toContainText('höchstens 5 Steinen');
  await expect(page.locator('.tablebase-card').getByRole('button', { name: 'Laden' })).toBeVisible();
  const before = await page.locator('.admin-user', { hasText: /kB|MB/ }).count();
  await page.getByRole('button', { name: 'Backup jetzt erstellen' }).click();
  await expect(page.locator('.toast').last()).toContainText('erstellt');
  await expect.poll(() => page.locator('.admin-user', { hasText: /kB|MB/ }).count()).toBeGreaterThan(before);
});

test('Analyse vom Server: fertige Partie wird dort gerechnet und sofort übernommen', async ({ page }) => {
  await signUp(page, `Analyse${Date.now() % 100000}`);
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('sct.settings') || '{}'); localStorage.setItem('sct.settings', JSON.stringify({ ...s, lastBot: 'b3', lastColor: 'w', lastHelp: false, lastRated: false })); });
  await page.goto('/#/play'); await settle(page);
  await page.getByRole('button', { name: 'Partie starten' }).click(); await settle(page);
  for (const [m, n] of [['e2e4', 2], ['g1f3', 4]]) { await playMove(page, m); await expect(page.locator('.movelist .mv')).toHaveCount(n, { timeout: 30000 }); }
  const calls = [];
  let gameId = null;
  page.on('request', (r) => {
    if (!/\/api\/analysis/.test(r.url())) return;
    calls.push(`${r.method()} ${new URL(r.url()).pathname}`);
    if (r.method() === 'POST') gameId = JSON.parse(r.postData() || '{}').id;
  });
  await page.locator('.controls button', { hasText: 'Aufgeben' }).click();
  await page.locator('.modal button.danger').click();
  await expect.poll(() => calls.some((c) => c === 'POST /api/analysis')).toBe(true);
  // warten, bis der Server fertig ist, dann die Analyse öffnen: kommt ohne eigene Rechnung
  await expect.poll(async () => (await page.request.get(`/api/analysis/${gameId}`, { headers: { Authorization: `Bearer ${await page.evaluate(() => JSON.parse(localStorage.getItem('sct.sync')).token)}` } }).then((r) => r.json())).status, { timeout: 60000 }).toBe('done');
  await page.goto(`/#/review/${gameId}`);
  await expect(page.locator('main')).toContainText('Genauigkeit', { timeout: 20000 });
  expect(calls).toContain(`GET /api/analysis/${gameId}`);
});
