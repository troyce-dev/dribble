import type { Frame, Hand } from '../core/types';
import { L, hipMid, legsVisible, shoulderWidth, torso, torsoVisible } from '../core/pose';

/**
 * Works out which hand is dribbling. When the ball is visible, it's the wrist closest to the
 * ball horizontally; otherwise it's the wrist that is pumping up and down the most.
 */
export class ActiveHand {
  hand: Hand | null = null;
  switches = 0;
  switchTimes: number[] = [];
  private hist: { t: number; l: number; r: number }[] = [];
  private cand: Hand | null = null;
  private candT = 0;

  update(f: Frame): Hand | null {
    const p = f.pose;
    if (!torsoVisible(p)) return this.hand;
    const tor = torso(p);
    const lw = p[L.leftWrist], rw = p[L.rightWrist];
    this.hist.push({ t: f.t, l: lw.y / tor, r: rw.y / tor });
    while (this.hist.length && f.t - this.hist[0].t > 600) this.hist.shift();
    let eL = 0, eR = 0;
    for (let i = 1; i < this.hist.length; i++) { eL += Math.abs(this.hist[i].l - this.hist[i - 1].l); eR += Math.abs(this.hist[i].r - this.hist[i - 1].r); }

    let c: Hand | null = null;
    const shY = Math.min(p[L.leftShoulder].y, p[L.rightShoulder].y);
    if (f.ball && f.ball.y > shY) {
      const dl = Math.abs(f.ball.x - lw.x), dr = Math.abs(f.ball.x - rw.x);
      if (Math.min(dl, dr) < tor * 0.9) c = dl < dr ? 'left' : 'right';
    }
    if (!c) {
      if (eL > eR * 1.5 && eL > 0.25) c = 'left';
      else if (eR > eL * 1.5 && eR > 0.25) c = 'right';
      else {
        const hip = hipMid(p);
        if (lw.y > hip.y && rw.y < hip.y) c = 'left';
        else if (rw.y > hip.y && lw.y < hip.y) c = 'right';
      }
    }
    if (c && c !== this.hand) {
      if (c === this.cand) {
        if (f.t - this.candT > 140) {
          if (this.hand) { this.switches++; this.switchTimes.push(f.t); }
          this.hand = c; this.cand = null;
        }
      } else { this.cand = c; this.candT = f.t; }
    } else if (c === this.hand) this.cand = null;
    return this.hand;
  }
}

/**
 * Between-the-legs detector. A between-the-legs dribble is the ball (or the dribbling hand)
 * switching sides of the body, low, while the athlete is in a split / wide stance.
 * `intervals` are the times between consecutive between-the-legs dribbles.
 */
export class BetweenLegsDetector {
  times: number[] = [];
  intervals: number[] = [];
  private hand = new ActiveHand();
  private lastSide: -1 | 0 | 1 = 0;
  private lastSideT = 0;
  private lastEvt = -Infinity;
  stance = false;

  /** Returns the interval (s) since the previous one, 0 for the first, or null. */
  update(f: Frame): number | null {
    const p = f.pose;
    if (!torsoVisible(p) || !legsVisible(p)) { this.hand.update(f); return null; }
    const tor = torso(p), hip = hipMid(p);
    const la = p[L.leftAnkle], ra = p[L.rightAnkle];
    // Split stance: one foot ahead of the other (lower on screen), or a very wide base.
    this.stance = Math.abs(la.y - ra.y) > 0.07 * tor || Math.abs(la.x - ra.x) / shoulderWidth(p) > 1.8;
    const h = this.hand.update(f);
    let side: -1 | 0 | 1 = 0;
    if (f.ball && f.ball.y > hip.y + 0.2 * tor) side = f.ball.x < hip.x ? -1 : 1;
    else if (h) {
      const w = p[h === 'left' ? L.leftWrist : L.rightWrist];
      if (w.y > hip.y) side = w.x < hip.x ? -1 : 1;
    }
    if (!side) return null;
    let out: number | null = null;
    if (this.lastSide && side !== this.lastSide && this.stance && f.t - this.lastSideT < 900 && f.t - this.lastEvt > 300) {
      out = this.times.length ? (f.t - this.lastEvt) / 1000 : 0;
      if (out > 0 && out < 4) this.intervals.push(out);
      this.times.push(f.t);
      this.lastEvt = f.t;
    }
    this.lastSide = side; this.lastSideT = f.t;
    return out;
  }
}
