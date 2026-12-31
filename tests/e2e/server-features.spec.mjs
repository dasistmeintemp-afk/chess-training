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

test('Endspiel-Training mit Datenbank: verschenkter Gewinn wird gemeldet, Gegner verteidigt laut Datenbank', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  // Server mit Endspiel-Datenbank vortäuschen (die Test-Engine hat keine Syzygy-Tabellen)
  await page.route('**/api/engine', async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, json: { ...(await r.json()), tablebase: true } }); });
  const probes = [];
  await page.route('**/api/engine/tb', async (route) => {
    const { fen } = route.request().postDataJSON();
    probes.push(fen);
    if (fen.startsWith('4k3/8/4K3/4P3/8/8/8/8 w')) return route.fulfill({ json: { result: 'win', moves: [{ uci: 'e6d6', result: 'win' }, { uci: 'e6f6', result: 'win' }, { uci: 'e6f5', result: 'draw' }, { uci: 'e6d5', result: 'draw' }] } });
    if (fen.startsWith('4k3/8/8/4PK2/8/8/8/8 b')) return route.fulfill({ json: { result: 'draw', moves: [{ uci: 'e8e7', result: 'draw' }] } });
    return route.fulfill({ status: 409, json: { error: 'nicht drin' } });
  });
  await signUp(page, `tb-${Date.now() % 100000}`);
  await page.goto('/#/endgame/opp'); await settle(page);
  await expect(page.locator('.tb-status')).toContainText('Stellung ist für dich gewonnen');
  await playMove(page, 'e6f5');
  await expect(page.locator('.tb-slip')).toContainText('Mit Kf5 ist der Gewinn weg');
  await expect(page.locator('.tb-slip')).toContainText('Kd6, Kf6');
  // Antwort des Gegners kommt aus der Datenbank
  await page.waitForFunction(() => (document.querySelector('.board-wrap')?.dataset.fen || '').startsWith('8/4k3/8/4PK2'));
  await page.locator('.tb-slip').getByRole('button', { name: 'Zug zurücknehmen' }).click();
  await page.waitForFunction(() => (document.querySelector('.board-wrap')?.dataset.fen || '').startsWith('4k3/8/4K3/4P3'));
  // Tipp nennt die gewinnenden Züge
  await page.getByRole('button', { name: 'Tipp' }).click();
  await expect(page.locator('.side-col')).toContainText('Laut Endspiel-Datenbank gewinnen: Kd6, Kf6');
  await playMove(page, 'e6d6');
  await expect(page.locator('.tb-slip')).toHaveCount(0);
  expect(probes.length).toBeGreaterThan(1);
});

test('KI-Coach: freie Frage geht mit den Daten des Spielers an die KI; ohne KI antwortet der Erklär-Coach', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  // KI auf dem Server vortäuschen (im Test läuft keine Sprach-KI)
  let asked = null; let fail = false;
  await page.route('**/api/coach/status', (route) => route.fulfill({ json: { available: true, model: 'test-modell' } }));
  await page.route('**/api/coach/ask', (route) => {
    asked = route.request().postDataJSON();
    return fail ? route.fulfill({ status: 502, json: { error: 'KI antwortet mit Fehler 500' } }) : route.fulfill({ json: { answer: '**Gute Frage!** Im Endspiel hilft dir:\n- den König aktivieren\n- Freibauern laufen lassen' } });
  });
  await signUp(page, `ki-${Date.now() % 100000}`);
  await page.goto('/#/coach');
  await expect(page.locator('.ct-status')).toContainText('KI-Coach aktiv (test-modell)');
  await page.locator('.ct-input').fill('Wie werde ich im Endspiel besser?');
  await page.locator('.ct-input').press('Enter');
  const last = page.locator('.ct-msg.coach').last();
  await expect(last).toContainText('Gute Frage! Im Endspiel hilft dir:');
  await expect(last).toContainText('• den König aktivieren');
  await expect(last).toContainText('KI-Antwort auf Grundlage deiner Daten');
  expect(asked.question).toBe('Wie werde ich im Endspiel besser?');
  expect(asked.context).toContain('Spielerprofil');
  // zweite Frage: das Gespräch wird mitgeschickt
  await page.locator('.ct-input').fill('Und im Mittelspiel?');
  await page.locator('.ct-input').press('Enter');
  await expect(page.locator('.ct-msg.coach.ai')).toHaveCount(2);
  expect(asked.history.map((m) => m.role)).toEqual(['user', 'assistant']);
  // Vorschläge antworten sofort aus den Daten (ohne KI)
  await page.locator('.ct-chip', { hasText: 'Wie mache ich weniger Fehler?' }).first().click();
  await expect(page.locator('.ct-msg.coach').last()).toContainText('Routine vor jedem Zug');
  // KI fällt aus: Antwort aus den Daten
  fail = true;
  await page.locator('.ct-input').fill('Warum verliere ich?');
  await page.locator('.ct-input').press('Enter');
  await expect(page.locator('.ct-msg.coach').nth(-2)).toContainText('Die KI ist gerade nicht erreichbar');
});

test('Einstellungen: KI-Coach einrichten (Adresse, Modell, Schlüssel bleibt geheim)', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  await signUp(page, 'admin-ki');
  // vorher: der Coach sagt, dass auf dem Server keine KI eingerichtet ist, und verlinkt die Verwaltung
  await page.goto('/#/coach');
  await expect(page.locator('.ct-status')).toContainText('noch kein KI-Coach eingerichtet');
  await expect(page.locator('.ct-status a')).toHaveAttribute('href', '#/settings');
  // Coach hat einen eigenen Tab; Einstellungen über das Zahnrad in der Kopfzeile (Handy) bzw. die Seitenleiste
  await expect(page.locator('.tabbar .tab.active')).toContainText('Coach');
  await page.goto('/#/settings'); await settle(page);
  const card = page.locator('.ai-card');
  await expect(card).toContainText('Ollama');
  await card.locator('input[placeholder^="http://"]').fill('http://127.0.0.1:9/v1');
  await card.locator('input[placeholder^="z. B."]').fill('qwen2.5:7b');
  await card.locator('input[type=password]').fill('geheim-123');
  await card.locator('input[type=checkbox]').check();
  await card.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.toast').last()).toContainText('KI-Coach eingerichtet');
  await expect(card.locator('input[type=password]')).toHaveAttribute('placeholder', /Schlüssel gespeichert/);
  // Test gegen eine nicht erreichbare Adresse: verständlicher Fehler
  await card.getByRole('button', { name: 'Speichern & testen' }).click();
  await expect(card).toContainText('Fehler:', { timeout: 30000 });
  // wieder ausschalten (andere Tests erwarten keinen KI-Coach)
  await card.locator('input[type=checkbox]').uncheck();
  await card.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.locator('.toast').last()).toContainText('Gespeichert');
});

test('Frag den Coach in der Lektion mit KI: Frage samt Lektionsinhalt geht an den Server', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  let sent = null;
  await page.route('**/api/coach/status', (r) => r.fulfill({ json: { available: true, model: 'test' } }));
  await page.route('**/api/coach/ask', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { answer: 'Weil der Gegner die Dame mit Tempo angreift.' } }); });
  await signUp(page, `lk-${Date.now() % 100000}`);
  await page.goto('/#/lesson/counter-principles');
  await page.locator('.ask-card summary').click();
  await expect(page.locator('.ask-card')).toContainText('mit KI');
  await page.locator('.ask-card .ct-chip').first().click();
  await expect(page.locator('.ask-card .ask-a').last()).toContainText('mit Tempo angreift');
  expect(sent.question).toBe('Warum ist das so?');
  expect(sent.context).toContain('Eröffnungen kontern');
});

test('Gemeinsames Gerät: anderer Spieler meldet sich an – Gerät leeren, damit jeder seinen eigenen Plan hat', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  const a = `geraet-a-${Date.now() % 100000}`; const b = `geraet-b-${Date.now() % 100000}`;
  await signUp(page, a);
  await page.evaluate(() => { localStorage.setItem('sct.program', JSON.stringify({ goal: 1500, history: [] })); localStorage.setItem('sct.lessons', JSON.stringify({ values: { done: true } })); });
  await page.goto('/#/settings');
  await page.locator('.sync-card').getByRole('button', { name: 'Abmelden' }).click();
  await page.locator('.modal').getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('button', { name: 'Neues Konto erstellen' })).toBeVisible();
  // B registriert sich am selben Gerät: Frage erscheint, „Gerät leeren“
  await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
  await page.locator('.sync-form input[placeholder="Name"]').fill(b);
  await page.locator('.sync-form input[type=password]').fill('geheim1234');
  await page.locator('.sync-form input[placeholder="Einladungscode"]').fill(INVITE);
  await page.locator('.sync-form button[type=submit]').click();
  await expect(page.locator(".modal")).toContainText(`Fortschritte von ${a}`);
  await page.locator('.modal').getByRole('button', { name: 'Gerät leeren, eigenen Stand laden' }).click();
  await expect(page.locator('.sync-card')).toContainText(`Angemeldet als ${b}`);
  expect(await page.evaluate(() => [localStorage.getItem('sct.program'), localStorage.getItem('sct.lessons')])).toEqual([null, null]);
});

test('Ohne Uhr online, Live-Puzzle-Battle-Warteraum und Arena anlegen', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'einmal reicht');
  await signUp(page, `arena-${Date.now() % 100000}`);
  await page.goto('/#/online');
  await page.getByRole('button', { name: /Offene Herausforderung/ }).click();
  await expect(page.locator('.modal .tc-btn', { hasText: 'Ohne Uhr' })).toBeVisible();
  await page.locator('.modal').getByRole('button', { name: 'Abbrechen' }).click();
  // Live-Battle anlegen: Warteraum, Start erst ab zwei Spielern
  await page.goto('/#/puzzleduelle');
  await page.locator('.duel-create').getByRole('button', { name: 'Live – alle gleichzeitig' }).click();
  await page.getByRole('button', { name: 'Duell starten' }).click();
  await expect(page.locator('.duel-card')).toContainText('Live-Puzzle-Battle');
  await expect(page.locator('.duel-card').getByRole('button', { name: 'Warte auf Mitspieler …' })).toBeDisabled();
  // Arena anlegen
  await page.goto('/#/freunde');
  await page.getByRole('button', { name: 'Neues Turnier' }).click();
  await page.locator('.modal').getByRole('button', { name: '⚡ Arena (live)' }).click();
  await page.locator('.modal').getByRole('button', { name: '15 Min.' }).click();
  await page.locator('.modal').getByRole('button', { name: 'Anlegen' }).click();
  await expect(page).toHaveURL(/#\/turnier\/[0-9a-f]{16}$/);
  await expect(page.locator('.tournament-page')).toContainText('Arena');
  await expect(page.locator('.tournament-page')).toContainText('15 Min.');
});
