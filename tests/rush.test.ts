import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RushDrill, lifeForLevel } from '../src/drills/rush';
import { WORKOUTS } from '../src/pro/workouts';
import { toLandmarks } from '../src/pro/figure';
import { defaultSettings } from '../src/core/storage';

const pound = WORKOUTS.find((w) => w.id === 'pound')!;
function run(d: RushDrill, seconds: number, reach: (t: number) => boolean) {
  for (let t = 0; t < seconds && !d.done; t += 1 / 30) {
    const fig = pound.demo(t, 'right');
    const pose = toLandmarks(fig, (p) => ({ x: 200 - p.x * 560, y: 760 - p.y * 560, v: 0.99 }));
    const ball = { x: 200 - fig.ball!.x * 560, y: 760 - fig.ball!.y * 560, r: 30, score: 0.9 };
    const btn = (d as any).btn;
    if (btn && reach(t)) for (const i of [15, 19]) pose[i] = { x: btn.p.x, y: btn.p.y, v: 0.99 };
    d.elapsed = t;
    d.update({ t: 1000 + t * 1000, dt: 1 / 30, pose, ball, w: 400, h: 800 });
  }
}

// Buttons appear at random; use the same sequence every run so results repeat.
beforeEach(() => { let n = 7; vi.spyOn(Math, 'random').mockImplementation(() => (n = (n * 16807) % 2147483647) / 2147483647); });
afterEach(() => { vi.restoreAllMocks(); });

describe('Dribble Rush', () => {
  it('speeds up every level', () => {
    expect(lifeForLevel(2)).toBeLessThan(lifeForLevel(1));
    expect(lifeForLevel(10)).toBeLessThan(lifeForLevel(5));
    expect(lifeForLevel(99)).toBe(650);
  });
  it('levels up every 5 hits and only ends on a miss', () => {
    const d = new RushDrill(defaultSettings(), 3);
    let hitting = true;
    run(d, 120, () => hitting && d.hits < 12);
    expect(d.hits).toBe(12);
    expect(d.level).toBe(3);
    expect(d.done).toBe(true); // stopped reaching after 12 hits -> next button expired
    expect(d.metrics().rushLevel).toBe(3);
    hitting = false;
  });
});
