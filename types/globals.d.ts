// Globale Ergänzungen für die Typprüfung (npm run typecheck).

/** Brücke der Android-App (WebView), nur dort vorhanden. */
interface AndroidBridge {
  [method: string]: (...args: any[]) => any;
}

interface Window {
  AndroidApp?: AndroidBridge;
}

interface Navigator {
  /** Safari (iOS): als Web-App vom Home-Bildschirm gestartet */
  standalone?: boolean;
  /** Arbeitsspeicher in GB (Chrome) */
  deviceMemory?: number;
}

interface Window {
  /** ältere Safari-Versionen */
  webkitAudioContext?: typeof AudioContext;
}

interface Element {
  /** Dialog-Elemente und eigene Aufräum-Haken */
  cleanupBoard?: () => void;
}
