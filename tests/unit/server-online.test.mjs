// Online-Partien: Herausforderung, Zugprüfung, Uhr, Remis, Aufgabe, Wertung, Long-Polling.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

let proc; let base; let dir;
const freePort = () => new Promise((res) => { const s = createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); }); });
const post = (path, body, token) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const get = (path, token) => fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
const json = async (p) => (await p).json();
const register = async (name) => (await json(post('/api/register', { name, password: 'geheim123', invite: 'start1234' }))).token;

let anna; let ben; let annaId; let benId;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'schach-online-'));
  const port = await freePort(); base = `http://127.0.0.1:${port}`;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, INVITE_CODE: 'start1234' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
  anna = await register('Anna'); ben = await register('Ben');
  const players = await json(get('/api/online/players', anna));
  annaId = players.find((p) => p.me).id; benId = players.find((p) => !p.me).id;
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

async function startGame(tc, color = 'w') {
  const g = await json(post('/api/online/challenge', { opponent: benId, color, tc }, anna));
  assert.equal(g.status, 'challenge');
  const a = await json(post(`/api/online/game/${g.id}/accept`, {}, ben));
  assert.equal(a.status, 'active');
  return a;
}
const move = (id, uci, token, ply) => post(`/api/online/game/${id}/move`, { uci, ply }, token);

test('Spielerliste zeigt Wertung und Online-Status', async () => {
  const players = await json(get('/api/online/players', ben));
  assert.equal(players.length, 2);
  assert.ok(players.every((p) => p.rating === 1200));
  assert.equal(players.find((p) => p.id === annaId).online, true);
});

test('Herausforderung: selbst annehmen verboten, ablehnen, zurückziehen, ungültige Bedenkzeit', async () => {
  assert.equal((await post('/api/online/challenge', { opponent: benId, tc: { mode: 'live', base: 1000 } }, anna)).status, 400);
  assert.equal((await post('/api/online/challenge', { opponent: annaId, tc: { mode: 'corr', days: 3 } }, anna)).status, 400);
  const g = await json(post('/api/online/challenge', { opponent: benId, tc: { mode: 'corr', days: 3 } }, anna));
  assert.equal((await post(`/api/online/game/${g.id}/accept`, {}, anna)).status, 403);
  assert.equal((await json(post(`/api/online/game/${g.id}/decline`, {}, ben))).status, 'declined');
  const g2 = await json(post('/api/online/challenge', { opponent: benId, tc: { mode: 'corr', days: 3 } }, anna));
  assert.equal((await post(`/api/online/game/${g2.id}/cancel`, {}, ben)).status, 403);
  assert.equal((await json(post(`/api/online/game/${g2.id}/cancel`, {}, anna))).status, 'cancelled');
});

test('Fernschach: Züge werden geprüft, Matt beendet und wertet die Partie', async () => {
  const g = await startGame({ mode: 'corr', days: 3 }, 'w');
  assert.equal(g.you, 'b'); // Ansicht von Ben
  assert.ok(g.deadline > Date.now() + 2.9 * 86400000);
  assert.equal((await move(g.id, 'e7e5', ben)).status, 409, 'nicht am Zug');
  assert.equal((await move(g.id, 'e2e5', anna)).status, 400, 'unerlaubter Zug');
  for (const [uci, t] of [['f2f3', anna], ['e7e5', ben], ['g2g4', anna]]) assert.equal((await move(g.id, uci, t)).status, 200);
  assert.equal((await move(g.id, 'd8h4', ben, 2)).status, 409, 'veralteter Stand (ply)');
  const end = await json(move(g.id, 'd8h4', ben, 3));
  assert.equal(end.status, 'finished');
  assert.equal(end.result, '0-1');
  assert.equal(end.reason, 'Matt');
  assert.deepEqual(end.sans, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.ok(end.ratingChange.b > 0 && end.ratingChange.w < 0);
  const players = await json(get('/api/online/players', anna));
  assert.ok(players.find((p) => p.id === benId).rating > 1200);
  assert.equal((await move(g.id, 'a2a3', anna)).status, 409, 'beendet');
});

test('Remis anbieten / ablehnen / annehmen; Abbruch nur am Anfang; Aufgabe', async () => {
  const g = await startGame({ mode: 'live', base: 300000, inc: 2000 }, 'b'); // Anna Schwarz
  assert.equal((await json(post(`/api/online/game/${g.id}/draw`, { action: 'offer' }, ben))).error, 'Remis erst nach dem ersten Zugpaar.');
  await move(g.id, 'e2e4', ben); await move(g.id, 'e7e5', anna);
  assert.equal((await post(`/api/online/game/${g.id}/abort`, {}, ben)).status, 409);
  assert.equal((await json(post(`/api/online/game/${g.id}/draw`, { action: 'offer' }, ben))).drawOffer, 'w');
  assert.equal((await json(post(`/api/online/game/${g.id}/draw`, { action: 'decline' }, anna))).drawOffer, null);
  await post(`/api/online/game/${g.id}/draw`, { action: 'offer' }, anna);
  const d = await json(post(`/api/online/game/${g.id}/draw`, { action: 'accept' }, ben));
  assert.equal(d.result, '1/2-1/2'); assert.equal(d.reason, 'Einigung');

  const g2 = await startGame({ mode: 'live', base: 60000, inc: 0 });
  assert.equal((await json(post(`/api/online/game/${g2.id}/abort`, {}, ben))).status, 'aborted');
  const g3 = await startGame({ mode: 'live', base: 60000, inc: 0 });
  await move(g3.id, 'd2d4', anna); await move(g3.id, 'd7d5', ben);
  const r = await json(post(`/api/online/game/${g3.id}/resign`, {}, ben));
  assert.equal(r.result, '1-0'); assert.equal(r.reason, 'Aufgabe');
});

test('Uhr: Inkrement wird gutgeschrieben, Zeitüberschreitung beendet die Partie', async () => {
  const g = await startGame({ mode: 'live', base: 30000, inc: 5000 });
  await move(g.id, 'e2e4', anna); await move(g.id, 'e7e5', ben);
  const s = await json(move(g.id, 'g1f3', anna));
  assert.ok(s.clock.w > 30000 && s.clock.w <= 35000, `Inkrement: ${s.clock.w}`);
  assert.ok(s.clock.b > 29500 && s.clock.b <= 30000, 'Schwarz hat für den ersten Zug keine Zeit verbraucht');
  // Long-Polling: wartet, bis Ben zieht
  const t0 = Date.now();
  const waiting = json(get(`/api/online/game/${g.id}?rev=${s.rev}`, anna));
  await new Promise((r) => setTimeout(r, 300));
  await move(g.id, 'b8c6', ben);
  const w = await waiting;
  assert.equal(w.moves.length, 4);
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(w.clock.b < 35000 && w.clock.b > 29000);
});

test('Liste wartet auf Änderungen (neue Herausforderung weckt den Gegner)', async () => {
  const l = await json(get('/api/online/list', ben));
  const waiting = json(get(`/api/online/list?v=${l.v}`, ben));
  await new Promise((r) => setTimeout(r, 200));
  const c = await json(post('/api/online/challenge', { opponent: benId, tc: { mode: 'corr', days: 1 } }, anna));
  const l2 = await waiting;
  assert.ok(l2.v > l.v);
  assert.ok(l2.games.some((x) => x.id === c.id && x.status === 'challenge' && !x.mine));
  assert.ok(l2.games.some((x) => x.status === 'finished'));
});

test('Zurücknehmen nur ungewertet: Bitte, Annahme nimmt den eigenen letzten Zug zurück', async () => {
  const rated = await startGame({ mode: 'corr', days: 2 });
  await move(rated.id, 'e2e4', anna);
  assert.equal((await post(`/api/online/game/${rated.id}/takeback`, { action: 'offer' }, anna)).status, 409);
  const g = await json(post('/api/online/challenge', { opponent: benId, color: 'w', rated: false, tc: { mode: 'corr', days: 2 } }, anna));
  await post(`/api/online/game/${g.id}/accept`, {}, ben);
  await move(g.id, 'e2e4', anna); await move(g.id, 'e7e5', ben);
  // Anna bittet, nachdem Ben schon geantwortet hat -> zwei Halbzüge zurück
  assert.equal((await json(post(`/api/online/game/${g.id}/takeback`, { action: 'offer' }, anna))).takebackOffer, 'w');
  assert.equal((await post(`/api/online/game/${g.id}/takeback`, { action: 'accept' }, anna)).status, 409, 'nicht die eigene Bitte annehmen');
  const t = await json(post(`/api/online/game/${g.id}/takeback`, { action: 'accept' }, ben));
  assert.deepEqual(t.moves, []); assert.equal(t.turn, 'w'); assert.equal(t.takebackOffer, null);
  await move(g.id, 'd2d4', anna);
  await post(`/api/online/game/${g.id}/takeback`, { action: 'offer' }, anna);
  const d = await json(post(`/api/online/game/${g.id}/takeback`, { action: 'decline' }, ben));
  assert.deepEqual(d.moves, ['d2d4']); assert.equal(d.takebackOffer, null);
  // Ben bittet, ist selbst noch am Zug nach seinem Zug? -> ein Halbzug
  await move(g.id, 'd7d5', ben);
  await post(`/api/online/game/${g.id}/takeback`, { action: 'offer' }, ben);
  const t2 = await json(post(`/api/online/game/${g.id}/takeback`, { action: 'accept' }, anna));
  assert.deepEqual(t2.moves, ['d2d4']); assert.equal(t2.turn, 'b');
  await post(`/api/online/game/${g.id}/resign`, {}, ben);
  await post(`/api/online/game/${rated.id}/resign`, {}, anna);
});

test('Revanche: Farben getauscht; bietet der Gegner sie auch an, startet die Partie', async () => {
  const list = await json(get('/api/online/list', anna));
  const last = list.games.find((x) => x.status === 'finished' && x.white.id === annaId && x.tc.mode === 'live');
  const r = await json(post(`/api/online/game/${last.id}/rematch`, {}, anna));
  assert.equal(r.status, 'challenge'); assert.equal(r.you, 'b'); assert.equal(r.rematchOf, last.id);
  assert.deepEqual(r.tc, last.tc);
  assert.equal((await post(`/api/online/game/${last.id}/rematch`, {}, anna)).status, 409, 'nicht doppelt');
  const s = await json(post(`/api/online/game/${last.id}/rematch`, {}, ben));
  assert.equal(s.id, r.id); assert.equal(s.status, 'active'); assert.equal(s.you, 'w');
  await post(`/api/online/game/${s.id}/abort`, {}, ben);
});

test('Bilanz gegeneinander und Online-Wertung in der Rangliste', async () => {
  const players = await json(get('/api/online/players', anna));
  const rec = players.find((p) => p.id === benId).record;
  assert.ok(rec.w >= 1 && rec.l >= 1 && rec.d >= 1, JSON.stringify(rec));
  const back = (await json(get('/api/online/players', ben))).find((p) => p.id === annaId).record;
  assert.deepEqual(back, { w: rec.l, d: rec.d, l: rec.w });
  const rows = await json(get('/api/leaderboard', anna));
  const b = rows.find((r) => r.displayName === 'Ben');
  assert.ok(b.onlineGames >= 2 && b.onlineRating > 0);
});

test('Partien überstehen einen Neustart des Servers', async () => {
  const before = await json(get('/api/online/list', anna));
  proc.kill(); await new Promise((r) => proc.once('exit', r));
  const port = new URL(base).port;
  proc = spawn(process.execPath, ['server/server.mjs'], { env: { ...process.env, PORT: port, DATA_DIR: dir, INVITE_CODE: 'start1234' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* startet */ } await new Promise((r) => setTimeout(r, 100)); }
  const after = await json(get('/api/online/list', anna));
  assert.deepEqual(after.games.map((g) => g.id).sort(), before.games.map((g) => g.id).sort());
});

test('Ohne Uhr: Partie ohne Uhr und ohne Frist, Wertung wie Fernschach', async () => {
  const g = await startGame({ mode: 'free' });
  assert.deepEqual(g.tc, { mode: 'free' });
  assert.equal(g.clock, null); assert.equal(g.deadline, null); assert.equal(g.category, 'corr');
  assert.equal((await move(g.id, 'e2e4', anna, 0)).status, 200);
  const s = await json(get(`/api/online/game/${g.id}`, ben));
  assert.equal(s.status, 'active'); assert.equal(s.deadline, null);
  assert.equal((await post('/api/online/challenge', { opponent: benId, color: 'w', tc: { mode: 'frei' } }, anna)).status, 400);
  await post(`/api/online/game/${g.id}/abort`, {}, anna);
});

test('Bedingte Züge: Antwort kommt sofort, mehrere Paare, Abweichung löscht, unsichtbar für den Gegner', async () => {
  const g = await startGame({ mode: 'corr', days: 3 }); // Anna Weiß, Ben Schwarz
  assert.equal((await move(g.id, 'e2e4', anna, 0)).status, 200);
  // Anna (nicht am Zug) plant: …e5 Sf3, …Sc6 Lb5 – und …c5 Sf3
  assert.equal((await post(`/api/online/game/${g.id}/conditional`, { lines: [['e7e5', 'g1f3', 'b8c6', 'f1b5'], ['c7c5', 'g1f3']] }, anna)).status, 200);
  assert.equal((await post(`/api/online/game/${g.id}/conditional`, { lines: [['e7e5', 'e1e3']] }, anna)).status, 400, 'unmöglicher Zug');
  assert.equal((await post(`/api/online/game/${g.id}/conditional`, { lines: [['e2e4']] }, ben)).status, 409, 'am Zug: einfach ziehen');
  const benView = await json(get(`/api/online/game/${g.id}`, ben));
  assert.deepEqual(benView.conditional, [], 'Ben sieht Annas Plan nicht');
  // Ben spielt e5 -> Sf3 kommt sofort
  const r = await json(move(g.id, 'e7e5', ben, 1));
  assert.deepEqual(r.sans, ['e4', 'e5', 'Nf3']);
  let a = await json(get(`/api/online/game/${g.id}`, anna));
  assert.deepEqual(a.conditional, [['b8c6', 'f1b5']], 'Rest der passenden Zeile bleibt');
  // Ben weicht ab (d6): Zeile verfällt, Anna ist am Zug
  const r2 = await json(move(g.id, 'd7d6', ben, 3));
  assert.deepEqual(r2.sans.slice(-1), ['d6']);
  a = await json(get(`/api/online/game/${g.id}`, anna));
  assert.deepEqual(a.conditional, []); assert.equal(a.turn, 'w');
  assert.equal((await post(`/api/online/game/${g.id}/resign`, {}, anna)).status, 200);
  // Live-Partien: keine bedingten Züge
  const live = await startGame({ mode: 'live', base: 300000, inc: 0 });
  await move(live.id, 'e2e4', anna, 0);
  assert.equal((await post(`/api/online/game/${live.id}/conditional`, { lines: [['e7e5', 'g1f3']] }, anna)).status, 409);
  await post(`/api/online/game/${live.id}/abort`, {}, anna);
});
