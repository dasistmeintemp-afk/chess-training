// Gemeinsame Hilfen für die Browser-Tests.
import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

export { expect };
export const INVITE = 'e2e-einladung';
export const PUZZLES = [...JSON.parse(readFileSync(new URL('../../data/puzzles.json', import.meta.url), 'utf8')), ...JSON.parse(readFileSync(new URL('../../data/puzzles-lichess.json', import.meta.url), 'utf8'))];

/** Jede Seite: „Was ist neu“ unterdrücken, JavaScript-Fehler sammeln und am Ende prüfen. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      if (!localStorage.getItem('sct.seenVersion')) localStorage.setItem('sct.seenVersion', '99.0.0');
      // Tests prüfen Züge in Buchstaben (Sf3); die Figurensymbole (Standard) prüft ein eigener Test
      if (!localStorage.getItem('sct.settings') && !sessionStorage.getItem('figDefault')) localStorage.setItem('sct.settings', JSON.stringify({ figurines: false }));
    });
    await use(page);
    expect(errors, 'JavaScript-Fehler auf der Seite').toEqual([]);
  },
});

/** Seitenübergang abwarten (während der Animation nimmt ein Überblendungsbild die Klicks an). */
export async function settle(page) {
  await page.waitForFunction(() => !document.documentElement.matches(':active-view-transition') && document.getAnimations().every((a) => a.playState !== 'running' || !String(a.effect?.pseudoElement || '').startsWith('::view-transition')), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(150);
}

/** Auf ein Feld des Bretts tippen (berücksichtigt die Brett-Drehung). */
export async function tapSquare(page, sq) {
  await settle(page);
  const board = page.locator('cg-board').first();
  // Kein Brett da? Schnell abbrechen und zeigen, welche Seite stattdessen zu sehen ist (statt 2 Minuten zu warten)
  await board.waitFor({ state: 'attached', timeout: 15_000 }).catch(async () => {
    const where = await page.evaluate(() => ({ hash: location.hash, title: document.querySelector('.topbar h1')?.textContent, text: document.querySelector('main')?.innerText.slice(0, 300) })).catch((e) => ({ error: e.message }));
    throw new Error(`Kein Brett auf der Seite: ${JSON.stringify(where)}`);
  });
  await board.scrollIntoViewIfNeeded();
  // Computer: Steht die Maus noch auf der Seitenleiste, ist sie ausgeklappt und verdeckt die a-Linie →
  // Maus aufs Brett und warten, bis die Leiste wieder schmal ist
  const bb = await board.boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await page.waitForFunction(() => innerWidth < 1024 || (document.querySelector('.tabbar')?.getBoundingClientRect().width ?? 0) < 120 || document.body.classList.contains('nav-pinned'), null, { timeout: 5000 }).catch(() => {});
  // nicht unter der festen Kopfzeile tippen
  const head = await page.locator('.topbar').first().boundingBox().catch(() => null);
  const top = (await board.boundingBox()).y;
  if (head && top < head.y + head.height) { await page.evaluate((d) => window.scrollBy(0, d), top - (head.y + head.height) - 8); await page.waitForTimeout(150); }
  const black = await page.locator('.cg-wrap.orientation-black').count() > 0;
  const box = await board.boundingBox();
  const s = box.width / 8;
  let f = sq.charCodeAt(0) - 97; let r = +sq[1] - 1;
  if (black) { f = 7 - f; r = 7 - r; }
  await page.mouse.click(box.x + (f + 0.5) * s, box.y + (7 - r + 0.5) * s);
}
/** Zug per Antippen von Start- und Zielfeld (UCI, z. B. "e2e4"). */
export async function playMove(page, uci) {
  await tapSquare(page, uci.slice(0, 2));
  await page.waitForTimeout(120);
  await tapSquare(page, uci.slice(2, 4));
  // Umwandlung: Figur im Auswahlfenster wählen (Reihenfolge Dame, Turm, Läufer, Springer)
  if (uci[4]) {
    const promo = page.locator('.promo-btn');
    // auf das Auswahlfenster warten (isVisible wartet nicht); erscheint keins, wurde automatisch umgewandelt
    if (await promo.first().waitFor({ state: 'visible', timeout: 1500 }).then(() => true, () => false)) await promo.nth('qrbn'.indexOf(uci[4])).click();
  }
}

/** Warten, bis das Brett genau diese Stellung zeigt (z. B. nach der Antwort des Gegners). */
export async function waitForFen(page, fen, timeout = 15_000) {
  const board = fen.split(' ').slice(0, 2).join(' ');
  await page.waitForFunction((b) => [...document.querySelectorAll('.board-wrap')].some((w) => (w.dataset.fen || '').startsWith(b)), board, { timeout });
}
/** Puzzle-Lösung spielen: eigene Züge, nach jedem auf die Antwort des Gegners warten. */
export async function playSolution(page, pz, from = 1) {
  const { Chess } = await import('chess.js');
  const c = new Chess(pz.fen);
  for (let i = 0; i < pz.moves.length; i++) {
    const u = pz.moves[i];
    if (i >= from && i % 2 === 1) {
      await waitForFen(page, c.fen());
      await playMove(page, u);
    }
    c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  }
}

/** Aktuelles Puzzle (Nummer steht unter der Aufgabe). */
export async function currentPuzzle(page) {
  await expect(page.locator('.side-col')).toContainText('Puzzle #');
  const id = +(await page.locator('.side-col').textContent()).match(/Puzzle #(\d+)/)[1];
  return PUZZLES.find((p) => p.id === id);
}
