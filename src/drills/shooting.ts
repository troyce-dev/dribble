import { Drill, Popups, fmtTime, label, type ActionButton, type Hud } from './base';
import type { Ball, Frame, Pt, ShotRecord, StatLine } from '../core/types';
import type { Viewport } from '../core/viewport';
import type { Vision } from '../core/vision';
import { Court, focalFromFov } from '../analysis/court';
import { ShotTracker, type ShotEvent } from '../analysis/shot';
import { mean } from '../core/pose';
import { sfx } from '../core/audio';
import type { Settings } from '../core/storage';
import { saveClip, type FrameRing } from '../core/highlights';
import { drawMiniChart } from '../ui/shotchart';

const CALIB_KEY = 'courtvision.calib';
interface Calib { rim: Pt; floor: Pt } // normalized source coords

export type ShootingKind = 'free' | 'spot25' | 'timed5' | 'timed2';
export const SHOOTING_INFO: Record<ShootingKind, { title: string; desc: string }> = {
  free: { title: 'Free Shoot', desc: 'Shoot from anywhere. End whenever you like.' },
  spot25: { title: '25-Shot Challenge', desc: 'Move around the arc — 25 attempts, chase your best %.' },
  timed5: { title: '5-Minute Workout', desc: 'Get up as many quality shots as you can in five minutes.' },
  timed2: { title: '2-Minute Shootout', desc: 'Most makes in two minutes wins — great for taking turns.' },
};

/**
 * Crops the region around the rim at higher resolution so the (small, distant) ball can
 * still be detected near the hoop, and measures motion in the net — a swish shakes the net.
 */
export class HoopWatcher {
  private crop = document.createElement('canvas');
  private small = document.createElement('canvas');
  private net = document.createElement('canvas');
  private prevSmall: Uint8ClampedArray | null = null;
  private prevNet: Uint8ClampedArray | null = null;
  constructor() {
    this.crop.width = this.crop.height = 256;
    this.small.width = this.small.height = 64;
    this.net.width = this.net.height = 24;
  }

  run(src: CanvasImageSource, sw: number, sh: number, rim: Pt, rimR: number, vision: Vision | null, t: number) {
    // rim / rimR in source pixels
    const half = Math.max(48, rimR * 5);
    const x0 = rim.x - half, y0 = rim.y - half * 0.9;
    const g = this.crop.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(src, x0, y0, half * 2, half * 2, 0, 0, 256, 256);
    const balls: Ball[] = [];
    if (vision?.detector) {
      for (const b of vision.detectBalls(this.crop, t + 0.5, 256, 256)) {
        balls.push({ x: x0 + b.x * half * 2, y: y0 + b.y * half * 2, r: b.r * half * 2, score: b.score });
      }
    }
    // Moving-orange fallback detector
    const sg = this.small.getContext('2d', { willReadFrequently: true })!;
    sg.drawImage(this.crop, 0, 0, 64, 64);
    const d = sg.getImageData(0, 0, 64, 64).data;
    if (this.prevSmall && !balls.length) {
      let sx = 0, sy = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], gg = d[i + 1], b = d[i + 2];
        if (r > 120 && r - gg > 35 && gg > 40 && r - b > 70) {
          const diff = Math.abs(r - this.prevSmall[i]) + Math.abs(gg - this.prevSmall[i + 1]) + Math.abs(b - this.prevSmall[i + 2]);
          if (diff > 45) { const k = i / 4; sx += k % 64; sy += Math.floor(k / 64); n++; }
        }
      }
      if (n >= 4 && n < 300) balls.push({ x: x0 + ((sx / n + 0.5) / 64) * half * 2, y: y0 + ((sy / n + 0.5) / 64) * half * 2, r: Math.sqrt(n / Math.PI) * (half * 2) / 64, score: 0.25 });
    }
    this.prevSmall = new Uint8ClampedArray(d);
    // Net motion: box just below the rim
    const ng = this.net.getContext('2d', { willReadFrequently: true })!;
    ng.drawImage(src, rim.x - rimR, rim.y + rimR * 0.15, rimR * 2, rimR * 1.7, 0, 0, 24, 24);
    const nd = ng.getImageData(0, 0, 24, 24).data;
    let motion = 0;
    if (this.prevNet) {
      let s = 0;
      for (let i = 0; i < nd.length; i += 4) s += Math.abs(nd[i] + nd[i + 1] + nd[i + 2] - this.prevNet[i] - this.prevNet[i + 1] - this.prevNet[i + 2]);
      motion = s / (576 * 765);
    }
    this.prevNet = new Uint8ClampedArray(nd);
    return { balls, netMotion: motion };
  }
}

export class ShootingDrill extends Drill {
  mode = 'shooting' as const;
  facing = 'environment' as const;
  needsBall = true;
  id: string;
  title: string;

  vp: Viewport | null = null;
  srcSize = { w: 1280, h: 720 };
  calib: Calib | null = null;
  private calibStep: 0 | 1 | 2 = 0; // 0 = tap rim, 1 = tap floor, 2 = done
  private pending: Partial<Calib> = {};
  private tracker: ShotTracker;
  shots: ShotRecord[] = [];
  private streak = 0; private bestStreak = 0;
  private popups = new Popups();
  private watcher: HoopWatcher | null = null;
  private lastBall: Ball | null = null;
  private lastPath: Pt[] = [];
  private lastPathMade = false;
  private lastPathT = 0;
  ring: FrameRing | null = null;
  maxShots: number | null = null;
  presetCalib: Calib | null = null;

  /** `secs` puts a clock on a free shooting session. */
  constructor(public kind: ShootingKind = 'free', cfg?: Settings, secs = 0) {
    super(cfg);
    this.id = `shooting-${kind}`;
    this.title = SHOOTING_INFO[kind].title;
    this.duration = kind === 'timed5' ? 300 : kind === 'timed2' ? 120 : kind === 'free' && secs ? secs : null;
    this.maxShots = kind === 'spot25' ? 25 : null;
    this.tracker = new ShotTracker(() => this.court());
    try { const c = localStorage.getItem(CALIB_KEY); if (c) this.savedCalib = JSON.parse(c); } catch { /* none */ }
  }
  savedCalib: Calib | null = null;

  get calibrated() { return this.calibStep === 2 && !!this.calib; }

  court(): Court | null {
    if (!this.calib || !this.vp) return null;
    const vp = this.vp;
    const rim = vp.toScreen(this.calib.rim.x, this.calib.rim.y);
    const floor = vp.toScreen(this.calib.floor.x, this.calib.floor.y);
    const c = vp.toScreen(0.5, 0.5);
    const f = focalFromFov(Math.max(this.srcSize.w, this.srcSize.h)) * vp.scale;
    return new Court(rim, { x: rim.x, y: floor.y }, c, f, this.cfg.camHeightFt, this.cfg.hoopFt);
  }

  useSaved() { if (this.savedCalib) { this.calib = this.savedCalib; this.calibStep = 2; } }
  recalibrate() { this.calib = null; this.calibStep = 0; this.pending = {}; }

  setupMessage(): string | null {
    if (this.presetCalib && !this.calib) { this.calib = this.presetCalib; this.calibStep = 2; }
    if (this.calibStep === 0) return 'Tap the CENTER OF THE RIM';
    if (this.calibStep === 1) return 'Now tap the FLOOR directly below the rim';
    return null;
  }

  onTap(p: Pt): boolean {
    if (!this.vp || this.calibStep === 2) return false;
    const n = this.vp.toNorm(p);
    if (this.calibStep === 0) { this.pending.rim = n; this.calibStep = 1; sfx.tick(); return true; }
    if (n.y <= (this.pending.rim?.y ?? 0) + 0.02) { this.say('Tap below the rim, on the floor.'); return true; }
    this.pending.floor = n;
    this.calib = this.pending as Calib;
    this.calibStep = 2;
    try { localStorage.setItem(CALIB_KEY, JSON.stringify(this.calib)); } catch { /* ignore */ }
    sfx.go();
    return true;
  }

  buttons(): ActionButton[] {
    if (this.calibStep !== 2) {
      return this.savedCalib && !this.presetCalib ? [{ id: 'saved', label: 'Use last setup', onClick: () => this.useSaved() }] : [];
    }
    return [
      { id: 'make', label: '+ Make', tone: 'good', onClick: () => this.manual(true) },
      { id: 'miss', label: '+ Miss', tone: 'bad', onClick: () => this.manual(false) },
      { id: 'undo', label: 'Flip last', tone: 'plain', onClick: () => this.flipLast() },
    ];
  }

  /** Hoop-region processing, called by the session with the raw camera frame. */
  preprocess(src: CanvasImageSource, vision: Vision | null, t: number): { balls: Ball[]; netMotion: number } {
    if (!this.calib || !this.vp) return { balls: [], netMotion: 0 };
    this.watcher ??= new HoopWatcher();
    const court = this.court()!;
    const { w, h } = this.srcSize;
    const rimSrc = { x: this.calib.rim.x * w, y: this.calib.rim.y * h };
    const rimR = court.rimRadiusPx / this.vp.scale;
    const res = this.watcher.run(src, w, h, rimSrc, rimR, vision, t);
    // to screen
    const balls = res.balls.map((b) => { const s = this.vp!.toScreen(b.x / w, b.y / h); return { x: s.x, y: s.y, r: this.vp!.len(b.r), score: b.score }; });
    return { balls, netMotion: res.netMotion };
  }

  /** Pick the most plausible ball among candidates (prefer continuity with the last one). */
  chooseBall(cands: Ball[]): Ball | null {
    const court = this.court();
    const maxR = court ? court.rimRadiusPx * 2.2 : 80;
    const ok = cands.filter((b) => b.r < maxR * 2.5);
    if (!ok.length) return null;
    const last = this.lastBall;
    ok.sort((a, b) => (last ? Math.hypot(a.x - last.x, a.y - last.y) - Math.hypot(b.x - last.x, b.y - last.y) : b.score - a.score));
    return ok[0];
  }

  update(f: Frame) {
    if (!this.calibrated) return;
    this.lastBall = f.ball;
    const ev = this.tracker.update(f.t, f.ball, f.pose, f.netMotion ?? 0);
    if (ev) this.onShot(ev, f);
    if (this.maxShots && this.shots.length >= this.maxShots) this.done = true;
  }

  private onShot(ev: ShotEvent, f: Frame) {
    const m = ev.metrics;
    const rec: ShotRecord = {
      t: ev.tRelease, made: ev.made, spot: ev.spot,
      distanceFt: ev.spot ? Math.hypot(ev.spot.x, ev.spot.y) : null,
      releaseAngle: m?.releaseAngle ?? null, releaseSpeed: m?.releaseSpeedMph ?? null,
      arcFt: m?.arcFt ?? null, entryAngle: m?.entryAngle ?? null, jumpIn: ev.jumpIn,
    };
    this.addShot(rec, f.t);
    this.lastPath = ev.path; this.lastPathMade = ev.made; this.lastPathT = f.t;
    const court = this.court();
    if (court) this.popups.add(ev.made ? 'BUCKET!' : 'MISS', { x: court.rim.x, y: court.rim.y - 40 }, ev.made ? '#7CFFB2' : '#FF6B6B');
    // Spoken feedback
    const parts: string[] = [ev.made ? (ev.reason === 'swish' ? 'Swish!' : 'Make!') : ev.reason === 'short' ? 'Short.' : ev.reason === 'airball' ? 'Air ball.' : 'Miss.'];
    if (m) {
      parts.push(`${Math.round(m.releaseAngle)} degree release`);
      parts.push(`${m.arcFt.toFixed(1)} foot arc`);
      if (this.shots.length % 3 === 0) parts.push(`${Math.round(m.releaseSpeedMph)} miles per hour`);
    }
    if (ev.jumpIn && ev.jumpIn > 3) parts.push(`${Math.round(ev.jumpIn)} inch jump`);
    if (m && m.releaseAngle < 43 && !ev.made) parts.push('Get more arc');
    if (m && m.releaseAngle > 60) parts.push('A little flatter');
    if (this.streak >= 3 && ev.made) parts.push(`${this.streak} straight`);
    this.say(parts.join('. '), true);
    // Highlight clip
    if (this.ring) {
      const dist = rec.distanceFt ? `${Math.round(rec.distanceFt)} ft` : '';
      saveClip(this.ring, ev.tRelease - 1600, f.t + 500,
        `${ev.made ? 'MAKE' : 'MISS'}${dist ? ' · ' + dist : ''}`,
        m ? `${Math.round(m.releaseAngle)}° release · ${m.arcFt.toFixed(1)} ft arc · ${Math.round(m.releaseSpeedMph)} mph` : '',
        ev.made).then((id) => { if (id) rec.clipId = id; });
    }
  }

  private addShot(rec: ShotRecord, _t: number) {
    this.shots.push(rec);
    if (rec.made) { this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); sfx.make(); }
    else { this.streak = 0; sfx.miss(); }
    this.score = this.shots.reduce((a, s) => a + (s.made ? 100 + (s.distanceFt && s.distanceFt > 19.75 ? 50 : 0) : 10), 0);
  }

  private manual(made: boolean) {
    this.addShot({ t: performance.now(), made, spot: null, distanceFt: null, releaseAngle: null, releaseSpeed: null, arcFt: null, entryAngle: null, jumpIn: null, manual: true }, 0);
    if (this.maxShots && this.shots.length >= this.maxShots) this.done = true;
  }
  private flipLast() {
    const s = this.shots[this.shots.length - 1];
    if (!s) return;
    s.made = !s.made;
    let st = 0; this.bestStreak = 0;
    for (const x of this.shots) { st = x.made ? st + 1 : 0; this.bestStreak = Math.max(this.bestStreak, st); }
    this.streak = st;
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const vp = this.vp;
    if (!vp) return;
    if (this.calibStep < 2) {
      if (this.pending.rim) {
        const r = vp.toScreen(this.pending.rim.x, this.pending.rim.y);
        g.save(); g.strokeStyle = '#FF7A1A'; g.lineWidth = 3; g.beginPath(); g.ellipse(r.x, r.y, 26, 8, 0, 0, Math.PI * 2); g.stroke();
        g.setLineDash([8, 8]); g.beginPath(); g.moveTo(r.x, r.y); g.lineTo(r.x, f.h); g.stroke(); g.restore();
      }
      return;
    }
    const court = this.court();
    if (!court) return;
    const rr = court.rimRadiusPx;
    // Rim
    g.save();
    g.strokeStyle = this.tracker.inFlight ? '#FFD84D' : 'rgba(255,122,26,0.9)';
    g.lineWidth = 3;
    g.beginPath(); g.ellipse(court.rim.x, court.rim.y, rr, rr * 0.28, 0, 0, Math.PI * 2); g.stroke();
    g.restore();
    // Live ball + flight path
    const path = this.tracker.inFlight ? this.tracker.currentPath : f.t - this.lastPathT < 2500 ? this.lastPath : [];
    if (path.length > 1) {
      g.save();
      g.strokeStyle = this.tracker.inFlight ? '#FFD84D' : this.lastPathMade ? '#7CFFB2' : '#FF6B6B';
      g.lineWidth = 4; g.lineJoin = 'round'; g.shadowColor = g.strokeStyle as string; g.shadowBlur = 10;
      g.beginPath(); path.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
      g.restore();
    }
    if (f.ball) {
      g.save(); g.strokeStyle = '#FFD84D'; g.lineWidth = 2; g.beginPath(); g.arc(f.ball.x, f.ball.y, Math.max(6, f.ball.r), 0, Math.PI * 2); g.stroke(); g.restore();
    }
    // Last shot metrics card
    const last = this.shots[this.shots.length - 1];
    if (last && f.t - this.lastPathT < 4000 && last.releaseAngle !== null) {
      const lines = [`${Math.round(last.releaseAngle)}° release`, `${last.arcFt!.toFixed(1)} ft arc`, `${Math.round(last.releaseSpeed!)} mph`, last.jumpIn ? `${Math.round(last.jumpIn)}" jump` : ''].filter(Boolean);
      lines.forEach((l, i) => label(g, l, { x: 16, y: Math.max(170, f.h * 0.42) + i * 26 }, 18, '#fff', 'left'));
    }
    drawMiniChart(g, this.shots, { x: f.w - 136, y: f.h - 240, w: 120, h: 110 });
    this.popups.draw(g, f.dt);
  }

  hud(): Hud {
    const makes = this.shots.filter((s) => s.made).length, n = this.shots.length;
    return {
      big: `${makes}/${n}`, bigLabel: n ? `${Math.round((100 * makes) / n)}% FG` : 'MAKES',
      timer: this.duration ? fmtTime(this.duration - this.elapsed) : this.maxShots ? `${n}/${this.maxShots}` : fmtTime(this.elapsed),
      chips: [
        { label: 'Streak', value: String(this.streak), tone: this.streak >= 3 ? 'good' : undefined },
        { label: 'Status', value: this.tracker.lastStatus },
      ],
    };
  }

  metrics() {
    const makes = this.shots.filter((s) => s.made).length, n = this.shots.length;
    const vals = (k: keyof ShotRecord) => this.shots.map((s) => s[k]).filter((v): v is number => typeof v === 'number');
    const jumps = vals('jumpIn');
    return {
      makes, attempts: n, fgPct: n ? Math.round((100 * makes) / n) : 0, bestStreak: this.bestStreak,
      avgAngle: mean(vals('releaseAngle')), avgSpeed: mean(vals('releaseSpeed')), avgArc: mean(vals('arcFt')),
      avgEntry: mean(vals('entryAngle')), bestJump: jumps.length ? Math.max(...jumps) : 0, avgDist: mean(vals('distanceFt')),
    };
  }

  stats(): StatLine[] {
    const m = this.metrics();
    const fmt = (v: number, d = 0, u = '') => (v ? `${v.toFixed(d)}${u}` : '—');
    return [
      { label: 'Field goals', value: `${m.makes}/${m.attempts}`, hint: `${m.fgPct}%` },
      { label: 'Best streak', value: `${m.bestStreak}` },
      { label: 'Avg release angle', value: fmt(m.avgAngle, 0, '°'), hint: 'Ideal 45–55°' },
      { label: 'Avg release speed', value: fmt(m.avgSpeed, 1, ' mph') },
      { label: 'Avg arc (apex over rim)', value: fmt(m.avgArc, 1, ' ft'), hint: 'Ideal 3.5–5 ft' },
      { label: 'Avg entry angle', value: fmt(m.avgEntry, 0, '°'), hint: 'Ideal 42–47°' },
      { label: 'Best vertical', value: fmt(m.bestJump, 0, ' in') },
      { label: 'Avg shot distance', value: fmt(m.avgDist, 1, ' ft') },
    ];
  }

  summary() {
    const s = super.summary();
    s.shots = this.shots;
    s.hasHighlights = true;
    return s;
  }
}
