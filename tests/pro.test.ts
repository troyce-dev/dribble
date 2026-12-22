import { describe, it, expect } from 'vitest';
import { WORKOUTS } from '../src/pro/workouts';
import { toLandmarks, type Fig } from '../src/pro/figure';
import type { Frame } from '../src/core/types';

function swap(f: Fig): Fig {
  return { ...f, sL: f.sR, sR: f.sL, eL: f.eR, eR: f.eL, wL: f.wR, wR: f.wL, hL: f.hR, hR: f.hL, kL: f.kR, kR: f.kL, aL: f.aR, aR: f.aL };
}

/** Runs a workout's own demo through its analyzer, as the mirrored selfie camera would see it. */
export function gradeDemo(id: string, hand: 'left' | 'right' = 'right') {
  const w = WORKOUTS.find((x) => x.id === id)!;
  const an = w.analyzer(hand, 72);
  const W = 400, H = 800, s = 560, floor = 760;
  const place = (p: { x: number; y: number }) => ({ x: W / 2 - p.x * s, y: floor - p.y * s }); // mirrored display
  for (let t = 0; t < w.duration; t += 1 / 30) {
    let fig = w.demo(t, hand);
    if (w.view === 'side' && hand === 'right') fig = swap(fig);
    const pose = toLandmarks(fig, (p) => ({ ...place(p), v: 0.99 }));
    const ball = fig.ball ? { ...place(fig.ball), r: 30, score: 0.9 } : null;
    const fr: Frame = { t: t * 1000 + 1000, dt: 1 / 30, pose, ball, w: W, h: H };
    an.update(fr);
    if (w.targetReps && an.reps() >= w.targetReps) break;
  }
  return { grade: an.grade(), reps: an.reps() };
}

describe('Pro workouts grade their own demonstration highly', () => {
  for (const w of WORKOUTS) {
    it(w.name, () => {
      const { grade, reps } = gradeDemo(w.id);
      console.log(w.id, grade.letter, grade.score, reps, JSON.stringify(grade.breakdown.map((b) => `${b.name}:${b.score} (${b.detail})`)));
      expect(reps).toBeGreaterThan(5);
      expect(grade.score).toBeGreaterThanOrEqual(80);
    });
  }
});

describe('Grading discriminates poor execution', () => {
  it('scores a non-dribbling athlete poorly in Power Pound', () => {
    const w = WORKOUTS.find((x) => x.id === 'pound')!;
    const slides = WORKOUTS.find((x) => x.id === 'slides')!;
    const an = w.analyzer('right', 72);
    for (let t = 0; t < 30; t += 1 / 30) {
      const fig = slides.demo(t, 'right');
      const pose = toLandmarks(fig, (p) => ({ x: 200 - p.x * 560, y: 760 - p.y * 560, v: 0.99 }));
      an.update({ t: t * 1000 + 1000, dt: 1 / 30, pose, ball: null, w: 400, h: 800 });
    }
    const g = an.grade();
    expect(g.score).toBeLessThan(70);
    expect(g.feedback.length).toBeGreaterThan(0);
  });
});

describe('Between-the-legs detector', () => {
  it('does not count ordinary crossovers as between-the-legs', async () => {
    const { BetweenLegsDetector } = await import('../src/analysis/hands');
    const cross = WORKOUTS.find((x) => x.id === 'cross')!;
    const det = new BetweenLegsDetector();
    for (let t = 0; t < 20; t += 1 / 30) {
      const fig = cross.demo(t, 'right');
      const pose = toLandmarks(fig, (p) => ({ x: 200 - p.x * 560, y: 760 - p.y * 560, v: 0.99 }));
      const ball = fig.ball ? { x: 200 - fig.ball.x * 560, y: 760 - fig.ball.y * 560, r: 30, score: 0.9 } : null;
      det.update({ t: t * 1000 + 1000, dt: 1 / 30, pose, ball, w: 400, h: 800 });
    }
    expect(det.times.length).toBeLessThan(3);
  });
});
