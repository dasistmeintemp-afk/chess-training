// Auslieferung der Web-App: nur freigegebene Bereiche, strenge Sicherheits-Header, ETag und gzip.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { createGzip } from 'node:zlib';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.bin': 'application/octet-stream',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
};
const COMPRESS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest', '.wasm', '.txt', '.bin']);
// Nur diese Bereiche werden ausgeliefert (kein Zugriff auf server/, tools/, .git …)
const SERVE = [/^\/(index\.html|manifest\.webmanifest|sw\.js)$/, /^\/(css|js|engine|engine-full|icons|sounds)\//, /^\/data\/[\w.-]+\.json$/];

// Nur eigene Skripte; WebAssembly für Stockfish; Verbindungen zu anderen Servern nur per HTTPS (Server-Adresse wählbar)
const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' blob:", "worker-src 'self' blob:",
  "connect-src 'self' https: blob: data:", "img-src 'self' data: blob:", "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

/** Wie lange darf ein Zwischenspeicher die Datei behalten? */
function cacheControl(path) {
  // App-Dateien (HTML, JS, CSS, Daten) immer beim Server nachfragen – sonst liefern Zwischenspeicher wie
  // Cloudflare nach einem Update noch alte Dateien und die App bleibt auf der alten Version hängen.
  // Dank ETag kostet das Nachfragen kaum etwas (304). Große, selten geänderte Dateien dürfen kurz gecacht werden.
  if (path.startsWith('/engine-full/')) return 'public, max-age=604800';
  if (/^\/(engine|sounds|icons)\//.test(path)) return 'public, max-age=3600';
  return 'no-cache';
}

/** @param {string} publicDir */
export function createStatic(publicDir) {
  /** Datei zum Pfad; alles Unbekannte -> index.html (Hash-Router) */
  function resolveFile(path) {
    if (path === '/') path = '/index.html';
    const file = normalize(join(publicDir, path));
    // die Freigabeliste gilt für den bereinigten Pfad (sonst kämen „/js/..%2f…“-Tricks aus dem Ordner heraus)
    const rel = file.startsWith(publicDir + sep) ? '/' + file.slice(publicDir.length + 1).split(sep).join('/') : null;
    const allowed = rel !== null && rel === path && SERVE.some((re) => re.test(rel)) && !rel.includes('.part.');
    if (allowed && existsSync(file) && statSync(file).isFile()) return { file, path };
    return { file: join(publicDir, 'index.html'), path: '/index.html' };
  }

  return function serve(req, res, reqPath) {
    const { file, path } = resolveFile(reqPath);
    const ext = extname(file);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      // „cross-origin isolated“: ermöglicht SharedArrayBuffer und damit die Mehrkern-Engine
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': CSP,
      'X-Frame-Options': 'DENY',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      'Cache-Control': cacheControl(path),
    };
    if (headers['Cache-Control'] === 'no-cache') { headers['CDN-Cache-Control'] = 'no-store'; headers['Cloudflare-CDN-Cache-Control'] = 'no-store'; }
    const st = statSync(file);
    const etag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    headers.ETag = etag;
    if (req.headers['if-none-match'] === etag) { delete headers['Content-Type']; res.writeHead(304, headers); res.end(); return; }
    const big = st.size > 20 * 1024 * 1024; // starke Engine nicht bei jeder Anfrage neu komprimieren
    const gz = !big && COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    if (gz) { headers['Content-Encoding'] = 'gzip'; headers.Vary = 'Accept-Encoding'; } else headers['Content-Length'] = st.size;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(file);
    (gz ? stream.pipe(createGzip()) : stream).pipe(res);
  };
}
