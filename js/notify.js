// Benachrichtigungen per Web Push: Abo im Browser anlegen und beim eigenen Server hinterlegen.
// Der Server meldet sich bei Herausforderungen, „Du bist am Zug“, Partieende, Remisangeboten, neuen
// Turnierpartien und Aufgaben. In der Android-App (WebView, kein Web Push) fragt die App stattdessen den
// Posteingang des Servers im Hintergrund ab (höchstens alle 15 Minuten, siehe android/…/Notifier.kt).
import { pushApi, syncState } from './sync.js';
import { store } from './storage.js';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** Was geht auf diesem Gerät? { ok } oder { ok: false, why } */
/** Android-App mit eigener Benachrichtigungs-Brücke (ab APK 1.0.84; ältere APKs haben sie nicht) */
const android = () => { const a = /** @type {any} */ (window).AndroidApp; return a && typeof a.enableNotifications === 'function' ? a : null; };
export const isAndroidApp = () => !!(/** @type {any} */ (window).AndroidApp);
/** Ältere APK ohne Benachrichtigungs-Brücke: Inhalte sind aktuell, die App selbst muss neu installiert werden */
export const needsNewApk = () => isAndroidApp() && !android();
/** Neueste APK direkt (öffnet sich aus der App im Browser; Installation über die alte App behält alle Daten) */
export const APK_URL = 'https://github.com/dasistmeintemp-afk/chess-training/releases/latest/download/schachtrainer.apk';

export function pushSupport() {
  if (isAndroidApp() && !android()) return { ok: false, why: 'Benachrichtigungen brauchen die neue App-Version: unten „Neue App herunterladen“ antippen und die Datei installieren (über die bisherige App – alle Daten bleiben erhalten).' };
  if (android()) return syncState().token ? { ok: true } : { ok: false, why: 'Melde dich zuerst unter „Synchronisierung“ an – die Benachrichtigungen kommen von deinem CoaChess-Server.' };
  if (isIos() && !standalone()) return { ok: false, why: 'Auf iPhone und iPad gehen Benachrichtigungen nur, wenn CoaChess über Safari → Teilen → „Zum Home-Bildschirm“ installiert ist (ab iOS 16.4).' };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { ok: false, why: 'Dieser Browser unterstützt keine Benachrichtigungen.' };
  if (!window.isSecureContext) return { ok: false, why: 'Benachrichtigungen gehen nur über https (z. B. über Cloudflare), nicht über eine lokale IP-Adresse.' };
  if (!syncState().token) return { ok: false, why: 'Melde dich zuerst unter „Synchronisierung“ an – die Benachrichtigungen kommen von deinem CoaChess-Server.' };
  return { ok: true };
}

const keyBytes = (b64u) => { const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

export async function pushState() {
  if (!pushSupport().ok) return 'unsupported';
  if (android()) { const st = android().notificationState(); return st === 'on' && store.settings().notify ? 'on' : st === 'denied' ? 'denied' : 'off'; }
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return sub && store.settings().notify ? 'on' : 'off';
}

export async function enablePush() {
  const s = pushSupport();
  if (!s.ok) throw new Error(s.why);
  if (android()) {
    const st = syncState();
    const r = android().enableNotifications(st.server, st.token);
    store.saveSettings({ ...store.settings(), notify: true });
    if (r === 'asking') await /** @type {Promise<void>} */ (new Promise((ok) => { const f = () => { window.removeEventListener('androidnotify', f); ok(); }; window.addEventListener('androidnotify', f); setTimeout(f, 60000); }));
    if (android().notificationState() === 'denied') throw new Error('Benachrichtigungen sind für CoaChess nicht erlaubt – in den Android-Einstellungen (Apps → CoaChess → Benachrichtigungen) einschalten.');
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Benachrichtigungen wurden nicht erlaubt. Du kannst das in den Website-Einstellungen des Browsers ändern.');
  const reg = await navigator.serviceWorker.ready;
  const { key } = await pushApi.key();
  let sub = await reg.pushManager.getSubscription();
  // anderer Server-Schlüssel (z. B. neuer Server) → neu abonnieren
  if (sub && sub.options?.applicationServerKey) {
    const have = new Uint8Array(sub.options.applicationServerKey); const want = keyBytes(key);
    if (have.length !== want.length || have.some((b, i) => b !== want[i])) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await pushApi.subscribe(sub.toJSON());
  store.saveSettings({ ...store.settings(), notify: true });
}

export async function disablePush() {
  store.saveSettings({ ...store.settings(), notify: false });
  if (android()) { android().disableNotifications(); return; }
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager?.getSubscription();
  if (sub) { await pushApi.unsubscribe(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
}

/** Beim Start: eingeschaltete Benachrichtigungen beim Server auffrischen (z. B. nach neuer Anmeldung). */
export async function refreshPush() {
  try {
    if (!store.settings().notify || !pushSupport().ok) return;
    if (android()) { const st = syncState(); android().enableNotifications(st.server, st.token); return; } // neuer Token nach Anmeldung
    if (Notification.permission !== 'granted') return;
    await enablePush();
  } catch { /* offline o. Ä. */ }
}

/** Android-App: sofort beim Server nachsehen (für „Test senden“) */
export function checkNowAndroid() { try { android()?.checkNotificationsNow?.(); } catch { /* alte App */ } }
/** Android-Test: neue App zeigt ihn sofort; ältere (bis APK 1.0.96) würden ihn bei offener App still abhaken –
 * dort nicht sofort abfragen, dann holt ihn die Hintergrundabfrage (höchstens 15 Minuten, App im Hintergrund) */
/** Neue APK mit sofortigem Test? */
export const hasInstantTest = () => typeof android()?.testShowsInForeground === 'function';
export function androidTest() {
  const a = android();
  if (a && typeof a.testShowsInForeground === 'function') { checkNowAndroid(); return 'now'; }
  return 'later';
}

/** Android-App: Sofort-Meldungen per Dauerverbindung während Online-Partien (null = gibt es in dieser App nicht) */
export function liveSetting() { const a = android(); return a && typeof a.liveNotifications === 'function' ? !!a.liveNotifications() : null; }
export function setLiveSetting(on) { try { android()?.setLiveNotifications?.(!!on); } catch { /* alte App */ } }
