// Puzzle-Vorrat vom eigenen Server im Browser: Administrator lädt ihn in der Verwaltung, die Puzzle-Seite holt
// Aufgaben daraus, und ohne Verbindung geht es mit dem Stapel auf dem Gerät weiter.
// Eigener Server (eigener Port und Datenordner), damit die anderen Tests ihre Puzzles der App behalten.
import { test, expect } from './helpers.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { idOf } from '../../server/lichess-puzzles.mjs';

const PORT = 4391;
const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
// 150 Puzzles um Wertung 800 (Startwert der App) mit eigenen Kennungen -> IDs, die es in der App nicht gibt
const src = JSON.parse(readFileSync('data/puzzles-lichess.json', 'utf8')).filter((p) => p.rating >= 700 && p.rating < 900).slice(0, 150);
const pids = src.map((_, i) => `e${B62[Math.floor(i / 62)]}${B62[i % 62]}zz`);
const POOL = new Set(pids.map(idOf));

let proc; let dir;
test.beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'ct-pool-'));
  const csv = ['PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags',
    ...src.map((p, i) => [pids[i], p.fen, p.moves.join(' '), p.rating, 75, 95, 5000, p.themes.join(' '), 'https://lichess.org/x', ''].join(','))].join('\n');
  writeFileSync(join(dir, 'pool.csv.zst'), zstdCompressSync(Buffer.from(csv)));
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, INVITE_CODE: 'pool1234', ADMIN_NAMES: 'chef', PUZZLE_SOURCE_FILE: join(dir, 'pool.csv.zst'), BACKUP_KEEP: '0' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { await new Promise((r) => setTimeout(r, 100)); try { if ((await fetch(`http://localhost:${PORT}/api/health`)).ok) break; } catch { /* startet */ } }
});
test.afterAll(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

test('Puzzle-Vorrat: in der Verwaltung laden, Puzzles vom Server, offline aus dem Stapel', async ({ page, context }) => {
  const base = `http://localhost:${PORT}`;
  const { token } = await (await fetch(`${base}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Chef', password: 'geheim123', invite: 'pool1234' }) })).json();
  await page.goto(`${base}/`);
  await page.evaluate(({ server, token }) => { localStorage.setItem('sct.sync', JSON.stringify({ server, token, name: 'Chef' })); localStorage.setItem('sct.seenVersion', '99.0.0'); }, { server: base, token });

  // Verwaltung: Vorrat laden (mit Rückfrage)
  await page.goto(`${base}/#/verwaltung`);
  const card = page.locator('.puzzle-pool');
  await expect(card).toContainText('Noch kein Vorrat');
  await card.getByRole('button', { name: 'Vorrat laden' }).click();
  await page.locator('.modal').getByRole('button', { name: 'Laden' }).click();
  await expect(card).toContainText('150 Puzzles auf dem Server', { timeout: 30_000 });

  // Puzzle-Seite: Aufgaben aus dem Server-Vorrat
  await page.goto(`${base}/#/puzzles`);
  const idNow = async () => +(await page.locator('.side-col').textContent()).match(/Puzzle #(\d+)/)[1];
  await expect(page.locator('.side-col')).toContainText('Puzzle #');
  expect(POOL.has(await idNow())).toBe(true);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('sct.puzzlepool') || '{}').queue?.length || 0)).toBeGreaterThan(20);

  // ohne Verbindung: weitere Puzzles aus dem Stapel auf dem Gerät
  await context.setOffline(true);
  const seen = new Set([await idNow()]);
  for (let i = 0; i < 3; i++) {
    const before = await idNow();
    await page.getByRole('button', { name: 'Überspringen' }).click();
    await expect.poll(idNow).not.toBe(before);
    const id = await idNow();
    expect(POOL.has(id), `offline aus dem Vorrat: #${id}`).toBe(true);
    expect(seen.has(id)).toBe(false);
    seen.add(id);
  }
  await context.setOffline(false);
});
