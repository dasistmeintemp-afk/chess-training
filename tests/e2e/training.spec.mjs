// Trainingsbereiche: Explorer, Fallen-Kurs, „Was droht?“, Stufen-Pfad.
import { readFileSync } from 'node:fs';
import { test, expect, playMove, playSolution, PUZZLES } from './helpers.mjs';

test('Eröffnungs-Explorer: Statistik und Training gegen die Datenbank', async ({ page }) => {
  await page.goto('/#/explorer');
  await expect(page.locator('.explorer-name')).toContainText('Partien');
  await expect(page.locator('.explorer-row:not(.head)').first()).toBeVisible();
  await page.getByRole('button', { name: 'Als Weiß üben' }).click();
  await playMove(page, 'e2e4');
  await expect(page.locator('.side-col')).toContainText('Meisterzug', { timeout: 30_000 });
});

test('Fallen-Kurs: Schäfermatt stellen und erkennen', async ({ page }) => {
  await page.goto('/#/trap/schaefer/set');
  for (const mv of ['e2e4', 'f1c4', 'd1h5', 'h5f7']) { await playMove(page, mv); await page.waitForTimeout(1100); }
  await expect(page.locator('.task-msg')).toContainText('Falle gestellt');
  await page.goto('/#/trap/schaefer/avoid');
  await expect(page.locator('.task-msg')).toContainText('Achtung', { timeout: 15_000 });
  await playMove(page, 'g7g6');
  await expect(page.locator('.task-msg')).toContainText('nicht in die Falle getappt', { timeout: 30_000 });
});

test('„Was droht?“: mehrfach „Lösung zeigen“ ergibt genau einen Weiter-Knopf', async ({ page }) => {
  await page.goto('/#/threats');
  await page.getByRole('button', { name: 'Drohung zeigen' }).click();
  const show = page.getByRole('button', { name: 'Lösung zeigen' });
  await show.click();
  await expect(page.getByRole('button', { name: 'Nächste Übung' })).toHaveCount(1);
  await expect(show).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Drohung zeigen' })).toHaveCount(0); // Schritt-1-Hilfe ist weg
  await expect(page.getByRole('button', { name: 'Tipp' })).toHaveCount(0);
});

test('Nach dem Lösen verschwinden Tipp und „Lösung zeigen“ (Lektion, Rechnen)', async ({ page }) => {
  await page.goto('/#/lesson/fork');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.lesson-q')).toBeVisible();
  await page.getByRole('button', { name: 'Lösung zeigen' }).click();
  await expect(page.locator('.task-msg')).toContainText('Lösung', { timeout: 15000 });
  await expect(page.locator('.lesson-card').getByRole('button', { name: 'Tipp' })).toHaveCount(0);
  await expect(page.locator('.lesson-card').getByRole('button', { name: 'Lösung zeigen' })).toHaveCount(0);
  // zurück zum gelösten Schritt: keine Hilfe-Knöpfe
  await page.getByRole('button', { name: 'Zurück' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.task-msg')).toContainText('Gelöst');
  await expect(page.locator('.lesson-card').getByRole('button', { name: 'Tipp' })).toHaveCount(0);
  // Rechnen: Lösung zeigen -> Hilfe weg, nur „Nächste Aufgabe“
  await page.goto('/#/calc');
  await page.getByRole('button', { name: 'Lösung zeigen' }).click();
  await expect(page.getByRole('button', { name: 'Nächste Aufgabe' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lösung zeigen' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Stellung kurz zeigen' })).toHaveCount(0);
});

test('Stufen-Pfad zeigt die Stufen und startet die Prüfung', async ({ page }) => {
  await page.goto('/#/path');
  await expect(page.locator('.path-stage')).toHaveCount(5);
  await expect(page.locator('.path-stage').first()).toContainText('Übersprungen'); // kein Anfänger-Modus
  await page.goto('/#/path/exam/s1');
  await expect(page.locator('.side-col')).toContainText('Aufgabe 1/10');
});

test('Konter-Training: Übersicht, Detail mit Vor-/Nachteilen, Lernen und gegen Computer ausspielen', async ({ page }) => {
  await page.goto('/#/train');
  await page.locator('.tile', { hasText: 'Konter-Training' }).click();
  await expect(page.locator('main')).toContainText('Eröffnungen, die dir als Gegner begegnen');
  await page.locator('input[type=search]').fill('London');
  await page.locator('.counter-row', { hasText: 'Londoner System' }).click();
  await expect(page).toHaveURL(/#\/konter\/k-london$/);
  await expect(page.locator('.pros-cons')).toContainText('Stärken der Eröffnung');
  await expect(page.locator('.pros-cons')).toContainText('Schwachstellen');
  await expect(page.locator('.counter-plan')).toContainText('So konterst du');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.counter-move')).toContainText('du');
  await page.getByRole('link', { name: 'Lernen' }).click();
  await expect(page).toHaveURL(/#\/opening\/k-london\?c=b&v=0$/);
  await expect(page.locator('main')).toContainText('Weiß baut immer gleich auf');
  await page.goto('/#/konter/k-london');
  await page.getByRole('button', { name: 'Gegen Computer ausspielen' }).click();
  await expect(page).toHaveURL(/#\/game$/);
  await expect(page.locator('.movelist')).toContainText('d4', { timeout: 20000 }); // der Computer eröffnet mit 1.d4
});

test('Repertoire aus eigenen Partien: nur auf Knopfdruck, übernommen wird nur, was man wählt', async ({ page }) => {
  await page.goto('/#/repertoire');
  await expect(page.locator('.from-games')).toContainText('Meine Partien auswerten');
  // drei eigene Partien mit der Italienischen Partie (direkt in die Partien-Datenbank des Browsers)
  await page.evaluate(async () => {
    const db = await new Promise((ok, fail) => { const r = indexedDB.open('schachtrainer', 1); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
    const tx = db.transaction('games', 'readwrite');
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3', 'Nf6'];
    for (let i = 0; i < 3; i++) tx.objectStore('games').put({ id: `rep-${i}`, startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', moves: [], sans, userColor: 'w', botId: 'b5', result: i ? '1-0' : '0-1', startedAt: Date.now() - i });
    await new Promise((ok) => { tx.oncomplete = ok; });
  });
  await page.reload();
  const card = page.locator('.from-games');
  await expect(card).not.toContainText('Du spielst meist'); // vor dem Klick wird nichts ausgewertet
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.repertoire') || '{}').white ?? null)).toBeNull();
  await card.getByRole('button', { name: 'Meine Partien auswerten' }).click();
  await expect(card).toContainText('Du spielst meist Italienische Partie');
  await expect(card).toContainText('3 von 3 Partien');
  await expect(card).toContainText('bei Zug 4 mit d3 statt c3');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.repertoire') || '{}').white ?? null)).toBeNull(); // nur angezeigt
  await card.getByRole('button', { name: 'Ins Repertoire übernehmen' }).click();
  await expect(page.locator('select').first()).toHaveValue('italian');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sct.repertoire')).white)).toBe('italian');
});

test('Analysebrett: Meisterpartien-Statistik spielt Züge, Stellungseditor baut eine Stellung auf', async ({ page }) => {
  await page.goto('/#/analysis');
  const stats = page.locator('.stats-card');
  await expect(stats).toContainText('Partien');
  await stats.locator('.explorer-row:not(.head)').first().click(); // häufigster erster Zug: 1.e4
  await expect(page.locator('.var-tree .mv')).toHaveCount(1);
  await expect(stats.locator('.explorer-row:not(.head)').first()).toBeVisible(); // Antworten auf den Zug

  await page.getByRole('button', { name: 'Stellung aufbauen' }).click();
  const card = page.locator('.editor-card');
  await card.getByRole('button', { name: 'Leeres Brett' }).click();
  await expect(card).toContainText('Weiß braucht einen König');
  await expect(card.getByRole('button', { name: 'Fertig – analysieren' })).toBeDisabled();
  await expect(page.locator('.editor-palette')).toBeVisible();
  const box = await page.locator('.board-wrap .board').boundingBox();
  const at = (sq) => ({ x: box.x + box.width * (sq.charCodeAt(0) - 96.5) / 8, y: box.y + box.height * (8.5 - +sq[1]) / 8 });
  // antippen: Figur wählen, Feld antippen
  await page.getByRole('button', { name: 'Weißer König' }).click();
  await page.mouse.click(at('g1').x, at('g1').y);
  await page.getByRole('button', { name: 'Schwarzer König' }).click();
  await page.mouse.click(at('g8').x, at('g8').y);
  await expect(card.locator('.editor-fen code')).toContainText('6k1/8/8/8/8/8/8/6K1');
  // ziehen: Turm aus der Leiste auf a7
  const rook = await page.getByRole('button', { name: 'Weißer Turm' }).boundingBox();
  await page.mouse.move(rook.x + rook.width / 2, rook.y + rook.height / 2);
  await page.mouse.down();
  await page.mouse.move(at('a7').x, at('a7').y, { steps: 8 });
  await page.mouse.up();
  // schneller Wechsel: Feld antippen und sofort eine andere Figur wählen – gesetzt wird die beim Antippen gewählte.
  // chessground meldet das Antippen verzögert; hier künstlich stark verzögert wie auf einem sehr langsamen Gerät.
  await page.evaluate(() => { const st = window.setTimeout; window.__st = st; window.setTimeout = /** @type {any} */ ((fn, ms, ...a) => st(fn, ms <= 1 ? 400 : ms, ...a)); });
  await page.getByRole('button', { name: 'Schwarze Dame' }).click();
  await page.mouse.click(at('d8').x, at('d8').y);
  await page.getByRole('button', { name: 'Weißer Springer' }).click();
  await page.waitForTimeout(700);
  await page.evaluate(() => { window.setTimeout = window.__st; });
  await card.getByRole('button', { name: 'Weiß', exact: true }).click();
  await expect(card.locator('.editor-fen code')).toHaveText('3q2k1/R7/8/8/8/8/8/6K1 w - - 0 1');
  await expect(card).toContainText('Spielbare Stellung');
  await card.getByRole('button', { name: 'Fertig – analysieren' }).click();
  await page.getByRole('button', { name: 'Ersetzen' }).click();
  await expect(page.locator('.board-wrap')).toHaveAttribute('data-fen', '3q2k1/R7/8/8/8/8/8/6K1 w - - 0 1');
  await expect(page.locator('.editor-card')).toBeHidden();
  await expect(page.locator('.engine-lines .eline').first()).toBeVisible({ timeout: 30_000 });
});

test('Statistik: gespielte Stärke, Eröffnungen, Partiephasen und Zeitnot', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const { store } = await import('/js/storage.js');
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    // Italienisch: 1.e4 e5 2.Sf3 Sc6 3.Lc4 Lc5 – dann Springerzüge hin und her (gibt genug Züge für Phasen und Zeitnot)
    const base = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'];
    const shuffle = ['b1c3', 'g8f6', 'c3b1', 'f6g8'];
    const moves = [...base, ...shuffle, ...shuffle, ...shuffle];
    for (let k = 0; k < 6; k++) {
      const italian = k < 4;
      const won = k % 2 === 0;
      const am = moves.map((_, i) => {
        const mine = i % 2 === 0;
        return { color: i % 2 ? 'b' : 'w', cls: mine && i > 12 ? 'mistake' : 'good', accuracy: mine && i > 12 ? 40 : 90, motif: 'hanging', loss: 0, winBefore: 50, winAfter: 50 };
      });
      store.saveGame({
        id: `ins-${k}`, startFen: START, moves, sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'Nc3', 'Nf6', 'Nb1', 'Ng8', 'Nc3', 'Nf6', 'Nb1', 'Ng8', 'Nc3', 'Nf6', 'Nb1', 'Ng8'], userColor: 'w', botId: 'b5', rated: false, help: false,
        startedAt: Date.now() - (10 - k) * 3600000, endedAt: Date.now(), result: won ? '1-0' : '0-1', reason: won ? 'Schachmatt' : 'Zeit abgelaufen',
        opening: italian ? 'Italienische Partie: Giuoco Piano' : 'Spanische Partie', time: { base: 60000, inc: 0 },
        times: moves.map((_, i) => (i % 2 === 0 ? 8000 : 1000)),
        analysis: { v: 2, depth: 10, evals: [], accuracy: { w: 70 + k, b: 60 }, rating: { w: 1000 + k * 100, b: 900 }, moves: am },
      });
    }
  });
  // dazu eine von chess.com importierte Partie (mit Uhr) – zählt bei Einblicken und gespielter Stärke mit
  await page.evaluate(async () => {
    const { buildGame, saveImported, pgnClocks } = await import('/js/gameimport.js');
    const pgn = '[TimeControl "60"]\n\n1. e4 {[%clk 0:00:59]} 1... e5 {[%clk 0:00:59]} 2. Nf3 {[%clk 0:00:20]} 2... Nc6 {[%clk 0:00:58]} 3. Bc4 {[%clk 0:00:05]} 3... Bc5 {[%clk 0:00:57]} *';
    const g = buildGame({ sans: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], white: { name: 'ich' }, black: { name: 'gegner' }, me: 'ich', result: '0-1', reason: 'Zeit abgelaufen', site: 'chesscom', extId: 'cc1', startedAt: Date.now() - 1000, ...pgnClocks(pgn) });
    saveImported([{ ...g, analysis: { v: 2, evals: [], accuracy: { w: 50, b: 60 }, rating: { w: 700, b: 900 }, moves: g.moves.map((_, i) => ({ color: i % 2 ? 'b' : 'w', cls: 'good', accuracy: 60 })) } }]);
  });
  await page.goto('/#/stats');
  await expect(page.locator('.perf-card')).toContainText('≈ 1220'); // letzte 5: 1200–1500 und die neueste, importierte mit 700 // Schnitt der letzten 5: 1100–1500
  const op = page.locator('.opening-stats');
  await expect(op).toContainText('Italienische Partie');
  const it = op.locator('tr', { hasText: 'Italienische Partie' });
  await expect(it).toContainText('50 %');
  await expect(it.getByRole('link', { name: 'Üben' })).toHaveAttribute('href', '#/opening/italian');
  await expect(op.locator('tr', { hasText: 'Spanische Partie' })).toContainText('2');
  const ins = page.locator('section', { hasText: 'Einblicke' }).first();
  await expect(ins).toContainText('Nach Partiephase');
  await expect(ins).toContainText('In Zeitnot');
  await expect(ins).toContainText('In Zeitnot machst du deutlich mehr Fehler');
  await expect(ins).toContainText('auf Zeit verloren');
  await page.goto('/#/games');
  await expect(page.locator('.game-acc', { hasText: '≈ 1500' })).toBeVisible();
  await expect(page.locator('.game-acc').first()).toContainText('≈ 700'); // importierte Partie, die neueste
});

test('Lektionen festigen: Übungsrunde mit Puzzles zum Thema, Schritt im Pfad, Wiederholung fälliger Aufgaben', async ({ page }) => {
  const data = JSON.parse(readFileSync(new URL('../../data/lesson-practice.json', import.meta.url), 'utf8'));
  await page.goto('/#/path');
  const step = page.locator('.path-step', { hasText: '6 Puzzles: Die Gabel' }); // Einsteiger ist die aktuelle Stufe (aufgeklappt)
  await expect(step).toBeVisible();
  await step.click();
  await expect(page).toHaveURL(/#\/lesson\/fork\/uebung$/);
  // sechs Puzzles: alle lösen
  for (let i = 0; i < 6; i++) {
    await expect(page.locator('.side-col')).toContainText(`Aufgabe ${i + 1} von 6`);
    const id = +(await page.locator('.side-col').textContent()).match(/Puzzle #(\d+)/)[1];
    const pz = data.fork.find((p) => p.id === id);
    await playSolution(page, pz);
    await page.getByRole('button', { name: /Nächste Aufgabe|Auswertung/ }).click();
  }
  await expect(page.locator('.side-col')).toContainText('Gefestigt!');
  await page.goto('/#/path');
  await expect(page.locator('.path-step.done', { hasText: '6 Puzzles: Die Gabel' })).toBeVisible();
  // Wiederholung: eine Aufgabe aus der Lektion ist fällig
  await page.evaluate(() => {
    localStorage.setItem('sct.lessonreview', JSON.stringify({ 'values:4': { box: 0, due: Date.now() - 1000 } }));
  });
  await page.reload();
  await page.locator('.path-review').click();
  await expect(page.locator('.review-from')).toContainText('Figurenwert und Abtausch');
  await page.locator('.quiz-opt').nth(1).click();
  await expect(page.locator('.quiz-fb')).toContainText('Richtig');
  await page.locator('.lesson-nav .btn.primary').click();
  await expect(page.locator('.lesson-card')).toContainText('1 von 1 auf Anhieb richtig');
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('sct.lessonreview'))['values:4']);
  expect(st.box).toBe(1);
});

test('Leitplan: Fehlerquote mit Ziel, Einheit für heute, Empfehlungen, Tagesplan auf der Startseite', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const { store } = await import('/js/storage.js');
    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'b1c3', 'g8f6'];
    for (let k = 0; k < 6; k++) {
      store.saveGame({ id: `lp${k}`, startFen: START, moves, sans: [], userColor: 'w', botId: 'b5', startedAt: Date.now() - (10 - k) * 86400000, endedAt: Date.now(), result: '0-1', reason: 'Schachmatt',
        analysis: { v: 2, evals: [], accuracy: { w: 60, b: 70 }, rating: { w: 900, b: 1000 }, moves: moves.map((_, i) => ({ color: i % 2 ? 'b' : 'w', cls: i === 2 || i === 4 ? 'blunder' : 'good', accuracy: 70, motif: 'hanging' })) } });
    }
  });
  await page.goto('/#/leitplan');
  const goal = page.locator('.lp-goal');
  await expect(goal.locator('.lp-big')).toHaveText('2,0');
  await expect(goal).toContainText('unter 4,0');
  await expect(page.locator('.lp-recs')).toContainText('Häufigste Fehlerursache');
  // Profil: Wachsamkeit (2 hängende Figuren je Partie) ist ausbaufähig und bekommt einen Block in der Einheit
  const prof = page.locator('.lp-profile');
  await expect(prof).toContainText(/Ausbaufähig: Eröffnung, Wachsamkeit/); // die Patzer passieren in der Eröffnung
  await expect(prof.locator('.lp-area', { hasText: 'Wachsamkeit' })).toContainText('2,0 hängende Figuren');
  await expect(prof.locator('.lp-area', { hasText: 'Endspiel' })).toContainText('noch zu wenig Daten');
  await expect(page.locator('.lp-block', { hasText: 'Schwäche: Eröffnung' })).toBeVisible(); // 40 Min.: die schwächste
  await page.locator('.lp-minutes button', { hasText: '60 Min.' }).click();
  await expect(page.locator('.lp-block', { hasText: 'Schwäche: Wachsamkeit' })).toHaveAttribute('href', '#/threats'); // 60 Min.: die zwei schwächsten
  await page.locator('.lp-minutes button', { hasText: '40 Min.' }).click();
  await expect(page.locator('.lp-recs a').first()).toHaveAttribute('href', '#/sicherheitscheck');
  await page.locator('.lp-minutes button', { hasText: '20 Min.' }).click();
  await expect(page.locator('.lp-block', { hasText: 'Sicherheits-Check' })).toContainText('0/5');
  await page.locator('.lp-minutes button', { hasText: '60 Min.' }).click();
  await expect(page.locator('.lp-block', { hasText: 'Sicherheits-Check' })).toContainText('0/15');
  await page.goto('/#/');
  await expect(page.locator('.plan')).toContainText('Heute – dein Leitplan');
  await expect(page.locator('.plan-item', { hasText: 'Sicherheits-Check' })).toBeVisible();
});

test('Sicherheits-Check: sicher oder Fehler erkennen, Widerlegung selbst finden', async ({ page }) => {
  await page.goto('/#/sicherheitscheck');
  const card = page.locator('.safety-card');
  let refuted = 0; let safe = 0;
  for (let i = 0; i < 4; i++) {
    await expect(card).toHaveAttribute('data-key', /^p\d+(x|ok)$/);
    const key = await card.getAttribute('data-key');
    const pz = PUZZLES.find((p) => p.id === +key.match(/\d+/)[0]);
    if (key.endsWith('ok')) {
      await card.getByRole('button', { name: 'Sicher' }).click();
      await expect(card).toContainText('Richtig – der Zug ist in Ordnung');
      safe++;
    } else {
      await card.getByRole('button', { name: 'Fehler' }).click();
      await expect(card).toContainText('Zeig jetzt, wie der Gegner ihn bestraft');
      await playMove(page, pz.moves[1]);
      await expect(card).toContainText('Widerlegung gefunden');
      refuted++;
    }
    await card.getByRole('button', { name: /Nächstes Beispiel|Auswertung/ }).click();
  }
  expect(refuted + safe).toBe(4);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('sct.safetycheck')));
  expect([st.n, st.correct, st.refuted]).toEqual([4, 4, refuted]);
});

test('Eröffnungen: erst die Theorie (Idee, warum gut, Pläne, Achtung), dann Zug für Zug lernen', async ({ page }) => {
  await page.goto('/#/opening/italian');
  const info = page.locator('.theory');
  await expect(info).toContainText('Die Idee');
  await expect(info).toContainText('Warum sie gut ist');
  await expect(info).toContainText('Dein Plan als Weiß');
  await expect(info).toContainText('Was Schwarz vorhat');
  await expect(info).toContainText('Achtung');
  await expect(page.locator('.op-list')).toContainText('Besetzt das Zentrum'); // ganze Linie mit Erklärungen
  // Seite wechseln: die Pläne tauschen
  await page.getByRole('button', { name: 'Als Schwarz' }).click();
  await expect(page.locator('.theory')).toContainText('Dein Plan als Schwarz');
  await page.getByRole('button', { name: 'Als Weiß' }).click();
  await page.locator('.theory').getByRole('button', { name: 'Jetzt Zug für Zug lernen' }).click();
  await expect(page.locator('.side-col')).toContainText('Spiele e4');
  await expect(page.getByRole('button', { name: 'Theorie' })).toBeVisible();
});

test('Frag den Coach in der Lektion: ohne KI Antwort aus den Prinzipien; Prinzipien-Seite', async ({ page }) => {
  await page.goto('/#/lesson/counter-principles');
  await page.getByRole('button', { name: 'Weiter' }).click();
  await page.getByRole('button', { name: 'Weiter' }).click();
  await expect(page.locator('.lesson-text')).toContainText('Die Dame kommt früh heraus');
  const card = page.locator('.ask-card');
  await card.locator('summary').click();
  await expect(card).toContainText('ohne KI');
  await card.locator('.ask-input').fill('Warum ist es ein Verstoß, die Dame früh rauszuholen?');
  await card.locator('.ask-input').press('Enter');
  await expect(card.locator('.ask-a').last()).toContainText('Die Dame nicht zu früh herausholen');
  await expect(card.locator('.ask-a').last()).toContainText('Warum?');
  await card.locator('.ask-a').last().getByRole('link', { name: 'Alle Schachprinzipien →' }).click();
  await expect(page).toHaveURL(/#\/prinzipien\?p=queen-early$/);
  await expect(page.locator('#pr-queen-early')).toHaveAttribute('open', '');
  await expect(page.locator('.principles-page')).toContainText('Vor jedem Zug: der Sicherheits-Check');
});

test('Kandidatenzüge: Kandidaten ziehen, Brett springt zurück, wählen, Stockfish bewertet; bester Zug gefunden bzw. verpasst', async ({ page }) => {
  const { Chess } = await import('../../js/vendor/chess.js');
  const practice = JSON.parse(readFileSync(new URL('../../data/lesson-practice.json', import.meta.url), 'utf8'));
  const all = [...PUZZLES, ...Object.values(practice).flat()];
  await page.goto('/#/kandidaten');
  const card = page.locator('.cand-card');
  for (let round = 0; round < 2; round++) {
    await expect(card).toHaveAttribute('data-key', /^[tq]\d+$/);
    const key = await card.getAttribute('data-key');
    const p = all.find((x) => x.id === +key.slice(1));
    const c = new Chess(p.fen); c.move({ from: p.moves[0].slice(0, 2), to: p.moves[0].slice(2, 4), promotion: p.moves[0][4] });
    const others = c.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || '')).filter((u) => u !== p.moves[1] && !u[4]);
    const cands = round === 0 ? [others[0], p.moves[1]] : [others[0], others[1]];
    await expect(card.getByRole('button', { name: /Mindestens 2 Kandidaten/ })).toBeDisabled();
    for (const u of cands) await playMove(page, u);
    await expect(card.locator('.cand-row')).toHaveCount(2);
    await card.getByRole('button', { name: 'Kandidaten fertig – entscheiden' }).click();
    await card.locator('.cand-choose .btn').nth(round === 0 ? 1 : 0).click();
    await expect(card).toContainText(round === 0 ? 'Der beste Zug war unter deinen Kandidaten!' : 'Der beste Zug war nicht dabei.', { timeout: 60000 });
    await expect(card.locator('.cand-row.chosen')).toContainText(round === 0 ? 'Bester Zug' : '← gewählt');
    await card.getByRole('button', { name: 'Nächste Stellung' }).click();
  }
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('sct.candidates')));
  expect(st.items).toBe(2); expect(st.found).toBe(1); expect(st.chosen).toBeGreaterThanOrEqual(1);
});

test('Nachbesprechung: Prinzipien-Check meldet die früh gejagte Dame mit Link zum Prinzip', async ({ page }) => {
  await page.goto('/#/games');
  await expect(page.locator('main')).toContainText('Noch keine Partien');
  await page.evaluate(async () => {
    const s = JSON.parse(localStorage.getItem('sct.settings') || '{}');
    localStorage.setItem('sct.settings', JSON.stringify({ ...s, analysisDepth: 8 }));
    const { store } = await import('/js/storage.js');
    store.saveGame({
      id: 'pr-1', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f3', 'g8f6', 'f3b3', 'd7d5', 'b3b5', 'a7a6', 'b5a4', 'f8c5'],
      userColor: 'w', botId: 'b3', rated: false, help: false, startedAt: Date.now() - 60000, endedAt: Date.now(), result: '0-1', reason: 'Aufgabe',
    });
  });
  await page.goto('/#/review/pr-1');
  const pr = page.locator('.debrief-card .db-pr');
  await expect(pr.first()).toContainText('Die Dame nicht zu früh herausholen', { timeout: 60000 });
  await expect(pr.first()).toContainText('2.');
  await pr.first().getByRole('link', { name: 'Warum? →' }).click();
  await expect(page).toHaveURL(/#\/prinzipien\?p=queen-early$/);
});

test('Wochenberichte: frühere Wochen nachlesen und durchblättern, Link aus dem Leitplan', async ({ page }) => {
  await page.goto('/#/');
  await page.evaluate(async () => {
    const { weekKey, shiftWeek, dayKey } = await import('/js/program.js');
    const day = (key, plus) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + plus)); };
    const w1 = shiftWeek(weekKey(), -1); const w2 = shiftWeek(weekKey(), -2);
    localStorage.setItem('sct.activity', JSON.stringify({ [day(w1, 1)]: { puzzle: 7 }, [day(w2, 3)]: { lesson: 2, puzzle: 1 } }));
  });
  await page.goto('/#/leitplan');
  await page.getByRole('link', { name: 'Letzte Woche & Wochenberichte' }).click();
  await expect(page).toHaveURL(/#\/wochenberichte\?w=\d{4}-\d\d-\d\d$/);
  const detail = page.locator('.week-detail');
  await expect(detail).toContainText('7 Übungseinheiten');
  await expect(page.locator('.weeks-page .list-item')).toHaveCount(2);
  await detail.getByRole('button', { name: 'Ältere Woche' }).click();
  await expect(detail).toContainText('3 Übungseinheiten');
  await expect(detail.getByRole('button', { name: 'Ältere Woche' })).toBeDisabled();
  await page.locator('.weeks-page .list-item').first().click();
  await expect(detail).toContainText('7 Übungseinheiten');
});

test('Mit dir selbst spielen: beide Seiten ziehen, Drohung erkennen, Coach erklärt die Verteidigung (ohne KI)', async ({ page }) => {
  await page.goto('/#/play');
  await page.getByRole('link', { name: /Mit dir selbst spielen/ }).click();
  await expect(page).toHaveURL(/#\/analysis\/neu$/);
  for (const u of ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5']) await playMove(page, u); // Weiß und Schwarz im Wechsel
  await expect(page.locator('.threat-note')).toContainText('Weiß droht', { timeout: 60000 }); // Dxf7#
  const card = page.locator('.board-coach');
  await expect(card).toContainText('ohne KI');
  await card.getByRole('button', { name: 'Was droht hier?' }).click();
  await expect(card.locator('.ask-a').last()).toContainText('droht');
  await card.getByRole('button', { name: 'Wie verteidige ich mich?' }).click();
  await expect(card.locator('.ask-a').last()).toContainText('Am stärksten ist');
  // Drohung als roter Pfeil
  await card.locator('.switch-row', { hasText: 'Drohung zeigen' }).locator('input').check();
  await expect(page.locator('cg-board ~ svg .cg-shapes, .cg-shapes').first()).toBeAttached();
});

test('Studie: anlegen, Zug kommentieren, Pfeil zeichnen, Kapitel hinzufügen – bleibt nach Neuladen erhalten', async ({ page }) => {
  await page.goto('/#/studien');
  await page.getByRole('button', { name: 'Neue Studie' }).click();
  await page.locator('.modal input').fill('Meine Fallen');
  await page.locator('.modal').getByRole('button', { name: 'OK' }).click();
  await expect(page).toHaveURL(/#\/studie\/[0-9a-z]+\/0$/);
  await expect(page.locator('.study-card')).toContainText('Meine Fallen');
  await playMove(page, 'e2e4');
  await expect(page.locator('.study-comment h3')).toContainText('e4'); // Kommentar gehört zum Zug, nicht zur Startstellung
  await page.locator('.study-comment textarea').fill('Das Zentrum besetzen!');
  await page.getByRole('button', { name: 'Pfeil / Kreis zeichnen' }).click();
  await playMove(page, 'd2d4'); // im Zeichenmodus: zwei Felder = Pfeil statt Zug
  await page.getByRole('button', { name: 'Zeichnen beenden' }).click();
  await expect(page.locator('.var-tree .mv-comment')).toContainText('Das Zentrum besetzen!');
  await page.waitForTimeout(600); // Speichern
  await page.reload();
  await expect(page.locator('.var-tree .mv-comment')).toContainText('Das Zentrum besetzen!');
  const st = await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('sct.studies'))).find((s) => s.name === 'Meine Fallen'));
  expect(st.chapters[0].tree.c[0].s).toEqual([{ orig: 'd2', dest: 'd4', brush: 'green' }]);
  // Kapitel hinzufügen
  await page.locator('.study-card').getByRole('button', { name: 'Kapitel' }).click();
  await page.locator('.modal input').fill('Zweites Kapitel');
  await page.locator('.modal').getByRole('button', { name: 'OK' }).click(); // nach dem Neuladen steht man auf der Startstellung: keine Rückfrage
  await expect(page).toHaveURL(/#\/studie\/[0-9a-z]+\/1$/);
  await expect(page.locator('.study-card')).toContainText('2. Zweites Kapitel');
  await page.goto('/#/studien');
  await expect(page.locator('.study-row')).toContainText('2 Kapitel');
});

test('Blindschach: Figuren unsichtbar, „Zeigen“ blendet sie kurz ein', async ({ page }) => {
  await page.goto('/#/play');
  await page.locator('.switch-row', { hasText: 'Blindschach' }).locator('input').check();
  await page.locator('.bot-card', { hasText: 'Bruno' }).click();
  await page.getByRole('button', { name: 'Partie starten' }).click();
  const wrap = page.locator('.board-wrap').first();
  await expect(wrap).toHaveClass(/blind/);
  await page.getByRole('button', { name: 'Zeigen', exact: true }).click();
  await expect(wrap).not.toHaveClass(/blind/);
  await expect(wrap).toHaveClass(/blind/, { timeout: 5000 });
  await playMove(page, 'e2e4'); // Ziehen geht trotzdem
  await expect(page.locator('main')).toContainText('e4');
});
