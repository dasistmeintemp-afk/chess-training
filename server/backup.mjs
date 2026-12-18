// Backups des Datenordners: täglich automatisch, auf Wunsch sofort; herunterladen und wiederherstellen.
// Ein Backup ist eine gzip-komprimierte JSON-Datei mit allen Konten, Fortschritten, Online-Partien und Turnieren
// (ohne Server-Analysen – die lassen sich neu rechnen). Abgelegt in DATA_DIR/backups.
//
// Umgebungsvariable: BACKUP_KEEP=14 (so viele Backups behalten; 0 = keine automatischen Backups)
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

const NAME_RE = /^schachtrainer-\d{4}-\d{2}-\d{2}-\d{6}(-[a-z-]+)?\.json\.gz$/;
// nur diese Dateien gehören zum Backup (und dürfen beim Wiederherstellen geschrieben werden)
const FILE_RE = /^(accounts\.json|settings\.json|tournaments\.json|tasks\.json|vapid\.json|push\.json|users\/[0-9a-f]{16}\.json|online\/[0-9a-f]{16}\.json)$/;

export function createBackups({ dataDir }) {
  const KEEP = Math.max(0, Math.min(365, Number.parseInt(process.env.BACKUP_KEEP ?? '14', 10) || 0));
  const dir = join(dataDir, 'backups');
  mkdirSync(dir, { recursive: true });

  function collect() {
    const files = {};
    const add = (rel) => { if (FILE_RE.test(rel)) { try { files[rel] = readFileSync(join(dataDir, rel), 'utf8'); } catch { /* fehlt */ } } };
    for (const f of ['accounts.json', 'settings.json', 'tournaments.json', 'tasks.json', 'vapid.json', 'push.json']) add(f);
    for (const sub of ['users', 'online']) { try { for (const f of readdirSync(join(dataDir, sub))) add(`${sub}/${f}`); } catch { /* fehlt */ } }
    return files;
  }
  const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/^(\d{4})(\d{2})(\d{2})T(\d{6}).*$/, '$1-$2-$3-$4');

  function list() {
    return readdirSync(dir).filter((f) => NAME_RE.test(f)).map((name) => { const s = statSync(join(dir, name)); return { name, size: s.size, created: s.mtimeMs }; })
      .sort((a, b) => b.created - a.created);
  }
  function create(tag = '') {
    const files = collect();
    const name = `schachtrainer-${stamp()}${tag ? `-${tag}` : ''}.json.gz`;
    const tmp = join(dir, `${name}.tmp`);
    writeFileSync(tmp, gzipSync(JSON.stringify({ app: 'schachtrainer', version: 1, created: new Date().toISOString(), files })));
    renameSync(tmp, join(dir, name));
    prune();
    return list().find((b) => b.name === name);
  }
  /** alte automatische Backups löschen (die vor einer Wiederherstellung angelegten bleiben 30 Tage) */
  function prune() {
    const all = list();
    const auto = all.filter((b) => !/-vor-/.test(b.name));
    for (const b of auto.slice(Math.max(KEEP, 1))) { try { unlinkSync(join(dir, b.name)); } catch { /* egal */ } }
    for (const b of all.filter((x) => /-vor-/.test(x.name) && Date.now() - x.created > 30 * 86400000)) { try { unlinkSync(join(dir, b.name)); } catch { /* egal */ } }
  }
  const path = (name) => (NAME_RE.test(name) && existsSync(join(dir, name)) ? join(dir, name) : null);

  /** Backup einspielen: vorher den aktuellen Stand sichern; danach muss der Server neu starten. */
  function restore(name) {
    const p = path(name);
    if (!p) throw Object.assign(new Error('Backup nicht gefunden.'), { status: 404 });
    let bundle;
    try { bundle = JSON.parse(gunzipSync(readFileSync(p)).toString('utf8')); } catch { throw Object.assign(new Error('Backup ist beschädigt.'), { status: 400 }); }
    if (bundle?.app !== 'schachtrainer' || !bundle.files || typeof bundle.files !== 'object' || typeof bundle.files['accounts.json'] !== 'string') throw Object.assign(new Error('Kein gültiges Backup.'), { status: 400 });
    for (const [rel, content] of Object.entries(bundle.files)) {
      if (!FILE_RE.test(rel) || typeof content !== 'string') throw Object.assign(new Error('Backup enthält unerwartete Dateien.'), { status: 400 });
      JSON.parse(content); // jede Datei muss gültiges JSON sein
    }
    const safety = create('vor-wiederherstellung');
    // Konten und Partien, die es im Backup nicht gibt, beiseitelegen (nicht löschen)
    for (const sub of ['users', 'online']) {
      try {
        for (const f of readdirSync(join(dataDir, sub))) {
          const rel = `${sub}/${f}`;
          if (FILE_RE.test(rel) && !(rel in bundle.files)) renameSync(join(dataDir, rel), join(dataDir, `${rel}.nach-wiederherstellung`));
        }
      } catch { /* fehlt */ }
    }
    for (const [rel, content] of Object.entries(bundle.files)) {
      const target = join(dataDir, rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(`${target}.tmp`, content);
      renameSync(`${target}.tmp`, target);
    }
    if (!('tournaments.json' in bundle.files) && existsSync(join(dataDir, 'tournaments.json'))) renameSync(join(dataDir, 'tournaments.json'), join(dataDir, 'tournaments.json.nach-wiederherstellung'));
    return { restored: name, safety: safety?.name, files: Object.keys(bundle.files).length };
  }

  /** beim Start und dann stündlich: ein Backup pro Tag */
  function auto() {
    if (!KEEP) return;
    const last = list().filter((b) => !/-vor-/.test(b.name))[0];
    if (!last || Date.now() - last.created > 23.5 * 3600000) {
      try { const b = create(); console.log(`Backup erstellt: ${b?.name}`); } catch (e) { console.error('Backup fehlgeschlagen:', e.message); }
    }
  }
  function start() { auto(); setInterval(auto, 3600000).unref(); }

  return { list, create, restore, path, start, keep: KEEP };
}
