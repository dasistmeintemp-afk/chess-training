// Web Push: Verschlüsselung (RFC 8291) unabhängig entschlüsselt, VAPID-Signatur geprüft,
// und ein Zug in einer Fernschach-Partie löst eine Benachrichtigung an einen (lokalen) Push-Dienst aus.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { createECDH, createDecipheriv, hkdfSync, randomBytes, createPublicKey, verify } from 'node:crypto';
import { encryptPayload, vapidHeader } from '../../server/push.mjs';

/** Empfängerseite wie im Browser: Nachricht entschlüsseln. */
function decrypt(body, ua, auth) {
  const salt = body.subarray(0, 16); const idlen = body[20]; const asPub = body.subarray(21, 21 + idlen); const data = body.subarray(21 + idlen);
  const shared = ua.computeSecret(asPub);
  const ikm = Buffer.from(hkdfSync('sha256', shared, auth, Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]), 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(data.subarray(data.length - 16));
  const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  assert.equal(plain[plain.length - 1], 2, 'Abschluss-Begrenzer');
  return plain.subarray(0, -1).toString();
}

test('Verschlüsselung lässt sich beim Empfänger entschlüsseln', () => {
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const auth = randomBytes(16);
  const body = encryptPayload('{"title":"Hallo ♞"}', ua.getPublicKey().toString('base64url'), auth.toString('base64url'));
  assert.equal(body.readUInt32BE(16), 4096);
  assert.equal(decrypt(body, ua, auth), '{"title":"Hallo ♞"}');
});

let proc; let base; let dir; let pushSrv; const received = [];
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const post = (path, body, token) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body || {}) });
const login = async (name) => (await (await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, password: 'geheim123' }) })).json()).token;

before(async () => {
  pushSrv = http.createServer((req, res) => { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => { received.push({ headers: req.headers, body: Buffer.concat(chunks), url: req.url }); res.writeHead(201); res.end(); }); });
  await new Promise((r) => pushSrv.listen(0, r));
  dir = mkdtempSync(join(tmpdir(), 'schach-push-'));
  const { scryptSync } = await import('node:crypto');
  const pw = (salt) => scryptSync('geheim123', salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  writeFileSync(join(dir, 'accounts.json'), JSON.stringify({
    users: [{ id: 'aaaaaaaaaaaaaaaa', name: 'Papa', key: 'papa', created: 1, salt: 's1', hash: pw('s1'), groups: ['111111111111'] },
      { id: 'bbbbbbbbbbbbbbbb', name: 'Lena', key: 'lena', created: 2, salt: 's2', hash: pw('s2'), groups: ['111111111111'] }],
    groups: [{ id: '111111111111', name: 'Familie', invite: 'fam1234567', created: 1, admins: ['aaaaaaaaaaaaaaaa'] }], tokens: [],
  }));
  mkdirSync(join(dir, 'users'));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: '', PUSH_ALLOW_HTTP: '1', PUSH_SUBJECT: 'mailto:test@example.com', STORAGE: 'json' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
});
after(() => { proc?.kill(); pushSrv?.close(); rmSync(dir, { recursive: true, force: true }); });

test('Herausforderung und Zug lösen Push aus; VAPID gültig; Nutzdaten entschlüsselbar', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const { key } = await (await fetch(`${base}/api/push/key`, { headers: { Authorization: `Bearer ${lena}` } })).json();
  assert.equal(Buffer.from(key, 'base64url').length, 65);
  const ua = createECDH('prime256v1'); ua.generateKeys(); const auth = randomBytes(16);
  const endpoint = `http://127.0.0.1:${pushSrv.address().port}/push/lena`;
  assert.equal((await post('/api/push/subscribe', { subscription: { endpoint: 'ftp://x', keys: {} } }, lena)).status, 400);
  assert.equal((await post('/api/push/subscribe', { subscription: { endpoint, keys: { p256dh: ua.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } } }, lena)).status, 200);
  // Papa fordert Lena heraus (Fernschach), Lena nimmt an, Papa zieht
  const g = await (await post('/api/online/challenge', { opponent: 'bbbbbbbbbbbbbbbb', color: 'w', tc: { mode: 'corr', days: 3 } }, papa)).json();
  await post(`/api/online/game/${g.id}/accept`, {}, lena);
  await post(`/api/online/game/${g.id}/move`, { uci: 'e2e4', ply: 0 }, papa);
  for (let i = 0; i < 40 && received.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(received.length, 2, 'Herausforderung + Zug');
  const msgs = received.map((r) => JSON.parse(decrypt(r.body, ua, auth)));
  assert.equal(msgs[0].title, 'Neue Herausforderung');
  assert.equal(msgs[1].title, 'Du bist am Zug'); assert.match(msgs[1].body, /e4/); assert.equal(msgs[1].url, `#/online/${g.id}`);
  const h = received[1].headers;
  assert.equal(h['content-encoding'], 'aes128gcm'); assert.ok(+h.ttl > 0);
  // VAPID: JWT mit dem veröffentlichten Schlüssel prüfen
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(h.authorization);
  assert.equal(m[2], key);
  const [hd, cl, sig] = m[1].split('.');
  const pub = Buffer.from(key, 'base64url');
  const pk = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') }, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(`${hd}.${cl}`), { key: pk, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  const claims = JSON.parse(Buffer.from(cl, 'base64url').toString());
  assert.equal(claims.aud, `http://127.0.0.1:${pushSrv.address().port}`); assert.equal(claims.sub, 'mailto:test@example.com');
  void vapidHeader;
});

test('Statistik, Zuschauen und Reaktionen', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const g = await (await post('/api/online/challenge', { opponent: 'bbbbbbbbbbbbbbbb', color: 'w', tc: { mode: 'live', base: 180000, inc: 0 } }, papa)).json();
  await post(`/api/online/game/${g.id}/accept`, {}, lena);
  assert.equal((await post(`/api/online/game/${g.id}/react`, { e: '👍' }, lena)).status, 200);
  assert.equal((await post(`/api/online/game/${g.id}/react`, { e: '💩' }, lena)).status, 400, 'nur feste Liste');
  assert.equal((await post(`/api/online/game/${g.id}/react`, { e: 'Du bist doof' }, lena)).status, 400, 'kein freier Text');
  await new Promise((r) => setTimeout(r, 2600)); // Reaktionen sind gebremst
  assert.equal((await post(`/api/online/game/${g.id}/react`, { e: 'Gut gespielt!' }, lena)).status, 200, 'feste Sätze');
  for (const [u, t, ply] of [['f2f3', papa, 0], ['e7e5', lena, 1], ['g2g4', papa, 2], ['d8h4', lena, 3]]) await post(`/api/online/game/${g.id}/move`, { uci: u, ply }, t);
  const view = await (await fetch(`${base}/api/online/game/${g.id}`, { headers: { Authorization: `Bearer ${lena}` } })).json();
  assert.equal(view.result, '0-1'); assert.equal(view.category, 'blitz'); assert.equal(view.reactions[0].e, '👍');
  const st = await (await fetch(`${base}/api/online/stats`, { headers: { Authorization: `Bearer ${lena}` } })).json();
  assert.ok(st.ratings.blitz.r > 1200, 'Blitz-Wertung gestiegen'); assert.equal(st.ratings.blitz.n, 1); assert.equal(st.ratings.corr.n, 0);
  const won = st.list.find((x) => x.id === g.id);
  assert.equal(won.score, 1); assert.equal(won.color, 'b'); assert.equal(won.opp.name, 'Papa'); assert.ok(won.after > 1200);
});

test('Sicherheit: nur Push-Dienste der Browser, ein Gerät = ein Konto, Test gebremst', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const ua = createECDH('prime256v1'); ua.generateKeys();
  const keys = { p256dh: ua.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') };
  for (const endpoint of ['https://192.168.1.10/admin', 'https://unraid.local/api', 'https://fcm.googleapis.com.evil.example/x', 'https://fcm.googleapis.com:8443/x', 'http://fcm.googleapis.com/x']) {
    assert.equal((await post('/api/push/subscribe', { subscription: { endpoint, keys } }, papa)).status, 400, endpoint);
  }
  for (const endpoint of ['https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/QF', 'https://wns2-db5p.notify.windows.com/w/?token=x']) {
    assert.equal((await post('/api/push/subscribe', { subscription: { endpoint, keys } }, papa)).status, 200, endpoint);
  }
  // dasselbe Gerät meldet sich mit Lenas Konto an: bei Papa fällt es raus
  assert.equal((await post('/api/push/subscribe', { subscription: { endpoint: 'https://web.push.apple.com/QF', keys } }, lena)).status, 200);
  const subsFile = JSON.parse((await import('node:fs')).readFileSync(join(dir, 'push.json'), 'utf8'));
  assert.ok(!subsFile.aaaaaaaaaaaaaaaa.some((x) => x.endpoint === 'https://web.push.apple.com/QF'), 'nicht mehr bei Papa');
  assert.ok(subsFile.bbbbbbbbbbbbbbbb.some((x) => x.endpoint === 'https://web.push.apple.com/QF'), 'jetzt bei Lena');
  const { isPushHost } = await import('../../server/push.mjs');
  assert.ok(isPushHost('fcm.googleapis.com') && !isPushHost('evil-fcm.googleapis.com.example'));
  assert.equal((await post('/api/push/test', {}, papa)).status, 200);
  assert.equal((await post('/api/push/test', {}, papa)).status, 429, 'zweiter Test sofort danach gebremst');
});

test('Posteingang für die Android-App: Meldungen abrufen, nur neue seit „since“, Remisangebot im Fernschach', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const inbox = async (since) => (await fetch(`${base}/api/push/inbox?since=${since}`, { headers: { Authorization: `Bearer ${lena}` } })).json();
  assert.equal((await fetch(`${base}/api/push/inbox`)).status, 401);
  const first = await inbox(0);
  assert.ok(first.items.some((x) => x.title === 'Neue Herausforderung'), 'Meldungen aus dem ersten Test stehen auch im Posteingang');
  const mark = first.now;
  const g = await (await post('/api/online/challenge', { opponent: 'bbbbbbbbbbbbbbbb', color: 'w', tc: { mode: 'corr', days: 1 } }, papa)).json();
  await post(`/api/online/game/${g.id}/accept`, {}, lena);
  await post(`/api/online/game/${g.id}/move`, { uci: 'd2d4', ply: 0 }, papa);
  await post(`/api/online/game/${g.id}/move`, { uci: 'd7d5', ply: 1 }, lena);
  await post(`/api/online/game/${g.id}/draw`, { action: 'offer' }, papa);
  const n = await inbox(mark);
  assert.deepEqual(n.items.map((x) => x.title), ['Neue Herausforderung', 'Du bist am Zug', 'Remisangebot']);
  assert.ok(n.items.every((x) => x.t > mark && x.url === `#/online/${g.id}`));
  assert.deepEqual((await inbox(n.items.at(-1).t)).items, []);
  // Papa bekommt Lenas Meldungen nicht
  const p = await (await fetch(`${base}/api/push/inbox?since=${mark}`, { headers: { Authorization: `Bearer ${papa}` } })).json();
  assert.ok(!p.items.some((x) => x.title === 'Remisangebot'));
});

test('Dauerverbindung: wartender Abruf kommt sofort zurück, wenn der Gegner zieht – auch direkt nach dem Verlassen der App', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const get = (tok, q) => fetch(`${base}/api/push/inbox?${q}`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.json());
  const g = await (await post('/api/online/challenge', { opponent: 'bbbbbbbbbbbbbbbb', color: 'w', tc: { mode: 'live', base: 600000, inc: 0 } }, papa)).json();
  await post(`/api/online/game/${g.id}/accept`, {}, lena); // Lena war eben noch in der App (zuletzt gesehen: jetzt)
  const { now, active } = await get(lena, 'since=0');
  assert.ok(active >= 1, 'aktive Partie gezählt');
  const t0 = Date.now();
  const waiting = get(lena, `since=${now}&wait=25`); // Lena verlässt die App: die Dauerverbindung wartet
  await new Promise((r) => setTimeout(r, 300));
  await post(`/api/online/game/${g.id}/move`, { uci: 'e2e4', ply: 0 }, papa);
  const r = await waiting;
  assert.ok(Date.now() - t0 < 5000, 'kam sofort statt nach 25 s');
  assert.deepEqual(r.items.map((x) => x.title), ['Du bist am Zug']);
  assert.match(r.items[0].body, /e4/);
  // Partie beendet: eine aktive Partie weniger (bei 0 beendet sich der Dienst auf dem Handy)
  await post(`/api/online/game/${g.id}/move`, { uci: 'e7e5', ply: 1 }, lena);
  await post(`/api/online/game/${g.id}/resign`, {}, papa);
  assert.equal((await get(lena, 'since=0')).active, active - 1);
});

test('App im Hintergrund (iPhone): nach „away“ kommt „Du bist am Zug“ sofort per Push, auch in Live-Partien', async () => {
  const papa = await login('Papa'); const lena = await login('Lena');
  const g = await (await post('/api/online/challenge', { opponent: 'bbbbbbbbbbbbbbbb', color: 'w', tc: { mode: 'live', base: 300000, inc: 0 } }, papa)).json();
  await post(`/api/online/game/${g.id}/accept`, {}, lena); // Lena ist gerade in der App
  const before = received.length;
  await post('/api/online/away', {}, lena); // Lena wechselt zum Startbildschirm
  await post(`/api/online/game/${g.id}/move`, { uci: 'd2d4', ply: 0 }, papa);
  for (let i = 0; i < 40 && received.length <= before; i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(received.slice(before).some((r) => r.url === '/push/lena'), 'Push an Lena trotz eben noch aktiv');
});
