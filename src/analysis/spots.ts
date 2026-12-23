import type { Ball, Frame, Pt } from '../core/types';
import { L, ankleMid, clamp, handTip, hipMid, legsVisible, mean, shoulderMid, shoulderWidth, std, torso, torsoVisible } from '../core/pose';
import { project, sided, type Move, type V3 } from '../pro/moves';
import { ActiveHand } from './hands';

/** Body proportions in body heights, matching the figure model. */
const TORSO = 0.29, SHOULDERS_MAX = 0.26;

/**
 * Follows where the athlete is, how big they appear and how far they have turned, so spots
 * defined around the body can be drawn on the screen.
 */
export class BodyFrame {
  x = 0; floorY = 0; scale = 0; yaw = 0;
  /** This athlete's shoulder width, measured while they face the camera. */
  private shoulders = 0.23;
  private sign = 0;

  get ready() { return this.scale > 0; }

  update(p: Pt[] | null, snap = false) {
    if (!torsoVisible(p) || !legsVisible(p)) return;
    // Bending over shortens the torso on camera; the shoulders then give the better size.
    const s = Math.max(torso(p) / TORSO, shoulderWidth(p) / SHOULDERS_MAX), first = !this.scale || snap;
    if (snap) this.shoulders = clamp(shoulderWidth(p) / s, 0.16, SHOULDERS_MAX);
    // Leaning forward shortens the torso on camera but not the shoulders. Only shrink when both
    // got smaller together, which means the athlete stepped back.
    const kT = s / (this.scale || s), kS = shoulderWidth(p) / (this.shoulders * (this.scale || s));
    const rate = first ? 1 : kT > 1.03 ? 0.08 : kT > 0.95 || Math.abs(kT - kS) < 0.08 ? 0.03 : 0;
    this.scale = first ? s : this.scale + (s - this.scale) * rate;
    const k = first ? 1 : 0.25;
    this.x += (hipMid(p).x - this.x) * k;
    // Ankles sit a little above the floor.
    this.floorY += (ankleMid(p).y + 0.04 * this.scale - this.floorY) * k;
    // Turning narrows the shoulders on screen; the nose shows which way.
    const c = clamp(shoulderWidth(p) / (this.shoulders * this.scale), 0, 1);
    const deg = (Math.acos(c) * 180) / Math.PI;
    // Small angles are mostly measurement noise: treat under 20 degrees as facing the camera.
    const raw = deg < 20 ? 0 : deg < 35 ? (deg - 20) * (35 / 15) : deg;
    this.sign += (Math.sign(p[L.nose].x - shoulderMid(p).x) - this.sign) * 0.1;
    const want = raw * (Math.PI / 180) * (this.sign < 0 ? -1 : 1);
    this.yaw += (want - this.yaw) * (first ? 1 : 0.1);
  }

  /** Body space (x = athlete's left) to the mirrored selfie screen. */
  toScreen(v: V3): Pt {
    const q = project(v, this.yaw);
    return { x: this.x - q.x * this.scale, y: this.floorY - q.y * this.scale };
  }
}

export interface Half { w: number; h: number }
/** Does the ball's path from `a` to `b` touch the zone around `p`? */
export function crosses(p: Pt, a: Pt, b: Pt, z: Half) {
  let t0 = 0, t1 = 1;
  for (const [s, d, c, r] of [[a.x, b.x - a.x, p.x, z.w], [a.y, b.y - a.y, p.y, z.h]]) {
    if (Math.abs(d) < 1e-6) { if (Math.abs(s - c) >= r) return false; continue; }
    const u = (c - r - s) / d, v = (c + r - s) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}

export interface SpotEvent { index: 0 | 1 | 2; at: Pt; points: number; complete: boolean }
export const SPOT_POINTS = 10, MOVE_BONUS = 20;
/** Half the width of a target square, in body heights. */
export const SPOT_R = 0.12;
/** Zones are as big as they can be without overlapping from this viewing angle: [half width, half height]. */
export function zoneSize(m: Move, yaw: number, size = 1): [number, number] {
  const q = m.spots.map((s) => project(s, yaw)), max = SPOT_R * size;
  // Where there is room, zones stretch: players differ most in how high and how far out they dribble.
  let w = max * 1.35, h = max * 1.35;
  for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
    const dx = Math.abs(q[a].x - q[b].x), dy = Math.abs(q[a].y - q[b].y);
    // Neighbours side by side limit the width; one above the other limits the height.
    if (dx >= dy) w = Math.min(w, Math.max(0.065, dx * 0.475)); else h = Math.min(h, Math.max(0.065, dy * 0.475));
  }
  return [w, h];
}

/** Scores one move: the ball has to visit spots 1, 2 and 3 in order. */
export class SpotTracker {
  body = new BodyFrame();
  /** Next spot to hit. */
  next: 0 | 1 | 2 = 0;
  /** Side the current rep started on (+1 = athlete's left). */
  side: 1 | -1 = 1;
  hits = 0; reps = 0; points = 0; streak = 0; bestStreak = 0;
  /** Reps begun but not finished in time, and when each clean rep finished. */
  misses = 0; repTimes: number[] = [];
  lastBallT = -Infinity;
  splitOk = true;
  private ball: Ball | null = null;
  private stepT = 0;
  private paidFirst = false;
  private hand = new ActiveHand();

  /** `stepMs`: time allowed between one spot and the next before the rep starts over. */
  constructor(public move: Move, public size = 1, public stepMs = 1800) {}

  /** Reps per second over the last few reps; drops back to 0 when the player stops. */
  speed(t: number) {
    const r = this.repTimes.slice(-5), last = r[r.length - 1];
    if (r.length < 2) return 0;
    const each = (last - r[0]) / (r.length - 1);
    return t - last > Math.max(1500, each * 2.5) ? 0 : 1000 / Math.max(each, t - last);
  }
  /** Share of started reps that were finished (0..100). */
  get accuracy() { const n = this.reps + this.misses; return n ? (100 * this.reps) / n : 0; }
  /** How even the rhythm is (0..100); null until there are enough reps. */
  get consistency() {
    const iv = this.repTimes.slice(1).map((v, i) => v - this.repTimes[i]);
    return iv.length < 3 ? null : Math.max(0, Math.min(100, 100 * (1 - std(iv) / mean(iv))));
  }

  /** Half the width and height of a zone on screen. */
  get half(): Half { const [w, h] = zoneSize(this.move, this.body.yaw * this.side, this.size), s = this.body.scale; return { w: w * s, h: h * s }; }
  spots(): Pt[] { return this.move.spots.map((s) => this.body.toScreen(sided(s, this.side))); }

  update(f: Frame): SpotEvent[] {
    this.body.update(f.pose);
    const active = this.hand.update(f);
    const p = f.pose;
    if (!this.body.ready || !p) return [];
    if (this.move.split) this.splitOk = this.isSplit(p);

    if (this.next && f.t - this.stepT > this.stepMs) { this.next = 0; this.streak = 0; this.misses++; }
    const prev = this.ball, gap = f.t - this.lastBallT;
    const b = f.ball;
    if (b) { this.ball = b; this.lastBallT = f.t; }
    // When the ball blurs out for a moment, the dribbling hand can still show where a rep starts or ends.
    let point: Pt | null = b;
    const byHand = !b && gap > 200 && gap < 1500 && !!active;
    if (byHand) { const h = handTip(p, active!); point = { x: h.x, y: h.y + 0.07 * this.body.scale }; }
    if (!point) return [];
    const from: Pt = b && prev && gap < 200 ? prev : point;

    // Touching the square with a good part of the ball counts, not only its exact centre.
    const pad = b ? Math.min(b.r, 0.08 * this.body.scale) * 0.4 : 0, r = { w: this.half.w + pad, h: this.half.h + pad };
    if (this.next === 0) this.side = this.closerSide(point);

    const out: SpotEvent[] = [];
    const at = this.spots();
    // A fast ball can pass more than one spot between two frames.
    for (let n = 0; n < 3; n++) {
      const i = this.next;
      let hit = crosses(at[i], from, point, r);
      if (i === 1) {
        if (byHand) hit = false;
        // The ball vanished (too fast, or behind the body) and came back at spot 3: it went through.
        const lost = gap > (this.move.hidden ? 60 : 90) && gap < 700;
        if (!hit && b && lost && this.move.alternates && crosses(at[2], point, point, r)) hit = true;
        if (this.move.split && !this.splitOk) hit = false;
      }
      if (!hit) break;
      out.push(this.score(f.t, i, at[i]));
      if (i === 2) break;
    }
    return out;
  }

  private score(t: number, i: 0 | 1 | 2, at: Pt): SpotEvent {
    let points = SPOT_POINTS;
    // Bouncing in place on spot 1 only pays once until the move continues.
    if (i === 0) { if (this.paidFirst) points = 0; this.paidFirst = true; } else this.paidFirst = false;
    if (points) this.hits++;
    const complete = i === 2;
    if (complete) { points += MOVE_BONUS; this.reps++; this.repTimes.push(t); this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); }
    this.points += points;
    this.next = ((i + 1) % 3) as 0 | 1 | 2;
    this.stepT = t;
    return { index: i, at, points, complete };
  }

  private closerSide(p: Pt): 1 | -1 {
    const d = (s: number) => { const q = this.body.toScreen(sided(this.move.spots[0], s)); return Math.hypot(q.x - p.x, q.y - p.y); };
    return d(1) <= d(-1) ? 1 : -1;
  }

  private isSplit(p: Pt[]) {
    const a = p[L.leftAnkle], b = p[L.rightAnkle], u = this.body.scale;
    return Math.abs(a.y - b.y) > 0.02 * u || Math.abs(a.x - b.x) > 0.4 * u;
  }
}
