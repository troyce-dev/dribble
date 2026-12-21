import type { Pt } from '../core/types';
import { ankleMid, legsVisible, median, torso } from '../core/pose';

export interface JumpEvent { t: number; heightPx: number; baselineY: number }

/** Detects vertical jumps from ankle height relative to a rolling standing baseline. */
export class JumpDetector {
  private hist: number[] = [];
  baseline: number | null = null;
  airborne = false;
  private peak = Infinity;
  takeoffT = 0;
  jumps: JumpEvent[] = [];

  update(p: Pt[] | null, t: number): JumpEvent | null {
    if (!p || !legsVisible(p)) return null;
    const y = ankleMid(p).y;
    const thr = 0.12 * torso(p);
    if (!this.airborne) {
      this.hist.push(y);
      if (this.hist.length > 45) this.hist.shift();
      this.baseline = median(this.hist);
      if (this.hist.length > 8 && this.baseline - y > thr) {
        this.airborne = true;
        this.peak = y;
        this.takeoffT = t;
      }
      return null;
    }
    this.peak = Math.min(this.peak, y);
    if (this.baseline !== null && this.baseline - y < thr * 0.5) {
      this.airborne = false;
      if (t - this.takeoffT < 120) return null;
      const ev = { t, heightPx: this.baseline - this.peak, baselineY: this.baseline };
      this.jumps.push(ev);
      return ev;
    }
    if (t - this.takeoffT > 1500) this.airborne = false; // lost track, reset
    return null;
  }

  /** Height of the current jump so far (px), or 0. */
  current(): number { return this.airborne && this.baseline !== null ? this.baseline - this.peak : 0; }
}
