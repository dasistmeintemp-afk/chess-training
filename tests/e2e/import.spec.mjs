// Eigene Partien von Lichess und chess.com importieren (Antworten der Seiten simuliert).
import { test, expect, settle } from './helpers.mjs';

const LICHESS = [
  { id: 'abcd1234', variant: 'standard', speed: 'blitz', status: 'mate', winner: 'white', createdAt: 1765000000000,
    players: { white: { user: { name: 'Testspieler' }, rating: 1500 }, black: { user: { name: 'Gegner1' }, rating: 1480 } },
    moves: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#' },
  { id: 'zzzz9999', variant: 'chess960', status: 'resign', moves: 'e4 e5', players: {} },
].map((x) => JSON.stringify(x)).join('\n');

const CHESSCOM_GAME = {
  url: 'https://www.chess.com/game/live/1', uuid: 'u-1', rules: 'chess', time_class: 'rapid', end_time: 1765100000,
  white: { username: 'Kumpel', rating: 1210, result: 'resigned' }, black: { username: 'testspieler', rating: 1190, result: 'win' },
  pgn: '[Event "Live Chess"]\n[White "Kumpel"]\n[Black "testspieler"]\n[Result "0-1"]\n\n1. d4 {[%clk 0:09:58]} 1... d5 2. c4 e6 3. Nc3 Nf6 (3... c6 4. e3) 4. Bg5 Be7 0-1',
};

test('Partien von Lichess und chess.com holen', async ({ page }) => {
  await page.route('https://lichess.org/api/games/user/**', (r) => r.fulfill({ status: 200, contentType: 'application/x-ndjson', body: LICHESS }));
  await page.route('https://api.chess.com/pub/player/testspieler/games/archives', (r) => r.fulfill({ json: { archives: ['https://api.chess.com/pub/player/testspieler/games/2026/12'] } }));
  await page.route('https://api.chess.com/pub/player/testspieler/games/2026/12', (r) => r.fulfill({ json: { games: [CHESSCOM_GAME] } }));
  await page.goto('/#/games');
  await settle(page);
  const card = page.locator('.import-card');
  await card.locator('input').fill('Testspieler');
  await card.getByRole('button', { name: 'Partien holen' }).click();
  await expect(card.locator('.import-status')).toContainText('1 neue Partie importiert');
  await expect(page.locator('.list')).toContainText('vs. Gegner1 (1480)');
  await expect(page.locator('.list')).toContainText('Lichess');
  // nochmal holen: nichts doppelt
  await card.getByRole('button', { name: 'Partien holen' }).click();
  await expect(card.locator('.import-status')).toContainText('Keine neuen Partien');
  // chess.com
  await card.getByRole('button', { name: 'chess.com' }).click();
  await card.locator('input').fill('testspieler');
  await card.getByRole('button', { name: 'Partien holen' }).click();
  await expect(card.locator('.import-status')).toContainText('1 neue Partie importiert');
  await expect(page.locator('.list')).toContainText('vs. Kumpel (1210)');
  // Besprechung zeigt echte Namen, nicht den Computergegner
  await page.locator('.list a', { hasText: 'Kumpel' }).click();
  await expect(page.locator('main')).toContainText('Kumpel');
  await expect(page.locator('main')).not.toContainText('Jonas');
});
