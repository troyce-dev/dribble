import { describe, it, expect } from 'vitest';
import { Court, analyzeFlight, G, focalFromFov } from '../src/analysis/court';

// Pinhole projection for a level camera at height 5 ft.
const f = focalFromFov(1280);
const c = { x: 360, y: 640 };
const proj = (X: number, H: number, Z: number) => ({ x: c.x + (f * X) / Z, y: c.y - (f * (H - 5)) / Z });

describe('Court geometry', () => {
  const zHoop = 28, xHoop = 1.5;
  const court = new Court(proj(xHoop, 10, zHoop), proj(xHoop, 0, zHoop), c, f, 5);

  it('recovers hoop depth and horizon', () => {
    expect(court.zHoop).toBeCloseTo(zHoop, 3);
    expect(court.xHoop).toBeCloseTo(xHoop, 3);
    expect(court.horizonY).toBeCloseTo(c.y, 3);
  });

  it('maps floor points to court feet', () => {
    const spot = court.floorToCourt(proj(xHoop - 4, 0, zHoop - 15))!;
    expect(spot.x).toBeCloseTo(-4, 2);
    expect(spot.y).toBeCloseTo(15, 2);
  });

  it('reconstructs release angle, speed and arc from a 2-D track', () => {
    const shooter = { X: xHoop + 3, Z: zHoop - 16 };
    const angle = 52, speed = 27; // ft/s
    const h0 = 8;
    const vh = speed * Math.cos((angle * Math.PI) / 180), vv = speed * Math.sin((angle * Math.PI) / 180);
    const dX = xHoop - shooter.X, dZ = zHoop - shooter.Z;
    const D = Math.hypot(dX, dZ);
    const T = D / vh;
    const pts = [];
    for (let t = 0; t <= T; t += 1 / 30) {
      const s = t / T;
      const H = h0 + vv * t - 0.5 * G * t * t;
      const p = proj(shooter.X + dX * s, H, shooter.Z + dZ * s);
      pts.push({ t: 10 + t, x: p.x, y: p.y });
    }
    const m = analyzeFlight(court, pts, shooter, 10, 10 + T)!;
    expect(m.releaseAngle).toBeCloseTo(angle, 0);
    expect(m.releaseSpeedMph).toBeCloseTo(speed * 0.681818, 0);
    expect(m.releaseHeightFt).toBeCloseTo(h0, 1);
    const apex = h0 + (vv * vv) / (2 * G);
    expect(m.arcFt).toBeCloseTo(apex - 10, 1);
  });
});
