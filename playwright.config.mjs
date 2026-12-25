// Browser-Tests (npx playwright test): starten den echten CoaChess-Server
// (Web-App + Sync, mit Isolations-Headern → Mehrkern-Engine) mit leerem Datenordner.
import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 4173;
const dataDir = mkdtempSync(join(tmpdir(), 'schach-e2e-'));

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: process.env.CI ? 2 : 3,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1366, height: 860 } } },
    { name: 'handy', use: { ...devices['Pixel 7'] }, testMatch: /(layout|puzzles|navigation)\.spec\.mjs/ },
  ],
  webServer: {
    command: 'node server/server.mjs',
    // Server-Engine: WebAssembly-Stockfish über tools/sf-wasm-uci.mjs (im Docker-Image natives Stockfish)
    env: { PORT: String(PORT), DATA_DIR: dataDir, INVITE_CODE: 'e2e-einladung', ADMIN_NAMES: 'admin-e2e,admin-gruppen,admin-server,admin-eltern,admin-ki', STOCKFISH_PATH: process.execPath, STOCKFISH_ARGS: 'tools/sf-wasm-uci.mjs', ENGINE_THREADS: '2', ANALYSIS_DEPTH: '8', ANALYSIS_MS: '300', AUTH_LIMIT: '500' },
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
  },
});
