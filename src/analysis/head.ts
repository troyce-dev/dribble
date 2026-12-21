import type { Pt } from '../core/types';
import { L, median, mid, shoulderWidth, vis } from '../core/pose';

/**
 * Detects when the athlete drops their eyes to the ball. The nose moves down relative to
 * the ears when the head tilts forward; we compare against a baseline captured while the
 * athlete looks at the screen during the countdown.
 */
export class HeadTracker {
  private samples: number[] = [];
  baseline: number | null = null;
  upFrames = 0;
  totalFrames = 0;
  down = false;
  private downSince = 0;

  ratio(p: Pt[]): number | null {
    const n = p[L.nose], le = p[L.leftEar], re = p[L.rightEar];
    if (!vis(n, 0.5) || !(vis(le, 0.3) || vis(re, 0.3))) return null;
    const ear = vis(le, 0.3) && vis(re, 0.3) ? mid(le, re) : vis(le, 0.3) ? le : re;
    return (n.y - ear.y) / shoulderWidth(p);
  }

  calibrate(p: Pt[] | null) {
    if (!p) return;
    const r = this.ratio(p);
    if (r !== null) this.samples.push(r);
    if (this.samples.length > 90) this.samples.shift();
    this.baseline = median(this.samples);
  }

  /** Returns true while the eyes are up. `t` in ms. */
  update(p: Pt[] | null, t: number): boolean {
    if (!p) return !this.down;
    const r = this.ratio(p);
    if (r === null) return !this.down;
    if (this.baseline === null) this.baseline = r;
    const isDown = r > this.baseline + 0.2;
    if (isDown && !this.down) { this.downSince = this.downSince || t; if (t - this.downSince > 250) this.down = true; }
    if (!isDown) { this.downSince = 0; this.down = false; }
    this.totalFrames++;
    if (!this.down) this.upFrames++;
    return !this.down;
  }

  get pct() { return this.totalFrames ? (100 * this.upFrames) / this.totalFrames : 100; }
}
