// Wochenberichte: alle abgeschlossenen Wochen (bis ein halbes Jahr zurück) zum Nachlesen und Durchblättern
import { h, icon } from '../ui.js';
import { header } from '../components.js';
import { pastWeeks, shiftWeek, weekKey } from '../program.js';
import { weekReview, ownAnalysed } from '../leitplan.js';
import { reportBody, weekRange } from './program.js';

const f1 = (x) => x.toFixed(1).replace('.', ',');

export function renderWeeks(root, q) {
  const weeks = pastWeeks();
  const keys = weeks.map((w) => w.key);
  let cur = new URLSearchParams(q || '').get('w');
  if (cur && !keys.includes(cur)) cur = keys[0] || null;
  const main = h('main', { class: 'page narrow weeks-page' });
  root.append(header('Wochenberichte', { back: '#/leitplan' }), main);
  const games = ownAnalysed();
  const summary = (w) => {
    const wr = weekReview(w.key, games);
    return [w.planned != null ? `${w.done}/${w.planned} Ziele` : null, `${w.total} Einheiten`, w.games ? `${w.games} Partie${w.games > 1 ? 'n' : ''}` : null,
      wr.rate != null ? `${f1(wr.rate)} Fehler je Partie` : null].filter(Boolean).join(' · ');
  };
  function draw() {
    if (!weeks.length) {
      main.replaceChildren(h('section', { class: 'card center' }, h('div', { class: 'result-ico g-blue' }, icon('chart', 32)),
        h('h2', {}, 'Noch kein Wochenbericht'), h('p', { class: 'muted' }, 'Nach deiner ersten abgeschlossenen Trainingswoche (Montag bis Sonntag) steht hier der Bericht – und alle weiteren bleiben ein halbes Jahr lang zum Nachlesen.'),
        h('a', { class: 'btn primary', href: '#/leitplan' }, 'Zum Leitplan')));
      return;
    }
    const detail = cur ? (() => {
      const i = keys.indexOf(cur);
      const older = keys[i + 1]; const newer = keys[i - 1];
      const wr = weekReview(cur, games);
      return h('section', { class: 'card week-detail' },
        h('div', { class: 'title-row' },
          h('button', { class: 'icon-btn', disabled: !older, 'aria-label': 'Ältere Woche', onclick: () => { cur = older; history.replaceState(null, '', `#/wochenberichte?w=${cur}`); draw(); } }, icon('back', 20)),
          h('h3', { class: 'grow center' }, `Woche ${weekRange(cur)}`),
          h('button', { class: 'icon-btn', disabled: !newer, 'aria-label': 'Neuere Woche', onclick: () => { cur = newer; history.replaceState(null, '', `#/wochenberichte?w=${cur}`); draw(); } }, icon('next', 20))),
        reportBody(cur),
        wr.rate != null ? h('p', {}, `Fehler je analysierter Partie: ${f1(wr.rate)}${wr.prevRate != null ? ` (Woche davor ${f1(wr.prevRate)})` : ''}.`) : null);
    })() : null;
    main.replaceChildren(
      ...(detail ? [detail] : []),
      h('section', { class: 'card' }, h('h3', {}, icon('chart', 18), 'Alle Wochen'),
        h('div', { class: 'list' }, weeks.map((w) => h('a', { class: 'list-item' + (w.key === cur ? ' active' : ''), href: `#/wochenberichte?w=${w.key}`, onclick: (e) => { e.preventDefault(); cur = w.key; history.replaceState(null, '', `#/wochenberichte?w=${cur}`); draw(); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
          h('div', { class: 'grow' }, h('b', {}, `${w.key === shiftWeek(weekKey(), -1) ? 'Letzte Woche · ' : ''}${weekRange(w.key)}`), h('div', { class: 'muted small' }, summary(w))), icon('next', 16, 'chev'))))));
  }
  draw();
}
