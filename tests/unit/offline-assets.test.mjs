// Service Worker: Jede Datei der Liste muss existieren (sonst scheitert jedes Update),
// und jede JS-Datei der App muss in der Liste stehen (sonst fehlt sie offline).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const sw = readFileSync('sw.js', 'utf8');
const assets = [...sw.matchAll(/^ {2}'([^']+)',$/gm)].map((m) => m[1]).filter((a) => a !== './');
const version = /const VERSION = 'v([^']+)'/.exec(sw)[1];

test('alle Dateien der Offline-Liste existieren', () => {
  const missing = assets.filter((a) => !existsSync(a));
  assert.deepEqual(missing, []);
});

test('alle JS-Dateien und Daten der App sind offline verfügbar', () => {
  const js = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) js.push(p); } };
  walk('js');
  walk('sounds');
  const notCached = js.filter((f) => !assets.includes(f));
  for (const f of readdirSync('sounds', { recursive: true })) if (String(f).endsWith('.mp3')) assert.ok(assets.includes(join('sounds', String(f))), `Klang nicht offline: ${f}`);
  assert.deepEqual(notCached, []);
  // Puzzle-Teile: Verzeichnis bei der Installation, die Teile bei Bedarf (ON_DEMAND) – beides muss passen
  assert.ok(assets.includes('data/puzzles-index.json'), 'Puzzle-Verzeichnis offline');
  const onDemand = new RegExp(/const ON_DEMAND = \/(.+)\/;/.exec(sw)[1]);
  for (const f of readdirSync('data')) if (/^puzzles-r\d{4}\.json$/.test(f)) assert.ok(onDemand.test(`/data/${f}`), `Puzzle-Teil wird nicht gemerkt: ${f}`);
  for (const f of ['engine/stockfish.js', 'engine/stockfish.wasm', 'engine/stockfish-mt.js', 'engine/stockfish-mt.wasm', 'index.html']) assert.ok(assets.includes(f), f);
});

test('Service-Worker-Version entspricht der App-Version', () => {
  const app = /APP_VERSION = '([^']+)'/.exec(readFileSync('js/version.js', 'utf8'))[1];
  assert.equal(version, app);
});

test('jede Datendatei wird überall mit ausgeliefert (Docker, Android-App, App-Update, Web-Version)', () => {
  // Sonst fehlt sie dort (z. B. „keine Übungen“) – und im Browser scheitert sogar das ganze Update des Service Workers.
  const data = assets.filter((a) => a.startsWith('data/'));
  const glob = (pat) => new RegExp(`^${pat.replace(/[.]/g, '\\.').replace(/\*/g, '[^/]*')}$`);
  const covered = (text) => { const pats = [...text.matchAll(/data\/[\w.*-]+\.json/g)].map((m) => glob(m[0])); return (f) => pats.some((p) => p.test(f)); };
  const where = {
    Dockerfile: readFileSync('Dockerfile', 'utf8').split('\n').filter((l) => l.startsWith('COPY')).join('\n'),
    'android/app/build.gradle.kts': readFileSync('android/app/build.gradle.kts', 'utf8'),
    '.github/workflows/android.yml': readFileSync('.github/workflows/android.yml', 'utf8'),
    '.github/workflows/pages.yml': readFileSync('.github/workflows/pages.yml', 'utf8'),
  };
  for (const [name, text] of Object.entries(where)) {
    const ok = covered(text);
    assert.deepEqual(data.filter((f) => !ok(f)), [], `fehlt in ${name}`);
    // auch die Puzzle-Teile (bei Bedarf geladen)
    for (const f of readdirSync('data')) if (/^puzzles-r\d{4}\.json$/.test(f)) assert.ok(ok(`data/${f}`), `${f} fehlt in ${name}`);
  }
});
