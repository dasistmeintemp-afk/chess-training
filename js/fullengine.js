// Starke Engine (Stockfish 19 mit großem Netz, ca. 95 MB) – optionaler Download.
// Webseite: Dateien vom eigenen Server in einen eigenen Cache (vom Service Worker ausgeliefert).
// Android-App: der native Teil lädt die Dateien (window.AndroidApp.downloadEngineFull).
// Genutzt wird sie nur für Partieanalyse und Analysebrett (siehe getEngine('analysis')).
import { canMultiThread, setFullEngineReady } from './engine.js';

export const FULL_CACHE = 'engine-full-19'; // gleich wie in sw.js
export const FULL_SIZE_MB = 95;
const FILES = [
  { path: 'engine-full/stockfish-19.js', size: 33326, sha256: '623ee70a10d6dc202375127b49e2e1822635f9ab07693ae7be28e50a787f6218', type: 'text/javascript' },
  { path: 'engine-full/stockfish-19.wasm', size: 99076105, sha256: 'a599d78d72e0722d8895be84aca8b492d12e8bba3cdfcbcbc4a64017888c6667', type: 'application/wasm' },
];
const app = () => window.AndroidApp;
const isApp = () => location.hostname === 'appassets.androidplatform.net';

/** Kann die starke Engine auf diesem Gerät genutzt werden? Gibt einen Grund zurück, falls nicht. */
export function fullEngineSupport() {
  if (!canMultiThread()) return { ok: false, why: isApp() ? 'Dafür ist die neueste App-Version (APK) nötig.' : 'Die Seite muss über den Schachtrainer-Server (mit HTTPS) geöffnet werden.' };
  if (isApp()) return app()?.downloadEngineFull ? { ok: true } : { ok: false, why: 'Dafür ist die neueste App-Version (APK) nötig.' };
  if (!('caches' in self) || !navigator.serviceWorker?.controller) return { ok: false, why: 'Offline-Speicher ist hier nicht verfügbar (Seite neu laden).' };
  return { ok: true };
}

/** Status: 'ready' | 'none' | 'downloading' (mit progress 0..1). */
export async function fullEngineStatus() {
  if (isApp()) {
    const s = String(app()?.engineFullStatus?.() || 'none');
    if (s.startsWith('downloading')) return { state: 'downloading', progress: (+s.split(':')[1] || 0) / 100 };
    if (s.startsWith('error')) return { state: 'none', error: s.slice(6) };
    return { state: s === 'ready' ? 'ready' : 'none' };
  }
  if (!('caches' in self)) return { state: 'none' };
  const c = await caches.open(FULL_CACHE);
  const all = await Promise.all(FILES.map((f) => c.match(f.path)));
  return { state: all.every(Boolean) ? 'ready' : 'none' };
}

/** Beim Start prüfen und der Engine-Auswahl mitteilen. */
export async function initFullEngine() {
  try { setFullEngineReady((await fullEngineStatus()).state === 'ready' && fullEngineSupport().ok); } catch { setFullEngineReady(false); }
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Lädt die starke Engine. onProgress(0..1). */
export async function downloadFullEngine(onProgress = () => {}) {
  if (isApp()) {
    app().downloadEngineFull();
    // Der native Teil lädt im Hintergrund; Fortschritt abfragen
    for (;;) {
      await new Promise((r) => setTimeout(r, 500));
      const s = await fullEngineStatus();
      if (s.error) throw new Error(s.error);
      if (s.state === 'ready') { onProgress(1); break; }
      onProgress(s.progress || 0);
    }
  } else {
    const total = FILES.reduce((a, f) => a + f.size, 0);
    let done = 0;
    const cache = await caches.open(FULL_CACHE);
    for (const f of FILES) {
      const res = await fetch(f.path, { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status === 404 ? 'Der Server bietet die starke Engine nicht an.' : `Download fehlgeschlagen (${res.status})`);
      const reader = res.body.getReader();
      const chunks = [];
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) break;
        chunks.push(value); done += value.length;
        onProgress(Math.min(0.99, done / total));
      }
      const blob = new Blob(chunks, { type: f.type });
      if (hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())) !== f.sha256) throw new Error('Prüfsumme stimmt nicht – bitte erneut versuchen.');
      await cache.put(f.path, new Response(blob, { headers: { 'Content-Type': f.type, 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' } }));
    }
    onProgress(1);
  }
  setFullEngineReady(true);
}

export async function removeFullEngine() {
  if (isApp()) app()?.deleteEngineFull?.();
  else if ('caches' in self) await caches.delete(FULL_CACHE);
  setFullEngineReady(false);
}
