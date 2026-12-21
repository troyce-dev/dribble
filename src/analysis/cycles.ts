/**
 * Hysteresis-based cycle counter. Feed it a vertical signal (screen y, larger = lower);
 * every time the signal bottoms out and rebounds by more than `minAmp * scale`,
 * one cycle (e.g. a dribble) is counted.
 */
export class CycleCounter {
  count = 0;
  lastT = -Infinity;
  times: number[] = [];
  private state: 'down' | 'up' = 'down';
  private ext: number | null = null;

  constructor(public minAmp = 0.12, public minPeriodMs = 140) {}

  push(y: number, scale: number, t: number): boolean {
    const thr = this.minAmp * scale;
    if (this.ext === null) { this.ext = y; return false; }
    if (this.state === 'down') {
      if (y > this.ext) this.ext = y;
      else if (this.ext - y > thr) {
        this.state = 'up';
        this.ext = y;
        if (t - this.lastT >= this.minPeriodMs) {
          this.count++;
          this.lastT = t;
          this.times.push(t);
          if (this.times.length > 64) this.times.shift();
          return true;
        }
      }
    } else {
      if (y < this.ext) this.ext = y;
      else if (y - this.ext > thr) { this.state = 'down'; this.ext = y; }
    }
    return false;
  }

  /** Cycles per minute over the trailing window. */
  rate(now: number, windowMs = 5000) {
    const n = this.times.filter((x) => now - x <= windowMs).length;
    return (n * 60000) / windowMs;
  }

  /** Coefficient of variation of the recent intervals (0 = metronome-steady). */
  rhythmVariation(): number {
    const ts = this.times.slice(-20);
    if (ts.length < 4) return 1;
    const iv = ts.slice(1).map((v, i) => v - ts[i]).filter((v) => v < 1500);
    if (iv.length < 3) return 1;
    const m = iv.reduce((a, b) => a + b, 0) / iv.length;
    const sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) ** 2, 0) / iv.length);
    return sd / m;
  }
}
