// HTTP-Bausteine ohne Fachlogik: JSON senden/lesen, CORS, Client-Adresse, Bremse gegen Durchprobieren, Routing-Tabelle.

/** JSON-Antwort */
export function send(res, status, obj, headers = {}) {
  const body = obj === undefined ? '' : JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(body);
}

/** JSON-Anfragekörper lesen (höchstens limit Bytes); Fehler tragen einen HTTP-Status. */
export function readBody(req, limit) {
  return new Promise((ok, fail) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { fail(Object.assign(new Error('zu groß'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { fail(Object.assign(new Error('ungültiges JSON'), { status: 400 })); } });
    req.on('error', fail);
  });
}

/** CORS nur für die erlaubten Origins (Android-App, eigene Zusätze) */
export function createCors(origins) {
  return (req, res) => {
    const origin = req.headers.origin;
    if (!origin || !origins.has(origin)) return;
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-None-Match');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Expose-Headers', 'ETag');
    res.setHeader('Access-Control-Max-Age', '600');
  };
}

// Weitergeleitete Client-Adresse nur glauben, wenn die Anfrage von einem Proxy im eigenen Netz kommt
// (cloudflared, Reverse-Proxy). Sonst könnte ein Angreifer den Header fälschen und die Sperre umgehen.
const PRIVATE_IP = /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd|fe80:|::ffff:(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/i;
/** @param {string} trustProxy 'auto' | '1' | '0' */
export function createClientIp(trustProxy) {
  return (req) => {
    const peer = String(req.socket.remoteAddress || '?');
    const trust = trustProxy === '1' || (trustProxy === 'auto' && PRIVATE_IP.test(peer));
    if (!trust) return peer;
    const fwd = req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return String(fwd || peer);
  };
}

/** Zählt Versuche je Schlüssel in einem Zeitfenster (Schutz gegen Durchprobieren). */
export function createRateLimiter(now = () => Date.now()) {
  const attempts = new Map(); // key -> [timestamps]
  const limiter = {
    /** Ist die Grenze erreicht? */
    limited(key, max, windowMs) {
      const t = now();
      const list = (attempts.get(key) || []).filter((x) => t - x < windowMs);
      attempts.set(key, list);
      return list.length >= max;
    },
    /** Einen (Fehl-)Versuch zählen */
    hit(key) { const l = attempts.get(key) || []; l.push(now()); attempts.set(key, l); },
    /** Alte Einträge vergessen */
    sweep(maxAgeMs = 3600000) { const t = now(); for (const [k, l] of attempts) if (!l.some((x) => t - x < maxAgeMs)) attempts.delete(k); },
  };
  return limiter;
}

/**
 * @typedef {object} Ctx
 * @property {import('node:http').IncomingMessage} req
 * @property {import('node:http').ServerResponse} res
 * @property {string} path
 * @property {string} ip
 * @property {any} user  angemeldetes Konto (null bei öffentlichen Routen ohne Anmeldung)
 * @property {string[]} params  Gruppen aus dem Pfad-Muster
 */
/** @typedef {(ctx: Ctx) => any} Handler */

/**
 * Routing-Tabelle: Methode + Pfad (Text oder RegExp) -> Handler.
 * Öffentliche Routen ({ public: true }) laufen ohne Anmeldung; alle anderen nur mit gültigem Token (sonst 401).
 * Bereiche (area) prüfen für ein ganzes Präfix eine Bedingung (z. B. Administrator) vor den Routen darin.
 * Module mit eigener handle(req, res, path, user)-Funktion werden mit mount() angeschlossen.
 */
export function createRouter({ authenticate }) {
  /** @type {{ method: string, pattern: string|RegExp, handler: Handler, public: boolean }[]} */
  const routes = [];
  /** @type {{ prefix: string, check: (ctx: Ctx) => any }[]} */
  const areas = [];
  /** @type {{ prefix: string, handle: Function }[]} */
  const mounts = [];
  const add = (method) => (pattern, handler, opts = {}) => { routes.push({ method, pattern, handler, public: !!opts.public }); return router; };
  const match = (pattern, path) => {
    if (typeof pattern === 'string') return pattern === path ? [] : null;
    const m = pattern.exec(path);
    return m ? m.slice(1) : null;
  };

  const router = {
    get: add('GET'), post: add('POST'), put: add('PUT'), delete: add('DELETE'), any: add('*'),
    /** Bedingung für alle Pfade mit diesem Präfix; gibt sie true zurück, ist die Anfrage damit (abgewiesen und) beantwortet. */
    area(prefix, check) { areas.push({ prefix, check }); return router; },
    /** Modul mit eigener Weiche anschließen (handle gibt true zurück, wenn es die Anfrage beantwortet hat) */
    mount(prefix, handle) { mounts.push({ prefix, handle }); return router; },
    /** Anfrage verteilen; gibt false zurück, wenn keine Route passt (dann 404 durch den Aufrufer). */
    async dispatch(req, res, path, ip) {
      /** @type {Ctx} */
      const ctx = { req, res, path, ip, user: null, params: [] };
      const find = (pub) => {
        for (const r of routes) {
          if (r.public !== pub || (r.method !== '*' && r.method !== req.method)) continue;
          const params = match(r.pattern, path);
          if (params) return { r, params };
        }
        return null;
      };
      const open = find(true);
      if (open) { ctx.params = open.params; await open.r.handler(ctx); return true; }
      ctx.user = authenticate(req);
      if (!ctx.user) { send(res, 401, { error: 'Nicht angemeldet.' }); return true; }
      for (const m of mounts) if (path.startsWith(m.prefix) && await m.handle(req, res, path, ctx.user)) return true;
      for (const a of areas) if (path.startsWith(a.prefix) && await a.check(ctx)) return true;
      const hit = find(false);
      if (!hit) return false;
      ctx.params = hit.params;
      await hit.r.handler(ctx);
      return true;
    },
  };
  return router;
}
