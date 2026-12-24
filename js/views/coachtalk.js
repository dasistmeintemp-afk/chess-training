// Erklär-Coach: Gespräch über das eigene Spiel. Vorschlagsfragen oder eigene Frage eintippen;
// die Antworten kommen aus den eigenen Daten (offline, ohne KI).
import { h, icon } from '../ui.js';
import { header } from '../components.js';
import { coachContext, answer, matchQuestion, questionText, QUESTIONS } from '../coachtalk.js';

export function renderCoachTalk(root, query = '') {
  const params = new URLSearchParams(query || '');
  const ctx = coachContext();
  const log = h('div', { class: 'ct-log', 'aria-live': 'polite' });
  const input = h('input', { class: 'select ct-input', placeholder: 'Eigene Frage, z. B. „Warum verliere ich?“', maxlength: 200, enterkeyhint: 'send' });
  const form = h('form', { class: 'ct-form', onsubmit: (e) => { e.preventDefault(); ask(input.value); input.value = ''; } }, input,
    h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Fragen' }, icon('next', 18)));
  root.append(header('Erklär-Coach', { back: '#/leitplan' }),
    h('main', { class: 'page narrow coach-talk' },
      h('p', { class: 'muted small' }, 'Frag mich zu deinem Spiel. Ich antworte aus deinen analysierten Partien und Übungen – ohne Internet und ohne KI, dafür immer mit echten Zahlen.'),
      log, form));

  const bubble = (who, ...content) => { const b = h('div', { class: `ct-msg ${who}` }, ...content); log.append(b); b.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return b; };
  const chips = (ids) => h('div', { class: 'ct-chips' }, ids.filter((id, i) => ids.indexOf(id) === i).map((id) => h('button', { class: 'chip ct-chip', onclick: () => askId(id) }, questionText(id))));
  function reply(id, opt = {}) {
    const a = answer(id, ctx, opt);
    bubble('coach', ...a.text.map((t) => h('p', {}, t)),
      a.links.length ? h('div', { class: 'row-btns' }, a.links.map((l, i) => h('a', { class: 'btn small' + (i === 0 ? ' primary' : ''), href: l.href }, l.label))) : null,
      a.followups.length ? chips(a.followups) : null);
  }
  function askId(id, opt) { bubble('me', questionText(id)); reply(id, opt); }
  function ask(text) {
    const t = String(text || '').trim();
    if (!t) return;
    bubble('me', t);
    reply(matchQuestion(t) || 'unknown');
  }
  // Begrüßung mit kurzem Stand und Vorschlägen
  const w = ctx.profile.weaknesses[0];
  bubble('coach', h('p', {}, ctx.games.length ? `Hallo! Ich kenne ${ctx.games.length} analysierte Partien von dir.${w ? ` Gerade fällt mir vor allem „${w.label}“ auf.` : ''} Was möchtest du wissen?` : 'Hallo! Sobald du Partien gespielt und analysiert hast, kann ich dir viel über dein Spiel sagen. Ein paar Fragen beantworte ich dir schon jetzt:'),
    chips(['overview', 'next', 'fewer', 'lastgame', 'losing', 'openings', 'progress', ...(w ? [`area:${w.id}`] : [])]));
  // direkt mit einer Frage geöffnet (z. B. aus dem Profil oder der Partieanalyse)
  const f = params.get('f');
  if (f && QUESTIONS.some((x) => x.id === f)) askId(f, { gameId: params.get('id') || undefined });
}
