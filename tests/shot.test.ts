import { describe, it, expect } from 'vitest';
import { Court, G, focalFromFov } from '../src/analysis/court';
import { ShotTracker } from '../src/analysis/shot';
import type { Pt } from '../src/core/types';

const f = focalFromFov(1280);
const c = { x: 640, y: 360 };
const proj = (X: number, H: number, Z: number) => ({ x: c.x + (f * X) / Z, y: c.y - (f * (H - 5)) / Z });
const zh = 30;
const court = new Court(proj(0, 10, zh), proj(0, 0, zh), c, f, 5);

function pose(X: number, Z: number, wrist: Pt, lift = 0): Pt[] {
  const p: Pt[] = Array.from({ length: 33 }, () => ({ ...proj(X, 5.6 + lift, Z), v: 0.99 }));
  const set = (i: number, dx: number, H: number) => { p[i] = { ...proj(X + dx, H + lift, Z), v: 0.99 }; };
  set(11, -0.7, 5); set(12, 0.7, 5); set(23, -0.5, 3.2); set(24, 0.5, 3.2);
  set(25, -0.5, 1.7); set(26, 0.5, 1.7); set(27, -0.5, 0.25); set(28, 0.5, 0.25);
  set(0, 0, 5.6);
  p[15] = { ...wrist, v: 0.99 }; p[16] = { ...wrist, v: 0.99 };
  return p;
}

function simulate(spot: { x: number; d: number }, angleDeg: number, err: { x: number; z: number }) {
  const tr = new ShotTracker(() => court);
  const Xp = spot.x, Zp = zh - spot.d;
  const rel = { X: Xp, H: 8.3, Z: Zp };
  const tgt = { X: err.x, Z: zh + err.z };
  const D = Math.hypot(tgt.X - rel.X, tgt.Z - rel.Z);
  const th = (angleDeg * Math.PI) / 180, dh = 10 - rel.H;
  const v = Math.sqrt((G * D * D) / (2 * Math.cos(th) ** 2 * (D * Math.tan(th) - dh)));
  const vh = v * Math.cos(th), vv = v * Math.sin(th);
  const dx = (tgt.X - rel.X) / D, dz = (tgt.Z - rel.Z) / D;
  const T = D / vh;
  const events = [];
  const dt = 1000 / 60;
  let t = 1000;
  // 1.2 s holding the ball, the last 0.4 s lifting it overhead, small jump
  for (let i = 0; i < 72; i++, t += dt) {
    const k = Math.max(0, (i - 48) / 24);
    const lift = k * 0.4;
    const ball = proj(Xp, 4 + k * 4.3, Zp);
    const ev = tr.update(t, { ...ball, r: (f * 0.39) / Zp, score: 0.8 }, pose(Xp, Zp, ball, lift), 0.003);
    if (ev) events.push(ev);
  }
  for (let tau = 0; tau < T + 1.5; tau += dt / 1000, t += dt) {
    let X = rel.X + dx * vh * tau, Z = rel.Z + dz * vh * tau, H = rel.H + vv * tau - 0.5 * G * tau * tau;
    let net = 0.003;
    if (tau > T) {
      const s = tau - T, ve = vv - G * T;
      if (Math.hypot(err.x, err.z) < 0.4) { X = tgt.X; Z = tgt.Z; H = 10 + ve * s - 0.5 * G * s * s; if (s < 0.4) net = 0.1; }
      else { X = tgt.X + err.x * 5 * s; Z = tgt.Z - 3 * s; H = 10 + 8 * s - 0.5 * G * s * s; }
    }
    H = Math.max(0.4, H);
    const b = proj(X, H, Z);
    const ev = tr.update(t, { ...b, r: (f * 0.39) / Z, score: 0.8 }, pose(Xp, Zp, proj(Xp, 8.6, Zp)), net);
    if (ev) events.push(ev);
  }
  for (let i = 0; i < 260; i++, t += dt) { const ev = tr.update(t, null, null, 0.003); if (ev) events.push(ev); }
  return events;
}

describe('ShotTracker', () => {
  it('detects a make with correct release angle and floor spot', () => {
    const ev = simulate({ x: -6, d: 15 }, 50, { x: 0.05, z: 0.05 });
    expect(ev).toHaveLength(1);
    expect(ev[0].made).toBe(true);
    expect(ev[0].metrics).not.toBeNull();
    expect(ev[0].metrics!.releaseAngle).toBeGreaterThan(45);
    expect(ev[0].metrics!.releaseAngle).toBeLessThan(56);
    expect(Math.abs(ev[0].spot!.x + 6)).toBeLessThan(0.3);
    expect(Math.abs(ev[0].spot!.y - 15)).toBeLessThan(0.3);
  });

  it('detects a miss off the rim', () => {
    const ev = simulate({ x: 4, d: 12 }, 48, { x: 0.9, z: -0.3 });
    expect(ev).toHaveLength(1);
    expect(ev[0].made).toBe(false);
  });

  it('handles a deep three', () => {
    const ev = simulate({ x: 10, d: 21 }, 47, { x: 0, z: 0.1 });
    expect(ev).toHaveLength(1);
    expect(ev[0].made).toBe(true);
    expect(Math.hypot(ev[0].spot!.x, ev[0].spot!.y)).toBeGreaterThan(19.75);
  });
});
