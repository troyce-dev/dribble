/**
 * Demo mode: a simulated athlete + gym rendered to a canvas, producing the same detections
 * the vision models would. Lets anyone try every drill without a camera or a hoop.
 */
import type { Ball, Hand, Pt } from './types';
import type { Drill, SimHint } from '../drills/base';
import { buildFig, drawBall, drawFig, toLandmarks, type Fig, type P2 } from '../pro/figure';
import { focalFromFov, G } from '../analysis/court';
import { movePose } from '../pro/moves';
import { SkillDrill } from '../drills/skill';
import { workoutById, legsDemo } from '../pro/workouts';

export interface SimOut { pose: Pt[] | null; poses?: Pt[][]; balls: Ball[]; netMotion: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** One simulated front-camera athlete living in a horizontal region of the screen. */
class Athlete {
  pace = rnd(0.8, 1); hipX = 0; scaleK = 1; reach: P2 | null = null; jumpT = -10; lookDownUntil = 0; reachDelay = 0; lastTarget = '';
  dribbleHand: Hand = 'right'; switchAt = 0; pendingHand: Hand | null = null;
  constructor(public src: SimSource, public x0: number, public rw: number, public sizeK: number) {}

  get s() { return this.src.h * 0.62 * this.scaleK * this.sizeK; }
  get floorY() { return this.src.h * 0.93; }
  /** Region centre in source pixels (the front camera image is mirrored on screen). */
  get cx() { const c = this.x0 + this.rw / 2; return this.src.mirror ? this.src.w - c : c; }
  place = (p: P2): P2 => ({ x: this.cx + p.x * this.s, y: this.floorY - p.y * this.s });
  /** Point in this athlete's screen region -> body units. */
  toBody(p: Pt): P2 {
    const sx = p.x + this.x0;
    const srcX = this.src.mirror ? this.src.w - sx : sx;
    return { x: (srcX - this.cx) / this.s, y: (this.floorY - p.y) / this.s };
  }
  private retarget(sec: number, key: string, lo: number, hi: number) {
    if (key !== this.lastTarget) { this.lastTarget = key; this.reachDelay = sec + rnd(lo, hi); }
  }

  step(sec: number, hint: SimHint | null, drill: Drill, live: boolean): { fig: Fig; headDrop: number } {
    const approach = (cur: P2 | null, goal: P2, k: number): P2 => (cur ? { x: cur.x + (goal.x - cur.x) * k, y: cur.y + (goal.y - cur.y) * k } : { ...goal });
    const mode = drill.mode;
    const cfg = drill.cfg;
    if (drill instanceof SkillDrill) {
      const { move } = drill.stage;
      const ready = !live || drill.stageT < 0;
      // Pace drifts a little, like a real athlete.
      const fig = movePose(move, Math.max(0, drill.stageT) * this.pace + 0.15 * Math.sin(sec * 0.6), cfg.hand, live ? undefined : 0, ready);
      return { fig, headDrop: 0 };
    }
    if (mode === 'pro') {
      const w = workoutById((drill as any).w.id);
      const jitter = 0.97 + 0.03 * Math.sin(sec * 0.7);
      let fig = w.demo(sec * jitter, cfg.hand);
      if (w.view === 'side' && cfg.hand === 'right') fig = swapSides(fig);
      return { fig, headDrop: 0 };
    }
    if (drill.id === 'between-legs') {
      const fig = legsDemo(sec * (0.9 + 0.15 * Math.sin(sec * 0.5)));
      return { fig, headDrop: 0 };
    }
    if (drill.id === 'floor-race') {
      // Start on the left of the region (mirror => athlete's right side is screen right).
      if (!live) { const g = this.toBody({ x: this.rw * 0.08, y: 0 }).x; this.hipX += (g - this.hipX) * 0.2; }
      const want: Hand = hint?.hand ?? cfg.hand;
      if (want !== this.dribbleHand && this.pendingHand !== want) { this.pendingHand = want; this.switchAt = sec + rnd(0.15, 0.4); }
      if (this.pendingHand && sec >= this.switchAt) { this.dribbleHand = this.pendingHand; this.pendingHand = null; }
      let footL: P2 = { x: this.hipX + 0.13, y: 0.04 }, footR: P2 = { x: this.hipX - 0.13, y: 0.04 };
      if (live && hint?.target) {
        const tx = Math.max(-2, Math.min(2, this.toBody(hint.target).x));
        const ty = this.toBody(hint.target).y;
        const tgt = Math.abs(hint.target.x) > 5000 ? tx + Math.sign(tx - this.hipX) * 0.3 : tx;
        this.hipX += Math.max(-0.0045, Math.min(0.0045, (tgt - this.hipX) * 0.15));
        if (Math.abs(tx - this.hipX) < 0.16 && Math.abs(hint.target.x) < 5000) {
          if (tx > this.hipX) footL = { x: tx, y: Math.min(0.04, ty) }; else footR = { x: tx, y: Math.min(0.04, ty) };
        }
      }
      const P = 0.42, ph = (sec % P) / P;
      const wy = 0.44 + 0.05 * Math.cos(2 * Math.PI * ph);
      const by = 0.06 + 0.36 * Math.abs(Math.cos(Math.PI * ph));
      const dx = this.dribbleHand === 'left' ? 0.24 : -0.24;
      const guard: P2 = { x: -dx * 0.9, y: 0.6 };
      const dr: P2 = { x: dx, y: wy };
      const fig = buildFig({ hipX: this.hipX, crouch: 0.4, footL, footR,
        wristL: this.dribbleHand === 'left' ? dr : guard, wristR: this.dribbleHand === 'right' ? dr : guard,
        ball: { x: dx * 1.08, y: Math.min(by, wy - 0.06) }, ballR: 0.055 });
      return { fig, headDrop: 0 };
    }
    if (mode === 'handling') {
      const off: Hand = hint?.hand ?? 'left';
      const dr: Hand = off === 'left' ? 'right' : 'left';
      const P = 0.45, ph = (sec % P) / P;
      const wy = 0.44 + 0.05 * Math.cos(2 * Math.PI * ph);
      const by = 0.06 + 0.36 * Math.abs(Math.cos(Math.PI * ph));
      const dx = dr === 'left' ? 0.24 : -0.24;
      let offW: P2 = { x: off === 'left' ? 0.22 : -0.22, y: 0.62 };
      this.retarget(sec, hint?.target ? `${Math.round(hint.target.x / 40)}:${Math.round(hint.target.y / 40)}` : '', 0.25, 0.7);
      if (hint?.target && sec > this.reachDelay) offW = this.toBody(hint.target);
      this.reach = approach(this.reach, offW, 0.09);
      if (Math.random() < 0.002) this.lookDownUntil = sec + 0.8;
      const headDrop = sec < this.lookDownUntil ? 1 : 0;
      const fig = buildFig({ crouch: 0.45, feet: 0.15, wristL: off === 'left' ? this.reach : { x: dx, y: wy }, wristR: off === 'right' ? this.reach : { x: dx, y: wy }, ball: { x: dx * 1.08, y: Math.min(by, wy - 0.06) }, ballR: 0.055, headDrop });
      return { fig, headDrop };
    }
    // agility
    let goalX = 0, goalK = 1;
    if (hint?.kind === 'move' && hint.target) goalX = this.toBody({ x: this.rw / 2 + hint.target.x * this.rw * 0.48, y: 0 }).x;
    if (hint?.kind === 'forward') goalK = 1.45;
    if (hint?.kind === 'jump' && sec - this.jumpT > 1.2) this.jumpT = sec + rnd(0.35, 0.6);
    let wl: P2 = { x: 0.26, y: 0.5 }, wr: P2 = { x: -0.26, y: 0.5 };
    this.retarget(sec, hint?.target ? `${Math.round(hint.target.x / 40)}:${Math.round(hint.target.y / 40)}` : hint?.kind ?? '', 0.3, 0.6);
    if (hint?.kind === 'reach' && hint.target && sec > this.reachDelay) {
      const b = this.toBody(hint.target);
      goalX = b.x - Math.sign(b.x - this.hipX) * 0.18;
      if (b.x > this.hipX) wl = { x: b.x - this.hipX, y: b.y }; else wr = { x: b.x - this.hipX, y: b.y };
    }
    this.hipX += Math.max(-0.016, Math.min(0.016, (goalX - this.hipX) * 0.12));
    this.scaleK += (goalK - this.scaleK) * 0.06;
    const jt = sec - this.jumpT;
    const lift = jt > 0 && jt < 0.5 ? 0.22 * Math.sin((Math.PI * jt) / 0.5) : 0;
    const crouch = (jt > -0.25 && jt < 0) || (jt > 0.5 && jt < 0.75) ? 0.4 : hint?.target && hint.target.y > this.src.h * 0.6 ? 0.6 : 0.25;
    this.reach = approach(this.reach, wl, 0.2);
    return { fig: buildFig({ hipX: this.hipX, crouch, lift, feet: 0.15, wristL: this.reach, wristR: wr }), headDrop: 0 };
  }
}

export class SimSource {
  canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  mirror: boolean;
  private athletes: { a: Athlete; drill: Drill }[] = [];
  // shooting state
  private shot = { phase: 'idle' as 'idle' | 'motion' | 'flight' | 'walk', t0: 0, X: 4, Z: 12, toX: 4, toZ: 12, made: false, err: { x: 0, z: 0 }, vh: 0, vv: 0, dirX: 0, dirZ: 0, rel: { X: 0, H: 0, Z: 0 }, T: 0, bounced: false, netT: -10 };
  private cam = { f: 0, cx: 0, cy: 0, zh: 34 };

  constructor(public drill: Drill, public w: number, public h: number) {
    this.canvas.width = w; this.canvas.height = h;
    this.g = this.canvas.getContext('2d')!;
    this.mirror = drill.facing === 'user';
    this.cam.f = focalFromFov(Math.max(w, h));
    this.cam.cx = w / 2; this.cam.cy = h / 2;
    this.newSpot(true);
    const subs: Drill[] | undefined = (drill as any).subs;
    if (subs) subs.forEach((d, i) => this.athletes.push({ a: new Athlete(this, (i * w) / 2, w / 2, Math.min(0.78, w / h / 1.6)), drill: d }));
    else this.athletes.push({ a: new Athlete(this, 0, w, 1), drill });
  }

  get videoWidth() { return this.w; }
  get videoHeight() { return this.h; }

  private get rimH() { return this.drill.cfg.hoopFt; }

  /** Calibration taps the shooting drill would get from the user (normalized). */
  calibPreset() {
    const { f, cx, cy, zh } = this.cam;
    return { rim: { x: cx / this.w, y: (cy - (f * (this.rimH - 5)) / zh) / this.h }, floor: { x: cx / this.w, y: (cy + (f * 5) / zh) / this.h } };
  }

  step(t: number, hint: SimHint | null, live = true): SimOut {
    const sec = t / 1000;
    if (this.drill.mode === 'shooting') return this.stepShooting(sec);
    this.drawGym();
    const poses: Pt[][] = [], balls: Ball[] = [];
    for (const { a, drill } of this.athletes) {
      const h = this.athletes.length > 1 ? (live ? drill.simHint() : null) : hint;
      const { fig, headDrop } = a.step(sec, h, drill, live);
      const place = a.place;
      this.g.fillStyle = 'rgba(0,0,0,0.25)';
      this.g.beginPath(); this.g.ellipse(place({ x: (fig.aL.x + fig.aR.x) / 2, y: 0 }).x, a.floorY, a.s * 0.17, a.s * 0.03, 0, 0, Math.PI * 2); this.g.fill();
      drawFig(this.g, fig, place, a.s, this.athletes.length > 1 && a.x0 > 0 ? '#1f6feb' : '#ff7a1a');
      const norm = (p: P2): Pt => { const q = place(p); return { x: q.x / this.w + rnd(-0.0015, 0.0015), y: q.y / this.h + rnd(-0.0015, 0.0015) }; };
      poses.push(toLandmarks(fig, norm, headDrop));
      if (fig.ball) balls.push({ ...norm(fig.ball), r: (fig.ballR! * a.s) / Math.max(this.w, this.h), score: 0.8 });
    }
    return { pose: poses[0] ?? null, poses, balls, netMotion: 0 };
  }

  private drawGym() {
    const g = this.g;
    const grad = g.createLinearGradient(0, 0, 0, this.h);
    grad.addColorStop(0, '#2a3346'); grad.addColorStop(0.55, '#3a4660'); grad.addColorStop(0.55, '#c08a52'); grad.addColorStop(1, '#9a6a3a');
    g.fillStyle = grad; g.fillRect(0, 0, this.w, this.h);
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 8; i++) g.fillRect((i * this.w) / 8, 0, 2, this.h * 0.55);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, this.h * 0.7); g.lineTo(this.w, this.h * 0.7); g.stroke();
  }

  // ------------------------------------------------------------ shooting simulation
  private proj(X: number, H: number, Z: number): P2 {
    const { f, cx, cy } = this.cam;
    return { x: cx + (f * X) / Z, y: cy - (f * (H - 5)) / Z };
  }

  private newSpot(first = false) {
    const d = rnd(6, 21), a = rnd(-1.0, 1.0);
    const s = this.shot;
    s.toX = d * Math.sin(a); s.toZ = this.cam.zh - d * Math.cos(a);
    if (first) { s.X = s.toX; s.Z = s.toZ; }
  }

  private stepShooting(sec: number): SimOut {
    const s = this.shot, { zh } = this.cam;
    const hand = this.drill.cfg.hand;
    const el = sec - s.t0;
    let lift = 0, wristUp = 0, ballP: { X: number; H: number; Z: number } | null = null, netMotion = 0.002 + Math.random() * 0.002;
    if (s.phase === 'idle' && el > 1.3) { s.phase = 'motion'; s.t0 = sec; }
    else if (s.phase === 'motion') {
      wristUp = Math.min(1, el / 0.45);
      lift = el > 0.3 ? 0.07 * Math.sin(Math.min(1, (el - 0.3) / 0.35) * Math.PI) : 0;
      if (el > 0.5) {
        // Launch
        s.made = Math.random() < 0.55;
        const e = s.made ? rnd(0, 0.22) : rnd(0.55, 1.1), ea = rnd(0, Math.PI * 2);
        s.err = { x: e * Math.cos(ea), z: e * Math.sin(ea) };
        const rel = { X: s.X + (hand === 'right' ? 0.35 : -0.35), H: Math.min(8.4, this.rimH - 1.6) + lift * 6, Z: s.Z };
        const tgt = { X: s.err.x, Z: zh + s.err.z };
        const D = Math.hypot(tgt.X - rel.X, tgt.Z - rel.Z);
        const th = (rnd(46, 56) * Math.PI) / 180, dh = this.rimH - rel.H;
        const v = Math.sqrt((G * D * D) / (2 * Math.cos(th) ** 2 * (D * Math.tan(th) - dh)));
        s.vh = v * Math.cos(th); s.vv = v * Math.sin(th);
        s.dirX = (tgt.X - rel.X) / D; s.dirZ = (tgt.Z - rel.Z) / D;
        s.rel = rel; s.T = D / s.vh; s.bounced = false;
        s.phase = 'flight'; s.t0 = sec;
      }
    } else if (s.phase === 'flight') {
      wristUp = el < 0.6 ? 1 : 0;
      let tau = el;
      let X = s.rel.X + s.dirX * s.vh * tau, Z = s.rel.Z + s.dirZ * s.vh * tau, H = s.rel.H + s.vv * tau - 0.5 * G * tau * tau;
      if (tau > s.T) {
        const dt = tau - s.T;
        const atRim = { X: s.rel.X + s.dirX * s.vh * s.T, Z: s.rel.Z + s.dirZ * s.vh * s.T };
        const vEntry = s.vv - G * s.T;
        if (s.made) {
          if (s.netT < s.t0) s.netT = sec;
          X = atRim.X; Z = atRim.Z; H = this.rimH + vEntry * dt - 0.5 * G * dt * dt;
          H = Math.max(0.4, H);
        } else {
          // Off the rim: kick back up and away
          X = atRim.X + s.err.x * 6 * dt; Z = atRim.Z + s.err.z * 4 * dt - 3 * dt; H = Math.max(0.4, this.rimH + 9 * dt - 0.5 * G * dt * dt);
          if (!s.bounced) { s.bounced = true; s.netT = sec - 0.25; }
        }
      }
      ballP = { X, H, Z };
      if (el > s.T + 1.4) { s.phase = 'walk'; s.t0 = sec; this.newSpot(); }
    } else if (s.phase === 'walk') {
      const k = Math.min(1, el / 1.2);
      s.X += (s.toX - s.X) * k * 0.12; s.Z += (s.toZ - s.Z) * k * 0.12;
      if (el > 1.4) { s.X = s.toX; s.Z = s.toZ; s.phase = 'idle'; s.t0 = sec; }
    }
    const nt = sec - s.netT;
    if (nt >= 0 && nt < 0.45) netMotion = s.made ? 0.12 : 0.025;

    this.drawCourt();
    // Athlete (seen from behind; athlete's left appears on image left)
    const H6 = 6.1;
    const placeBody = (p: P2): P2 => this.proj(s.X - p.x * H6, p.y * H6, s.Z);
    const set = 0.15 + 0.92 * wristUp;
    const sh = hand === 'left' ? 1 : -1;
    const ww: P2 = { x: sh * 0.07, y: 0.72 + (set - 0.15) * 0.45 };
    const guide: P2 = { x: -sh * 0.03, y: ww.y - 0.05 };
    const dribble = s.phase === 'idle' ? 0.06 + 0.36 * Math.abs(Math.cos(Math.PI * ((sec % 0.6) / 0.6))) : 0;
    const fig = buildFig({
      crouch: s.phase === 'motion' && el < 0.3 ? 0.3 : 0.08, lift, feet: 0.1,
      wristL: hand === 'left' ? (s.phase === 'idle' ? { x: 0.2, y: 0.45 } : ww) : (s.phase === 'idle' ? { x: 0.2, y: 0.55 } : guide),
      wristR: hand === 'right' ? (s.phase === 'idle' ? { x: -0.2, y: 0.45 } : ww) : (s.phase === 'idle' ? { x: -0.2, y: 0.55 } : guide),
    });
    const scale = (this.cam.f * H6) / s.Z;
    if (s.phase === 'idle') ballP = { X: s.X - sh * 0.2 * H6, H: dribble * H6, Z: s.Z - 0.3 };
    if (s.phase === 'motion') ballP = { X: s.X - ww.x * H6, H: (ww.y + 0.06 + lift) * H6, Z: s.Z - 0.2 };
    const back = !ballP || ballP.Z > s.Z;
    const drawBallW = () => { if (!ballP) return; const p = this.proj(ballP.X, ballP.H, ballP.Z); drawBall(this.g, p, Math.max(2.5, (this.cam.f * 0.39) / ballP.Z)); };
    if (back) drawBallW();
    drawFig(this.g, fig, placeBody, scale, '#1f6feb');
    if (!back) drawBallW();
    this.drawNetFront(netMotion > 0.05 ? sec : 0);
    const norm = (p: P2): Pt => { const q = placeBody(p); return { x: q.x / this.w, y: q.y / this.h }; };
    // Seen from behind, the anatomical left lands on image left; labels stay anatomical.
    const posed = toLandmarks(fig, norm);
    const balls: Ball[] = [];
    if (ballP && Math.random() > 0.06) {
      const p = this.proj(ballP.X, ballP.H, ballP.Z);
      balls.push({ x: p.x / this.w, y: p.y / this.h, r: (this.cam.f * 0.39) / ballP.Z / Math.max(this.w, this.h), score: 0.7 });
    }
    return { pose: posed, balls, netMotion };
  }

  private drawCourt() {
    const g = this.g, { zh } = this.cam;
    g.fillStyle = '#2b3245'; g.fillRect(0, 0, this.w, this.h);
    const hz = this.proj(0, 5, 1e6).y;
    const fl = g.createLinearGradient(0, hz, 0, this.h);
    fl.addColorStop(0, '#9c6b3c'); fl.addColorStop(1, '#d39a5e');
    g.fillStyle = fl; g.fillRect(0, hz, this.w, this.h - hz);
    const line = (pts: [number, number][]) => {
      g.beginPath();
      pts.forEach(([X, Z], i) => { const p = this.proj(X, 0, Z); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
      g.stroke();
    };
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2;
    const base = zh + 5.25;
    line([[-25, base], [25, base]]);
    line([[-6, base], [-6, base - 19], [6, base - 19], [6, base]]);
    const arc: [number, number][] = [];
    for (let a = -1.2; a <= 1.2; a += 0.05) arc.push([19.75 * Math.sin(a), zh - 19.75 * Math.cos(a)]);
    line([[-21, base], [-21, zh - Math.sqrt(19.75 ** 2 - 21 ** 2 || 0)], ...arc, [21, base]].filter((p) => isFinite(p[1])) as [number, number][]);
    // Pole + backboard
    const bb = zh + 1.25;
    g.fillStyle = '#555'; const p0 = this.proj(-0.3, this.rimH + 3.5, bb + 3), p1 = this.proj(0.3, 0, bb + 3);
    g.fillRect(p0.x, p0.y, p1.x - p0.x, p1.y - p0.y);
    const a = this.proj(-3, this.rimH + 3.5, bb), b = this.proj(3, this.rimH - 0.5, bb);
    g.fillStyle = 'rgba(240,245,255,0.92)'; g.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
    g.strokeStyle = '#d33'; g.lineWidth = 2; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    const sa = this.proj(-1, this.rimH + 1.5, bb), sb = this.proj(1, this.rimH, bb); g.strokeRect(sa.x, sa.y, sb.x - sa.x, sb.y - sa.y);
  }

  private drawNetFront(shake: number) {
    const g = this.g, { zh } = this.cam;
    const c = this.proj(0, this.rimH, zh), r = (this.cam.f * 0.75) / zh;
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1;
    for (let i = 0; i <= 8; i++) {
      const u = -1 + (2 * i) / 8, wob = shake ? Math.sin(shake * 40 + i) * r * 0.15 : 0;
      g.beginPath(); g.moveTo(c.x + u * r, c.y); g.lineTo(c.x + u * r * 0.55 + wob, c.y + r * 1.1); g.stroke();
    }
    g.strokeStyle = '#ff5a1a'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(c.x, c.y, r, r * 0.25, 0, 0, Math.PI * 2); g.stroke();
  }
}

function swapSides(f: Fig): Fig {
  return { ...f, sL: f.sR, sR: f.sL, eL: f.eR, eR: f.eL, wL: f.wR, wR: f.wL, hL: f.hR, hR: f.hL, kL: f.kR, kR: f.kL, aL: f.aR, aR: f.aL };
}
