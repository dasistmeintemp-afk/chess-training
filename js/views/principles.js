// Die Schachprinzipien: Grundlagenplan zum Nachschlagen, nach Partiephase, je Prinzip Regel, Warum, Ausnahme und Lektion
import { h, icon } from '../ui.js';
import { header } from '../components.js';
import { AREAS, principlesOf } from '../principles.js';
import { getLesson } from '../lessons.js';
import { askCoachCard } from './askcoach.js';
import { store } from '../storage.js';
import { principleStats } from '../principlecheck.js';
import { PRINCIPLES } from '../principles.js';

export function renderPrinciples(root, q) {
  const open = new URLSearchParams(q || '').get('p');
  const item = (p) => {
    const l = p.lesson ? getLesson(p.lesson) : null;
    return h('details', { class: 'pr-item', id: `pr-${p.id}`, open: p.id === open },
      h('summary', {}, h('b', {}, p.title), h('div', { class: 'small muted' }, p.rule)),
      h('p', {}, h('b', {}, 'Warum? '), p.why),
      p.except ? h('p', { class: 'muted small' }, h('b', {}, 'Ausnahme: '), p.except) : null,
      h('div', { class: 'row-btns' },
        l ? h('a', { class: 'btn small', href: `#/lesson/${l.id}` }, icon('cap', 16), `Lektion: ${l.title}`) : null,
        p.train ? h('a', { class: 'btn small primary', href: p.train[0] }, icon('target', 16), p.train[1]) : null));
  };
  root.append(header('Schachprinzipien', { back: '#/train' }),
    h('main', { class: 'page narrow principles-page' },
      h('p', { class: 'muted' }, 'Dein Grundlagenplan: die wichtigsten Prinzipien von der Eröffnung bis zum Endspiel, dazu wo man spielt (Damen- oder Königsflügel) und wie Großmeister denken – jeweils mit dem Warum. Prinzipien sind Faustregeln: Konkrete Berechnung (vor allem Schachs, Schlagzüge, Drohungen) geht immer vor.'),
      mineCard(),
      ...AREAS.map(([id, title, sub]) => h('section', { class: 'card' },
        h('h3', {}, title), h('p', { class: 'muted small' }, sub),
        ...principlesOf(id).map(item))),
      askCoachCard({ title: 'Schachprinzipien', get: () => ({}), chips: ['Wie denkt ein Großmeister wie Magnus Carlsen?', 'Wann greife ich am Damenflügel an?', 'Warum soll ich früh rochieren?'] })));
  if (open) setTimeout(() => document.getElementById(`pr-${open}`)?.scrollIntoView({ block: 'center' }), 50);
}

/** Deine häufigsten Verstöße in den letzten 30 eigenen Partien */
function mineCard() {
  const games = store.games().filter((g) => (!g.imported || g.external) && !g.local && g.result).slice(-30);
  const st = principleStats(games);
  if (st.games < 3) return null;
  const top = Object.entries(st.counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return h('section', { class: 'card pr-mine' },
    h('h3', {}, icon('target', 18), 'In deinen Partien'),
    top.length ? h('div', {}, h('p', { class: 'small muted' }, `Aus deinen letzten ${st.games} Partien – diese Prinzipien verletzt du am häufigsten:`),
      ...top.map(([id, n]) => { const p = PRINCIPLES.find((x) => x.id === id);
        return h('a', { class: 'pr-mine-row', href: `#/prinzipien?p=${id}`, onclick: () => setTimeout(() => document.getElementById(`pr-${id}`)?.scrollIntoView({ block: 'center' }), 50) },
          h('b', {}, p?.title || id), h('span', { class: 'muted small' }, `in ${n} von ${st.games} Partien`)); }))
      : h('p', { class: 'small' }, `In deinen letzten ${st.games} Partien hast du die Eröffnungsprinzipien eingehalten – stark!`));
}
