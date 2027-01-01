// Partie gegen den Computer mit Coach, Aufgeben und Partieanalyse.
import { test, expect, playMove, settle } from './helpers.mjs';

test('Partie spielen, aufgeben und analysieren', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.coach')).toBeVisible();
  await playMove(page, 'e2e4');
  // der Bot antwortet: zweiter Halbzug erscheint in der Zugliste
  await expect(page.locator('.movelist .mv')).toHaveCount(2, { timeout: 30_000 });
  await playMove(page, 'g1f3');
  await expect(page.locator('.movelist .mv')).toHaveCount(4, { timeout: 30_000 });
  // Coach: Hinweise und Einstellungen hinter dem Zahnrad
  await expect(page.locator('.coach-toggles')).toBeHidden();
  await page.locator('.coach-gear').click();
  await expect(page.locator('.coach-toggles')).toBeVisible();
  // aufgeben -> Analyse
  await page.locator('.controls button', { hasText: 'Aufgeben' }).click();
  await page.locator('.modal button.danger').click();
  await page.locator('.modal button.primary').click();
  await expect(page).toHaveURL(/#\/review\//);
  await expect(page.locator('main')).toContainText('Genauigkeit', { timeout: 90_000 });
});

test('Coach zeigt nie „undefined“, auch während er noch rechnet', async ({ page }) => {
  // So trat der Fehler auf: Neuzeichnen, während der Tipp noch berechnet wurde (Engine im Browser, ohne Server-Engine)
  await page.route('**/api/engine**', (r) => r.abort());
  await page.addInitScript(() => localStorage.setItem('sct.settings', JSON.stringify({ appearance: 'light' })));
  await page.goto('/#/');
  await page.waitForTimeout(1500);
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.coach')).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await expect(page.locator('.coach')).not.toContainText('undefined');
    await page.waitForTimeout(150);
  }
  await playMove(page, 'e2e4');
  for (let i = 0; i < 12; i++) {
    await expect(page.locator('.coach')).not.toContainText('undefined');
    await page.waitForTimeout(150);
  }
});

test('Rechtsklick-Pfeile folgen dem Bewegungsmuster der Figur; Vorzug gegen den Computer', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  const board = page.locator('cg-board').first();
  await expect(board).toBeVisible();
  await settle(page);
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox();
  const s = box.width / 8;
  const at = (sq) => [box.x + (sq.charCodeAt(0) - 97 + 0.5) * s, box.y + (8 - +sq[1] + 0.5) * s];
  // Springer g1: rechte Maustaste gedrückt Richtung g3 ziehen → Muster sichtbar, Pfeil rastet auf f3/h3 ein
  await page.mouse.move(...at('g1'));
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(...at('g3'), { steps: 6 });
  await expect(page.locator('cg-board square.pattern')).toHaveCount(3); // e2, f3, h3
  await page.mouse.up({ button: 'right' });
  await expect(page.locator('cg-board square.pattern')).toHaveCount(0);
  // Springer-Pfeil als „L“ in eigener Ebene: g1 → (g3 Ecke) → f3/h3, Spitze nicht über g3
  const arrows = page.locator('svg.knight-arrows path.user');
  await expect(arrows).toHaveCount(1);
  const tip = await arrows.first().evaluate((p) => { const L = p.getTotalLength(); const q = p.getPointAtLength(L).matrixTransform(p.getScreenCTM()); return [q.x, q.y]; });
  const near = (sq) => { const [x, y] = at(sq); return Math.hypot(x - tip[0], y - tip[1]) < s * 0.6; };
  expect(near('f3') || near('h3')).toBe(true);
  expect(near('g3')).toBe(false);
  const corner = await arrows.first().getAttribute('d');
  expect(corner.split('L').length).toBe(3); // zwei Schenkel = ein Knick
  // Linksklick löscht die Pfeile
  await page.mouse.click(...at('d4'));
  await expect(arrows).toHaveCount(0);

  // Vorzug: e4 spielen, während der Computer überlegt schon d4 vormerken
  await playMove(page, 'e2e4');
  await playMove(page, 'd2d4');
  await expect(page.locator('.movelist')).toContainText(/d4/, { timeout: 20_000 });
  const n = await page.locator('.movelist .mv').count();
  expect(n).toBeGreaterThanOrEqual(3);
});

test('Rochade durch Ziehen des Königs auf den Turm (Analysebrett)', async ({ page }) => {
  await page.goto('/#/analysis');
  await settle(page);
  for (const u of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']) { await playMove(page, u); await page.waitForTimeout(150); }
  await playMove(page, 'e1h1'); // König auf den eigenen Turm
  await expect(page.locator('.side-col')).toContainText('O-O');
  await expect(page.locator('cg-board piece.king.white')).toHaveCount(1);
});

test('Partie: zurückblättern, Coach-Zug als Pfeil, hängende Figuren', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await settle(page);
  // Coach-Tipp „Bester Zug …“: Darüberfahren zeigt einen blauen Pfeil
  const ref = page.locator('.coach .mv-ref').first();
  await expect(ref).toBeVisible({ timeout: 30_000 });
  await ref.hover();
  await expect(ref).toHaveClass(/on/);
  await expect(page.locator('.cg-wrap svg.cg-shapes [marker-end*="arrowhead-b"], svg.knight-arrows [marker-end*="lh-blue"]').first()).toBeAttached();
  await page.mouse.move(5, 5);
  // Zug spielen, Antwort abwarten, dann zurückblättern
  await playMove(page, 'e2e4');
  await expect(page.locator('.movelist .mv')).toHaveCount(2, { timeout: 30_000 });
  await page.locator('.movelist .mv').first().click();
  await expect(page.locator('.browse-bar')).toContainText('Du siehst Zug 1. e4');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.browse-bar')).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.browse-bar')).toBeVisible();
  await page.getByRole('button', { name: 'Zur aktuellen Stellung' }).click();
  await expect(page.locator('.browse-bar')).toBeHidden();
});

test('Zug eintippen, Mausrad, Figurensymbole, Fokus-Modus, Brettgröße', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'Maus und Tastatur');
  await page.addInitScript(() => localStorage.setItem('sct.settings', JSON.stringify({ figurines: true })));
  await page.goto('/#/play');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await settle(page);
  await page.mouse.move(700, 450);
  // Enter → Zug eintippen (deutsche Kurzschrift)
  await page.keyboard.press('Enter');
  await expect(page.locator('.move-input')).toBeVisible();
  await page.keyboard.type('Sf3');
  await expect(page.locator('.move-input')).toHaveClass(/ok/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.movelist .mv').first()).toHaveText('♘f3'); // Figurensymbol statt „Sf3“
  await expect(page.locator('.movelist .mv')).toHaveCount(2, { timeout: 30_000 });
  // Mausrad über dem Brett: zurückblättern
  const board = page.locator('.board-wrap').first();
  const b = await board.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.wheel(0, -120);
  await expect(page.locator('.browse-bar')).toBeVisible();
  await page.mouse.wheel(0, 120);
  await expect(page.locator('.browse-bar')).toBeHidden();
  // Fokus-Modus mit Z
  await page.keyboard.press('z');
  await expect(page.locator('.tabbar')).toBeHidden();
  await expect(page.locator('.coach')).toBeHidden();
  await page.keyboard.press('z');
  await expect(page.locator('.tabbar')).toBeVisible();
  // Brettgröße: Ecke nach links oben ziehen → Brett kleiner, Doppelklick → zurück
  await settle(page);
  const before = (await board.boundingBox()).width;
  await board.hover();
  const grip = page.locator('.board-grip');
  const g = await grip.boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x - 150, g.y - 150, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = (await board.boundingBox()).width;
  expect(after).toBeLessThan(before - 80);
  await grip.dblclick();
  await page.waitForTimeout(300);
  expect(Math.abs((await board.boundingBox()).width - before)).toBeLessThan(4);
});

test('Neue Partie gegen dich selbst: beide Seiten ziehen, Coach für die Seite am Zug, ein Halbzug zurück, Frag den Coach', async ({ page }) => {
  await page.goto('/#/play');
  await page.locator('.bot-card', { hasText: 'Du selbst' }).click();
  await expect(page.locator('.bot-detail')).toContainText('beide Seiten');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.topbar')).toContainText('Gegen dich selbst');
  await playMove(page, 'e2e4');
  await expect(page.locator('.board-wrap').first()).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/4P3\/8\/PPPP1PPP\/RNBQKBNR b/);
  await playMove(page, 'e7e5'); // Schwarz zieht auch selbst – kein Computerzug
  await expect(page.locator('.board-wrap').first()).toHaveAttribute('data-fen', /4p3\/4P3.* w /);
  await expect(page.locator('.coach')).toContainText('Weiß am Zug');
  await playMove(page, 'g1f3');
  await page.getByRole('button', { name: 'Zurück' }).first().click(); // genau ein Halbzug
  await expect(page.locator('.board-wrap').first()).toHaveAttribute('data-fen', /4p3\/4P3.* w /);
  const ask = page.locator('.side-col .ask-card');
  await expect(ask).toContainText('ohne KI');
  await ask.getByRole('button', { name: 'Was ist der Plan?' }).click();
  await expect(ask.locator('.ask-a').last()).toContainText('Weiß am Zug', { timeout: 60000 });
  await page.getByRole('button', { name: 'Aufgeben' }).click();
  await expect(page.locator('.modal')).toContainText('Weiß gibt auf?');
  await page.locator('.modal').getByRole('button', { name: 'Aufgeben' }).click();
  await expect(page.locator('.modal')).toContainText('Schwarz gewinnt');
  const saved = await page.evaluate(async () => { const { store } = await import('/js/storage.js'); const g = store.games()[0]; return { self: g.self, local: g.local, rated: g.rated, moves: g.moves.length }; });
  expect(saved).toEqual({ self: true, local: true, rated: false, moves: 2 });
});

test('Chess960: zufällige Startstellung ohne Rochade, Partie gegen den Computer', async ({ page }) => {
  await page.goto('/#/play');
  await page.locator('.card', { hasText: 'Startstellung' }).getByRole('button', { name: 'Chess960' }).click();
  await expect(page.locator('.card', { hasText: 'Startstellung' })).toContainText('ohne Rochade');
  await page.locator('.bot-card', { hasText: 'Bruno' }).click();
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.topbar')).toContainText('Chess960');
  const fen = await page.locator('.board-wrap').first().getAttribute('data-fen');
  expect(fen).toMatch(/^[rnbqk]{8}\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/[RNBQK]{8} [wb] - /);
  const g = await page.evaluate(async () => { const { store } = await import('/js/storage.js'); const c = store.currentGame(); return { variant: c.variant, no: c.variantNo }; });
  expect(g.variant).toBe('960'); expect(g.no).toBeGreaterThanOrEqual(0);
});

test('Maia-Bot: Jonas antwortet menschenähnlich (Netz wird geladen, Partie läuft)', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/play');
  await page.locator('.bot-card', { hasText: 'Jonas' }).dispatchEvent('click'); // ist ohnehin vorausgewählt; im schmalen CI-Fenster verdeckt die Seitenleiste die Karte
  await expect(page.locator('.maia-note')).toContainText('menschenähnlich');
  await page.getByRole('button', { name: 'Partie starten' }).click();
  await expect(page.locator('.topbar')).toContainText('Jonas'); // Partie-Ansicht steht, bevor gezogen wird
  await page.waitForTimeout(300);
  await playMove(page, 'e2e4');
  await expect.poll(async () => (await page.locator('main').innerText()).match(/1\.\s*e4\s+\S+/) !== null, { timeout: 20000 }).toBe(true);
  // Netz und Zugtabelle sind erreichbar und rechnen (die Anfragen des Workers sieht die Seite nicht immer)
  const top = await page.evaluate(async () => { const { maia3Policy } = await import('/js/maia3.js'); const r = await maia3Policy(1200, 1200, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4']); return [r.length, r[0].uci]; });
  expect(top[0]).toBe(20);
  expect(['e7e5', 'c7c5', 'e7e6', 'd7d5']).toContain(top[1]);
  expect(errors).toEqual([]);
});

test('Alte Android-App ohne Benachrichtigungs-Brücke: Hinweis mit direktem Download der neuen App', async ({ page }) => {
  await page.addInitScript(() => { window.AndroidApp = { versionName: () => '1.0.80' }; });
  await page.goto('/#/settings');
  const card = page.locator('section.card', { hasText: 'Benachrichtigungen' }).first();
  await expect(card).toContainText('neue App-Version');
  await expect(card.locator('input[type=checkbox]').first()).toBeDisabled();
  await expect(card.getByRole('link', { name: 'Neue App herunterladen' })).toHaveAttribute('href', /releases\/latest\/download\/schachtrainer\.apk$/);
});

test('Android-App bis 1.0.96: „Neue App herunterladen“ auch bei eingeschalteten Benachrichtigungen', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sct.sync', JSON.stringify({ server: location.origin, token: 't', name: 'x' }));
    localStorage.setItem('sct.settings', JSON.stringify({ figurines: false, notify: true }));
    window.AndroidApp = { enableNotifications: () => 'on', notificationState: () => 'on', checkNotificationsNow: () => {}, liveNotifications: () => true, setLiveNotifications: () => {} };
  });
  await page.goto('/#/settings');
  const card = page.locator('section.card', { hasText: 'Benachrichtigungen' }).first();
  await expect(card.getByRole('button', { name: 'Test senden' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Neue App herunterladen' })).toBeVisible();
});
