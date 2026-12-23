import { describe, it, expect } from 'vitest';
import { defaultSettings, todaysChallenge } from '../src/core/storage';
import { PRESETS, ease, settingsForAge, youngest, type AgeGroup } from '../src/core/kids';
import { movePose, movesFor, yawFor } from '../src/pro/moves';
import { toLandmarks } from '../src/pro/figure';
import { SpotTracker } from '../src/analysis/spots';
import { SkillDrill } from '../src/drills/skill';
import { RushDrill, lifeForLevel } from '../src/drills/rush';
import { Court } from '../src/analysis/court';

const cfg = (ageGroup: AgeGroup) => ({ ...defaultSettings(), ...PRESETS[ageGroup], ageGroup });

/** Slow, wobbly reps with missed ball detections. Returns reps counted / reps performed. */
function wobbly(group: AgeGroup, slow: number, wob: number, miss: number) {
  const S = 400, place = (p: { x: number; y: number }) => ({ x: 200 - p.x * S, y: 700 - p.y * S });
  const trackers = new SkillDrill(20, cfg(group)).stages.map((s) => s.tr);
  let got = 0, did = 0;
  for (const tr of trackers) for (let s0 = 3; s0 < 9; s0++) {
    const m = tr.move, t2 = new SpotTracker(m, tr.size, tr.stepMs);
    let seed = s0 * 101; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    t2.body.update(toLandmarks(movePose(m, 0, 'right', 0, true), place), true);
    let off = { x: 0, y: 0 }, part = -1;
    for (let i = 0; i < 30 * 23; i++) {
      const t = i / 30, live = t > 3, mt = Math.max(0, t - 3) / slow, k = Math.floor((mt / m.period) * 3);
      if (k !== part) { part = k; off = { x: (R() * 2 - 1) * wob, y: (R() * 2 - 1) * wob }; }
      const fig = movePose(m, mt, 'right', yawFor(m, 'right'), !live), pose = toLandmarks(fig, place);
      if (!live) { t2.body.update(pose); continue; }
      const b = place({ x: fig.ball!.x + off.x, y: fig.ball!.y + off.y });
      t2.update({ t: 1000 + t * 1000, dt: 1 / 30, pose, ball: R() < miss ? null : { ...b, r: 26, score: 0.8 }, w: 400, h: 800 });
    }
    got += Math.min(t2.reps, Math.floor(20 / (m.period * slow))); did += Math.floor(20 / (m.period * slow));
  }
  return got / did;
}

describe('Kid Mode', () => {
  it('counts most of a slow, wobbly 7-year-old’s reps', () => {
    expect(wobbly('mini', 2.3, 0.12, 0.35)).toBeGreaterThan(0.85);
    expect(wobbly('mini', 3.5, 0.12, 0.35)).toBeGreaterThan(0.8);
  });
  it('counts most of a 10-year-old’s reps', () => { expect(wobbly('kid', 1.5, 0.07, 0.25)).toBeGreaterThan(0.9); });

  it('gives age 8 every skill with gentler timing', () => {
    expect(movesFor('eight')).toEqual(movesFor('kid'));
    expect(ease({ ageGroup: 'eight' }).stepMs).toBeGreaterThan(ease({ ageGroup: 'kid' }).stepMs);
    expect(youngest([cfg('kid'), cfg('eight')])).toBe('eight');
    expect(todaysChallenge(new Date(2026, 0, 5), 'eight').id).toBe(todaysChallenge(new Date(2026, 0, 5), 'kid').id);
  });

  it('picks moves and presets by age', () => {
    expect(movesFor('mini').map((m) => m.id)).toEqual(['pound', 'crossover', 'insideout']);
    expect(movesFor('kid')).toHaveLength(5);
    expect(settingsForAge('mini', defaultSettings())).toMatchObject({ heightIn: 48, hoopFt: 8, difficulty: 'rookie' });
    expect(settingsForAge('mini', { ...defaultSettings(), heightIn: 45 }).heightIn).toBe(45);
    expect(youngest([cfg('adult'), cfg('mini')])).toBe('mini');
    for (let d = 1; d < 15; d++) expect(todaysChallenge(new Date(2026, 0, d), 'mini').id).toMatch(/^m-/);
  });
  it('keeps mixed-age head-to-head stages in step', () => {
    const intro = ease({ ageGroup: 'mini' }).intro;
    const [a, b] = [cfg('mini'), cfg('adult')].map((c) => new SkillDrill(15, c, movesFor('mini'), intro));
    expect(a.duration).toBe(b.duration);
  });

  it('gives kids three lives and more time in Dribble Rush', () => {
    const misses = (c: ReturnType<typeof cfg>) => {
      const d = new RushDrill(c); let n = 0;
      const m = movesFor('mini')[0];
      for (let t = 0; t < 90 && !d.done; t += 1 / 30) {
        const fig = movePose(m, t, 'right', 0), at = (p: { x: number; y: number }) => ({ x: 200 - p.x * 560, y: 760 - p.y * 560 });
        const pose = toLandmarks(fig, at), before = d.lives;
        const btn = (d as any).btn; // stand well clear of the button so it is always missed
        if (btn) for (const i of [15, 16, 19, 20]) pose[i] = { x: btn.p.x > 200 ? 0 : 400, y: 700, v: 0.99 };
        d.elapsed = t; d.update({ t: 1000 + t * 1000, dt: 1 / 30, pose, ball: { ...at(fig.ball!), r: 30, score: 0.9 }, w: 400, h: 800 });
        if (d.lives < before) n++;
      }
      return d.done ? n : -1;
    };
    expect(misses(cfg('mini'))).toBe(3);
    expect(misses(cfg('adult'))).toBe(1);
    expect(lifeForLevel(1, cfg('mini'))).toBeGreaterThan(lifeForLevel(1, cfg('kid')));
    expect(lifeForLevel(1, cfg('adult'))).toBe(3000);
  });

  it('uses the hoop height for court distance', () => {
    // Same hoop 20 ft away, seen by a camera at 5 ft with f = 800 px.
    for (const rim of [8, 10]) {
      const y = (hgt: number) => 400 - (800 * (hgt - 5)) / 20;
      expect(new Court({ x: 640, y: y(rim) }, { x: 640, y: y(0) }, { x: 640, y: 400 }, 800, 5, rim).zHoop).toBeCloseTo(20, 5);
    }
  });
});
