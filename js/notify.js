// Benachrichtigungen per Web Push: Abo im Browser anlegen und beim eigenen Server hinterlegen.
// Der Server meldet sich bei Herausforderungen, „Du bist am Zug“, neuen Turnierpartien und Aufgaben.
import { pushApi, syncState } from './sync.js';
import { store } from './storage.js';

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** Was geht auf diesem Gerät? { ok } oder { ok: false, why } */
export function pushSupport() {
  if (window.AndroidApp) return { ok: false, why: 'In der Android-App gibt es noch keine Benachrichtigungen. Öffne CoaChess dafür im Browser (z. B. Chrome) und installiere es dort als Web-App („Zum Startbildschirm hinzufügen“).' };
  if (isIos() && !standalone()) return { ok: false, why: 'Auf iPhone und iPad gehen Benachrichtigungen nur, wenn CoaChess über Safari → Teilen → „Zum Home-Bildschirm“ installiert ist (ab iOS 16.4).' };
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return { ok: false, why: 'Dieser Browser unterstützt keine Benachrichtigungen.' };
  if (!window.isSecureContext) return { ok: false, why: 'Benachrichtigungen gehen nur über https (z. B. über Cloudflare), nicht über eine lokale IP-Adresse.' };
  if (!syncState().token) return { ok: false, why: 'Melde dich zuerst unter „Synchronisierung“ an – die Benachrichtigungen kommen von deinem CoaChess-Server.' };
  return { ok: true };
}

const keyBytes = (b64u) => { const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };

export async function pushState() {
  if (!pushSupport().ok) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  return sub && store.settings().notify ? 'on' : 'off';
}

export async function enablePush() {
  const s = pushSupport();
  if (!s.ok) throw new Error(s.why);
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
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager?.getSubscription();
  if (sub) { await pushApi.unsubscribe(sub.endpoint).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
}

/** Beim Start: eingeschaltete Benachrichtigungen beim Server auffrischen (z. B. nach neuer Anmeldung). */
export async function refreshPush() {
  try {
    if (!store.settings().notify || !pushSupport().ok || Notification.permission !== 'granted') return;
    await enablePush();
  } catch { /* offline o. Ä. */ }
}
