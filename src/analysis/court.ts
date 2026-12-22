import type { Pt } from '../core/types';

export const G = 32.174; // ft/s^2
export const RIM_HEIGHT = 10;
export const RIM_DIAMETER = 1.5; // ft (18 in)

/**
 * Single-view court geometry. With the camera at a known height and two taps
 * (rim centre + the floor directly beneath it) we recover the horizon line and the
 * hoop's depth, which lets us map any floor point (the shooter's feet) to court feet and
 * any ball pixel at a known depth to a height in feet.
 *
 * All pixel quantities are in the same screen space; `c` is the principal point and
 * `f` the focal length in that space.
 */
export class Court {
  readonly horizonY: number;
  readonly zHoop: number;
  readonly xHoop: number;

  constructor(
    public rim: Pt,
    public floor: Pt,
    public c: Pt,
    public f: number,
    public camHeight = 5,
    public rimHeight = RIM_HEIGHT,
  ) {
    const k = Math.max(1, floor.y - rim.y) / rimHeight; // px per ft at hoop depth = f / zHoop
    this.horizonY = floor.y - camHeight * k;
    this.zHoop = f / k;
    this.xHoop = ((rim.x - c.x) * this.zHoop) / f;
  }

  /** Pixels per foot at the hoop's depth. */
  get pxPerFtHoop() { return this.f / this.zHoop; }
  get rimRadiusPx() { return (RIM_DIAMETER / 2) * this.pxPerFtHoop; }

  /** Camera-space X/Z (ft) of a floor pixel. Null when above the horizon. */
  floorToCam(p: Pt): { X: number; Z: number } | null {
    const dy = p.y - this.horizonY;
    if (dy < 2) return null;
    const Z = (this.f * this.camHeight) / dy;
    return { X: ((p.x - this.c.x) * Z) / this.f, Z };
  }

  /** Court coordinates (ft) relative to the hoop: x lateral, y = distance out toward the camera. */
  floorToCourt(p: Pt): { x: number; y: number } | null {
    const cam = this.floorToCam(p);
    if (!cam) return null;
    return { x: cam.X - this.xHoop, y: this.zHoop - cam.Z };
  }

  /** Projects a point at height h (ft) straight down to its floor contact (e.g. ankles ≈ 0.28 ft up). */
  dropToFloor(p: Pt, h = 0.28): Pt {
    const dy = p.y - this.horizonY;
    // Same X/Z as the floor contact, so x is unchanged; only y moves.
    return { x: p.x, y: this.horizonY + (dy * this.camHeight) / (this.camHeight - h) };
  }

  /** Pixels per foot for objects standing at the depth of floor pixel y. */
  pxPerFtAtFloorY(y: number) { return Math.max(0.1, (y - this.horizonY) / this.camHeight); }

  /** World height (ft) of an image point known to be at depth Z (ft). */
  heightAt(y: number, Z: number) { return this.camHeight + ((this.horizonY - y) * Z) / this.f; }
}

/** Focal length (px) from the long-side field of view. iPhone/iPad wide cameras are ≈ 66–70°. */
export function focalFromFov(longSidePx: number, fovDeg = 67) {
  return longSidePx / 2 / Math.tan(((fovDeg / 2) * Math.PI) / 180);
}

export interface FlightPt { t: number; x: number; y: number } // t in seconds

export interface FlightMetrics {
  releaseAngle: number;
  releaseSpeedMph: number;
  apexFt: number;
  arcFt: number;
  entryAngle: number;
  releaseHeightFt: number;
  horizontalFt: number;
}

/**
 * Reconstructs the 3-D flight from 2-D ball positions. Because horizontal velocity is
 * constant in projectile motion, depth moves linearly from the shooter (start) to the hoop
 * (at time tHoop). Each pixel then gives a height; a least-squares fit with gravity fixed
 * yields release velocity, angle and apex.
 */
export function analyzeFlight(
  court: Court,
  pts: FlightPt[],
  shooter: { X: number; Z: number },
  tRelease: number,
  tHoop: number,
): FlightMetrics | null {
  if (pts.length < 4 || tHoop - tRelease < 0.25) return null;
  const T = tHoop - tRelease;
  const dX = court.xHoop - shooter.X, dZ = court.zHoop - shooter.Z;
  const horiz = Math.hypot(dX, dZ);
  if (horiz < 2) return null;
  // Fit H(τ) + g/2 τ² = a + bτ
  let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of pts) {
    const tau = p.t - tRelease;
    const s = tau / T;
    const Z = shooter.Z + dZ * s;
    if (Z <= 0.5) continue;
    const H = court.heightAt(p.y, Z);
    const yv = H + 0.5 * G * tau * tau;
    n++; sx += tau; sy += yv; sxx += tau * tau; sxy += tau * yv;
  }
  if (n < 4) return null;
  const den = n * sxx - sx * sx;
  if (Math.abs(den) < 1e-9) return null;
  const b = (n * sxy - sx * sy) / den;
  const a = (sy - b * sx) / n;
  const vh = horiz / T;
  const vv = b;
  const deg = (r: number) => (r * 180) / Math.PI;
  const apex = a + (vv > 0 ? (vv * vv) / (2 * G) : 0);
  const vEntry = vv - G * T;
  return {
    releaseAngle: deg(Math.atan2(vv, vh)),
    releaseSpeedMph: Math.hypot(vv, vh) * 0.681818,
    apexFt: apex,
    arcFt: apex - court.rimHeight,
    entryAngle: deg(Math.atan2(-vEntry, vh)),
    releaseHeightFt: a,
    horizontalFt: horiz,
  };
}
