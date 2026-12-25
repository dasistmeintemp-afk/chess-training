// Geführte Besprechung: Schlüsselmoment selbst finden, Auflösung, Abschluss.
import { test, expect, playMove, settle } from './helpers.mjs';

test('Partie besprechen: Fehler-Stellung selbst lösen', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien'); // Speicher geladen
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    // 1.e4 e5 2.Dh5 Sc6 3.Lc4 Sf6?? 4.Dxf7# – Schwarz (du) übersieht das Matt
    store.saveGame({
      id: 'guide-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/guide-1');
  await page.getByRole('button', { name: /Partie besprechen/ }).click({ timeout: 60000 });
  await expect(page.locator('.guide-panel')).toContainText('Moment 1 von');
  await expect(page.locator('.guide-panel')).toContainText('Welcher Zug ist besser?');
  await settle(page);
  // erst ein falscher Versuch, dann De7 (deckt f7)
  await playMove(page, 'a7a6');
  await expect(page.locator('.guide-panel')).toContainText('Noch ein Versuch', { timeout: 20000 });
  await page.waitForTimeout(900);
  await playMove(page, 'd8e7');
  await expect(page.locator('.guide-panel')).toContainText('Richtig!', { timeout: 20000 });
  await expect(page.locator('.guide-panel')).toContainText('roter Pfeil: in der Partie gespielt');
  // bis zum Abschluss weiterklicken
  for (let i = 0; i < 6; i++) {
    const btn = page.locator('.guide-panel button', { hasText: /Nächster Moment|Abschluss/ });
    if (!(await btn.count())) break;
    const last = (await btn.textContent()).includes('Abschluss');
    await btn.click();
    if (last) break;
    await page.locator('.guide-panel button', { hasText: 'Lösung zeigen' }).click();
  }
  await expect(page.locator('.guide-panel')).toContainText('Besprechung abgeschlossen');
  await expect(page.locator('.guide-panel')).toContainText(/1 von \d Momenten/);
  await page.locator('.guide-panel button', { hasText: 'Ganze Partie ansehen' }).click();
  await expect(page.locator('.guide-panel')).toBeHidden();
});

test('Partieanalyse: Zugliste direkt neben dem Brett, Klick auf einen Zug springt dorthin', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'moves-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/moves-1');
  const list = page.locator('.review-moves .movelist');
  await expect(list.locator('.mv')).toHaveCount(7, { timeout: 60000 });
  // Zugliste oben neben dem Brett (nicht erst nach Zusammenfassung und Genauigkeit)
  const listBox = await list.boundingBox(); const boardBox = await page.locator('.board-wrap').boundingBox();
  expect(listBox.y).toBeLessThan(boardBox.y + 100);
  expect(listBox.x).toBeGreaterThan(boardBox.x + boardBox.width);
  await list.locator('.mv', { hasText: 'Sf6' }).click();
  await expect(page.locator('.explain-head')).toContainText('Patzer');
  await expect(list.locator('.mv.current')).toContainText('Sf6');
});

test('Partieanalyse: beim Fehler frei ziehen, Engine antwortet, zurück zur Partie, weiter im Analysebrett', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'explore-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/explore-1');
  const list = page.locator('.review-moves .movelist');
  await expect(list.locator('.mv')).toHaveCount(7, { timeout: 60000 });
  // Stellung vor dem Patzer 3…Sf6: Schwarz am Zug – selbst besser ziehen (3…De7 deckt f7)
  await list.locator('.mv', { hasText: 'Lc4' }).click();
  await playMove(page, 'd8e7');
  const ex = page.locator('.explain:not(.guide-panel)');
  await expect(ex).toContainText('Eigene Variante ab Zug 3…');
  await expect(ex).toContainText('De7');
  await expect(ex).toContainText('In der Partie: Sf6');
  await expect(ex.locator('.var-eval')).toContainText('Bewertung', { timeout: 30000 });
  // Engine spielt die beste Antwort für Weiß, dann geht es weiter
  await ex.getByRole('button', { name: 'Bester Zug' }).click();
  await expect(ex).toContainText('4.', { timeout: 30000 });
  await expect(page.locator('.review-moves .mv')).toHaveCount(7, { timeout: 1000 }); // die Partie selbst bleibt unverändert
  // zurück zur Partie
  await ex.getByRole('button', { name: 'Zurück zur Partie' }).click();
  await expect(page.locator('.explain-head')).toContainText('Lc4');
  // nochmal abzweigen und im Analysebrett weitermachen: die Variante kommt mit
  await playMove(page, 'g7g6');
  await expect(ex).toContainText('g6');
  await ex.getByRole('button', { name: 'Im Analysebrett weiter' }).click();
  await expect(page).toHaveURL(/#\/analysis$/);
  await expect(page.locator('.var-tree')).toContainText('g6');
  await expect(page.locator('.board-wrap')).toHaveAttribute('data-fen', /^r1bqkbnr\/pppp1p1p\/2n3p1\/4p2Q\/2B1P3/);
});

test('Fehler nochmal versuchen: alle eigenen Fehler der Reihe nach selbst korrigieren', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'retry-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/retry-1');
  const btn = page.getByRole('button', { name: /Fehler nochmal versuchen \(\d+\)/ });
  await btn.click({ timeout: 60000 });
  const panel = page.locator('.guide-panel');
  await expect(panel).toContainText(/Fehler nochmal versuchen · 1 von \d/);
  await settle(page);
  // durch alle Fehler: beim Patzer 3…Sf6 selbst De7 finden, die übrigen auflösen
  for (let i = 0; i < 6; i++) {
    if (await panel.getByText('Alle Fehler durchgegangen').count()) break;
    const fen = await page.locator('.board-wrap').getAttribute('data-fen');
    if (fen.startsWith('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3')) { await playMove(page, 'd8e7'); await expect(panel).toContainText('Richtig!', { timeout: 20000 }); }
    else await panel.getByRole('button', { name: 'Lösung zeigen' }).click();
    await panel.locator('button', { hasText: /Nächster Moment|Abschluss/ }).click();
  }
  await expect(panel).toContainText('Alle Fehler durchgegangen');
  await expect(panel).toContainText(/1 von \d Fehlern selbst korrigiert/);
  await panel.getByRole('button', { name: 'Nochmal' }).click();
  await expect(panel).toContainText(/Fehler nochmal versuchen · 1 von/);
});

test('Zusammenfassung: Klick auf eine Bewertung (z. B. Patzer) springt zum Zug', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'jump-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/jump-1');
  const blunder = page.locator('.summary .sum-col').nth(1).locator('.cls-jump', { hasText: 'Patzer' });
  await blunder.click({ timeout: 60000 });
  await expect(page.locator('.explain-head')).toContainText('Sf6');
  await expect(page.locator('.review-moves .mv.current')).toContainText('Sf6');
  await expect(page.locator('.summary .cls-row.zero').first()).not.toHaveAttribute('role', 'button'); // leere Zeilen sind nicht klickbar
});

test('Erklär-Coach: aus der Analyse nach dem größten Fehler fragen, eigene Frage eintippen', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'coach-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/coach-1');
  await page.getByRole('link', { name: 'Coach: Was war mein größter Fehler?' }).click({ timeout: 60000 });
  const log = page.locator('.ct-log');
  await expect(log.locator('.ct-msg.me')).toContainText('größter Fehler');
  await expect(log.locator('.ct-msg.coach').last()).toContainText('3… Sf6');
  await expect(log.locator('.ct-msg.coach').last().getByRole('link', { name: 'Zum Zug in der Analyse' })).toHaveAttribute('href', '#/review/coach-1');
  // eigene Frage
  await page.locator('.ct-input').fill('Wie mache ich weniger Fehler?');
  await page.locator('.ct-input').press('Enter');
  await expect(log.locator('.ct-msg.coach').last()).toContainText('Routine vor jedem Zug');
  // unbekannte Frage: ehrlich, mit Vorschlägen
  await page.locator('.ct-input').fill('Wie wird das Wetter morgen?');
  await page.locator('.ct-input').press('Enter');
  await expect(log.locator('.ct-msg.coach').last()).toContainText('nicht beantworten');
  await expect(log.locator('.ct-msg.coach').last().locator('.ct-chip')).not.toHaveCount(0);
});

test('Nachbesprechung: größter Fehler (klickbar), Tipp mit Übung; ohne Server kein KI-Knopf', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien'); // App fertig geladen
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 10 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'db-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'], sans: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'],
      userColor: 'b', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '1-0', reason: 'Schachmatt',
    });
  });
  await page.goto('/#/review/db-1');
  const card = page.locator('.debrief-card');
  await expect(card).toContainText('Größter Fehler: 3… Sf6', { timeout: 60000 });
  await expect(card.locator('.db-point').last()).toContainText('Für die nächste Partie');
  await expect(card.locator('.db-point').last().locator('a')).toHaveAttribute('href', /^#\//);
  await expect(card.getByRole('button', { name: 'Ausführlich mit dem KI-Coach' })).toBeHidden();
  await card.locator('.db-point.clickable').first().click();
  await expect(page.locator('.explain:not(.guide-panel)')).toContainText('Sf6');
});
