// Leitplan: der Weg zum fehlerarmen Spieler auf einer Seite – Ziel und Fehlerquote, die Einheit für heute,
// Empfehlungen aus den eigenen Daten und der Rückblick auf die Woche.
import { h, icon, fmtDate } from '../ui.js';
import { header, progressBar } from '../components.js';
import { lineChart } from './stats.js';
import { ownAnalysed, errorRate, currentGoal, todaySession, recommendations, weekReview, leitplanSettings, saveLeitplanSettings, MINUTES, FINAL_TARGET } from '../leitplan.js';
import { safetyAccuracy, safetyStats } from '../safetycheck.js';
import { weekKey, pastWeeks, shiftWeek } from '../program.js';
import { computeProfile, trackProfile } from '../profile.js';

const f1 = (x) => (x == null ? '–' : x.toFixed(1).replace('.', ','));

export function renderLeitplan(root) {
  const main = h('main', { class: 'page leitplan' });
  root.append(header('Dein Leitplan', { back: '#/train' }), main);
  const draw = () => {
    const games = ownAnalysed();
    const er = errorRate(games);
    const { stage, target } = currentGoal();
    const reached = er.recent != null && target != null && er.recent <= target;
    // ---------- Ziel ----------
    const goal = h('section', { class: 'card lp-goal' },
      h('div', { class: 'eyebrow' }, 'Ziel: nahezu fehlerfrei spielen'),
      h('div', { class: 'lp-goal-row' },
        h('div', {}, h('div', { class: 'lp-big' + (reached ? ' ok' : '') }, f1(er.recent)), h('div', { class: 'muted small' }, er.n ? `Fehler je Partie (Schnitt der letzten ${Math.min(10, er.n)})` : 'Fehler je Partie – noch keine analysierten Partien')),
        h('div', { class: 'lp-goal-side' },
          h('div', {}, h('span', { class: 'muted small' }, `Stufe ${stage.title}: `), h('b', {}, target != null ? `unter ${f1(target)}` : 'Regeln lernen')),
          h('div', {}, h('span', { class: 'muted small' }, 'Endziel: '), h('b', {}, `unter ${f1(FINAL_TARGET)}`)),
          er.previous != null ? h('div', { class: 'small ' + (er.recent < er.previous ? 'up' : 'down') }, er.recent < er.previous ? `↓ besser als davor (${f1(er.previous)})` : `↑ mehr als davor (${f1(er.previous)})`) : null)),
      er.points.length >= 2 ? lineChart(er.points.slice(-30).map((p) => ({ v: p.e, label: fmtDate(p.t) })), { min: 0, max: Math.max(4, ...er.points.slice(-30).map((p) => p.e)) + 1, label: 'Fehler je Partie' }) : null,
      h('p', { class: 'muted small' }, 'Gezählt werden Fehler, Patzer und verpasste Chancen in deinen analysierten Partien (auch von Lichess und chess.com). Wer die Fehlerquote seiner Stufe erreicht und die Prüfung besteht, ist bereit für die nächste.'));
    // ---------- Profil ----------
    const prof = computeProfile(games);
    const trend = trackProfile(prof);
    const profCard = h('section', { class: 'card lp-profile' },
      h('h3', {}, icon('user', 18), 'Dein Profil'),
      prof.strengths.length || prof.weaknesses.length
        ? h('p', { class: 'small' }, prof.strengths.length ? h('span', {}, h('b', { class: 'ok' }, 'Stärken: '), prof.strengths.map((a) => a.label).join(', '), '. ') : null,
          prof.weaknesses.length ? h('span', {}, h('b', { class: 'bad' }, 'Ausbaufähig: '), prof.weaknesses.map((a) => a.label).join(', '), ' – kommt täglich in deiner Einheit vor.') : null)
        : h('p', { class: 'muted small' }, 'Sobald du ein paar Partien analysiert und Übungen gemacht hast, siehst du hier, was dir liegt und woran du arbeiten solltest.'),
      h('div', { class: 'lp-areas' }, prof.areas.map((a) => {
        const d = trend[a.id];
        return h('div', { class: 'lp-area' + (a.level ? ` lvl-${a.level}` : ' none') },
          h('div', { class: 'lp-area-head' }, icon(a.icon, 16), h('b', {}, a.label),
            a.level ? h('span', { class: 'chip lp-level' }, a.level) : h('span', { class: 'muted small' }, 'noch zu wenig Daten'),
            d != null && Math.abs(d) >= 3 ? h('span', { class: 'small ' + (d > 0 ? 'up' : 'down') }, d > 0 ? `↑ ${d}` : `↓ ${-d}`) : null),
          a.score != null ? h('div', { class: 'theme-bar' }, h('span', { style: { width: `${a.score}%` } })) : null,
          h('div', { class: 'muted small' }, a.reasons.length ? a.reasons.join(' · ') : a.desc),
          h('div', { class: 'lp-area-links small' }, a.level === 'ausbaufähig' || prof.weaknesses.includes(a) ? h('a', { href: a.href }, `${a.train} →`) : null,
            h('a', { class: 'muted', href: `#/coach?f=area:${a.id}` }, 'Warum? Coach fragen')));
      })),
      h('p', { class: 'muted small' }, `Aus deinen letzten ${prof.games} analysierten Partien und deinen Übungen. Pfeile zeigen die Veränderung zur Vorwoche.`),
      h('a', { class: 'btn lp-coach', href: '#/coach' }, icon('sparkles', 18), 'Erklär-Coach: Fragen zu deinem Spiel'));
    // ---------- Heute ----------
    const st = leitplanSettings();
    const blocks = todaySession({ minutes: st.minutes });
    const done = blocks.filter((b) => b.done).length;
    const next = blocks.find((b) => !b.done);
    const bar = progressBar(); bar.set(blocks.length ? done / blocks.length : 1);
    const seg = h('div', { class: 'seg lp-minutes' }, MINUTES.map((m) => h('button', { class: m === st.minutes ? 'active' : '', onclick: () => { saveLeitplanSettings({ minutes: m }); draw(); } }, `${m} Min.`)));
    const todayCard = h('section', { class: 'card lp-today' },
      h('div', { class: 'title-row' }, h('h3', {}, icon('target', 18), 'Heute'), seg),
      bar.el,
      h('div', { class: 'lp-blocks' }, blocks.map((b, k) => h('a', { class: 'lp-block' + (b.done ? ' done' : b === next ? ' next' : ''), href: b.href },
        h('span', { class: 'lp-num' }, b.done ? icon('check', 14) : String(k + 1)),
        h('span', { class: 'grow' }, h('b', {}, b.label), h('span', { class: 'muted small' }, b.sub)),
        b.need > 1 ? h('span', { class: 'muted small' }, `${Math.min(b.have, b.need)}/${b.need}`) : null, icon('next', 16, 'chev')))),
      next ? h('a', { class: 'btn primary lp-go', href: next.href }, icon('play', 18), `Weiter: ${next.label}`) : h('p', { class: 'center' }, h('b', {}, 'Einheit für heute geschafft! 🔥'), ' Morgen geht es weiter.'));
    // ---------- Empfehlungen ----------
    const recs = recommendations(games);
    const recCard = h('section', { class: 'card lp-recs' }, h('h3', {}, icon('sparkles', 18), 'Darauf solltest du achten'),
      recs.length ? h('div', { class: 'list' }, recs.map((r) => h('a', { class: 'list-item', href: r.href }, h('div', { class: 'lead g-orange' }, icon(r.icon, 18)),
        h('div', { class: 'grow' }, h('div', {}, r.text), h('div', { class: 'small', style: { color: 'var(--accent)' } }, `${r.label} →`)))))
        : h('p', { class: 'muted small' }, 'Keine besonderen Auffälligkeiten – bleib bei deiner täglichen Einheit.'));
    // ---------- Woche ----------
    const wr = weekReview(weekKey(), games);
    const acc = safetyAccuracy(); const ss = safetyStats();
    const stat = (label, val) => h('div', { class: 'stat-tile' }, h('div', { class: 'muted small' }, label), h('b', {}, val));
    const weekCard = h('section', { class: 'card lp-week' }, h('h3', {}, icon('chart', 18), 'Diese Woche'),
      h('div', { class: 'stat-grid' },
        stat('Partien analysiert', `${wr.games}`),
        stat('Fehler je Partie', wr.rate == null ? '–' : `${f1(wr.rate)}${wr.prevRate != null ? ` (Vorwoche ${f1(wr.prevRate)})` : ''}`),
        stat('Lektionen & Übungen', `${(wr.act.lesson || 0) + (wr.act.practice || 0)}`),
        stat('Puzzles', `${wr.act.puzzle || 0}`),
        stat('Sicherheits-Checks', `${wr.act.safety || 0}${acc != null && ss.n >= 10 ? ` · ${Math.round(acc * 100)} % richtig` : ''}`),
        stat('Wiederholungen', `${wr.act.review || 0}`)),
      h('div', { class: 'row-btns' }, h('a', { class: 'btn small primary', href: '#/wochenberichte' + (pastWeeks(1).length ? `?w=${shiftWeek(weekKey(), -1)}` : '') }, icon('chart', 16), 'Letzte Woche & Wochenberichte'),
        h('a', { class: 'btn small', href: '#/path' }, icon('flag', 16), 'Stufen-Pfad'), h('a', { class: 'btn small', href: '#/stats' }, icon('chart', 16), 'Statistik')));
    main.replaceChildren(goal, profCard, todayCard, recCard, weekCard);
  };
  draw();
}
