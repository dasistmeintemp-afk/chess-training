// Figurenbewegung (Tippen/Ziehen) und Zugbestätigung (✓/✗) – gegen Fehlgriffe auf dem Handy
import { test, expect, playMove, waitForFen, currentPuzzle, settle } from './helpers.mjs';
import { Chess } from 'chess.js';

const afterFirst = (pz) => { const c = new Chess(pz.fen); c.move({ from: pz.moves[0].slice(0, 2), to: pz.moves[0].slice(2, 4), promotion: pz.moves[0][4] }); return c.fen(); };
async function setSettings(page, extra) {
  await page.goto('/#/');
  await page.evaluate((x) => { const s = JSON.parse(localStorage.getItem('sct.settings') || '{}'); localStorage.setItem('sct.settings', JSON.stringify({ ...s, ...x })); }, extra);
}
async function dragMove(page, uci) {
  await settle(page);
  const board = page.locator('cg-board').first();
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox(); const s = box.width / 8;
  const black = await page.locator('.cg-wrap.orientation-black').count() > 0;
  const xy = (sq) => { let f = sq.charCodeAt(0) - 97; let r = +sq[1] - 1; if (black) { f = 7 - f; r = 7 - r; } return [box.x + (f + 0.5) * s, box.y + (7 - r + 0.5) * s]; };
  const [x1, y1] = xy(uci.slice(0, 2)); const [x2, y2] = xy(uci.slice(2, 4));
  await page.mouse.move(x1, y1); await page.mouse.down();
  await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, { steps: 5 }); await page.mouse.move(x2, y2, { steps: 5 });
  await page.mouse.up();
}

test('Zugbestätigung „immer“: Puzzle-Zug erst nach ✓, ✗ nimmt ihn zurück', async ({ page }) => {
  await setSettings(page, { confirmMoves: 'always' });
  await page.goto('/#/puzzles');
  const pz = await currentPuzzle(page);
  const fen = afterFirst(pz);
  await waitForFen(page, fen);
  await playMove(page, pz.moves[1]);
  const bar = page.locator('.confirm-bar');
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Zug zurücknehmen' }).click();
  await expect(bar).toHaveCount(0);
  await waitForFen(page, fen); // Stellung wie vorher, nichts gewertet
  await expect(page.locator('.side-col')).not.toContainText('Richtig');
  await playMove(page, pz.moves[1]);
  await bar.getByRole('button', { name: 'Zug bestätigen' }).click();
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.board-wrap').first()).not.toHaveAttribute('data-fen', fen);
});

test('Figurenbewegung „nur Ziehen“: Antippen zieht nicht, Ziehen schon', async ({ page }, info) => {
  test.skip(info.project.name === 'handy', 'Ziehen mit der Maus nur am Computer');
  await setSettings(page, { moveInput: 'drag' });
  await page.goto('/#/puzzles');
  const pz = await currentPuzzle(page);
  const fen = afterFirst(pz);
  await waitForFen(page, fen);
  await playMove(page, pz.moves[1]); // per Antippen
  await expect(page.locator('.toast')).toContainText('Nur Ziehen');
  await waitForFen(page, fen);
  await dragMove(page, pz.moves[1]);
  await expect(page.locator('.board-wrap').first()).not.toHaveAttribute('data-fen', fen);
});

test('Zugbestätigung: Analysebrett fragt nie; Online-Regel nach Bedenkzeit', async ({ page }) => {
  await setSettings(page, { confirmMoves: 'always' });
  await page.goto('/#/analysis');
  await playMove(page, 'e2e4');
  await expect(page.locator('.confirm-bar')).toHaveCount(0);
  const r = await page.evaluate(async () => {
    const { onlineConfirm } = await import('/js/board.js');
    const set = (v) => { const s = JSON.parse(localStorage.getItem('sct.settings') || '{}'); localStorage.setItem('sct.settings', JSON.stringify({ ...s, confirmMoves: v })); };
    const bullet = { tc: { mode: 'live', base: 60000, inc: 0 } }; const blitz = { tc: { mode: 'live', base: 180000, inc: 2000 } }; const corr = { tc: { mode: 'corr', days: 3 } };
    const out = {};
    for (const v of ['never', 'corr', 'online', 'always']) { set(v); out[v] = [onlineConfirm(bullet), onlineConfirm(blitz), onlineConfirm(corr)]; }
    return out;
  });
  expect(r).toEqual({ never: [false, false, false], corr: [false, false, true], online: [false, true, true], always: [true, true, true] });
});
