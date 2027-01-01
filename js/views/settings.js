// Einstellungen und Konto: Darstellung, Synchronisierung, Engine, Benachrichtigungen, Profil
import { h, modal, toast, fmtDate, icon, applyTheme, sound, preloadSounds, loading } from '../ui.js';
import { header } from '../components.js';
import { store } from '../storage.js';
import { pushSupport, pushState, enablePush, disablePush, isAndroidApp, androidTest, liveSetting, setLiveSetting, needsNewApk, hasInstantTest, APK_URL } from '../notify.js';
import { pushApi, aiCoachApi } from '../sync.js';
import { APP_VERSION } from '../version.js';
import { previousUser, syncState, login, logout, syncNow, checkServer, getProfile, saveProfile, exportMyData, deleteAccount, getGroups, joinGroup, leaveGroup, changePassword } from '../sync.js';
import { getEngine, canMultiThread, autoAnalysisDepth } from '../engine.js';
import { checkServerEngine } from '../serverengine.js';
import { fullEngineSupport, fullEngineStatus, downloadFullEngine, removeFullEngine, FULL_SIZE_MB } from '../fullengine.js';
import { checkForUpdate, hardReload } from '../update.js';

function notifyCard() {
  const status = h('div', { class: 'muted small' });
  const toggle = h('input', { type: 'checkbox' });
  const testBtn = h('button', { class: 'btn small', hidden: true, onclick: async () => { try { const r = await pushApi.test(); if (isAndroidApp()) { toast(androidTest() === 'now' ? 'Test gesendet – die Meldung erscheint in wenigen Sekunden.' : 'Test gesendet. Diese App-Version zeigt ihn erst, wenn CoaChess im Hintergrund ist (bis zu 15 Minuten) – mit der neuen App (unten „Neue App herunterladen“) sofort.', 6000); } else toast(r.sent ? 'Test gesendet – gleich sollte eine Meldung kommen (bei geschlossener oder verdeckter App)' : 'Kein Gerät erreicht – bitte aus- und wieder einschalten.', 4500); } catch (e) { toast(e.message); } } }, 'Test senden');
  const apkBtn = h('a', { class: 'btn small primary', href: APK_URL, target: '_blank', rel: 'noopener', hidden: true }, icon('download', 16), 'Neue App herunterladen');
  const draw = async () => {
    const sup = pushSupport();
    apkBtn.hidden = !needsNewApk() && !(isAndroidApp() && !hasInstantTest());
    const st = await pushState().catch(() => 'off');
    toggle.checked = st === 'on'; toggle.disabled = !sup.ok || st === 'denied';
    testBtn.hidden = st !== 'on';
    status.textContent = !sup.ok ? sup.why : st === 'denied' ? (isAndroidApp() ? 'Für CoaChess blockiert – in den Android-Einstellungen (Apps → CoaChess → Benachrichtigungen) erlauben.' : 'Im Browser blockiert – in den Website-Einstellungen erlauben.')
      : st === 'on' ? `An: Herausforderungen, „Du bist am Zug“, Partieende und Remisangebote (wenn du nicht gerade in der App bist), neue Turnierpartien und Aufgaben.${isAndroidApp() ? ' Ohne Online-Partie prüft Android höchstens viertelstündlich.' : ''}` : 'Aus.';
    const live = liveSetting();
    liveRow.hidden = st !== 'on' || live === null;
    liveToggle.checked = !!live;
  };
  // Android: Dauerverbindung während Online-Partien (Züge sofort statt bis zu 15 Minuten später)
  const liveToggle = h('input', { type: 'checkbox', onchange: (e) => setLiveSetting(e.target.checked) });
  const liveRow = h('label', { class: 'switch-row', hidden: true }, h('div', {}, h('b', {}, 'Züge sofort melden (Online-Partien)'),
    h('div', { class: 'muted small' }, 'Solange eine Online-Partie läuft und die App im Hintergrund ist, hält CoaChess die Verbindung zum Server offen – Züge kommen in Sekunden. Android zeigt dabei „Wartet auf Züge“ an; das kostet etwas Akku und endet von selbst, wenn keine Partie mehr läuft.')), liveToggle);
  toggle.addEventListener('change', async () => {
    toggle.disabled = true;
    try { if (toggle.checked) await enablePush(); else await disablePush(); } catch (e) { toast(e.message, 5000); }
    draw();
  });
  draw();
  return h('section', { class: 'card' },
    h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Benachrichtigungen'), status), toggle),
    liveRow,
    h('div', { class: 'row-btns' }, apkBtn, testBtn));
}


export function renderSettings(root) {
  const s = store.settings();
  const set = (k, v) => { s[k] = v; store.saveSettings(s); };
  const row = (label, input, sub) => h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, label), sub ? h('div', { class: 'muted small' }, sub) : null), input);
  const check = (k, def = true) => h('input', { type: 'checkbox', checked: s[k] ?? def, onchange: (e) => set(k, e.target.checked) });
  const select = (k, opts, num = false, after) => h('select', { class: 'select', onchange: (e) => { set(k, num ? +e.target.value : e.target.value); after?.(); } },
    opts.map(([v, l]) => h('option', { value: v, selected: s[k] === v }, l)));
  // kleine Vorschau: Brettfarben und Figuren
  const boardPreview = h('div', { class: 'board-preview' });
  const PREVIEW = [['rook', 'black'], ['knight', 'black'], ['bishop', 'black'], ['queen', 'black'], ['king', 'white'], ['bishop', 'white'], ['knight', 'white'], ['rook', 'white']];
  function drawPreview() {
    const st = store.settings();
    boardPreview.className = `board-preview cg-wrap theme-${st.theme || 'coachess'}`;
    boardPreview.replaceChildren(...PREVIEW.map(([p, c], i) => h('div', { class: 'bp-sq' + ((i % 2) ? ' dark' : '') }, h('piece', { class: `${p} ${c}` }))));
  }
  drawPreview();
  root.append(header('Einstellungen'),
    h('main', { class: 'page narrow settings-page' },
      h('div', { class: 'section-title' }, 'Lernen'),
      h('section', { class: 'card' },
        row('Anfänger-Modus', h('input', { type: 'checkbox', checked: !!s.beginner, onchange: (e) => { set('beginner', e.target.checked); if (e.target.checked) set('showLegal', true); } }),
          'Für alle, die gerade erst Schach lernen: Startseite mit einem klaren nächsten Schritt, Regelkurs zuerst, weniger Optionen. Fortgeschrittenes bleibt unter „Training“ erreichbar.')),
      h('div', { class: 'section-title' }, 'Darstellung'),
      h('section', { class: 'card' },
        row('Farbschema', select('appearance', [['dark', 'Dunkel'], ['light', 'Hell'], ['system', 'Wie System']], false, applyTheme)),
        row('Brett-Farben', select('theme', [['coachess', 'CoaChess (Salbei)'], ['green', 'Grün'], ['brown', 'Holz'], ['sand', 'Sand'], ['blue', 'Blau'], ['night', 'Nacht'], ['purple', 'Lila'], ['grey', 'Grau']], false, drawPreview)),
        row('Figuren', select('pieceSet', [['cburnett', 'Klassisch'], ['merida', 'Merida'], ['chessnut', 'Chessnut (modern)'], ['spatial', 'Spatial (plastisch)']], false, () => { applyTheme(); drawPreview(); })),
        boardPreview,
        row('Animationen', select('animation', [[0, 'Aus'], [150, 'Schnell'], [250, 'Normal'], [400, 'Langsam']], true)),
        row('Figurensymbole in Zuglisten', check('figurines', true), 'Zeigt ♘f3 statt Sf3 – in Zuglisten, Lösungen, Erklärungen und Partien; leichter lesbar, auch für Kinder'),
        row('Koordinaten anzeigen', check('coords')),
        row('Legale Züge anzeigen', check('showLegal'))),
      h('div', { class: 'section-title' }, 'Spiel'),
      h('section', { class: 'card' },
        row('Töne', check('sound')),
        row('Klänge', select('soundSet', [['mix', 'Holzfiguren & Klavier'], ['lichess', 'Lichess sfx'], ['synth', 'Synthetisch']], false, preloadSounds), 'Holzfiguren & Klavier: Figuren von PyChess, Erfolg und Partieende von Lichess'),
        h('div', { class: 'sound-preview' }, h('span', { class: 'muted small' }, 'Anhören:'),
          [['move', 'Zug'], ['capture', 'Schlagen'], ['check', 'Schach'], ['castle', 'Rochade'], ['good', 'Gelöst'], ['bad', 'Falsch'], ['win', 'Sieg'], ['loss', 'Niederlage']].map(([k, l]) =>
            h('button', { class: 'btn small ghost', onclick: () => { if (!store.settings().sound) toast('Töne sind ausgeschaltet'); if (k === 'win' || k === 'loss') sound.end(k); else sound[k](); } }, l))),
        row('Vibration', check('haptics'), 'Kurzes Feedback bei Zügen und Fehlern (Android)'),
        row('Automatisch zur Dame umwandeln', check('autoQueen', false)),
        row('Züge ansagen', check('speakMoves', false), 'Jeder Zug wird gesprochen („Springer f3, Schach“) – in Partien gegen den Computer und gegen dich selbst. Im Blindschach immer an.'),
        row('Figurenbewegung', select('moveInput', [['both', 'Tippen und Ziehen'], ['drag', 'Nur Ziehen'], ['click', 'Nur Tippen']]), '„Nur Ziehen“: Antippen zeigt nur die Laufwege – gezogen wird, indem du die Figur aufs Zielfeld schiebst. So passiert kein Zug aus Versehen.'),
        row('Zugbestätigung', select('confirmMoves', [['never', 'Nie'], ['corr', 'Nur Fernschach'], ['online', 'Online (außer Bullet)'], ['always', 'Immer (auch Puzzles)']]), 'Nach deinem Zug erscheinen ✓ und ✗ – erst mit ✓ wird er gespielt. Die Uhr läuft dabei weiter, deshalb bei „Online“ nicht in Bullet-Partien.'),
        row('Vorzüge (Premove)', check('premove'), 'Während der Gegner überlegt, schon den nächsten Zug vormerken – er wird sofort ausgeführt, wenn du dran bist (falls dann noch erlaubt)'),
        row('Analysetiefe', select('analysisDepth', [[0, `Automatisch (${autoAnalysisDepth()})`], [12, 'Schnell (12)'], [15, 'Normal (15)'], [18, 'Tief (18)'], [21, 'Sehr tief (21)']], true), 'Für die genaue Partieanalyse im Hintergrund – die schnelle Übersicht kommt immer zuerst. „Automatisch“ rechnet auf starken Geräten tiefer.')),
      h('div', { class: 'section-title' }, 'Engine'),
      engineCard(),
      h('div', { class: 'section-title' }, 'KI-Coach'),
      aiCoachCard(),
      h('div', { class: 'section-title' }, 'Synchronisierung'),
      syncCard(),
      notifyCard(),
      h('section', { class: 'card' },
        row('Fortschritt mit Gruppen-Admins teilen', check('shareProgress'), 'Gruppen-Admins (z. B. Eltern) sehen in der Eltern-Ansicht deine Aktivität der letzten 14 Tage, Fehler-Training, Genauigkeit und häufigste Fehler. Ausgeschaltet sehen sie nur die Zahlen aus der Rangliste.')),
      h('div', { class: 'section-title' }, 'Daten'),
      h('section', { class: 'card' },
        h('p', { class: 'muted small' }, 'Alle Daten liegen nur auf diesem Gerät. Mit einem Backup kannst du sie sichern oder übertragen.'),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn', onclick: exportData }, icon('download', 18), 'Backup exportieren'),
          h('button', { class: 'btn', onclick: importData }, icon('upload', 18), 'Backup importieren'),
          h('button', {
            class: 'btn danger',
            onclick: async () => { if (await modal('Alles löschen?', 'Alle Partien, Puzzles und Fortschritte werden gelöscht.', [{ label: 'Löschen', value: true, class: 'danger' }, { label: 'Abbrechen', value: false }])) { await store.resetAll(); toast('Gelöscht'); location.hash = '#/'; } },
          }, icon('trash', 18), 'Zurücksetzen'))),
      h('div', { class: 'section-title' }, 'App'),
      h('section', { class: 'card' },
        h('div', { class: 'switch-row' }, h('div', {}, h('b', {}, `Version ${APP_VERSION}`), h('div', { class: 'muted small' }, window.AndroidApp ? `Android-App ${window.AndroidApp.versionName?.() || ''}` : 'Web-App')),
          h('button', {
            class: 'btn small',
            onclick: async (e) => {
              const b = e.currentTarget; b.disabled = true;
              if (window.AndroidApp?.checkForUpdate) { window.AndroidApp.checkForUpdate(); toast('Suche nach Updates …'); }
              else toast(await checkForUpdate(), 3500);
              b.disabled = false;
            },
          }, icon('refresh', 16), 'Nach Updates suchen'),
          window.AndroidApp ? null : h('button', { class: 'btn small ghost', title: 'Lädt die App frisch vom Server – Fortschritt und Einstellungen bleiben erhalten', onclick: () => hardReload() }, 'Frisch laden'))),
      h('section', { class: 'card small muted licenses' },
        h('h3', {}, 'Lizenzen & Dank'),
        h('p', {}, 'Engine: Stockfish 19 (WebAssembly-Version von stockfish.js; auf dem Server das native Stockfish aus dem offiziellen Quellcode) – GPLv3. Menschenähnliche Computergegner: Maia-3 (CSSLab, Universität Toronto) – AGPL-3.0. Brett: chessground von Lichess (GPLv3), Figuren „cburnett“ (CC BY-SA 3.0 / GPLv2+). Regeln: chess.js (BSD-2). QR-Codes: qrcode-generator (MIT). Klänge: PyChess (GPLv3) und Lichess-Sets „piano“ und „sfx“ von Enigmahack (AGPLv3+).'),
        h('p', {}, 'Puzzles, Eröffnungs-Explorer und Beispielpartien stammen aus Turnierpartien der Lichess-Broadcast-Datenbank (database.lichess.org, CC0). Vielen Dank an Lichess, das diese Daten frei zur Verfügung stellt.'),
        h('p', {}, h('a', { href: '#/datenschutz' }, 'Datenschutz'), ' · CoaChess selbst steht unter der GPL-3.0-or-later. Die App funktioniert vollständig offline; online geht nur, was du einschaltest (Synchronisierung, Online-Partien).'))));
}

function exportData() {
  saveTextFile(`schachtrainer-backup-${new Date().toISOString().slice(0, 10)}.json`, store.exportAll());
}
/** Datei speichern: Webseite als Download, Android-App über „Speichern unter“ */
function saveTextFile(name, text) {
  if (location.hostname === 'appassets.androidplatform.net') {
    if (window.AndroidApp?.saveFile) window.AndroidApp.saveFile(name, text);
    else toast('Für den Export bitte die neueste App-Version (APK) installieren.');
    return;
  }
  const blob = new Blob([text], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
}

function importData() {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    try { await store.importAll(await f.text()); toast('Backup importiert'); location.hash = '#/'; location.reload(); }
    catch (e) { toast('Import fehlgeschlagen: ' + e.message); }
  };
  input.click();
}


/** Einstellungen: Fortschritt mit dem eigenen Server synchronisieren. */
function syncCard() {
  const card = h('section', { class: 'card sync-card' });
  const ago = (t) => { if (!t) return 'noch nie'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.round(m / 60)} Std.` : fmtDate(t); };
  const draw = () => {
    const s = syncState();
    if (s.token) {
      const status = h('div', { class: 'muted small' }, s.error ? `⚠️ ${s.error}` : `Zuletzt synchronisiert: ${ago(s.lastSync)}`);
      const btnSync = h('button', { class: 'btn primary small', onclick: async () => {
        btnSync.disabled = true; status.textContent = 'Synchronisiere …';
        try { const r = await syncNow(); toast(r.changed ? 'Synchronisiert – Daten aktualisiert' : 'Synchronisiert'); } catch (e) { toast(e.message); }
        draw();
      } }, icon('refresh', 16), 'Jetzt synchronisieren');
      card.replaceChildren(
        h('div', { class: 'sync-head' }, h('div', { class: 'lead g-green' }, icon('check', 18)),
          h('div', { class: 'grow' }, h('b', {}, `Angemeldet als ${s.name}`), h('div', { class: 'muted small sync-server' }, s.server))),
        status,
        h('p', { class: 'muted small' }, 'Partien, Puzzles, Lektionen und dein ganzer Fortschritt werden automatisch abgeglichen (beim Start, alle paar Minuten und beim Verlassen). Einstellungen wie Farben bleiben pro Gerät.'),
        (() => { // vorläufiges Passwort? deutlich darauf hinweisen
          const warn = h('div');
          getProfile().then((p) => { if (p.mustChangePassword) warn.replaceChildren(h('a', { class: 'pw-warning', href: '#/konto' }, icon('alert', 16), ' Vorläufiges Passwort – bitte unter „Konto & Gruppen“ ein eigenes festlegen.')); }).catch(() => {});
          return warn;
        })(),
        h('div', { class: 'row-btns' }, btnSync,
          h('a', { class: 'btn small', href: '#/konto' }, icon('user', 16), 'Konto & Gruppen'),
          h('button', { class: 'btn small', onclick: async () => {
            if (!(await modal('Abmelden?', 'Dein Stand wird vorher noch auf den Server geladen. Die Daten bleiben auch auf diesem Gerät – meldet sich danach jemand anderes an, fragt die App, ob das Gerät für ihn geleert werden soll.', [{ label: 'Abbrechen', value: false }, { label: 'Abmelden', value: true, class: 'danger' }]))) return;
            await logout(); draw();
          } }, 'Abmelden')));
      return;
    }
    let mode = 'login';
    const server = h('input', { class: 'select', type: 'url', placeholder: 'https://dein-server.de', value: s.server || '', autocomplete: 'url' });
    const name = h('input', { class: 'select', type: 'text', placeholder: 'Name', autocomplete: 'username', maxlength: 24 });
    const pw = h('input', { class: 'select', type: 'password', placeholder: 'Passwort (mind. 8 Zeichen)', autocomplete: 'current-password' });
    const invite = h('input', { class: 'select hidden', type: 'text', placeholder: 'Einladungscode', autocomplete: 'off' });
    const msg = h('div', { class: 'muted small' });
    const go = h('button', { class: 'btn primary', type: 'submit' }, 'Anmelden');
    const switchBtn = h('button', { class: 'btn small ghost', type: 'button' }, 'Neues Konto erstellen');
    const setMode = (m) => {
      mode = m;
      invite.classList.toggle('hidden', m !== 'register');
      pw.autocomplete = m === 'register' ? 'new-password' : 'current-password';
      go.textContent = m === 'register' ? 'Konto erstellen' : 'Anmelden';
      switchBtn.textContent = m === 'register' ? 'Ich habe schon ein Konto' : 'Neues Konto erstellen';
    };
    switchBtn.onclick = () => setMode(mode === 'login' ? 'register' : 'login');
    const form = h('form', { class: 'sync-form', onsubmit: async (e) => {
      e.preventDefault();
      const srv = server.value.trim().replace(/\/+$/, '');
      if (!/^https?:\/\//.test(srv)) { msg.textContent = 'Bitte die Server-Adresse mit https:// angeben.'; return; }
      go.disabled = true; msg.textContent = 'Verbinde …';
      try {
        await checkServer(srv);
        // Gemeinsames Gerät: Hat sich vorher jemand anderes angemeldet, gehören die Daten hier zu dieser Person –
        // nicht ungefragt in das neue Konto mischen (sonst bekäme z. B. das Kind den Plan der Eltern)
        const prev = previousUser();
        let fresh = false;
        if (prev && prev.toLowerCase() !== name.value.trim().toLowerCase() && (store.games().length || localStorage.getItem('sct.program') || localStorage.getItem('sct.puzzles') || localStorage.getItem('sct.lessons'))) {
          const v = await modal('Anderer Spieler auf diesem Gerät?', `<p>Auf diesem Gerät liegen noch die Partien und Fortschritte von <b>${prev.replace(/[<>&]/g, '')}</b> (sie sind auf dem Server gespeichert).</p><p>Für <b>${name.value.trim().replace(/[<>&]/g, '')}</b> empfehle ich: Gerät leeren und nur den eigenen Stand laden – so hat jeder seinen eigenen Plan.</p>`,
            [{ label: 'Gerät leeren, eigenen Stand laden', value: 'fresh', class: 'primary' }, { label: 'Daten übernehmen', value: 'merge' }, { label: 'Abbrechen', value: null }]);
          if (!v) { msg.textContent = ''; go.disabled = false; return; }
          fresh = v === 'fresh';
        }
        const r = await login(srv, name.value.trim(), pw.value, mode === 'register' ? invite.value.trim() : null, { fresh });
        toast(r.changed ? 'Angemeldet – Fortschritt zusammengeführt' : 'Angemeldet und synchronisiert');
        draw();
      } catch (err) {
        msg.textContent = err instanceof TypeError ? 'Server nicht erreichbar – Adresse prüfen.' : err.message;
        go.disabled = false;
      }
    } },
      server, name, pw, invite, msg, h('div', { class: 'row-btns' }, go, switchBtn));
    card.replaceChildren(
      h('p', { class: 'muted small' }, 'Mit einem Konto auf deinem eigenen CoaChess-Server wird dein Fortschritt zwischen Handy und Webseite abgeglichen. Für ein neues Konto brauchst du den Einladungscode des Servers.'),
      form);
  };
  draw();
  return card;
}


/** Einstellungen: aktive Engine und optionale starke Engine. */
/** KI-Coach: Status für alle; Einrichtung (Sprach-KI über die Chat-Schnittstelle, z. B. Ollama) für den Server-Administrator */
function aiCoachCard() {
  const aiCard = h('section', { class: 'card ai-card' }, loading(2));
  if (!syncState().token) {
    aiCard.replaceChildren(h('p', { class: 'muted small' }, 'Der KI-Coach läuft über euren CoaChess-Server. Melde dich unten unter „Synchronisierung“ an. Ohne KI beantwortet der Erklär-Coach (Tab „Coach“) die Fragen, die er kennt.'));
    return aiCard;
  }
  const info = (s) => aiCard.replaceChildren(
    h('p', {}, s?.available ? h('span', {}, icon('sparkles', 16), ` KI-Coach aktiv (${s.model}) – eigene Fragen im Tab „Coach“ beantwortet die KI.`) : 'Auf eurem Server ist noch kein KI-Coach eingerichtet. Das kann nur der Administrator des Servers (kostenlos mit Ollama).'),
    h('a', { class: 'btn small', href: '#/coach' }, icon('sparkles', 16), 'Zum Coach'));
  aiCoachApi.getConfig().then((c) => {
    const url = h('input', { class: 'select', placeholder: 'http://192.168.1.10:11434/v1', value: c.baseUrl || '', disabled: c.fromEnv });
    const model = h('input', { class: 'select', placeholder: 'z. B. qwen2.5:7b', value: c.model || '', disabled: c.fromEnv });
    const key = h('input', { class: 'select', type: 'password', autocomplete: 'off', placeholder: c.hasKey ? 'Schlüssel gespeichert – leer lassen zum Behalten' : 'API-Schlüssel (nur für Cloud-Anbieter)', disabled: c.fromEnv });
    const on = h('input', { type: 'checkbox', class: 'toggle', checked: !!c.enabled, disabled: c.fromEnv });
    const out = h('p', { class: 'small' });
    const save = async () => {
      const body = { baseUrl: url.value.trim(), model: model.value.trim(), enabled: on.checked };
      if (key.value) body.apiKey = key.value;
      try { const r = await aiCoachApi.setConfig(body); key.value = ''; key.placeholder = r.hasKey ? 'Schlüssel gespeichert – leer lassen zum Behalten' : 'API-Schlüssel (nur für Cloud-Anbieter)'; toast(r.available ? 'KI-Coach eingerichtet' : 'Gespeichert'); } catch (e) { toast(e.message); }
    };
    aiCard.replaceChildren(
      h('p', { class: 'small' }, h('b', {}, 'Einrichtung (nur für dich als Administrator des Servers sichtbar). '), 'Die Einstellung gilt für alle auf eurem Server.'),
      h('p', { class: 'muted small' }, 'Beantwortet im Tab „Coach“ freie Fragen zum Schach – auf Grundlage der Daten jedes Spielers (Profil, Fehler, Partien mit Stockfish-Bewertung). Kostenlos und privat mit Ollama: in Unraid unter „Apps“ nach „Ollama“ suchen und installieren, dann im Ollama-Container ein Modell laden (z. B. „ollama pull qwen2.5:7b“, braucht etwa 8 GB Arbeitsspeicher). Adresse: http://<IP-des-Servers>:11434/v1. Ohne Einrichtung antwortet der Erklär-Coach wie bisher.'),
      c.fromEnv ? h('p', { class: 'small' }, 'Eingestellt über Umgebungsvariablen (AI_BASE_URL, AI_MODEL).') : null,
      h('label', { class: 'field' }, h('span', { class: 'small' }, 'Adresse der Chat-Schnittstelle'), url),
      h('label', { class: 'field' }, h('span', { class: 'small' }, 'Modell'), model),
      h('label', { class: 'field' }, h('span', { class: 'small' }, 'API-Schlüssel (optional)'), key),
      h('p', { class: 'muted small' }, 'Hinweis: Bei Cloud-Anbietern gehen die Schachdaten der Spieler (ohne Namen) an den Anbieter – mit Ollama bleibt alles im eigenen Netz.'),
      h('label', { class: 'switch-row' }, h('b', {}, 'KI-Coach aktiv'), on),
      c.fromEnv ? null : h('div', { class: 'row-btns' },
        h('button', { class: 'btn small primary', onclick: save }, 'Speichern'),
        h('button', { class: 'btn small', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true; out.replaceChildren(h('span', { class: 'spinner-inline' }), ' Frage die KI … (kann ohne Grafikkarte bis zu einer Minute dauern)');
          await save();
          try { const r = await aiCoachApi.test(); out.replaceChildren(r.ok ? h('span', {}, h('b', { style: { color: 'var(--accent)' } }, `Funktioniert (${(r.ms / 1000).toFixed(1).replace('.', ',')} s): `), r.answer) : h('span', { style: { color: 'var(--danger)' } }, `Fehler: ${r.error}`)); } catch (err) { out.replaceChildren(err.message); }
          b.disabled = false;
        } }, 'Speichern & testen')),
      out);
  }).catch(() => aiCoachApi.status().then(info).catch(() => info(null))); // kein Administrator: nur der Status
  return aiCard;
}

function engineCard() {
  const card = h('section', { class: 'card engine-card' });
  const draw = async () => {
    const main = getEngine();
    await main.ready.catch(() => {});
    const sup = fullEngineSupport();
    const st = await fullEngineStatus();
    const info = h('div', { class: 'muted small' }, `Gegner, Coach und Puzzles: ${main.label}${canMultiThread() ? '' : location.hostname === 'appassets.androidplatform.net' ? ' (die Android-App rechnet auf einem Kern; mehrere Kerne gibt es auf der Webseite über deinen Server)' : ' (ein Kern – mehrere Kerne gibt es, wenn die Seite über den CoaChess-Server geöffnet wird)'}`);
    const rows = [h('b', {}, 'Rechenleistung'), info];
    // Server-Engine (natives Stockfish auf dem eigenen Server)
    const se = await checkServerEngine(true);
    const seInfo = !se.loggedIn ? 'Dafür unter Synchronisierung anmelden.'
      : !se.available ? 'Der Server bietet keine Engine an (oder ist nicht erreichbar) – es wird auf diesem Gerät gerechnet.'
        : se.wanted ? `✅ Aktiv: ${se.info.name} auf dem Server · ${se.info.threads} Kerne. Coach und Analysen rechnen dort, Gegner und Puzzles auf dem Gerät.`
          : `Verfügbar: ${se.info.name} auf dem Server · ${se.info.threads} Kerne.`;
    rows.push(h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'Engine auf dem Server nutzen'),
      h('div', { class: 'muted small' }, `Coach-Bewertungen, Partieanalyse und Analysebrett rechnet dein Server – deutlich schneller und tiefer. Ohne Verbindung rechnet automatisch wieder das Gerät. ${seInfo}`)),
      h('input', { type: 'checkbox', checked: se.wanted, onchange: (e) => { store.saveSettings({ ...store.settings(), engineMode: e.target.checked ? 'auto' : 'device' }); draw(); } })));
    const fullRow = h('div', { class: 'engine-full' });
    rows.push(h('div', { class: 'switch-row', style: 'cursor:default' }, h('div', {}, h('b', {}, 'Starke Engine für Analysen'),
      h('div', { class: 'muted small' }, `Großes neuronales Netz: genauer in schwierigen Stellungen. Wird für Partieanalyse und Analysebrett genutzt. Einmaliger Download von ca. ${FULL_SIZE_MB} MB, bleibt bei Updates erhalten.`))), fullRow);
    if (!sup.ok) fullRow.append(h('div', { class: 'muted small' }, sup.why));
    else if (st.state === 'ready') {
      fullRow.append(h('div', { class: 'small' }, '✅ Geladen und aktiv.'),
        h('button', { class: 'btn small', onclick: async () => { await removeFullEngine(); toast('Starke Engine entfernt'); draw(); } }, icon('trash', 16), 'Entfernen'));
    } else {
      const bar = h('div', { class: 'mini-bar' }, h('div', { style: { width: '0%' } }));
      const pct = h('span', { class: 'muted small' });
      const btn = h('button', { class: 'btn primary small', onclick: async () => {
        btn.disabled = true; fullRow.append(bar, pct);
        try {
          await downloadFullEngine((p) => { bar.firstChild.style.width = `${Math.round(p * 100)}%`; pct.textContent = `${Math.round(p * 100)} % von ${FULL_SIZE_MB} MB`; });
          toast('Starke Engine geladen');
        } catch (e) { toast(e.message); }
        draw();
      } }, icon('download', 16), `Laden (${FULL_SIZE_MB} MB)`);
      if (st.error) fullRow.append(h('div', { class: 'muted small' }, `⚠️ ${st.error}`));
      fullRow.append(btn);
      if (st.state === 'downloading') btn.click();
    }
    card.replaceChildren(...rows);
  };
  draw();
  return card;
}


/** Profil: Gruppen, Anzeigename, Sichtbarkeit in der Rangliste, Verwaltung (Administrator). */
function profileBox() {
  const box = h('div', { class: 'profile-box' }, loading(1));
  getProfile().then((p) => {
    const dn = h('input', { class: 'select', type: 'text', value: p.displayName, maxlength: 24, placeholder: 'Anzeigename' });
    const show = h('input', { type: 'checkbox', class: 'toggle', checked: p.showInRanking, onchange: (e) => saveProfile({ showInRanking: e.target.checked }).then(() => toast(e.target.checked ? 'Du erscheinst in der Rangliste' : 'Du bist in der Rangliste ausgeblendet')).catch((err) => toast(err.message)) });
    const groupsEl = h('div', { class: 'group-list' });
    const code = h('input', { class: 'select', type: 'text', placeholder: 'Einladungscode einer Gruppe', autocomplete: 'off' });
    const drawGroups = () => getGroups().then((gs) => {
      const mine = gs.filter((g) => g.member);
      groupsEl.replaceChildren(...(mine.length ? mine.map((g) => h('div', { class: 'list-item' },
        h('div', { class: 'grow' }, h('b', {}, g.name), h('div', { class: 'muted small' }, `${g.members} Mitglied${g.members === 1 ? '' : 'er'}${g.admin ? ' · du verwaltest sie' : ''}`)),
        h('button', { class: 'btn small ghost', onclick: async () => {
          if (!(await modal(`„${g.name}“ verlassen?`, 'Du siehst die Mitglieder danach nicht mehr in Rangliste und Lobby. Zurück geht es nur mit einem Einladungscode.', [{ label: 'Abbrechen', value: false }, { label: 'Verlassen', value: true, class: 'danger' }]))) return;
          leaveGroup(g.id).then(drawGroups).catch((e) => toast(e.message));
        } }, 'Verlassen'))) : [h('p', { class: 'muted small' }, 'Du bist in keiner Gruppe – mit einem Einladungscode trittst du einer bei.')]));
    }).catch(() => groupsEl.replaceChildren());
    drawGroups();
    const pwBox = passwordBox(p.mustChangePassword);
    box.replaceChildren(
      p.mustChangePassword ? h('div', { class: 'pw-warning' }, icon('alert', 16), ' Du bist mit einem vorläufigen Passwort angemeldet – bitte lege jetzt ein eigenes fest.') : null,
      p.mustChangePassword ? pwBox : null,
      h('div', { class: 'section-title', style: 'margin:10px 0 6px' }, 'Gruppen'),
      groupsEl,
      h('div', { class: 'profile-row' }, code, h('button', { class: 'btn small', onclick: () => joinGroup(code.value.trim()).then((g) => { toast(`Willkommen in „${g.name}“`); code.value = ''; drawGroups(); }).catch((e) => toast(e.message)) }, 'Beitreten')),
      h('div', { class: 'section-title', style: 'margin:10px 0 6px' }, 'Profil'),
      h('div', { class: 'profile-row' }, dn, h('button', { class: 'btn small', onclick: () => saveProfile({ displayName: dn.value.trim() }).then(() => toast('Anzeigename gespeichert')).catch((e) => toast(e.message)) }, 'Speichern')),
      h('label', { class: 'switch-row' }, h('div', {}, h('b', {}, 'In der Rangliste zeigen'), h('div', { class: 'muted small' }, 'Nur Zahlen wie Puzzle-Wertung und Serie – keine Partien.')), show),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn small', href: '#/rangliste' }, icon('trophy', 16), 'Rangliste'),
        p.admin || p.groupAdmin ? h('a', { class: 'btn small', href: '#/verwaltung' }, icon('settings', 16), 'Verwaltung & Einladen') : null,
        p.mustChangePassword ? null : h('button', { class: 'btn small', onclick: (e) => { e.currentTarget.replaceWith(pwBox); } }, 'Passwort ändern')));
  }).catch(() => { box.replaceChildren(); });
  return box;
}
/** Eigenes Passwort ändern */
function passwordBox(temp) {
  const old = h('input', { class: 'select', type: 'password', placeholder: temp ? 'Vorläufiges Passwort' : 'Bisheriges Passwort', autocomplete: 'current-password' });
  const neu = h('input', { class: 'select', type: 'password', placeholder: 'Neues Passwort (mind. 8 Zeichen)', autocomplete: 'new-password' });
  return h('form', { class: 'sync-form pw-form', onsubmit: async (e) => {
    e.preventDefault();
    try { await changePassword(old.value, neu.value); toast('Passwort geändert – andere Geräte sind abgemeldet.'); location.reload(); } catch (err) { toast(err.message); }
  } }, old, neu, h('button', { class: 'btn small primary', type: 'submit' }, 'Passwort speichern'));
}

/** Konto & Gruppen: Gruppen, Profil, Passwort, eigene Daten, Konto löschen */
export function renderAccount(root) {
  const main = h('main', { class: 'page narrow account-page' });
  root.append(header('Konto & Gruppen', { back: '#/settings' }), main);
  const s = syncState();
  if (!s.token) {
    main.append(h('section', { class: 'card' }, h('p', {}, 'Du bist nicht angemeldet. Melde dich unter Einstellungen → Synchronisierung an oder lege ein Konto an.'), h('a', { class: 'btn primary', href: '#/settings' }, 'Zu den Einstellungen')));
    return;
  }
  main.append(h('section', { class: 'card' }, h('div', { class: 'sync-head' }, h('div', { class: 'lead g-green' }, icon('user', 18)),
    h('div', { class: 'grow' }, h('b', {}, s.name), h('div', { class: 'muted small sync-server' }, s.server))), profileBox()),
  h('section', { class: 'card' },
    h('div', { class: 'section-title', style: 'margin:14px 0 6px' }, 'Deine Daten'),
        h('p', { class: 'muted small' }, 'Was auf dem Server gespeichert ist und wer es sieht: ', h('a', { href: '#/datenschutz' }, 'Datenschutz')),
        h('div', { class: 'row-btns' },
          h('button', { class: 'btn small', onclick: async () => {
            try { saveTextFile(`schachtrainer-meine-daten-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportMyData(), null, 1)); } catch (e) { toast(e.message); }
          } }, icon('download', 16), 'Meine Daten herunterladen'),
          h('button', { class: 'btn small danger', onclick: async () => {
            const pw = h('input', { class: 'select', type: 'password', placeholder: 'Passwort zur Bestätigung', autocomplete: 'current-password' });
            const ok = await modal('Konto löschen?', h('div', {},
              h('p', {}, 'Dein Konto und dein gespeicherter Fortschritt werden vom Server ', h('b', {}, 'endgültig gelöscht'), '. Laufende Online-Partien werden abgebrochen, in den Partien der anderen erscheinst du als „Gelöschtes Konto“.'),
              h('p', { class: 'muted small' }, 'Auf diesem Gerät bleiben deine Daten erhalten (sie verschwinden erst, wenn du die App deinstallierst oder die Website-Daten im Browser löschst).'), pw),
            [{ label: 'Abbrechen', value: false }, { label: 'Endgültig löschen', value: true, class: 'danger' }]);
            if (!ok) return;
            try { await deleteAccount(pw.value); toast('Dein Konto wurde gelöscht.'); location.hash = '#/settings'; } catch (e) { toast(e.message); }
          } }, icon('trash', 16), 'Konto löschen'))));
}
