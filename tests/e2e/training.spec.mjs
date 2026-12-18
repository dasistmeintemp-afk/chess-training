// Trainingsbereiche: Explorer, Fallen-Kurs, „Was droht?“, Stufen-Pfad.
import { test, expect, playMove } from './helpers.mjs';

test('Eröffnungs-Explorer: Statistik und Training gegen die Datenbank', async ({ page }) => {
  await page.goto('/#/explorer');
  await expect(page.locator('.explorer-name')).toContainText('Partien');
  await expect(page.locator('.explorer-row:not(.head)').first()).toBeVisible();
  await page.getByRole('button', { name: 'Als Weiß üben' }).click();
  await playMove(page, 'e2e4');
  await expect(page.locator('.side-col')).toContainText('Meisterzug', { timeout: 30_000 });
});

test('Fallen-Kurs: Schäfermatt stellen und erkennen', async ({ page }) => {
  await page.goto('/#/trap/schaefer/set');
  for (const mv of ['e2e4', 'f1c4', 'd1h5', 'h5f7']) { await playMove(page, mv); await page.waitForTimeout(1100); }
  await expect(page.locator('.task-msg')).toContainText('Falle gestellt');
  await page.goto('/#/trap/schaefer/avoid');
  await expect(page.locator('.task-msg')).toContainText('Achtung', { timeout: 15_000 });
  await playMove(page, 'g7g6');
  await expect(page.locator('.task-msg')).toContainText('nicht in die Falle getappt', { timeout: 30_000 });
});

test('„Was droht?“: mehrfach „Lösung zeigen“ ergibt genau einen Weiter-Knopf', async ({ page }) => {
  await page.goto('/#/threats');
  await page.getByRole('button', { name: 'Drohung zeigen' }).click();
  const show = page.getByRole('button', { name: 'Lösung zeigen' });
  await show.click();
  await expect(page.getByRole('button', { name: 'Nächste Übung' })).toHaveCount(1);
  await expect(show).toHaveCount(0);
});

test('Stufen-Pfad zeigt die Stufen und startet die Prüfung', async ({ page }) => {
  await page.goto('/#/path');
  await expect(page.locator('.path-stage')).toHaveCount(5);
  await expect(page.locator('.path-stage').first()).toContainText('Übersprungen'); // kein Anfänger-Modus
  await page.goto('/#/path/exam/s1');
  await expect(page.locator('.side-col')).toContainText('Aufgabe 1/10');
});

test('Konter-Training: Übersicht, Detail mit Vor-/Nachteilen, Lernen und gegen Computer ausspielen', async ({ page }) => {
  await page.goto('/#/train');
  await page.locator('.tile', { hasText: 'Konter-Training' }).click();
  await expect(page.locator('main')).toContainText('Eröffnungen, die dir als Gegner begegnen');
  await page.locator('input[type=search]').fill('London');
  await page.locator('.counter-row', { hasText: 'Londoner System' }).click();
  await expect(page).toHaveURL(/#\/konter\/k-london$/);
  await expect(page.locator('.pros-cons')).toContainText('Stärken der Eröffnung');
  await expect(page.locator('.pros-cons')).toContainText('Schwachstellen');
  await expect(page.locator('.counter-plan')).toContainText('So konterst du');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.counter-move')).toContainText('du');
  await page.getByRole('link', { name: 'Lernen' }).click();
  await expect(page).toHaveURL(/#\/opening\/k-london\?c=b&v=0$/);
  await expect(page.locator('main')).toContainText('Weiß baut immer gleich auf');
  await page.goto('/#/konter/k-london');
  await page.getByRole('button', { name: 'Gegen Computer ausspielen' }).click();
  await expect(page).toHaveURL(/#\/game$/);
  await expect(page.locator('.movelist')).toContainText('d4', { timeout: 20000 }); // der Computer eröffnet mit 1.d4
});

test('Repertoire aus eigenen Partien: nur auf Knopfdruck, übernommen wird nur, was man wählt', async ({ page }) => {
  await page.goto('/#/repertoire');
  await expect(page.locator('.from-games')).toContainText('Meine Partien auswerten');
  // drei eigene Partien mit der Italienischen Partie (direkt in die Partien-Datenbank des Browsers)
  await page.evaluate(async () => {
    const db = await new Promise((ok, fail) => { const r = indexedDB.open('schachtrainer', 1); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
    const tx = db.transaction('games', 'readwrite');
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6'];
    for (let i = 0; i < 3; i++) tx.objectStore('games').put({ id: `rep-${i}`, startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [], sans, userColor: 'w', botId: 'b5', result: i ? '1-0' : '0-1', startedAt: Date.now() - i });
    await new Promise((ok) => { tx.oncomplete = ok; });
  });
  await page.reload();
  const card = page.locator('.from-games');
  await expect(card).not.toContainText('Du spielst meist'); // vor dem Klick wird nichts ausgewertet
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.repertoire') || '{}').white ?? null)).toBeNull();
  await card.getByRole('button', { name: 'Meine Partien auswerten' }).click();
  await expect(card).toContainText('Du spielst meist Italienische Partie');
  await expect(card).toContainText('3 von 3 Partien');
  await expect(card).toContainText('bei Zug 4 mit d3 statt c3');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.repertoire') || '{}').white ?? null)).toBeNull(); // nur angezeigt
  await card.getByRole('button', { name: 'Ins Repertoire übernehmen' }).click();
  await expect(page.locator('select').first()).toHaveValue('italian');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.repertoire')).white)).toBe('italian');
});
