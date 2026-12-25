// Erklär-Coach: Gespräch über das eigene Spiel. Vorschlagsfragen oder eigene Frage eintippen;
// die Antworten kommen aus den eigenen Daten (offline, ohne KI).
import { h, icon } from '../ui.js';
import { header } from '../components.js';
import { coachContext, answer, matchQuestion, questionText, QUESTIONS, aiContext, aiParagraphs } from '../coachtalk.js';
import { aiCoachApi, syncState } from '../sync.js';

export function renderCoachTalk(root, query = '') {
  const params = new URLSearchParams(query || '');
  const ctx = coachContext();
  let destroyed = false;
  // KI-Coach (über den eigenen Server): freie Fragen gehen an die KI, sonst antwortet der Erklär-Coach
  let ai = null; /** @type {{ role: string, content: string }[]} */
  const history = [];
  const status = h('div', { class: 'ct-status small muted' });
  const log = h('div', { class: 'ct-log', 'aria-live': 'polite' });
  const input = h('input', { class: 'select ct-input', placeholder: 'Eigene Frage, z. B. „Warum verliere ich?“', maxlength: 200, enterkeyhint: 'send' });
  const form = h('form', { class: 'ct-form', onsubmit: (e) => { e.preventDefault(); ask(input.value); input.value = ''; } }, input,
    h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Fragen' }, icon('next', 18)));
  root.append(header('Erklär-Coach', { back: '#/leitplan' }),
    h('main', { class: 'page narrow coach-talk' },
      h('p', { class: 'muted small' }, 'Frag mich zu deinem Spiel. Ich antworte aus deinen analysierten Partien und Übungen – mit echten Zahlen.'),
      status, log, form));
  // ohne KI: sagen, warum (nicht angemeldet, offline, auf dem Server keine KI eingerichtet, Server nicht erreichbar)
  let why = !syncState().token ? 'login' : navigator.onLine === false ? 'offline' : 'checking';
  const WHY = {
    login: ['Ohne KI: Für den KI-Coach musst du mit deinem Server-Konto angemeldet sein (Einstellungen → Synchronisierung). Bis dahin beantworte ich die Fragen, die ich kenne.', '#/settings', 'Anmelden'],
    offline: ['Ohne KI: Du bist offline – ich beantworte die Fragen, die ich aus deinen Daten kenne.', null, null],
    checking: ['Prüfe, ob dein Server eine KI hat …', null, null],
    none: ['Ohne KI: Auf deinem Server ist noch kein KI-Coach eingerichtet. Ich beantworte die Fragen, die ich kenne. Einrichten (kostenlos mit Ollama): Verwaltung → KI-Coach.', '#/verwaltung', 'Zur Verwaltung'],
    error: ['Ohne KI: Dein Server antwortet gerade nicht – ich beantworte die Fragen, die ich kenne.', null, null],
  };
  const drawStatus = () => {
    if (ai) { status.replaceChildren(h('span', {}, icon('sparkles', 14), ` KI-Coach aktiv (${ai.model}) – eigene Fragen beantwortet die KI, die Vorschläge sofort der Erklär-Coach.`)); return; }
    const [text, href, label] = WHY[why];
    status.replaceChildren(h('span', {}, text), href ? h('a', { class: 'ct-status-link', href }, ` ${label} →`) : null);
  };
  drawStatus();
  if (why === 'checking') {
    aiCoachApi.status().then((s) => {
      if (destroyed) return;
      if (s?.available) { ai = s; input.placeholder = 'Frag die KI, z. B. „Wie werde ich im Endspiel besser?“'; } else why = 'none';
      drawStatus();
    }).catch(() => { if (!destroyed) { why = 'error'; drawStatus(); } });
  }

  // Antworten des Coaches ab ihrem Anfang zeigen (lange Antworten nicht hinter dem Eingabefeld verstecken)
  const bubble = (who, ...content) => { const b = h('div', { class: `ct-msg ${who}` }, ...content); log.append(b); b.scrollIntoView({ behavior: 'smooth', block: who.startsWith('coach') ? 'start' : 'nearest' }); return b; };
  const chips = (ids) => h('div', { class: 'ct-chips' }, ids.filter((id, i) => ids.indexOf(id) === i).map((id) => h('button', { class: 'chip ct-chip', onclick: () => askId(id) }, questionText(id))));
  function reply(id, opt = {}) {
    const a = answer(id, ctx, opt);
    bubble('coach', ...a.text.map((t) => h('p', {}, t)),
      a.links.length ? h('div', { class: 'row-btns' }, a.links.map((l, i) => h('a', { class: 'btn small' + (i === 0 ? ' primary' : ''), href: l.href }, l.label))) : null,
      a.followups.length ? chips(a.followups) : null);
  }
  function askId(id, opt) { bubble('me', questionText(id)); reply(id, opt); }
  async function ask(text) {
    const t = String(text || '').trim();
    if (!t) return;
    bubble('me', t);
    if (!ai) { reply(matchQuestion(t) || 'unknown'); return; }
    const wait = bubble('coach ai thinking', h('p', {}, h('span', { class: 'spinner-inline' }), ' Denke nach …'));
    try {
      const r = await aiCoachApi.ask(t, aiContext(ctx), history.slice(-6));
      if (destroyed) return;
      wait.remove();
      history.push({ role: 'user', content: t }, { role: 'assistant', content: r.answer });
      bubble('coach ai', ...aiParagraphs(r.answer).map((p) => h('p', {}, p)), h('div', { class: 'ct-ai-note small muted' }, icon('sparkles', 12), ' KI-Antwort auf Grundlage deiner Daten'));
    } catch (e) {
      if (destroyed) return;
      wait.remove();
      const id = matchQuestion(t);
      bubble('coach', h('p', { class: 'muted small' }, `Die KI ist gerade nicht erreichbar (${e.message}).${id ? ' Hier die Antwort aus deinen Daten:' : ''}`));
      if (id) reply(id);
    }
  }
  // Begrüßung mit kurzem Stand und Vorschlägen
  const w = ctx.profile.weaknesses[0];
  bubble('coach', h('p', {}, ctx.games.length ? `Hallo! Ich kenne ${ctx.games.length} analysierte Partien von dir.${w ? ` Gerade fällt mir vor allem „${w.label}“ auf.` : ''} Was möchtest du wissen?` : 'Hallo! Sobald du Partien gespielt und analysiert hast, kann ich dir viel über dein Spiel sagen. Ein paar Fragen beantworte ich dir schon jetzt:'),
    chips(['overview', 'next', 'fewer', 'lastgame', 'losing', 'openings', 'progress', ...(w ? [`area:${w.id}`] : [])]));
  // direkt mit einer Frage geöffnet (z. B. aus dem Profil oder der Partieanalyse)
  const f = params.get('f');
  if (f && QUESTIONS.some((x) => x.id === f)) askId(f, { gameId: params.get('id') || undefined });
  return () => { destroyed = true; };
}
