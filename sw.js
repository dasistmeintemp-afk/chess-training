// Service Worker: speichert die komplette App inkl. Engine für die Offline-Nutzung.
const VERSION = 'v1.8.0';
const CACHE = 'schachtrainer-' + VERSION;
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/chessground.base.css',
  'css/chessground.cburnett.css',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'engine/stockfish.js',
  'engine/stockfish.wasm',
  'data/puzzles.json',
  'data/threats.json',
  'js/app.js',
  'js/analysis.js',
  'js/board.js',
  'js/bots.js',
  'js/components.js',
  'js/endgames.js',
  'js/engine.js',
  'js/explain.js',
  'js/icons.js',
  'js/achievements.js',
  'js/lessons.js',
  'js/classics.js',
  'js/openings.js',
  'js/storage.js',
  'js/ui.js',
  'js/vendor/chess.js',
  'js/vendor/chessground.min.js',
  'js/views/analysisBoard.js',
  'js/views/endgames.js',
  'js/views/mistakes.js',
  'js/views/lessons.js',
  'js/views/threats.js',
  'js/views/classics.js',
  'js/views/vision.js',
  'js/views/misc.js',
  'js/views/openings.js',
  'js/views/play.js',
  'js/views/puzzles.js',
  'js/views/review.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('schachtrainer-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache zuerst (offline), im Hintergrund aktualisieren.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { e.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return cache.match('index.html');
    return new Response('Offline', { status: 503 });
  }));
});
