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
  const arrows = page.locator('.cg-wrap svg.cg-shapes line');
  await expect(arrows).toHaveCount(1);
  // Pfeil endet über f3 oder h3, nicht über g3
  // Pfeilspitze liegt über f3 oder h3 (eingerastet), nicht über g3
  const tip = await arrows.first().evaluate((l) => { const svg = l.ownerSVGElement; const pt = svg.createSVGPoint(); pt.x = +l.getAttribute('x2'); pt.y = +l.getAttribute('y2'); const m = l.getScreenCTM(); const q = pt.matrixTransform(m); return [q.x, q.y]; });
  const near = (sq) => { const [x, y] = at(sq); return Math.hypot(x - tip[0], y - tip[1]) < s * 0.6; };
  expect(near('f3') || near('h3')).toBe(true);
  expect(near('g3')).toBe(false);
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
