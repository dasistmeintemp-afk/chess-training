// Bausteine des Servers ohne laufenden Server: Speicher-Port, Routing, Bremse, Konten-Logik (im Arbeitsspeicher).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFileStorage, createMemoryStorage } from '../../server/storage.mjs';
import { createSqliteStorage, loadSqlite } from '../../server/storage-sqlite.mjs';
import { createRouter, createRateLimiter } from '../../server/http.mjs';
import { createAccounts, cleanSummary, validProgress, checkPassword } from '../../server/accounts.mjs';
import { leaderboard } from '../../server/routes/account.mjs';

const sqlite = await loadSqlite();
for (const [name, make] of [['Datei', () => createFileStorage(mkdtempSync(join(tmpdir(), 'ct-store-')))], ['Speicher', () => createMemoryStorage()], ['SQLite', () => createSqliteStorage(join(mkdtempSync(join(tmpdir(), 'ct-store-')), 'db.sqlite'), sqlite)]]) {
  test(`Speicher-Port (${name}): lesen, schreiben, Sicherung, auflisten, umbenennen, löschen`, () => {
    const s = make();
    assert.equal(s.read('a.json', 'fehlt'), 'fehlt');
    s.write('a.json', { n: 1 });
    s.write('a.json', { n: 2 }, { backup: true });
    assert.deepEqual(s.read('a.json'), { n: 2 });
    assert.deepEqual(s.read('a.json.bak'), { n: 1 });
    s.write('users/x.json', { id: 'x' });
    s.write('users/y.json', { id: 'y' });
    assert.deepEqual(s.list('users').sort(), ['users/x.json', 'users/y.json']);
    assert.deepEqual(s.list('nichts'), []);
    s.rename('users/y.json', 'users/y.json.geloescht');
    assert.equal(s.has('users/y.json'), false);
    assert.equal(s.has('users/y.json.geloescht'), true);
    s.remove('users/x.json'); s.remove('gibts-nicht.json');
    assert.equal(s.has('users/x.json'), false);
    assert.ok(s.size() > 0);
    for (const bad of ['../x.json', '/etc/passwd', 'a//b.json', '']) assert.throws(() => s.read(bad), /ungültiger Schlüssel/);
  });
}

test('Speicher-Port (Datei): beschädigte Datei -> read wirft, readSafe gibt den Ersatzwert', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ct-store-'));
  const s = createFileStorage(dir);
  writeFileSync(join(dir, 'k.json'), '{kaputt');
  assert.throws(() => s.read('k.json', null));
  assert.equal(s.readSafe('k.json', 'ersatz'), 'ersatz');
});

test('Bremse: Grenze im Zeitfenster, danach wieder frei', () => {
  let t = 0;
  const l = createRateLimiter(() => t);
  for (let i = 0; i < 3; i++) { assert.equal(l.limited('k', 3, 1000), false); l.hit('k'); }
  assert.equal(l.limited('k', 3, 1000), true);
  t = 1500;
  assert.equal(l.limited('k', 3, 1000), false);
});

/** Antwort-Attrappe */
function fakeRes() {
  return { status: 0, body: undefined, writeHead(s) { this.status = s; }, end(b) { this.body = b ? JSON.parse(b) : undefined; }, setHeader() {} };
}
const req = (method, auth = '') => ({ method, headers: { authorization: auth }, url: '/' });

test('Router: öffentliche Routen, Anmeldung (401), Bereiche, Parameter, Module, 404', async () => {
  const user = { id: 'u1', admin: false };
  const router = createRouter({ authenticate: (r) => (r.headers.authorization === 'ok' ? user : null) });
  const seen = [];
  router.get('/api/health', ({ res }) => { res.writeHead(200); res.end('{"ok":true}'); }, { public: true });
  router.get(/^\/api\/item\/(\d+)$/, ({ res, params }) => { seen.push(params[0]); res.writeHead(200); res.end(); });
  router.area('/api/admin/', ({ res, user: u }) => { if (u.admin) return false; res.writeHead(403); res.end(); return true; });
  router.get('/api/admin/x', ({ res }) => { res.writeHead(200); res.end(); });
  router.mount('/api/mod/', async (_q, res, path) => { if (path !== '/api/mod/a') return false; res.writeHead(201); res.end(); return true; });

  let res = fakeRes();
  assert.equal(await router.dispatch(req('GET'), res, '/api/health', '1.2.3.4'), true);
  assert.equal(res.status, 200);

  res = fakeRes();
  await router.dispatch(req('GET'), res, '/api/item/5', 'ip');
  assert.equal(res.status, 401, 'ohne Anmeldung');

  res = fakeRes();
  await router.dispatch(req('GET', 'ok'), res, '/api/item/5', 'ip');
  assert.equal(res.status, 200); assert.deepEqual(seen, ['5']);

  res = fakeRes();
  assert.equal(await router.dispatch(req('POST', 'ok'), res, '/api/item/5', 'ip'), false, 'falsche Methode -> keine Route');

  res = fakeRes();
  await router.dispatch(req('GET', 'ok'), res, '/api/admin/x', 'ip');
  assert.equal(res.status, 403, 'Bereich weist ab');
  user.admin = true;
  res = fakeRes();
  await router.dispatch(req('GET', 'ok'), res, '/api/admin/x', 'ip');
  assert.equal(res.status, 200);

  res = fakeRes();
  await router.dispatch(req('GET', 'ok'), res, '/api/mod/a', 'ip');
  assert.equal(res.status, 201, 'Modul beantwortet');
  assert.equal(await router.dispatch(req('GET', 'ok'), fakeRes(), '/api/mod/b', 'ip'), false);
});

test('Konten im Arbeitsspeicher: Übernahme in Gruppe, Admin, Token, Gruppen-Sichtbarkeit, Rangliste', () => {
  const storage = createMemoryStorage({ 'accounts.json': { users: [], tokens: [] } });
  const acc = createAccounts({ storage, inviteFallback: 'start-code' });
  assert.equal(acc.data.groups.length, 1, 'Gruppe „Familie“ angelegt');
  assert.equal(acc.registrationOpen(), true);
  const fam = acc.groupByCode('start-code');
  assert.ok(fam);
  assert.equal(acc.groupByCode('falsch'), null);

  const anna = acc.createUser('Anna', 'geheim123', fam);
  const ben = acc.createUser('Ben', 'geheim456', fam);
  assert.equal(acc.isAdmin(anna), true, 'ältestes Konto ist Administrator');
  assert.equal(acc.isAdmin(ben), false);
  assert.ok(checkPassword('geheim123', anna));
  assert.ok(!checkPassword('falsch', anna));

  const token = acc.issueToken(ben);
  assert.equal(acc.authenticate({ headers: { authorization: `Bearer ${token}` } }), ben);
  ben.blocked = true;
  assert.equal(acc.authenticate({ headers: { authorization: `Bearer ${token}` } }), null, 'gesperrt');
  ben.blocked = false;
  acc.revokeToken(token);
  assert.equal(acc.authenticate({ headers: { authorization: `Bearer ${token}` } }), null, 'abgemeldet');

  const other = acc.createGroup('Verein', anna);
  const carl = acc.createUser('Carl', 'geheim789', other);
  assert.equal(acc.shareGroup(ben, carl), false);
  assert.equal(acc.shareGroup(anna, carl), true);

  anna.summary = cleanSummary({ puzzleRating: 1500, streak: 4, lastActiveDay: '2026-01-01' });
  carl.summary = cleanSummary({ puzzleRating: 1300 });
  const rows = leaderboard(acc, ben, { today: '2026-01-05' });
  assert.deepEqual(rows.map((r) => r.displayName), ['Anna'], 'Ben sieht Carl nicht');
  assert.equal(rows[0].streak, 0, 'Serie verfallen');

  acc.progress.write(anna.id, { rev: 1, data: { kv: {} }, updated: 1 });
  assert.equal(acc.progress.read(anna.id).rev, 1);
  acc.removeUser(anna.id);
  acc.progress.remove(anna.id);
  assert.equal(acc.progress.read(anna.id).rev, 0);
  assert.ok(storage.dump()['accounts.json'].users.every((u) => u.id !== anna.id), 'gespeichert');
});

test('Prüfungen: Zusammenfassung wird begrenzt, Fortschritt muss ein Objekt sein', () => {
  const s = cleanSummary({ puzzleRating: 99999, streak: -3, week: 'kaputt', shareProgress: true, weak: ['fork', '<script>', 'pin'] });
  assert.equal(s.puzzleRating, 4000);
  assert.equal(s.streak, 0);
  assert.equal(s.week, null);
  assert.deepEqual(s.weak, ['fork', 'pin']);
  assert.equal(cleanSummary(null), null);
  assert.equal(validProgress({ kv: {}, games: [] }), true);
  assert.equal(validProgress([]), false);
  assert.equal(validProgress({ kv: [] }), false);
  assert.equal(validProgress({ games: {} }), false);
});
