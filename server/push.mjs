// Benachrichtigungen per Web Push (auch wenn die App zu ist) – ohne Fremdpakete.
// Verschlüsselung nach RFC 8291 (aes128gcm), Absenderausweis nach RFC 8292 (VAPID, ES256).
// Die Schlüssel des Servers liegen in DATA_DIR/vapid.json, die Abos in DATA_DIR/push.json.
//
// API (angemeldet):
//   GET  /api/push/key                         -> { key }  (öffentlicher VAPID-Schlüssel, base64url)
//   POST /api/push/subscribe { subscription }  -> { ok }   (PushSubscription.toJSON() des Browsers)
//   POST /api/push/unsubscribe { endpoint }    -> { ok }
//   POST /api/push/test                        -> { sent }
//
// PUSH_SUBJECT=mailto:… oder https://…  Kontakt für die Push-Dienste (Standard: mailto:admin@example.com)
import { createECDH, createCipheriv, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from 'node:crypto';

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64u = (s) => Buffer.from(String(s), 'base64url');
const MAX_SUBS = 10; // je Konto (Geräte/Browser)
// Nur die Push-Dienste der Browser (Chrome/Edge/Firefox/Safari): Sonst könnte jemand mit Konto eine beliebige
// Adresse eintragen und den Server Anfragen an Geräte im Heimnetz schicken lassen (SSRF).
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export const isPushHost = (host) => PUSH_HOSTS.some((re) => re.test(String(host).toLowerCase()));

/** Nutzdaten für ein Abo verschlüsseln (RFC 8291 / RFC 8188, ein Datensatz). */
export function encryptPayload(payload, p256dh, auth, { salt = randomBytes(16), ecdh = null } = {}) {
  const uaPublic = fromB64u(p256dh); const authSecret = fromB64u(auth);
  if (uaPublic.length !== 65 || authSecret.length !== 16) throw new Error('Ungültiges Abo');
  const as = ecdh || createECDH('prime256v1');
  if (!ecdh) as.generateKeys();
  const asPublic = as.getPublicKey();
  const shared = as.computeSecret(uaPublic);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', shared, authSecret, keyInfo, 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const plain = Buffer.concat([Buffer.from(payload), Buffer.from([2])]); // 0x02 = letzter Datensatz
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0); header.writeUInt32BE(4096, 16); header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, body]);
}

/** VAPID-Kopfzeile (JWT, ES256) für den Push-Dienst eines Endpunkts. */
export function vapidHeader(endpoint, keys, subject, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64u(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject }));
  const sig = sign('sha256', Buffer.from(`${head}.${claims}`), { key: keys.privateKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${keys.publicB64}`;
}

/**
 * @param {{ storage: import('./storage.mjs').Storage, send: Function, readBody: Function, subject?: string }} deps
 */
export function createPush({ storage, send, readBody, subject = process.env.PUSH_SUBJECT || 'mailto:admin@example.com' }) {
  const KEYS = 'vapid.json'; const SUBS = 'push.json';
  let stored = storage.readSafe(KEYS, null);
  if (!stored?.privateJwk) {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    stored = { privateJwk: privateKey.export({ format: 'jwk' }), created: Date.now() };
    storage.write(KEYS, stored, { backup: true });
  }
  const privateKey = createPrivateKey({ key: stored.privateJwk, format: 'jwk' });
  const jwk = stored.privateJwk;
  const publicRaw = Buffer.concat([Buffer.from([4]), fromB64u(jwk.x), fromB64u(jwk.y)]);
  const keys = { privateKey, publicB64: b64u(publicRaw) };
  const subs = storage.readSafe(SUBS, {});
  const saveSubs = () => storage.write(SUBS, subs, { backup: true });

  async function deliver(sub, payload) {
    const u = new URL(sub.endpoint);
    if (!(u.protocol === 'https:' && !u.port && isPushHost(u.hostname)) && !(process.env.PUSH_ALLOW_HTTP === '1' && ['127.0.0.1', 'localhost'].includes(u.hostname))) return 410;
    const body = encryptPayload(JSON.stringify(payload), sub.keys.p256dh, sub.keys.auth);
    const r = await fetch(sub.endpoint, {
      method: 'POST', body, signal: AbortSignal.timeout(10000),
      headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapidHeader(sub.endpoint, keys, subject) },
    });
    return r.status;
  }

  // Posteingang je Konto (im Speicher, 3 Tage, höchstens 40): die Android-App fragt ihn im Hintergrund ab,
  // weil Web Push in ihrer WebView nicht geht. Die Zeit dient als fortlaufende Nummer (auch über Neustarts).
  const inbox = new Map(); let lastT = 0;
  const waiters = new Map(); // Konto -> Set(wecken) für wartende Abrufe (Android-Dauerverbindung)
  let activeCount = (_uid) => 0;
  const INBOX_MAX = 40; const INBOX_AGE = 3 * 86400000;
  function remember(uid, msg) {
    const t = lastT = Math.max(Date.now(), lastT + 1);
    const list = (inbox.get(uid) || []).filter((x) => t - x.t < INBOX_AGE);
    list.push({ t, title: String(msg.title || 'CoaChess').slice(0, 80), body: String(msg.body || '').slice(0, 300), url: String(msg.url || '#/').slice(0, 200), tag: String(msg.tag || '').slice(0, 60) });
    inbox.set(uid, list.slice(-INBOX_MAX));
    for (const wake of waiters.get(uid) || []) wake();
  }

  /** Nachricht an alle Geräte eines Kontos; abgelaufene Abos (404/410) fliegen raus. */
  async function notify(uid, msg) {
    remember(uid, msg);
    const list = subs[uid];
    if (!list?.length) return 0;
    let sent = 0; let changed = false;
    await Promise.all(list.map(async (sub) => {
      try {
        const st = await deliver(sub, msg);
        if (st === 404 || st === 410) { sub.gone = true; changed = true; } else if (st < 300) sent++;
        else console.error(`Push an ${new URL(sub.endpoint).host}: ${st}`);
      } catch (e) { console.error('Push:', e.message); }
    }));
    if (changed) { subs[uid] = list.filter((s) => !s.gone); saveSubs(); }
    return sent;
  }

  const lastTest = new Map();
  async function handle(req, res, path, user) {
    if (!path.startsWith('/api/push/')) return false;
    if (path === '/api/push/key' && req.method === 'GET') return send(res, 200, { key: keys.publicB64 }), true;
    if (path === '/api/push/subscribe' && req.method === 'POST') {
      const b = await readBody(req, 4096);
      const s = b.subscription || {};
      let url; try { url = new URL(String(s.endpoint)); } catch { url = null; }
      // nur https (PUSH_ALLOW_HTTP=1 ausschließlich für die Tests mit einem lokalen Push-Dienst)
      const testMode = process.env.PUSH_ALLOW_HTTP === '1' && url?.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname);
      if (!url || !(testMode || (url.protocol === 'https:' && !url.port && isPushHost(url.hostname))) || !s.keys?.p256dh || !s.keys?.auth) return send(res, 400, { error: 'Ungültiges Abo (nur Push-Dienste der Browser).' }), true;
      try { encryptPayload('x', s.keys.p256dh, s.keys.auth); } catch { return send(res, 400, { error: 'Ungültiges Abo.' }), true; }
      for (const uid of Object.keys(subs)) if (uid !== user.id) subs[uid] = subs[uid].filter((x) => x.endpoint !== s.endpoint);
      const list = (subs[user.id] || []).filter((x) => x.endpoint !== s.endpoint);
      list.push({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, created: Date.now() });
      subs[user.id] = list.slice(-MAX_SUBS);
      saveSubs();
      return send(res, 200, { ok: true }), true;
    }
    if (path === '/api/push/unsubscribe' && req.method === 'POST') {
      const b = await readBody(req, 4096);
      subs[user.id] = (subs[user.id] || []).filter((x) => x.endpoint !== String(b.endpoint || ''));
      saveSubs();
      return send(res, 200, { ok: true }), true;
    }
    if (path === '/api/push/test' && req.method === 'POST') {
      if (Date.now() - (lastTest.get(user.id) || 0) < 10000) return send(res, 429, { error: 'Bitte kurz warten.' }), true;
      lastTest.set(user.id, Date.now());
      const sent = await notify(user.id, { title: 'CoaChess', body: 'Benachrichtigungen funktionieren 👍', url: '#/', tag: 'test' });
      return send(res, 200, { sent }), true;
    }
    if (path === '/api/push/inbox' && req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams;
      const since = Number(q.get('since')) || 0;
      const wait = Math.min(25, Math.max(0, Number(q.get('wait')) || 0)) * 1000; // Long-Polling: bis zu 25 s auf Neues warten
      const fresh = () => (inbox.get(user.id) || []).filter((x) => x.t > since && Date.now() - x.t < INBOX_AGE);
      if (wait && !fresh().length && activeCount(user.id) > 0) {
        await /** @type {Promise<void>} */ (new Promise((resolve) => {
          const set = waiters.get(user.id) || new Set(); waiters.set(user.id, set);
          const done = () => { clearTimeout(timer); set.delete(done); if (!set.size) waiters.delete(user.id); resolve(); };
          const timer = setTimeout(done, wait);
          set.add(done);
          res.on('close', done); // Verbindung weg: nicht weiter warten
        }));
      }
      return send(res, 200, { items: fresh(), now: Math.max(Date.now(), lastT), active: activeCount(user.id) }), true;
    }
    return send(res, 404, { error: 'Unbekannt' }), true;
  }

  return { handle, notify, setActiveCount: (fn) => { activeCount = fn; }, isWaiting: (uid) => (waiters.get(uid)?.size || 0) > 0, forget: (uid) => { delete subs[uid]; saveSubs(); }, count: () => Object.values(subs).reduce((n, l) => n + l.length, 0) };
}
