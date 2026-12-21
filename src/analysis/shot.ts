import type { Ball, Pt } from '../core/types';
import { L, ankleMid, legsVisible, median, torso, torsoVisible, vis } from '../core/pose';
import { Court, analyzeFlight, type FlightMetrics, type FlightPt } from './court';

export interface ShotEvent {
  made: boolean;
  reason: 'swish' | 'through' | 'net' | 'rim-out' | 'short' | 'long' | 'airball';
  tRelease: number; // ms
  tEnd: number;
  spot: { x: number; y: number } | null;
  metrics: FlightMetrics | null;
  jumpIn: number | null;
  path: Pt[];
}

interface TrackPt { t: number; x: number; y: number; r: number; hand: boolean }

/**
 * Shot state machine. Watches the ball leave the shooter's hands, rise, and arrive at the
 * rim; decides make/miss from the rim-plane crossing, the ball's path below the rim, and
 * net motion (a strong cue when the ball is too small or occluded at the hoop).
 */
export class ShotTracker {
  private track: TrackPt[] = [];
  private ankleHist: { t: number; y: number; x: number }[] = [];
  private state: 'idle' | 'flight' | 'resolving' = 'idle';
  private flight: TrackPt[] = [];
  private tRelease = 0;
  private nearRim = false;
  private crossT = 0;
  private crossX = 0;
  private centered = false;
  private netSpike = false;
  private cooldownUntil = 0;
  private netBase = 0;
  private apexY = Infinity;
  private bounceUp = false;
  private resolveDeadline = 0;
  lastStatus = 'Waiting for a shot…';

  constructor(public court: () => Court | null) {}

  get inFlight() { return this.state !== 'idle'; }
  get currentPath(): Pt[] { return this.state === 'idle' ? [] : this.flight.map((p) => ({ x: p.x, y: p.y })); }

  update(t: number, ball: Ball | null, pose: Pt[] | null, netMotion = 0): ShotEvent | null {
    const court = this.court();
    if (!court) return null;
    const rim = court.rim, rr = court.rimRadiusPx;

    // Net motion baseline + spike detection.
    const spike = netMotion > Math.max(0.03, this.netBase * 3.2 + 0.012);
    if (!spike) this.netBase += 0.05 * (netMotion - this.netBase);

    if (pose && legsVisible(pose)) {
      const a = ankleMid(pose);
      this.ankleHist.push({ t, y: a.y, x: a.x });
      while (this.ankleHist.length && t - this.ankleHist[0].t > 2500) this.ankleHist.shift();
    }
    let hand = false;
    if (ball && pose && torsoVisible(pose)) {
      const lim = Math.max(ball.r * 2.5, torso(pose) * 0.3);
      hand = [L.leftWrist, L.rightWrist].some((i) => vis(pose[i], 0.3) && Math.hypot(pose[i].x - ball.x, pose[i].y - ball.y) < lim);
    }
    if (ball) {
      this.track.push({ t, x: ball.x, y: ball.y, r: ball.r, hand });
      while (this.track.length && t - this.track[0].t > 2500) this.track.shift();
    }

    if (this.state === 'idle') {
      if (t < this.cooldownUntil || !ball) return null;
      const prev = this.track.slice(-6, -1);
      if (prev.length < 2) return null;
      const p0 = prev[0];
      const vy = (ball.y - p0.y) / Math.max(1, t - p0.t); // px/ms (negative = rising)
      const headY = pose && vis(pose[L.nose], 0.4) ? pose[L.nose].y : rim.y + 4 * rr;
      // Ball rising quickly and above the shooter's head => a release.
      if (vy < -rr * 0.004 && ball.y < headY && ball.y > rim.y - 8 * rr) {
        this.state = 'flight';
        this.flight = this.track.filter((p) => t - p.t < 900);
        this.tRelease = this.flight.find((p) => p.y <= headY + 3 * rr)?.t ?? t;
        this.nearRim = false; this.centered = false; this.netSpike = false; this.bounceUp = false;
        this.crossT = 0; this.apexY = ball.y;
        this.lastStatus = 'Shot up!';
      }
      return null;
    }

    // In flight / resolving
    if (ball) {
      const last = this.flight[this.flight.length - 1];
      this.flight.push({ t, x: ball.x, y: ball.y, r: ball.r, hand });
      this.apexY = Math.min(this.apexY, ball.y);
      const dRim = Math.hypot(ball.x - rim.x, ball.y - rim.y);
      if (dRim < rr * 3) this.nearRim = true;
      // Rim-plane crossing, travelling downward.
      if (last && last.y < rim.y && ball.y >= rim.y && !this.crossT) {
        const k = (rim.y - last.y) / Math.max(1e-6, ball.y - last.y);
        this.crossX = last.x + k * (ball.x - last.x);
        this.crossT = last.t + k * (t - last.t);
        this.centered = Math.abs(this.crossX - rim.x) < rr * 0.95;
        if (Math.abs(this.crossX - rim.x) < rr * 3) this.nearRim = true;
        this.state = 'resolving';
        this.resolveDeadline = t + 700;
      }
      // Bounced back up off the rim after reaching it.
      if (this.crossT && last && ball.y < last.y - rr * 0.6 && ball.y < rim.y + rr) this.bounceUp = true;
      if (this.crossT && ball.y > rim.y + rr * 2.5 && Math.abs(ball.x - rim.x) > rr * 2.2) this.centered = false;
    }
    if (spike && (this.nearRim || this.crossT)) this.netSpike = true;

    const elapsed = t - this.tRelease;
    if (this.state === 'resolving' && t >= this.resolveDeadline) {
      const made = (this.centered && !this.bounceUp) || (this.netSpike && !this.bounceUp && Math.abs(this.crossX - rim.x) < rr * 2);
      return this.finish(t, made, made ? (this.netSpike && !this.centered ? 'net' : this.netSpike ? 'swish' : 'through') : 'rim-out');
    }
    if (this.state === 'flight' && elapsed > 3200) {
      if (this.netSpike) return this.finish(t, true, 'net');
      if (this.apexY < rim.y + rr) {
        // Got up to rim height but never crossed the rim plane near the hoop.
        const lastX = this.flight[this.flight.length - 1]?.x ?? rim.x;
        return this.finish(t, false, this.nearRim ? 'rim-out' : lastX < rim.x - rr * 4 || lastX > rim.x + rr * 4 ? 'airball' : 'short');
      }
      this.state = 'idle'; // not a shot (pass, dribble pickup...)
      this.lastStatus = 'Waiting for a shot…';
    }
    return null;
  }

  /** Feed a manual make/miss (from the on-screen buttons). */
  private finish(t: number, made: boolean, reason: ShotEvent['reason']): ShotEvent {
    const court = this.court()!;
    this.state = 'idle';
    this.cooldownUntil = t + 900;
    // True release = when the ball last left the shooter's hands (before the apex).
    let apexI = 0;
    this.flight.forEach((p, i) => { if (p.y < this.flight[apexI].y) apexI = i; });
    let relI = -1;
    for (let i = apexI; i >= 0; i--) if (this.flight[i].hand) { relI = i; break; }
    if (relI >= 0 && relI + 1 < this.flight.length) {
      const a = this.flight[relI], b = this.flight[relI + 1];
      this.tRelease = (a.t + b.t) / 2;
      this.flight = this.flight.slice(relI + 1);
    } else {
      this.flight = this.flight.filter((p) => p.t >= this.tRelease);
    }
    const tR = this.tRelease;
    // Shooter's spot from the ankles in the second before release.
    const pre = this.ankleHist.filter((a) => a.t <= tR && tR - a.t < 1200);
    let spot: { x: number; y: number } | null = null;
    let jumpIn: number | null = null;
    let shooterCam: { X: number; Z: number } | null = null;
    if (pre.length >= 3) {
      const by = median(pre.map((a) => a.y)), bx = median(pre.map((a) => a.x));
      const foot = court.dropToFloor({ x: bx, y: by });
      spot = court.floorToCourt(foot);
      shooterCam = court.floorToCam(foot);
      const during = this.ankleHist.filter((a) => a.t >= tR - 500 && a.t <= tR + 450);
      if (during.length) {
        const rise = by - Math.min(...during.map((a) => a.y));
        jumpIn = Math.max(0, (rise / court.pxPerFtAtFloorY(by)) * 12);
        if (jumpIn < 1.5) jumpIn = 0;
      }
    }
    let metrics: FlightMetrics | null = null;
    if (shooterCam) {
      const tHoop = this.crossT || this.closestToRimT();
      const pts: FlightPt[] = this.flight.filter((p) => p.t <= tHoop + 1).map((p) => ({ t: p.t / 1000, x: p.x, y: p.y }));
      metrics = analyzeFlight(court, pts, shooterCam, tR / 1000, tHoop / 1000);
      if (metrics && (metrics.releaseAngle < 15 || metrics.releaseAngle > 80 || metrics.releaseSpeedMph > 45)) metrics = null;
    }
    const ev: ShotEvent = {
      made, reason, tRelease: tR, tEnd: t, spot, metrics, jumpIn,
      path: this.flight.map((p) => ({ x: p.x, y: p.y })),
    };
    this.flight = [];
    this.lastStatus = made ? 'Bucket!' : 'Miss';
    return ev;
  }

  private closestToRimT() {
    const court = this.court()!;
    let best = this.flight[this.flight.length - 1]?.t ?? this.tRelease + 1000;
    let bd = Infinity;
    for (const p of this.flight) {
      const d = Math.hypot(p.x - court.rim.x, p.y - court.rim.y);
      if (d < bd) { bd = d; best = p.t; }
    }
    return best;
  }

  reset() { this.state = 'idle'; this.flight = []; }
}
