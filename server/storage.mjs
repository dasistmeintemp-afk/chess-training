// Speicher-Port: alles, was der Server dauerhaft ablegt, läuft über diese Schnittstelle.
// Die Fachmodule kennen nur Schlüssel wie 'accounts.json' oder 'online/<id>.json' – nicht, wo und wie gespeichert wird.
// Zwei Adapter: Dateien im Datenordner (Betrieb) und Speicher im Arbeitsspeicher (Tests).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize, sep } from 'node:path';

/**
 * @typedef {object} Storage
 * @property {(key: string, fallback?: any) => any} read  Liest JSON. Fehlt der Eintrag: fallback. Beschädigt: Fehler.
 * @property {(key: string, fallback?: any) => any} readSafe  Wie read, meldet Beschädigung aber nur im Log und gibt fallback zurück.
 * @property {(key: string, value: any, opts?: { backup?: boolean }) => void} write  Schreibt atomar; backup: vorige Fassung als <key>.bak behalten.
 * @property {(key: string) => boolean} has
 * @property {(key: string) => void} remove  Entfernt den Eintrag (fehlt er, passiert nichts).
 * @property {(key: string, to: string) => void} rename
 * @property {(folder: string) => string[]} list  Schlüssel direkt in einem Ordner, z. B. list('online') -> ['online/ab….json', …]
 * @property {(folder?: string) => number} size  Belegter Platz in Bytes (ganzer Speicher oder ein Ordner)
 * @property {string} [kind]  'file' | 'sqlite' | 'memory'
 */

/** Schlüssel prüfen: relativ, ohne „..“ – kein Weg aus dem Datenordner heraus. */
function checkKey(key) {
  if (typeof key !== 'string' || !key || key.startsWith('/') || key.split('/').some((p) => p === '..' || p === '')) throw new Error(`ungültiger Schlüssel: ${key}`);
  return key;
}

/**
 * Adapter: JSON-Dateien im Datenordner.
 * @param {string} dir
 * @returns {Storage}
 */
export function createFileStorage(dir) {
  mkdirSync(dir, { recursive: true });
  const pathOf = (key) => {
    const p = normalize(join(dir, checkKey(key)));
    if (!p.startsWith(dir + sep)) throw new Error(`ungültiger Schlüssel: ${key}`);
    return p;
  };
  const read = (key, fallback) => {
    const p = pathOf(key);
    if (!existsSync(p)) return fallback;
    return JSON.parse(readFileSync(p, 'utf8'));
  };
  const sizeOf = (p) => {
    try { const st = statSync(p); return st.isDirectory() ? readdirSync(p).reduce((a, f) => a + sizeOf(join(p, f)), 0) : st.size; } catch { return 0; }
  };
  return {
    kind: 'file',
    read,
    readSafe(key, fallback) {
      try { return read(key, fallback); } catch (e) { console.error(`${key} beschädigt: ${e.message}`); return fallback; }
    },
    write(key, value, { backup = false } = {}) {
      const p = pathOf(key);
      mkdirSync(dirname(p), { recursive: true });
      const tmp = `${p}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(value));
      if (backup && existsSync(p)) { try { copyFileSync(p, `${p}.bak`); } catch { /* egal */ } }
      renameSync(tmp, p);
    },
    has: (key) => existsSync(pathOf(key)),
    remove(key) { try { unlinkSync(pathOf(key)); } catch { /* schon weg */ } },
    rename(key, to) { const p = pathOf(key); if (existsSync(p)) renameSync(p, pathOf(to)); },
    list(folder) {
      try { return readdirSync(pathOf(folder)).map((f) => `${folder}/${f}`); } catch { return []; }
    },
    size: (folder) => sizeOf(folder ? pathOf(folder) : dir),
  };
}

/**
 * Adapter: alles im Arbeitsspeicher (für Tests). Werte werden als JSON abgelegt, damit sich beide Adapter gleich verhalten.
 * @param {Record<string, any>} [initial]
 * @returns {Storage & { dump: () => Record<string, any> }}
 */
export function createMemoryStorage(initial = {}) {
  const m = new Map(Object.entries(initial).map(([k, v]) => [checkKey(k), JSON.stringify(v)]));
  /** @type {(key: string) => string} */
  const raw = (key) => m.get(key) ?? 'null';
  const read = (key, fallback) => (m.has(checkKey(key)) ? JSON.parse(raw(key)) : fallback);
  return {
    kind: 'memory',
    read,
    readSafe(key, fallback) { try { return read(key, fallback); } catch { return fallback; } },
    write(key, value, { backup = false } = {}) {
      checkKey(key);
      if (backup && m.has(key)) m.set(`${key}.bak`, raw(key));
      m.set(key, JSON.stringify(value));
    },
    has: (key) => m.has(checkKey(key)),
    remove(key) { m.delete(checkKey(key)); },
    rename(key, to) { if (m.has(checkKey(key))) { m.set(checkKey(to), raw(key)); m.delete(key); } },
    list: (folder) => [...m.keys()].filter((k) => k.startsWith(`${folder}/`) && !k.slice(folder.length + 1).includes('/')),
    size: (folder) => [...m.entries()].filter(([k]) => !folder || k.startsWith(`${folder}/`)).reduce((a, [, v]) => a + v.length, 0),
    dump: () => Object.fromEntries([...m.entries()].map(([k, v]) => [k, JSON.parse(v)])),
  };
}
