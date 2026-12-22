import { describe, it, expect } from 'vitest';
import { MOVES, movePose, yawFor, type Move } from '../src/pro/moves';
import { toLandmarks } from '../src/pro/figure';
import { SpotTracker } from '../src/analysis/spots';
import type { Hand } from '../src/core/types';

/** Films the demo athlete doing `perform` while the tracker scores `move`. */
function film(move: Move, perform: Move, hand: Hand, opts: { ball?: (t: number) => boolean; noise?: number; fps?: number; yaw?: number } = {}) {
  const tr = new SpotTracker(move);
  const S = 480, place = (p: { x: number; y: number }) => ({ x: 200 - p.x * S, y: 700 - p.y * S });
  const n = opts.noise ?? 0; let seed = 1;
  const jit = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * n; };
  const fps = opts.fps ?? 30;
  tr.body.update(toLandmarks(movePose(perform, 0, hand, 0, true), place), true);
  for (let i = 0; i < fps * 13; i++) {
    const t = i / fps, live = t > 3;
    const fig = movePose(perform, Math.max(0, t - 3), hand, opts.yaw ?? yawFor(perform, hand), !live);
    const pose = toLandmarks(fig, place).map((p) => ({ ...p, x: p.x + jit(), y: p.y + jit() }));
    if (!live) { tr.body.update(pose); continue; }
    const b = place(fig.ball!);
    const ball = !opts.ball || opts.ball(t) ? { x: b.x + jit(), y: b.y + jit(), r: 26, score: 0.8 } : null;
    tr.update({ t: 1000 + t * 1000, dt: 1 / fps, pose, ball, w: 400, h: 800 });
  }
  return tr;
}
const by = (id: string) => MOVES.find((m) => m.id === id)!;

describe('Skill Challenge spots', () => {
  for (const m of MOVES) for (const hand of ['left', 'right'] as const) {
    it(`${m.name} (${hand}) scores nearly every rep`, () => {
      const tr = film(m, m, hand, { noise: 4 });
      const expected = Math.floor(10 / m.period);
      expect(tr.reps).toBeGreaterThanOrEqual(expected - 2);
      expect(tr.reps).toBeLessThanOrEqual(expected + 1);
      expect(tr.points).toBe(tr.hits * 10 + tr.reps * 20);
    });
  }
  it('survives missed ball detections at a low frame rate', () => {
    let k = 0;
    for (const m of MOVES) expect(film(m, m, 'right', { fps: 20, ball: () => k++ % 3 !== 0 }).reps, m.name).toBeGreaterThanOrEqual(5);
  });
  it('turns the rings with the body', () => {
    expect(Math.abs(film(by('insideout'), by('insideout'), 'right').body.yaw)).toBeGreaterThan(0.6);
    expect(Math.abs(film(by('crossover'), by('crossover'), 'right').body.yaw)).toBeLessThan(0.15);
  });
  it('gives no completed reps for the wrong move', () => {
    expect(film(by('insideout'), by('crossover'), 'right').reps).toBe(0);
    expect(film(by('crossover'), by('insideout'), 'right', { yaw: 0 }).reps).toBe(0);
    expect(film(by('legs'), by('crossover'), 'right').reps).toBe(0); // feet not split
  });
  it('does not pay for holding the ball on spot 1', () => {
    const still: Move = { ...by('crossover'), alternates: false, ball: () => by('crossover').spots[0] };
    expect(film(by('crossover'), still, 'right').points).toBe(10);
  });
});
