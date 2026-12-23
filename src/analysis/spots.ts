import type { Ball, Frame, Pt } from '../core/types';
import { L, ankleMid, clamp, handTip, hipMid, legsVisible, mean, shoulderMid, shoulderWidth, std, torso, torsoVisible } from '../core/pose';
import { project, sided, type Move, type V3 } from '../pro/moves';
import { ActiveHand } from './hands';

/** Body proportions in body heights, matching the figure model. */
const TORSO = 0.29;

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
    const s = torso(p) / TORSO, first = !this.scale || snap;
    if (snap) this.shoulders = clamp(shoulderWidth(p) / s, 0.16, 0.3);
    // Leaning forward shortens the torso on camera but not the shoulders. Only shrink when both
    // got smaller together, which means the athlete stepped back.
    const kT = s / (this.scale || s), kS = shoulderWidth(p) / (this.shoulders * (this.scale || s));
    const rate = first ? 1 : kT > 0.95 || Math.abs(kT - kS) < 0.08 ? 0.03 : 0;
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

const near = (p: Pt, a: Pt, b: Pt, r: number) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const k = l ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l, 0, 1) : 0;
  return Math.hypot(a.x + dx * k - p.x, a.y + dy * k - p.y) < r;
};

export interface SpotEvent { index: 0 | 1 | 2; at: Pt; points: number; complete: boolean }
export const SPOT_POINTS = 10, MOVE_BONUS = 20;
/** Spot radius in body heights. */
export const SPOT_R = 0.08;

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
  constructor(public move: Move, public size = 1, public stepMs = 1800) { this.size = Math.min(size, move.maxSize ?? size); }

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

  get radius() { return SPOT_R * this.size * this.body.scale; }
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

    const r = this.radius * 1.15;
    if (this.next === 0) this.side = this.closerSide(point);

    const out: SpotEvent[] = [];
    const at = this.spots();
    // A fast ball can pass more than one spot between two frames.
    for (let n = 0; n < 3; n++) {
      const i = this.next;
      let hit = near(at[i], from, point, r);
      if (i === 1) {
        if (byHand) hit = false;
        // The ball vanished (too fast, or behind the body) and came back at spot 3: it went through.
        const lost = gap > (this.move.hidden ? 60 : 90) && gap < 700;
        if (!hit && b && lost && this.move.alternates && near(at[2], point, point, r)) hit = true;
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
