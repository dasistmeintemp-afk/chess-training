// Online spielen: zwei Konten fordern sich heraus, spielen eine Partie mit Uhr, danach lokal analysieren.
import { test, expect, INVITE, playMove, settle } from './helpers.mjs';

const suffix = Math.random().toString(36).slice(2, 7);
async function account(request, browser, baseURL, name) {
  const res = await request.post('/api/register', { data: { name, password: 'geheim1234', invite: INVITE } });
  expect(res.ok()).toBeTruthy();
  const { token } = await res.json();
  const page = await (await browser.newContext()).newPage();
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

test('Herausforderung, Partie mit Uhr bis zum Matt, Analyse danach', async ({ request, browser, baseURL }) => {
  const anna = await account(request, browser, baseURL, `Anna-${suffix}`);
  const ben = await account(request, browser, baseURL, `Ben-${suffix}`);

  // Ben ist online (Lobby offen), Anna fordert ihn heraus
  await ben.goto('/#/online');
  await expect(ben.locator('main')).toContainText('Keine offenen Herausforderungen');
  await anna.goto('/#/online');
  await anna.locator('.player-row', { hasText: `Ben-${suffix}` }).getByRole('button', { name: 'Herausfordern' }).click();
  await anna.locator('.modal .tc-btn', { hasText: '10 Min' }).click();
  await anna.locator('.modal .seg button', { hasText: 'Weiß' }).click();
  await anna.locator('.modal .btn.primary').click();
  await expect(anna.locator('main')).toContainText(`An Ben-${suffix}`);

  // Ben sieht die Herausforderung ohne Neuladen (Long-Polling) und nimmt an
  await expect(ben.locator('.online-row.attention')).toContainText(`Anna-${suffix} fordert dich heraus`, { timeout: 15000 });
  await ben.locator('.online-row.attention').getByRole('button', { name: 'Annehmen' }).click();
  await expect(ben).toHaveURL(/#\/online\/[0-9a-f]{16}$/);
  await expect(ben.locator('.status')).toContainText(`Anna-${suffix} ist am Zug`);

  // Anna öffnet die Partie aus der Lobby
  await anna.locator('a.online-row', { hasText: `Ben-${suffix}` }).click();
  await expect(anna.locator('.status')).toContainText('Du bist am Zug');
  await expect(anna.locator('.clock').first()).toHaveText('10:00');

  // Narrenmatt – Züge kommen beim Gegner sofort an
  await settle(anna); await settle(ben);
  await playMove(anna, 'f2f3');
  await expect(ben.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(ben, 'e7e5');
  await expect(anna.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(anna, 'g2g4');
  await expect(ben.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await expect(ben.locator('.clock.running')).toHaveCount(1); // Uhr läuft ab dem ersten Zugpaar
  // Zurückblättern: erste Stellung ansehen, dann zurück zur aktuellen
  await ben.locator('.movelist .mv', { hasText: /^f3$/ }).first().click();
  await expect(ben.locator('.browse-bar')).toContainText('Du siehst Zug 1. f3');
  await ben.locator('.browse-bar button', { hasText: 'du bist am Zug' }).click();
  await expect(ben.locator('.browse-bar')).toBeHidden();
  await playMove(ben, 'd8h4');

  await expect(ben.locator('.modal')).toContainText('Gewonnen!', { timeout: 10000 });
  await expect(anna.locator('.modal')).toContainText('Verloren', { timeout: 10000 });
  await expect(anna.locator('.modal')).toContainText('Schachmatt');

  // Partie ist lokal gespeichert und lässt sich analysieren
  await ben.locator('.modal .btn', { hasText: 'Analysieren' }).click();
  await expect(ben).toHaveURL(/#\/review\/online-[0-9a-f]{16}$/);
  await expect(ben.locator('main')).toContainText(`Anna-${suffix}`);
  await anna.locator('.modal button', { hasText: 'Schließen' }).click();
  await anna.goto('/#/games');
  await expect(anna.locator('main')).toContainText(`Ben-${suffix}`);

  // Lobby: beendete Partie mit Wertungsänderung
  await anna.goto('/#/online');
  await expect(anna.locator('main')).toContainText(`gegen Ben-${suffix}`);
  await expect(anna.locator('main')).toContainText('Schachmatt');
  expect(anna.errors).toEqual([]);
  expect(ben.errors).toEqual([]);
});

test('Fernschach: Remis anbieten und annehmen', async ({ request, browser, baseURL }) => {
  const c = await account(request, browser, baseURL, `Clara-${suffix}`);
  const d = await account(request, browser, baseURL, `Dora-${suffix}`);
  await c.goto('/#/online');
  await c.locator('.player-row', { hasText: `Dora-${suffix}` }).getByRole('button', { name: 'Herausfordern' }).click();
  await c.locator('.modal .tc-btn', { hasText: '3 Tage' }).click();
  await c.locator('.modal .seg button', { hasText: 'Schwarz' }).click();
  await c.locator('.modal .btn.primary').click();
  await d.goto('/#/');
  await expect(d.locator('.hero')).toContainText('Neue Herausforderung', { timeout: 15000 });
  await d.goto('/#/online');
  await d.locator('.online-row.attention').getByRole('button', { name: 'Annehmen' }).click();
  await expect(d.locator('.online-info')).toContainText('Fernschach · 3 Tage pro Zug');
  await expect(d.locator('.online-info')).toContainText(/noch (2 Tage 23 Std|3 Tage)/);
  await settle(d);
  await playMove(d, 'e2e4');
  await c.goto('/#/online');
  await c.locator('a.online-row', { hasText: `Dora-${suffix}` }).click();
  await settle(c);
  await expect(c.locator('.status')).toContainText('Du bist am Zug');
  await playMove(c, 'e7e5');
  await expect(d.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await d.getByRole('button', { name: 'Remis' }).click();
  await expect(c.locator('.online-offer')).toContainText(`Dora-${suffix} bietet Remis an`, { timeout: 10000 });
  await c.locator('.online-offer').getByRole('button', { name: 'Annehmen' }).click();
  await expect(c.locator('.modal')).toContainText('Remis vereinbart');
  await expect(d.locator('.modal')).toContainText('Remis', { timeout: 10000 });
  expect(c.errors).toEqual([]);
  expect(d.errors).toEqual([]);
});

test('Vorzug, Zurücknehmen (ungewertet) und Revanche', async ({ request, browser, baseURL }) => {
  const e = await account(request, browser, baseURL, `Emil-${suffix}`);
  const f = await account(request, browser, baseURL, `Fritz-${suffix}`);
  await f.goto('/#/online');
  await e.goto('/#/online');
  await e.locator('.player-row', { hasText: `Fritz-${suffix}` }).getByRole('button', { name: 'Herausfordern' }).click();
  await e.locator('.modal .tc-btn', { hasText: '15 | 10' }).click();
  await e.locator('.modal .seg button', { hasText: 'Weiß' }).click();
  await e.locator('.modal input[type=checkbox]').uncheck();
  await e.locator('.modal .btn.primary').click();
  await f.locator('.online-row.attention').getByRole('button', { name: 'Annehmen' }).click({ timeout: 15000 });
  await e.locator('a.online-row', { hasText: `Fritz-${suffix}` }).click({ timeout: 15000 });
  await settle(e); await settle(f);
  await playMove(e, 'e2e4');
  await expect(f.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(f, 'e7e5');
  await expect(e.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(e, 'g1f3');
  // Fritz gibt einen Vorzug ein, während Emil überlegt … (erst Emil am Zug lassen)
  await expect(f.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(f, 'b8c6');
  await expect(e.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 });
  await playMove(f, 'g8f6'); // Vorzug
  await playMove(e, 'f1c4');
  await expect(e.locator('.movelist')).toContainText('♘f6', { timeout: 10000 }); // Vorzug automatisch gespielt
  // Emil bittet um Zurücknahme seines letzten Zugs (Fritz hat schon geantwortet -> zwei Halbzüge)
  await e.getByRole('button', { name: 'Zurück' }).click();
  await expect(f.locator('.online-offer')).toContainText('möchte den letzten Zug zurücknehmen', { timeout: 10000 });
  await f.locator('.offer-row.takeback').getByRole('button', { name: 'Annehmen' }).click();
  await expect(e.locator('.movelist')).not.toContainText('♗c4', { timeout: 10000 });
  await expect(e.locator('.movelist')).toContainText('♘c6');
  await expect(e.locator('.status')).toContainText('Du bist am Zug');
  // Aufgeben, dann Revanche mit getauschten Farben
  await f.getByRole('button', { name: 'Aufgeben' }).click();
  await f.locator('.modal .btn.danger').click();
  await expect(e.locator('.modal')).toContainText('Gewonnen!', { timeout: 10000 });
  await e.locator('.modal button', { hasText: 'Revanche' }).click();
  await expect(e).toHaveURL(/#\/online\/[0-9a-f]{16}$/);
  await expect(e.locator('.online-offer')).toContainText('Herausforderung gesendet');
  await f.locator('.modal button', { hasText: 'Schließen' }).click();
  await expect(f.locator('.offer-row.rematch')).toContainText(`Emil-${suffix} möchte eine Revanche`, { timeout: 15000 });
  await f.locator('.offer-row.rematch').getByRole('button', { name: 'Annehmen' }).click();
  await expect(f.locator('.status')).toContainText('Du bist am Zug', { timeout: 10000 }); // Fritz jetzt Weiß
  await expect(e.locator('.status')).toContainText(`Fritz-${suffix} ist am Zug`, { timeout: 10000 });
  // Lobby zeigt die Bilanz
  await f.goto('/#/online');
  await expect(f.locator('.player-row', { hasText: `Emil-${suffix}` })).toContainText('Bilanz 0 : 1');
  expect(e.errors).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('Bedingte Züge im Fernschach: Antwort vorab planen, Gegner zieht – Antwort kommt sofort', async ({ request, browser, baseURL }) => {
  const reg = async (name) => (await (await request.post('/api/register', { data: { name, password: 'geheim1234', invite: INVITE } })).json()).token;
  const annaName = `Cora-${suffix}`; const benName = `Dirk-${suffix}`;
  const anna = await account(request, browser, baseURL, annaName);
  const benTok = await reg(benName);
  const api = (path, data, tok) => request.post(path, { data, headers: { Authorization: `Bearer ${tok}` } });
  await anna.goto('/#/online');
  const tokA = await anna.evaluate(() => JSON.parse(localStorage.getItem('sct.sync')).token);
  const players = await (await request.get('/api/online/players', { headers: { Authorization: `Bearer ${tokA}` } })).json();
  const benId = players.find((p) => (p.displayName || p.name) === benName).id;
  const g = await (await api('/api/online/challenge', { opponent: benId, color: 'w', tc: { mode: 'corr', days: 3 } }, tokA)).json();
  await api(`/api/online/game/${g.id}/accept`, {}, benTok);
  await api(`/api/online/game/${g.id}/move`, { uci: 'e2e4', ply: 0 }, tokA);
  await anna.goto(`/#/online/${g.id}`);
  const card = anna.locator('.cond-card');
  await expect(card).toContainText('Bedingte Züge');
  await card.getByRole('button', { name: 'Bedingten Zug planen' }).click();
  await playMove(anna, 'e7e5'); // möglicher Gegnerzug
  await playMove(anna, 'g1f3'); // meine Antwort
  await expect(card).toContainText('wenn e5 → ♘f3');
  await card.getByRole('button', { name: 'Zeile speichern' }).click();
  await expect(card.locator('.list-item')).toContainText('e5 → ♘f3');
  // Dirk spielt e5 -> Sf3 kommt sofort
  const r = await (await api(`/api/online/game/${g.id}/move`, { uci: 'e7e5', ply: 1 }, benTok)).json();
  expect(r.sans).toEqual(['e4', 'e5', 'Nf3']);
  expect(anna.errors).toEqual([]);
});
