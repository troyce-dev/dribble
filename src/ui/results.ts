import { h, mount } from './dom';
import type { SessionSummary } from '../core/types';
import { recordSession, checkChallenge, levelFor, levelTitle, BEST_KEYS, todaysChallenge, store } from '../core/storage';
import { isKid } from '../core/kids';
import { drawCourt, zones } from './shotchart';
import { reel } from '../core/highlights';
import { showReel } from './reel';

export function showResults(s: SessionSummary, nav: { onHome: () => void; again: () => void; demo: boolean }) {
  const rec = recordSession(s);
  const bonus = checkChallenge(s);
  const lv = levelFor(store.data.xp);
  const screen = h('div.screen.nonav');
  const title = isKid(store.settings) ? `Great job${store.settings.name ? `, ${store.settings.name}` : ''}!` : s.drill === 'rush' ? 'Dribble Rush' : s.mode === 'pro' ? 'Workout graded' : 'Session complete';

  const prevBest = s.drill === 'rush' ? (s.metrics.rushLevel ?? 0) : 0;
  const rushPrev = s.metrics.rushPrevBest ?? 0;
  const isRecord = s.drill === 'rush' && prevBest > rushPrev;
  const headline = s.drill === 'rush'
    ? h('div.card', { style: { textAlign: 'center' } },
        h('div.mute.small', {}, 'GAME OVER · YOU MADE IT TO'), h('div.grade', {}, `LEVEL ${prevBest}`),
        h('div', { style: { fontWeight: 800, color: isRecord ? 'var(--good)' : 'var(--mute)', marginTop: '6px' } }, isRecord ? (rushPrev ? `🎉 NEW RECORD! (old best: Level ${rushPrev})` : '🎉 First record set — now beat it!') : `Your best: Level ${rushPrev} — try again!`))
    : s.grade
    ? h('div.card', { style: { textAlign: 'center' } },
        h('div.mute.small', {}, 'YOUR GRADE'), h('div.grade', {}, s.grade.letter), h('div.mute', {}, `${s.grade.score}/100 vs. the pro reference`))
    : h('div.card', { style: { textAlign: 'center' } },
        h('div.mute.small', {}, s.mode === 'shooting' ? 'FIELD GOALS' : 'SCORE'),
        h('div.grade', {}, s.mode === 'shooting' ? `${s.metrics.makes ?? 0}/${s.metrics.attempts ?? 0}` : String(s.score)),
        h('div.mute', {}, `${s.title} · ${Math.floor(s.durationSec / 60)}:${String(s.durationSec % 60).padStart(2, '0')}`));

  const rewards = h('div.card', { style: { marginTop: '12px' } },
    h('div.row.spread', {}, h('b', {}, `+${rec.xp + bonus} XP`), h('span.pill', {}, `Lv ${lv.level} · ${levelTitle(lv.level)}`)),
    h('div.xpbar', {}, h('i', { style: { width: `${(100 * lv.into) / lv.need}%` } })),
    rec.leveledUp ? h('p', { style: { margin: '10px 0 0', fontWeight: 800, color: 'var(--accent2)' } }, `⬆ Level up! You're now level ${rec.level}.`) : null,
    bonus ? h('p', { style: { margin: '10px 0 0', fontWeight: 800, color: 'var(--good)' } }, `✓ Daily challenge complete: ${todaysChallenge().text} (+${bonus} XP)`) : null,
    ...rec.newBadges.map((b) => h('p', { style: { margin: '8px 0 0', fontWeight: 700 } }, `${b.icon} Badge unlocked: ${b.name} — ${b.desc}`)),
    ...rec.newBests.map((k) => h('p', { style: { margin: '8px 0 0', fontWeight: 700, color: 'var(--warn)' } }, `🏆 New personal best: ${BEST_KEYS[k].label}`)),
    nav.demo ? h('p.mute.small', { style: { margin: '10px 0 0' } }, 'Demo-mode sessions use a simulated athlete.') : null,
  );

  const statGrid = h('div.grid2', {}, ...s.stats.map((st) => h('div.stat', {}, h('div.l', {}, st.label), h('div.v', {}, st.value), st.hint ? h('div.h', {}, st.hint) : null)));

  let gradeBlock: HTMLElement | null = null;
  if (s.grade) {
    gradeBlock = h('div', {},
      h('h2', {}, 'Coach feedback'),
      h('div.card.list', {}, ...s.grade.feedback.map((f) => h('div', {}, '• ', f))),
      h('h2', {}, 'Breakdown'),
      h('div.card.list', {}, ...s.grade.breakdown.map((b) => h('div', {},
        h('div.row.spread', {}, h('b', {}, b.name), h('span.mute.small', {}, `${b.detail} · ${b.score}`)),
        h('div.bar', { style: { marginTop: '6px' } }, h('i', { style: { width: `${b.score}%`, background: b.score >= 80 ? 'var(--good)' : b.score >= 60 ? 'var(--warn)' : 'var(--bad)' } })),
      ))),
    );
  }

  let chartBlock: HTMLElement | null = null;
  if (s.shots && s.shots.length) {
    const c = h('canvas') as HTMLCanvasElement;
    const W = 680, H = 470;
    c.width = W * 2; c.height = H * 2; c.style.width = '100%'; c.style.borderRadius = '16px';
    const g = c.getContext('2d')!; g.scale(2, 2);
    drawCourt(g, { x: 0, y: 0, w: W, h: H }, s.shots);
    chartBlock = h('div', {},
      h('h2', {}, 'Shot chart'), c,
      h('div.grid2', { style: { marginTop: '12px' } }, ...zones(s.shots).map((z) => h('div.stat', {}, h('div.l', {}, z.name), h('div.v', {}, `${z.makes}/${z.att}`), h('div.h', {}, `${Math.round((100 * z.makes) / z.att)}%`)))),
      h('p.mute.small', {}, 'Floor spots are estimated from a single camera; set the tripod height in Settings for best accuracy.'),
    );
  }

  const hl = reel.clips.length ? h('button.btn', { style: { marginTop: '16px', background: 'var(--good)' }, onClick: () => showReel(() => showResultsAgain()) }, `🎬 Watch highlight reel (${reel.clips.length} clips)`) : null;

  screen.append(...[
    h('h1', {}, title), h('p.mute', { style: { marginTop: 0 } }, s.title),
    headline, rewards, gradeBlock,
    h('h2', {}, 'Stats'), statGrid, chartBlock, hl,
    h('div.grid2', { style: { marginTop: '16px' } },
      h('button.btn.ghost', { onClick: nav.onHome }, 'Done'),
      h('button.btn', { onClick: nav.again }, 'Go again'),
    ),
  ].filter((x): x is HTMLElement => !!x));
  mount(screen);
  const showResultsAgain = () => mount(screen);
}

