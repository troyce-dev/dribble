import { describe, it, expect } from 'vitest';
import { defaultSettings } from '../src/core/storage';
import { SkillDrill } from '../src/drills/skill';
import { HeadToHeadDrill } from '../src/drills/h2h';
import { ProDrill } from '../src/drills/pro';
import { ShootingDrill } from '../src/drills/shooting';
import { movesFor, project } from '../src/pro/moves';
import { repGoal, stars } from '../src/drills/skill';
import { SpotTracker, crosses, zoneSize } from '../src/analysis/spots';
import { components } from '../src/core/ball';

const cfg = defaultSettings();
describe('Time choices and intros', () => {
  it('gives each move its own length', () => {
    const d = new SkillDrill([15, 30, 60, 20, 45], cfg);
    expect(d.duration).toBe(170 + 5 * 6);
    const at = (t: number) => { d.elapsed = t; return [d.index, d.stageT]; };
    expect(at(0)).toEqual([0, -6]);
    expect(at(20.9)[0]).toBe(0);
    expect(at(21)).toEqual([1, -6]);
    expect(at(57)).toEqual([2, -6]);
    expect(at(999)[0]).toBe(4);
  });
  it('skips the intro without shortening the work', () => {
    const d = new SkillDrill(30, cfg);
    expect(d.buttons()).toHaveLength(0);
    d.elapsed = 2;
    d.buttons()[0].onClick();
    expect(d.stageT).toBe(0);
    expect(d.duration).toBe(5 * 36 - 4);
    expect(d.buttons()).toHaveLength(0);
    d.elapsed = 31.9; expect(d.index).toBe(0);
    d.elapsed = 33; expect(d.index).toBe(1); expect(d.canSkip).toBe(true);
    expect(new SkillDrill(30, { ...cfg, skipIntros: true }).duration).toBe(5 * 33);
  });
  it('skips for both players in a head-to-head', () => {
    const d = new HeadToHeadDrill((c) => new SkillDrill(15, c, movesFor('adult'), 6), [cfg, cfg], ['A', 'B']);
    d.elapsed = 2; d.subs.forEach((s) => (s.elapsed = 2));
    d.buttons()[0].onClick();
    expect(d.subs.map((s) => (s as SkillDrill).stageT)).toEqual([0, 0]);
    expect(d.duration).toBe(5 * 21 - 4);
  });
  it('uses the chosen length for pro workouts and shooting', () => {
    expect(new ProDrill('pound', cfg, 120).duration).toBe(120);
    expect(new ProDrill('pound', cfg).duration).toBe(30);
    expect(new ShootingDrill('free', cfg, 600).duration).toBe(600);
    expect(new ShootingDrill('free', cfg, 0).duration).toBeNull();
    expect(new ShootingDrill('timed2', cfg, 600).duration).toBe(120);
  });
});
it('groups touching cells into blobs', () => {
  const m = new Uint8Array(400);
  for (let y = 2; y < 6; y++) for (let x = 3; x < 7; x++) m[y * 20 + x] = 1;
  for (let x = 12; x < 20; x++) m[15 * 20 + x] = 1;
  expect(components(m, 20)).toEqual([{ x: 4.5, y: 3.5, n: 16, fill: 1 }, { x: 15.5, y: 15, n: 8, fill: 1 }]);
});

describe('Rep goals and scores', () => {
  it('scales goals with time, age and level', () => {
    const m = movesFor('adult')[1];
    expect(repGoal(m, 60, cfg)).toBeGreaterThan(repGoal(m, 20, cfg));
    expect(repGoal(m, 30, { ...cfg, ageGroup: 'eight' })).toBeLessThan(repGoal(m, 30, { ...cfg, ageGroup: 'kid' }));
    expect(repGoal(m, 30, { ...cfg, difficulty: 'elite' })).toBeGreaterThan(repGoal(m, 30, cfg));
    expect([0, 4, 7, 10, 18].map((r) => stars(r, 10))).toEqual([0, 1, 2, 3, 3]);
  });
  it('measures speed, accuracy and consistency', () => {
    const t = new SpotTracker(movesFor('adult')[1]);
    expect(t.speed(0)).toBe(0); expect(t.consistency).toBeNull();
    t.repTimes = [0, 1000, 2000, 3000, 4000]; t.reps = 5; t.misses = 5;
    expect(t.speed(4000)).toBe(1); expect(t.speed(9000)).toBe(0);
    expect(t.accuracy).toBe(50); expect(t.consistency).toBe(100);
  });
});

describe('Target zones', () => {
  it('never overlap, at any size or angle used', () => {
    for (const m of [...movesFor('adult'), ...movesFor('mini')]) for (const yaw of [0, 0.4, 0.9]) for (const size of [0.85, 1, 1.5]) {
      const [w, h] = zoneSize(m, yaw, size), q = m.spots.map((s) => project(s, yaw));
      for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
        const dx = Math.abs(q[a].x - q[b].x), dy = Math.abs(q[a].y - q[b].y);
        if (Math.max(dx, dy) >= 0.14) expect(dx >= 2 * w || dy >= 2 * h, `${m.id} ${yaw} ${size}`).toBe(true);
      }
    }
  });
  it('catches a ball that crosses a zone between two frames', () => {
    const z = { w: 10, h: 10 }, p = { x: 0, y: 0 };
    expect(crosses(p, { x: -50, y: 0 }, { x: 50, y: 5 }, z)).toBe(true);
    expect(crosses(p, { x: 9, y: 9 }, { x: 9, y: 9 }, z)).toBe(true); // corners count
    expect(crosses(p, { x: -50, y: 20 }, { x: 50, y: 20 }, z)).toBe(false);
  });
});
