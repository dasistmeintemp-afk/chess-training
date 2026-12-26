// Die Schachprinzipien: Grundlagenplan zum Nachschlagen, nach Partiephase, je Prinzip Regel, Warum, Ausnahme und Lektion
import { h, icon } from '../ui.js';
import { header } from '../components.js';
import { AREAS, principlesOf } from '../principles.js';
import { getLesson } from '../lessons.js';
import { askCoachCard } from './askcoach.js';

export function renderPrinciples(root, q) {
  const open = new URLSearchParams(q || '').get('p');
  const item = (p) => {
    const l = p.lesson ? getLesson(p.lesson) : null;
    return h('details', { class: 'pr-item', id: `pr-${p.id}`, open: p.id === open },
      h('summary', {}, h('b', {}, p.title), h('div', { class: 'small muted' }, p.rule)),
      h('p', {}, h('b', {}, 'Warum? '), p.why),
      p.except ? h('p', { class: 'muted small' }, h('b', {}, 'Ausnahme: '), p.except) : null,
      l ? h('a', { class: 'btn small', href: `#/lesson/${l.id}` }, icon('cap', 16), `Lektion: ${l.title}`) : null);
  };
  root.append(header('Schachprinzipien', { back: '#/train' }),
    h('main', { class: 'page narrow principles-page' },
      h('p', { class: 'muted' }, 'Dein Grundlagenplan: die wichtigsten Prinzipien von der Eröffnung bis zum Endspiel, dazu wo man spielt (Damen- oder Königsflügel) und wie Großmeister denken – jeweils mit dem Warum. Prinzipien sind Faustregeln: Konkrete Berechnung (vor allem Schachs, Schlagzüge, Drohungen) geht immer vor.'),
      ...AREAS.map(([id, title, sub]) => h('section', { class: 'card' },
        h('h3', {}, title), h('p', { class: 'muted small' }, sub),
        ...principlesOf(id).map(item))),
      askCoachCard({ title: 'Schachprinzipien', get: () => ({}), chips: ['Wie denkt ein Großmeister wie Magnus Carlsen?', 'Wann greife ich am Damenflügel an?', 'Warum soll ich früh rochieren?'] })));
  if (open) setTimeout(() => document.getElementById(`pr-${open}`)?.scrollIntoView({ block: 'center' }), 50);
}
