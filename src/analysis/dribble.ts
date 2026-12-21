import type { Frame, Hand } from '../core/types';
import { CycleCounter } from './cycles';
import { L, torso, torsoVisible, wrist } from '../core/pose';

/**
 * Counts dribbles. Uses the tracked ball when the detector can see it, and falls back
 * to the dribbling hand's pumping motion (the ball is often motion-blurred up close).
 */
export class DribbleTracker {
  private ballCounter = new CycleCounter(0.22, 140);
  private wristCounter = new CycleCounter(0.1, 140);
  private lastBallT = -Infinity;
  count = 0;
  lastDribbleT = -Infinity;
  times: number[] = [];
  /** Ball x position at each counted dribble, for crossover detection. */
  lastBallX: number | null = null;

  constructor(public hand: Hand | 'any' = 'any') {}

  update(f: Frame): boolean {
    const p = f.pose;
    if (!torsoVisible(p)) return false;
    const scale = torso(p);
    let inc = false;
    const shoulderY = Math.min(p[L.leftShoulder].y, p[L.rightShoulder].y);
    if (f.ball && f.ball.y > shoulderY) {
      this.lastBallT = f.t;
      this.lastBallX = f.ball.x;
      inc = this.ballCounter.push(f.ball.y, scale, f.t);
    }
    // Wrist fallback: pick the requested hand, or whichever wrist is lower (the one dribbling).
    let h: Hand;
    if (this.hand === 'any') h = p[L.leftWrist].y > p[L.rightWrist].y ? 'left' : 'right';
    else h = this.hand;
    const w = wrist(p, h);
    const wInc = this.wristCounter.push(w.y, scale, f.t);
    if (f.t - this.lastBallT > 350) inc = wInc;
    if (inc && f.t - this.lastDribbleT > 140) {
      this.count++;
      this.lastDribbleT = f.t;
      this.times.push(f.t);
      if (this.times.length > 200) this.times.shift();
      return true;
    }
    return false;
  }

  isDribbling(now: number, gapMs = 1600) { return now - this.lastDribbleT < gapMs; }
  rate(now: number, windowMs = 5000) {
    const n = this.times.filter((x) => now - x <= windowMs).length;
    return (n * 60000) / windowMs;
  }
}
