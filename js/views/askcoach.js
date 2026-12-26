// „Frag den Coach“ unter Lektionsschritten und in der Eröffnungstheorie: mit KI-Coach (Server) eine eigene
// Antwort zu genau diesem Schritt, sonst offline aus den Schachprinzipien.
import { h, icon } from '../ui.js';
import { aiCoachApi } from '../sync.js';
import { matchPrinciples, theoryContext } from '../principles.js';

let statusP = null;
const aiStatus = () => (statusP = statusP || aiCoachApi.status().catch(() => null));

/**
 * @param {{ title: string, lesson?: string, get: () => { text?: string, fen?: string, extra?: string }, chips?: string[] }} o
 */
export function askCoachCard(o) {
  const out = h('div', { class: 'ask-out' });
  const input = h('input', { class: 'select ask-input', placeholder: 'z. B. Warum ist das so?', enterkeyhint: 'send', maxlength: 400 });
  const badge = h('span', { class: 'muted small' });
  const history = [];
  aiStatus().then((s) => { badge.textContent = s?.available ? 'mit KI' : 'ohne KI – Antworten aus den Schachprinzipien'; });
  async function ask(q) {
    q = q.trim(); if (!q) return;
    input.value = '';
    const cur = o.get();
    const me = h('div', { class: 'ask-q' }, q);
    const ans = h('div', { class: 'ask-a' }, h('span', { class: 'spinner-inline' }), ' Einen Moment …');
    out.append(me, ans);
    ans.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const s = await aiStatus();
    if (s?.available) {
      try {
        const r = await aiCoachApi.ask(q, theoryContext({ title: o.title, ...cur }), history.slice(-6));
        history.push({ role: 'user', content: q }, { role: 'assistant', content: r.answer });
        ans.replaceChildren(...String(r.answer || '').split(/\n{2,}/).filter(Boolean).map((t) => h('p', {}, t.replace(/\*\*/g, ''))));
        return;
      } catch { /* zurück zur Offline-Antwort */ }
    }
    const ps = matchPrinciples(q, { text: cur.text, lesson: o.lesson });
    ans.replaceChildren(...(ps.length ? ps.map((p) => h('div', { class: 'ask-p' },
      h('b', {}, p.title), h('p', {}, p.rule), h('p', {}, h('b', {}, 'Warum? '), p.why),
      p.except ? h('p', { class: 'muted' }, h('b', {}, 'Ausnahme: '), p.except) : null))
      : [h('p', {}, 'Dazu habe ich ohne KI keine passende Erklärung. Schau in die Übersicht der Schachprinzipien – oder richte den KI-Coach ein (Einstellungen → KI-Coach), dann beantworte ich jede Schachfrage.')]),
    h('a', { class: 'small', href: `#/prinzipien${ps[0] ? `?p=${ps[0].id}` : ''}` }, 'Alle Schachprinzipien →'));
  }
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ask(input.value); });
  const chips = (o.chips || ['Warum ist das so?', 'Welches Prinzip steckt dahinter?', 'Gibt es Ausnahmen?']).map((c) => h('button', { class: 'chip ct-chip', type: 'button', onclick: () => ask(c) }, c));
  return h('details', { class: 'card ask-card' },
    h('summary', {}, icon('sparkles', 18), h('b', {}, 'Frag den Coach'), badge),
    h('div', { class: 'ask-chips' }, chips),
    h('div', { class: 'ask-row' }, input, h('button', { class: 'btn small primary', type: 'button', 'aria-label': 'Fragen', onclick: () => ask(input.value) }, icon('next', 16))),
    out);
}
