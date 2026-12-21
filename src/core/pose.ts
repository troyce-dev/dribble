import type { Pt, Hand } from './types';

/** MediaPipe BlazePose landmark indices. Left/right are the *athlete's* anatomical sides. */
export const L = {
  nose: 0, leftEye: 2, rightEye: 5, leftEar: 7, rightEar: 8,
  leftShoulder: 11, rightShoulder: 12, leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16, leftIndex: 19, rightIndex: 20,
  leftHip: 23, rightHip: 24, leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28, leftHeel: 29, rightHeel: 30, leftFoot: 31, rightFoot: 32,
} as const;

export const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [27, 29], [28, 30],
];

export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Interior angle at b (degrees) formed by a-b-c. */
export function angle(a: Pt, b: Pt, c: Pt): number {
  const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
  const d = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
  if (d === 0) return 180;
  return (Math.acos(clamp((v1x * v2x + v1y * v2y) / d, -1, 1)) * 180) / Math.PI;
}

export const vis = (p: Pt | undefined, min = 0.5) => !!p && (p.v ?? 1) >= min;

export function wrist(pose: Pt[], hand: Hand) { return pose[hand === 'left' ? L.leftWrist : L.rightWrist]; }
export function handTip(pose: Pt[], hand: Hand): Pt {
  const w = wrist(pose, hand), i = pose[hand === 'left' ? L.leftIndex : L.rightIndex];
  return i && vis(i, 0.3) ? mid(w, i) : w;
}
export const other = (h: Hand): Hand => (h === 'left' ? 'right' : 'left');

export function shoulderMid(p: Pt[]) { return mid(p[L.leftShoulder], p[L.rightShoulder]); }
export function hipMid(p: Pt[]) { return mid(p[L.leftHip], p[L.rightHip]); }
export function ankleMid(p: Pt[]) { return mid(p[L.leftAnkle], p[L.rightAnkle]); }
/** Shoulder-to-hip distance: a scale reference that is stable while dribbling. */
export function torso(p: Pt[]) { return Math.max(1, dist(shoulderMid(p), hipMid(p))); }
export function shoulderWidth(p: Pt[]) { return Math.max(1, dist(p[L.leftShoulder], p[L.rightShoulder])); }

export function kneeAngle(p: Pt[]) {
  return (angle(p[L.leftHip], p[L.leftKnee], p[L.leftAnkle]) + angle(p[L.rightHip], p[L.rightKnee], p[L.rightAnkle])) / 2;
}
export function elbowAngle(p: Pt[], hand: Hand) {
  return hand === 'left'
    ? angle(p[L.leftShoulder], p[L.leftElbow], p[L.leftWrist])
    : angle(p[L.rightShoulder], p[L.rightElbow], p[L.rightWrist]);
}

/** True when the core body (shoulders + hips) is confidently visible. */
export function torsoVisible(p: Pt[] | null): p is Pt[] {
  return !!p && [L.leftShoulder, L.rightShoulder, L.leftHip, L.rightHip].every((i) => vis(p[i], 0.5));
}
export function legsVisible(p: Pt[]) {
  return [L.leftKnee, L.rightKnee, L.leftAnkle, L.rightAnkle].every((i) => vis(p[i], 0.4));
}

/** Exponential moving average helper. */
export class Ema {
  value: number | null = null;
  constructor(public alpha: number) {}
  push(v: number) { this.value = this.value === null ? v : this.value + this.alpha * (v - this.value); return this.value; }
}

export function median(arr: number[]) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function mean(arr: number[]) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }
export function std(arr: number[]) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(mean(arr.map((v) => (v - m) ** 2)));
}
