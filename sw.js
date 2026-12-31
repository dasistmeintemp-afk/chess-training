// Service Worker: speichert die komplette App inkl. Engine für die Offline-Nutzung.
const VERSION = 'v2.54.0'; // gleich wie APP_VERSION in js/version.js
const CACHE = 'schachtrainer-' + VERSION;
const FULL_CACHE = 'engine-full-19'; // gleich wie in js/fullengine.js
// Erst bei Bedarf geladen und dann für offline gemerkt (nicht bei der Installation): die Puzzle-Teile nach Wertung
const ON_DEMAND = /\/data\/puzzles-r\d{4}\.json$/;
const ASSETS = [
  './',
  'index.html',
  'sounds/lichess-sfx/capture.mp3',
  'sounds/lichess-sfx/loss.mp3',
  'sounds/lichess-sfx/lowtime.mp3',
  'sounds/lichess-sfx/move.mp3',
  'sounds/lichess-sfx/notify.mp3',
  'sounds/lichess-sfx/win.mp3',
  'sounds/mix/capture.mp3',
  'sounds/mix/castle.mp3',
  'sounds/mix/check.mp3',
  'sounds/mix/invalid.mp3',
  'sounds/mix/loss.mp3',
  'sounds/mix/lowtime.mp3',
  'sounds/mix/move.mp3',
  'sounds/mix/success.mp3',
  'sounds/mix/win.mp3',
  'manifest.webmanifest',
  'css/app.css',
  'css/fonts/bricolage-grotesque.woff2',
  'css/fonts/inter.woff2',
  'css/chessground.base.css',
  'css/chessground.cburnett.css',
  'css/pieces.css',
  'css/pieces/merida/wP.svg',
  'css/pieces/merida/wN.svg',
  'css/pieces/merida/wB.svg',
  'css/pieces/merida/wR.svg',
  'css/pieces/merida/wQ.svg',
  'css/pieces/merida/wK.svg',
  'css/pieces/merida/bP.svg',
  'css/pieces/merida/bN.svg',
  'css/pieces/merida/bB.svg',
  'css/pieces/merida/bR.svg',
  'css/pieces/merida/bQ.svg',
  'css/pieces/merida/bK.svg',
  'css/pieces/chessnut/wP.svg',
  'css/pieces/chessnut/wN.svg',
  'css/pieces/chessnut/wB.svg',
  'css/pieces/chessnut/wR.svg',
  'css/pieces/chessnut/wQ.svg',
  'css/pieces/chessnut/wK.svg',
  'css/pieces/chessnut/bP.svg',
  'css/pieces/chessnut/bN.svg',
  'css/pieces/chessnut/bB.svg',
  'css/pieces/chessnut/bR.svg',
  'css/pieces/chessnut/bQ.svg',
  'css/pieces/chessnut/bK.svg',
  'css/pieces/spatial/wP.svg',
  'css/pieces/spatial/wN.svg',
  'css/pieces/spatial/wB.svg',
  'css/pieces/spatial/wR.svg',
  'css/pieces/spatial/wQ.svg',
  'css/pieces/spatial/wK.svg',
  'css/pieces/spatial/bP.svg',
  'css/pieces/spatial/bN.svg',
  'css/pieces/spatial/bB.svg',
  'css/pieces/spatial/bR.svg',
  'css/pieces/spatial/bQ.svg',
  'css/pieces/spatial/bK.svg',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'engine/stockfish.js',
  'engine/stockfish.wasm',
  'engine/stockfish-mt.js',
  'engine/stockfish-mt.wasm',
  'engine/maia/policy.json',
  'engine/maia/maia-1100.bin',
  'engine/maia/maia-1300.bin',
  'engine/maia/maia-1500.bin',
  'engine/maia/maia-1700.bin',
  'engine/maia/maia-1900.bin',
  'data/puzzles-index.json',
  'data/threats.json',
  'data/lesson-practice.json',
  'data/repertoire.json',
  'data/explorer.json',
  'data/master-games.json',
  'js/app.js',
  'js/analysis.js',
  'js/board.js',
  'js/boardhelp.js',
  'js/bots.js',
  'js/components.js',
  'js/endgames.js',
  'js/engine.js',
  'js/game.js',
  'js/editor.js',
  'js/myrepertoire.js',
  'js/puzzles.js',
  'js/due.js',
  'js/competitions.js',
  'js/puzzlestats.js',
  'js/statinsights.js',
  'js/lessonpractice.js',
  'js/leitplan.js',
  'js/safetycheck.js',
  'js/openingtheory.js',
  'js/profile.js',
  'js/coachtalk.js',
  'js/debrief.js',
  'js/principles.js',
  'js/principlecheck.js',
  'js/candidates.js',
  'js/calcpick.js',
  'js/positioncoach.js',
  'js/chess960.js',
  'js/studies.js',
  'js/maia.js',
  'js/maia-worker.js',
  'js/speak.js',
  'js/mistakes.js',
  'js/reviewlogic.js',
  'js/onlinegame.js',
  'js/coach.js',
  'js/notation.js',
  'js/serverengine.js',
  'js/serveranalysis.js',
  'js/views/tournaments.js',
  'js/explain.js',
  'js/gameimport.js',
  'js/icons.js',
  'js/version.js',
  'js/update.js',
  'js/achievements.js',
  'js/program.js',
  'js/repertoire.js',
  'js/sync.js',
  'js/puzzlereview.js',
  'js/fullengine.js',
  'js/traps.js',
  'js/path.js',
  'js/explorer.js',
  'js/lessons.js',
  'js/basics.js',
  'js/freeboard.js',
  'js/lessons2.js',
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
  'js/views/local.js',
  'js/views/progress.js',
  'js/views/tasks.js',
  'js/views/daily.js',
  'js/views/duels.js',
  'js/views/lessonpractice.js',
  'js/views/leitplan.js',
  'js/views/safetycheck.js',
  'js/views/coachtalk.js',
  'js/views/askcoach.js',
  'js/views/principles.js',
  'js/views/candidates.js',
  'js/views/weeks.js',
  'js/views/studies.js',
  'js/views/threats.js',
  'js/views/classics.js',
  'js/views/vision.js',
  'js/views/program.js',
  'js/views/calc.js',
  'js/views/repertoire.js',
  'js/views/traps.js',
  'js/views/path.js',
  'js/views/woodpecker.js',
  'js/views/family.js',
  'js/views/online.js',
  'js/views/onlinestats.js',
  'js/views/counters.js',
  'js/counters.js',
  'js/counter-evals.js',
  'js/celebrate.js',
  'js/motion.js',
  'js/notify.js',
  'js/online.js',
  'js/palette.js',
  'js/select.js',
  'js/shortcuts.js',
  'js/vendor/qrcode.js',
  'js/views/explorer.js',
  'js/views/home.js',
  'js/views/games.js',
  'js/views/stats.js',
  'js/views/settings.js',
  'js/views/openings.js',
  'js/views/play.js',
  'js/views/puzzles.js',
  'js/views/review.js',
];

// Neue Version: alle Dateien frisch vom Server holen (HTTP-Cache umgehen), dann warten,
// bis der Nutzer in der App auf „Aktualisieren“ tippt.
self.addEventListener('install', (e) => {
  // Jede Datei mit ?v=<Version> holen: So kann kein Zwischenspeicher unterwegs (z. B. Cloudflare) eine alte
  // Fassung liefern. Gespeichert wird unter der normalen Adresse.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map(async (u) => {
    const res = await fetch(new Request(`${u}${u.includes('?') ? '&' : '?'}v=${VERSION}`, { cache: 'reload' }));
    if (!res.ok) throw new Error(`${u}: ${res.status}`);
    await c.put(new Request(u), res);
  }))));
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('schachtrainer-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Nur aus dem Cache der aktuellen Version – so mischen sich nie alte und neue Dateien.
// Was (noch) nicht im Cache ist, kommt aus dem Netz.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const path = new URL(req.url).pathname;
  if (path.startsWith('/api/')) return; // Synchronisierung immer direkt zum Server
  // Starke Engine: eigener Cache (von der App auf Wunsch geladen), bleibt bei Updates erhalten
  if (path.includes('/engine-full/')) {
    e.respondWith(caches.open(FULL_CACHE).then(async (c) => (await c.match(req, { ignoreSearch: true })) || fetch(req)));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && res.ok && (ASSETS.some((a) => req.url.endsWith('/' + a) || req.url.endsWith(a)) || ON_DEMAND.test(path))) cache.put(req, res.clone());
      return res;
    } catch {
      if (req.mode === 'navigate') return (await cache.match('index.html')) || new Response('Offline', { status: 503 });
      return new Response('Offline', { status: 503 });
    }
  }));
});

// ---------- Benachrichtigungen (Web Push vom eigenen Server, siehe server/push.mjs) ----------
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil((async () => {
    // Ist die App gerade sichtbar offen, zeigt sie es selbst. Trotzdem eine Meldung anzeigen (und gleich
    // wieder schließen): Safari auf iPhone/iPad entzieht sonst nach wenigen „stillen“ Pushs die Erlaubnis.
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.some((w) => w.visibilityState === 'visible' && w.focused);
    const tag = d.tag || (open ? 'coachess-open' : undefined);
    await self.registration.showNotification(d.title || 'CoaChess', {
      body: d.body || '', tag, renotify: !!d.tag && !open, silent: open, data: { url: d.url || '#/' },
      icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'de',
    });
    if (open) for (const n of await self.registration.getNotifications({ tag })) n.close();
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(`./${e.notification.data?.url || '#/'}`, self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find((x) => x.url.startsWith(self.registration.scope));
    if (w) { await w.focus(); try { await w.navigate(url); } catch { w.postMessage({ type: 'open', url }); } return; }
    await self.clients.openWindow(url);
  })());
});
