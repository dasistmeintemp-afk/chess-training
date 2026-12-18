// Minimale Browser-Umgebung für Unit-Tests von storage.js und sync.js: localStorage, location, self.
// Wird vor den App-Modulen importiert. Kein IndexedDB: storage.js nutzt dann seinen localStorage-Ersatz.

class MemoryStorage {
  constructor() { this.m = new Map(); this.quota = Infinity; }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) {
    const size = [...this.m.entries()].reduce((a, [kk, vv]) => a + (kk === k ? 0 : kk.length + vv.length), 0) + k.length + String(v).length;
    if (size > this.quota) { const e = new Error('voll'); e.name = 'QuotaExceededError'; throw e; }
    this.m.set(k, String(v));
  }
  removeItem(k) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

export const localStorage = new MemoryStorage();
globalThis.localStorage = localStorage;
globalThis.self = Object.assign(new EventTarget(), { localStorage });
globalThis.location = /** @type {any} */ ({ hostname: 'localhost', protocol: 'http:', origin: 'http://localhost:9', hash: '' });
globalThis.alert = () => {};
// Erwartete Meldungen der Ersatzwege nicht ins Testprotokoll schreiben
const warn = console.warn;
console.warn = (msg, ...rest) => { if (/^(IndexedDB nicht verfügbar|Speicher voll)/.test(String(msg))) return; warn(msg, ...rest); };
