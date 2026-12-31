// Studien: Sammlungen aus Kapiteln (Stellung + Variantenbaum mit Kommentaren und Pfeilen). Liegen auf dem Gerät
// (sct.studies, mit dem Konto synchronisiert – je Studie ein Eintrag, damit Geräte sauber zusammengeführt werden).
// Gelöschte Studien bleiben als Grabstein ({ deleted: true }), sonst brächte die Synchronisierung sie zurück.
import { readJSON, safeSetItem, uid } from './storage.js';

const KEY = 'sct.studies';
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** @typedef {{ u: string|null, c: any[], m?: string, s?: { orig: string, dest?: string, brush: string }[] }} TreeNode */
/** @typedef {{ name: string, fen: string, tree: TreeNode }} Chapter */
/** @typedef {{ id: string, name: string, chapters: Chapter[], created: number, updated: number, sharedTo?: string|null, deleted?: boolean }} Study */

const all = () => readJSON(KEY, {});
const write = (m) => safeSetItem(KEY, JSON.stringify(m));
export const emptyTree = () => ({ u: null, c: [] });

/** @returns {Study[]} neueste zuerst, ohne gelöschte */
export function listStudies() { return Object.values(all()).filter((s) => s && !s.deleted && Array.isArray(s.chapters)).sort((a, b) => b.updated - a.updated); }
/** @returns {Study|null} */
export function getStudy(id) { const s = all()[id]; return s && !s.deleted ? s : null; }
export function saveStudy(s) { const m = all(); m[s.id] = { ...s, updated: Date.now() }; write(m); return m[s.id]; }
export function deleteStudy(id) { const m = all(); if (m[id]) { m[id] = { id, deleted: true, updated: Date.now() }; write(m); } }

/** Neue Studie (ein Kapitel ab Grundstellung oder einer übergebenen Stellung/Baum) */
export function newStudy(name, chapter = null) {
  const now = Date.now();
  return saveStudy({ id: uid(), name: String(name || 'Neue Studie').slice(0, 60), created: now, updated: now,
    chapters: [chapter || { name: 'Kapitel 1', fen: START_FEN, tree: emptyTree() }] });
}
export function addChapter(id, chapter) {
  const s = getStudy(id); if (!s) return null;
  s.chapters.push({ name: chapter?.name || `Kapitel ${s.chapters.length + 1}`, fen: chapter?.fen || START_FEN, tree: chapter?.tree || emptyTree() });
  saveStudy(s); return s.chapters.length - 1;
}
export function updateChapter(id, idx, patch) {
  const s = getStudy(id); if (!s || !s.chapters[idx]) return null;
  s.chapters[idx] = { ...s.chapters[idx], ...patch };
  return saveStudy(s);
}
export function removeChapter(id, idx) {
  const s = getStudy(id); if (!s || s.chapters.length <= 1) return null;
  s.chapters.splice(idx, 1); return saveStudy(s);
}
/** Kopie einer (geteilten) Studie als eigene Studie */
export function copyStudy(src, name = null) {
  return saveStudy({ id: uid(), name: (name || `${src.name} (Kopie)`).slice(0, 60), created: Date.now(), updated: Date.now(), chapters: JSON.parse(JSON.stringify(src.chapters)) });
}
/** Züge im Baum zählen (für die Übersicht) */
export function countMoves(tree) { let n = 0; const walk = (t) => { for (const c of t.c || []) { n++; walk(c); } }; walk(tree || emptyTree()); return n; }
