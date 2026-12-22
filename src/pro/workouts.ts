import type { Frame, Hand, Pt, StatLine } from '../core/types';
import { buildFig, type Fig } from './figure';
import { DribbleTracker } from '../analysis/dribble';
import { HeadTracker } from '../analysis/head';
import { JumpDetector } from '../analysis/jump';
import { CycleCounter } from '../analysis/cycles';
import { BetweenLegsDetector } from '../analysis/hands';
import { band, gradeCriteria, type Criterion } from '../analysis/grade';
import { L, dist, elbowAngle, hipMid, kneeAngle, legsVisible, mean, median, shoulderWidth, std, torso, torsoVisible, wrist } from '../core/pose';
import { BodyScale } from '../drills/agility';
import type { Facing } from '../core/camera';

export interface Analyzer {
  update(f: Frame): void;
  reps(): number;
  cue(): string | null;
  grade(): ReturnType<typeof gradeCriteria>;
  stats(): StatLine[];
  metrics(): Record<string, number>;
}

export interface Workout {
  id: string;
  name: string;
  category: 'Handling' | 'Defense' | 'Shooting' | 'Athleticism';
  blurb: string;
  facing: Facing;
  view: 'front' | 'side';
  duration: number;           // seconds of work
  targetReps?: number;        // ends early when reached
  setup: string;
  cues: { at: number; text: string }[]; // demo captions (seconds within the loop)
  loop: number;               // demo loop length (s)
  demo: (t: number, hand: Hand) => Fig;
  analyzer: (hand: Hand, heightIn: number) => Analyzer;
  needsLegs: boolean;
}

const sm = (x: number) => x * x * (3 - 2 * x); // smoothstep 0..1
const seg = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
/** Figure x for the athlete's `hand` side (+x = athlete's left). */
const sx = (hand: Hand, x: number) => (hand === 'left' ? x : -x);

// ---------------------------------------------------------------- demos
function poundDemo(t: number, hand: Hand): Fig {
  const P = 0.42, ph = (t % P) / P;
  const top = 0.42, floor = 0.06;
  const by = floor + (top - floor) * Math.abs(Math.cos(Math.PI * ph));
  const wy = 0.44 + 0.05 * Math.cos(2 * Math.PI * ph);
  const w = { x: sx(hand, 0.24), y: wy };
  return buildFig({
    crouch: 0.5, feet: 0.16, headDrop: 0,
    wristL: hand === 'left' ? w : { x: 0.2, y: 0.6 },
    wristR: hand === 'right' ? w : { x: -0.2, y: 0.6 },
    ball: { x: sx(hand, 0.26), y: Math.min(by, wy - 0.06) }, ballR: 0.055,
  });
}

function crossDemo(t: number): Fig {
  const half = 0.55, k = Math.floor(t / half), u = (t % half) / half;
  const from = k % 2 === 0 ? 1 : -1; // +1 = athlete's left side
  const bx = 0.25 * from * (1 - 2 * sm(u));
  const by = 0.06 + 0.3 * (2 * u - 1) ** 2;
  // The giving hand follows through toward the middle; the receiving hand waits low.
  const handAt = (side: number) => (side === from
    ? { x: 0.25 * side * (1 - 0.5 * sm(u)), y: 0.36 + 0.1 * u }
    : { x: 0.25 * side, y: 0.3 + 0.12 * (1 - u) });
  return buildFig({ crouch: 0.55, feet: 0.17, wristL: handAt(1), wristR: handAt(-1), ball: { x: bx, y: by }, ballR: 0.055 });
}

export function legsDemo(t: number): Fig {
  const half = 0.7, k = Math.floor(t / half), u = (t % half) / half;
  const from = k % 2 === 0 ? -1 : 1; // -1 = athlete's right side
  // The ball travels low, through the gap between the feet, to the other hand.
  const bx = 0.24 * from * (1 - 2 * sm(u));
  const by = 0.08 + 0.26 * (2 * u - 1) ** 2;
  const fwd = k % 2 === 0 ? 1 : -1; // alternate the lead foot
  const handAt = (side: number) => (side === from
    ? { x: 0.24 * side * (1 - 0.4 * sm(u)), y: 0.3 + 0.08 * u }
    : { x: 0.25 * side, y: 0.26 + 0.1 * (1 - u) });
  return buildFig({
    crouch: 0.6, footL: { x: 0.22, y: fwd > 0 ? -0.03 : 0.05 }, footR: { x: -0.22, y: fwd > 0 ? 0.05 : -0.03 },
    wristL: handAt(1), wristR: handAt(-1), ball: { x: bx, y: by }, ballR: 0.055,
  });
}

function slideDemo(t: number): Fig {
  const P = 2.6, ph = (t % P) / P;
  const hipX = 0.5 * Math.sin(2 * Math.PI * ph);
  const vel = Math.cos(2 * Math.PI * ph);
  const spread = 0.17 + 0.05 * Math.abs(Math.sin(4 * Math.PI * ph));
  return buildFig({
    crouch: 0.6, hipX,
    footL: { x: hipX + spread + vel * 0.02, y: 0.04 }, footR: { x: hipX - spread + vel * 0.02, y: 0.04 },
    wristL: { x: 0.34, y: 0.62 }, wristR: { x: -0.34, y: 0.62 },
  });
}

function shootDemo(t: number): Fig {
  const T = t % 3.4;
  const dip = seg(T, 0.5, 0.9), rise = seg(T, 0.9, 1.35), rel = seg(T, 1.35, 1.6), reset = seg(T, 2.8, 3.4);
  const crouch = 0.12 + 0.28 * sm(dip) - 0.4 * sm(rise) * (1 - reset) + 0.0;
  const lift = 0.05 * Math.sin(Math.PI * Math.min(1, seg(T, 1.25, 1.75)));
  // Shooting wrist path: chest -> waist (dip) -> set point -> extended
  const chest = { x: 0.12, y: 0.74 }, waist = { x: 0.13, y: 0.6 }, set = { x: 0.06, y: 1.04 }, ext = { x: 0.16, y: 1.14 };
  const lerpP = (a: Pt, b: Pt, k: number) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  let w = lerpP(chest, waist, sm(dip));
  if (rise > 0) w = lerpP(waist, set, sm(rise));
  if (rel > 0) w = lerpP(set, ext, sm(rel));
  if (reset > 0) w = lerpP(ext, chest, sm(reset));
  const crouchNow = Math.max(0, reset > 0 ? 0.12 * sm(reset) : crouch);
  const guide = { x: w.x - 0.02, y: w.y - 0.03 };
  let ball: Pt = { x: w.x + 0.02, y: w.y + 0.07 };
  if (T > 1.6 && T < 2.8) { const tau = T - 1.6; ball = { x: ext.x + 0.02 + 1.1 * tau, y: ext.y + 0.07 + 1.6 * tau - 2.2 * tau * tau }; }
  if (T >= 2.8 && T < 3.1) ball = { x: 3, y: 3 };
  return buildFig({ view: 'side', crouch: crouchNow, lift: Math.max(0, lift), feet: 0.06, footL: { x: 0.04, y: 0.04 }, footR: { x: -0.02, y: 0.04 }, wristL: w, wristR: guide, ball, ballR: 0.055, lean: 0.04 });
}

function jumpDemo(t: number): Fig {
  const T = t % 2.4;
  const load = seg(T, 0.4, 0.8), air = seg(T, 0.8, 1.3), land = seg(T, 1.3, 1.55), rec = seg(T, 1.55, 2.1);
  let crouch = 0.6 * sm(load);
  let lift = 0;
  if (air > 0 && air < 1) { crouch = 0; lift = 0.28 * Math.sin(Math.PI * air); }
  if (land > 0) crouch = 0.55 * sm(land) * (1 - sm(rec));
  const armUp = air > 0 && air < 1 ? 1 : 0;
  const armY = armUp ? 1.08 : 0.42 - 0.12 * sm(load);
  return buildFig({ crouch, lift, feet: 0.12, wristL: { x: 0.2 - armUp * 0.08, y: armY }, wristR: { x: -0.2 + armUp * 0.08, y: armY } });
}

// ---------------------------------------------------------------- analyzers
class PoundAnalyzer implements Analyzer {
  dr: DribbleTracker; head = new HeadTracker(); knees: number[] = []; t0 = 0; t1 = 0;
  constructor(hand: Hand) { this.dr = new DribbleTracker(hand); }
  update(f: Frame) {
    if (!torsoVisible(f.pose)) return;
    this.t0 ||= f.t; this.t1 = f.t;
    this.dr.update(f); this.head.update(f.pose, f.t);
    if (legsVisible(f.pose)) this.knees.push(kneeAngle(f.pose));
  }
  reps() { return this.dr.count; }
  cue() {
    const k = median(this.knees.slice(-30));
    if (this.head.down) return 'Eyes up!';
    if (k > 150) return 'Sit lower!';
    return null;
  }
  private rate() { const s = (this.t1 - this.t0) / 1000; return s > 1 ? (this.dr.count * 60) / s : 0; }
  grade() {
    const k = median(this.knees), r = this.rate(), cv = this.dr.times.length > 5 ? rhythm(this.dr.times) : 1;
    const items: Criterion[] = [
      { name: 'Tempo', weight: 3, score: band(r, 140, 240, 110), detail: `${Math.round(r)} dribbles/min`, tip: `Pound harder and faster: ${Math.round(r)}/min — pros sit at 150–220.` },
      { name: 'Stance', weight: 2, score: this.knees.length ? band(k, 105, 140, 45) : 50, detail: `${Math.round(k)}° knee bend`, tip: this.knees.length ? `Sit into your stance: knees at ${Math.round(k)}°, aim for 110–140°.` : 'Step back so your knees are visible to grade your stance.' },
      { name: 'Eyes up', weight: 2, score: band(this.head.pct, 90, 100, 60), detail: `${Math.round(this.head.pct)}% of the time`, tip: `Eyes on the screen — you looked down ${Math.round(100 - this.head.pct)}% of the time.` },
      { name: 'Rhythm', weight: 1, score: band(cv, 0, 0.18, 0.5), detail: `${Math.round(cv * 100)}% timing variation`, tip: 'Keep a steady, metronome rhythm — every pound the same height.' },
    ];
    return gradeCriteria(items);
  }
  stats(): StatLine[] {
    return [
      { label: 'Dribbles', value: String(this.dr.count) },
      { label: 'Tempo', value: `${Math.round(this.rate())}/min` },
      { label: 'Knee bend', value: this.knees.length ? `${Math.round(median(this.knees))}°` : '—' },
      { label: 'Eyes up', value: `${Math.round(this.head.pct)}%` },
    ];
  }
  metrics() { return { dribbles: this.dr.count, eyesUp: Math.round(this.head.pct) }; }
}

function rhythm(times: number[]) {
  const iv = times.slice(1).map((v, i) => v - times[i]).filter((v) => v < 1500);
  if (iv.length < 3) return 1;
  return std(iv) / mean(iv);
}

class CrossAnalyzer implements Analyzer {
  head = new HeadTracker(); knees: number[] = []; crosses = 0; lowness: number[] = []; side: 'left' | 'right' | null = null;
  lastCross = 0; times: number[] = []; t0 = 0; t1 = 0; minY: number | null = null;
  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    this.t0 ||= f.t; this.t1 = f.t;
    this.head.update(p, f.t);
    if (legsVisible(p)) this.knees.push(kneeAngle(p));
    // Ball side if detected, otherwise the lower wrist is the dribbling hand.
    const hip = hipMid(p), tor = torso(p);
    let s: 'left' | 'right' | null = null;
    if (f.ball && f.ball.y > hip.y - tor * 0.3) s = f.ball.x < hip.x ? 'left' : 'right';
    else {
      const lw = p[L.leftWrist], rw = p[L.rightWrist];
      if (Math.abs(lw.y - rw.y) > tor * 0.12) s = lw.y > rw.y ? (lw.x < hip.x ? 'left' : 'right') : (rw.x < hip.x ? 'left' : 'right');
    }
    const low = Math.max(p[L.leftWrist].y, p[L.rightWrist].y, f.ball?.y ?? 0);
    this.minY = this.minY === null ? low : Math.max(this.minY, low);
    if (s && this.side && s !== this.side && f.t - this.lastCross > 220) {
      this.crosses++; this.lastCross = f.t; this.times.push(f.t);
      const knee = (p[L.leftKnee].y + p[L.rightKnee].y) / 2;
      this.lowness.push((this.minY! - hip.y) / Math.max(1, knee - hip.y));
      this.minY = null;
    }
    if (s) this.side = s;
  }
  reps() { return this.crosses; }
  cue() { if (this.head.down) return 'Eyes up!'; const l = this.lowness.slice(-3); return l.length && mean(l) < 0.5 ? 'Keep the cross low!' : null; }
  private rate() { const s = (this.t1 - this.t0) / 1000; return s > 1 ? (this.crosses * 60) / s : 0; }
  grade() {
    const r = this.rate(), low = mean(this.lowness), k = median(this.knees);
    return gradeCriteria([
      { name: 'Speed', weight: 3, score: band(r, 50, 110, 45), detail: `${Math.round(r)} crosses/min`, tip: `Quicker crossovers — ${Math.round(r)}/min, target 50–100.` },
      { name: 'Low cross', weight: 2, score: this.lowness.length ? band(low, 0.65, 10, 0.6) : 40, detail: low >= 0.65 ? 'crossing at or below the knees' : 'crossing above the knees', tip: 'Keep the crossover below your knees so a defender can’t reach it.' },
      { name: 'Stance', weight: 2, score: this.knees.length ? band(k, 105, 140, 45) : 50, detail: `${Math.round(k)}° knee bend`, tip: `Get lower — knees at ${Math.round(k)}°, aim for 110–140°.` },
      { name: 'Eyes up', weight: 2, score: band(this.head.pct, 90, 100, 60), detail: `${Math.round(this.head.pct)}% eyes up`, tip: 'Read the floor, not the ball — keep your eyes on the screen.' },
    ]);
  }
  stats(): StatLine[] {
    return [
      { label: 'Crossovers', value: String(this.crosses) },
      { label: 'Pace', value: `${Math.round(this.rate())}/min` },
      { label: 'Knee bend', value: this.knees.length ? `${Math.round(median(this.knees))}°` : '—' },
      { label: 'Eyes up', value: `${Math.round(this.head.pct)}%` },
    ];
  }
  metrics() { return { crossovers: this.crosses, eyesUp: Math.round(this.head.pct) }; }
}

class LegsAnalyzer implements Analyzer {
  det = new BetweenLegsDetector(); head = new HeadTracker(); knees: number[] = []; t0 = 0; t1 = 0;
  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    this.t0 ||= f.t; this.t1 = f.t;
    this.det.update(f); this.head.update(p, f.t);
    if (legsVisible(p)) this.knees.push(kneeAngle(p));
  }
  reps() { return this.det.times.length; }
  cue() { if (this.head.down) return 'Eyes up!'; return this.det.stance ? null : 'Split your feet wider!'; }
  private rate() { const s = (this.t1 - this.t0) / 1000; return s > 1 ? (this.reps() * 60) / s : 0; }
  grade() {
    const iv = this.det.intervals, avg = mean(iv), best = iv.length ? Math.min(...iv) : 0, k = median(this.knees);
    const cv = iv.length > 3 ? std(iv) / avg : 1;
    return gradeCriteria([
      { name: 'Speed', weight: 3, score: iv.length ? band(avg, 0.35, 0.85, 0.7) : 0, detail: iv.length ? `${avg.toFixed(2)}s between legs (best ${best.toFixed(2)}s)` : 'none detected', tip: iv.length ? `Quicker through the legs — ${avg.toFixed(2)}s average, pros are under 0.8s.` : 'Split your stance wide and push the ball low between your feet.' },
      { name: 'Volume', weight: 2, score: band(this.rate(), 35, 140, 30), detail: `${Math.round(this.rate())} per minute`, tip: 'Keep the ball moving — chain between-the-legs dribbles without pausing.' },
      { name: 'Stance', weight: 2, score: this.knees.length ? band(k, 100, 140, 45) : 50, detail: `${Math.round(k)}° knee bend`, tip: `Sit lower in your split stance (${Math.round(k)}°, aim 100–140°).` },
      { name: 'Eyes up', weight: 2, score: band(this.head.pct, 90, 100, 60), detail: `${Math.round(this.head.pct)}% eyes up`, tip: 'Keep your eyes on the screen — feel the ball between your legs.' },
      { name: 'Rhythm', weight: 1, score: band(cv, 0, 0.2, 0.5), detail: `${Math.round(cv * 100)}% timing variation`, tip: 'Same rhythm every rep — think left-right-left, like a metronome.' },
    ]);
  }
  stats(): StatLine[] {
    const iv = this.det.intervals;
    return [
      { label: 'Between legs', value: String(this.reps()) },
      { label: 'Avg time', value: iv.length ? `${mean(iv).toFixed(2)}s` : '—' },
      { label: 'Fastest', value: iv.length ? `${Math.min(...iv).toFixed(2)}s` : '—' },
      { label: 'Eyes up', value: `${Math.round(this.head.pct)}%` },
    ];
  }
  metrics() { const iv = this.det.intervals; return { legs: this.reps(), fastestLegs: iv.length ? Math.min(...iv) : 0, avgLegs: mean(iv), eyesUp: Math.round(this.head.pct) }; }
}

class SlideAnalyzer implements Analyzer {
  right = new CycleCounter(0.5, 300); left = new CycleCounter(0.5, 300);
  hipYs: number[] = []; knees: number[] = []; feet: number[] = []; tor: number[] = [];
  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    const hip = hipMid(p), tor = torso(p);
    this.right.push(hip.x, tor, f.t); this.left.push(-hip.x, tor, f.t);
    this.hipYs.push(hip.y / tor); this.tor.push(tor);
    if (legsVisible(p)) {
      this.knees.push(kneeAngle(p));
      this.feet.push(dist(p[L.leftAnkle], p[L.rightAnkle]) / shoulderWidth(p));
    }
  }
  reps() { return this.right.count + this.left.count; }
  cue() { const k = median(this.knees.slice(-30)); return k > 150 ? 'Stay low!' : null; }
  grade() {
    const bob = std(this.hipYs.slice(10)), k = median(this.knees);
    const narrow = this.feet.length ? [...this.feet].sort((a, b) => a - b)[Math.floor(this.feet.length * 0.1)] : 0;
    return gradeCriteria([
      { name: 'Reps', weight: 2, score: band(this.reps(), 14, 99, 12), detail: `${this.reps()} slides`, tip: 'Push off the trail foot harder to cover more slides.' },
      { name: 'Level hips', weight: 3, score: band(bob, 0, 0.06, 0.15), detail: `${(bob * 100).toFixed(0)}% bounce`, tip: 'Stay level — your head and hips are bouncing. Glide, don’t hop.' },
      { name: 'Stance', weight: 2, score: this.knees.length ? band(k, 100, 140, 45) : 50, detail: `${Math.round(k)}° knee bend`, tip: `Sit lower in your slide (${Math.round(k)}°, aim for 100–140°).` },
      { name: 'Wide base', weight: 2, score: this.feet.length ? band(narrow, 1.0, 5, 0.8) : 50, detail: `feet ${narrow.toFixed(1)}× shoulder width at narrowest`, tip: 'Never click your heels — keep feet wider than your shoulders.' },
    ]);
  }
  stats(): StatLine[] {
    return [
      { label: 'Slides', value: String(this.reps()) },
      { label: 'Knee bend', value: this.knees.length ? `${Math.round(median(this.knees))}°` : '—' },
      { label: 'Hip bounce', value: `${(std(this.hipYs.slice(10)) * 100).toFixed(0)}%` },
    ];
  }
  metrics() { return { reps: this.reps() }; }
}

class FormAnalyzer implements Analyzer {
  state: 'ready' | 'up' | 'follow' = 'ready';
  setAngle = 180; minSpeed = Infinity; prevW: Pt | null = null; maxExt = 0; holdStart = 0; dipKnee = 180; releaseHigh = 0;
  rec: { set: number; ext: number; hold: number; dip: number; high: number }[] = [];
  kneeHist: { t: number; k: number }[] = [];
  constructor(public hand: Hand) {}
  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    const w = wrist(p, this.hand), nose = p[L.nose], tor = torso(p);
    const sh = p[this.hand === 'left' ? L.leftShoulder : L.rightShoulder];
    const el = elbowAngle(p, this.hand);
    if (legsVisible(p)) { this.kneeHist.push({ t: f.t, k: kneeAngle(p) }); while (this.kneeHist.length && f.t - this.kneeHist[0].t > 2000) this.kneeHist.shift(); }
    if (this.state === 'ready') {
      if (w.y < sh.y - tor * 0.15) { this.state = 'up'; this.setAngle = el; this.minSpeed = Infinity; this.prevW = null; this.maxExt = el; this.dipKnee = Math.min(180, ...this.kneeHist.map((k) => k.k)); }
    } else if (this.state === 'up') {
      // Set point: where the ball "loads" above the forehead — the slowest wrist moment
      // above the nose before the arm extends.
      if (w.y < nose.y && el < 140 && this.prevW) {
        const sp = Math.hypot(w.x - this.prevW.x, w.y - this.prevW.y) / Math.max(1e-3, f.dt);
        if (sp < this.minSpeed) { this.minSpeed = sp; this.setAngle = el; }
      }
      this.prevW = { x: w.x, y: w.y };
      this.maxExt = Math.max(this.maxExt, el);
      if (el > 150 && w.y < nose.y) { this.state = 'follow'; this.holdStart = f.t; this.releaseHigh = (nose.y - w.y) / tor; }
      if (w.y > sh.y + tor * 0.1) this.state = 'ready';
    } else {
      this.maxExt = Math.max(this.maxExt, el);
      this.releaseHigh = Math.max(this.releaseHigh, (nose.y - w.y) / tor);
      if (w.y > nose.y || el < 125) {
        this.rec.push({ set: this.setAngle, ext: this.maxExt, hold: (f.t - this.holdStart) / 1000, dip: this.dipKnee, high: this.releaseHigh });
        this.state = 'ready';
      }
    }
  }
  reps() { return this.rec.length; }
  cue() {
    const r = this.rec[this.rec.length - 1];
    if (!r) return null;
    if (r.hold < 0.4) return 'Hold the follow-through!';
    if (r.ext < 155) return 'Extend fully';
    if (r.set < 70) return 'Elbow too tight';
    return null;
  }
  grade() {
    const m = (k: keyof FormAnalyzer['rec'][0]) => median(this.rec.map((r) => r[k]));
    const n = this.rec.length;
    if (!n) return gradeCriteria([{ name: 'Reps', weight: 1, score: 0, detail: 'no reps detected', tip: 'Stand side-on to the camera with your shooting arm closest to it and shoot the ball straight up.' }]);
    const dip = m('dip');
    return gradeCriteria([
      { name: 'Set point', weight: 2, score: band(m('set'), 75, 105, 40), detail: `${Math.round(m('set'))}° elbow at set`, tip: `At the set point make an "L": elbow ${Math.round(m('set'))}°, aim for ~90°.` },
      { name: 'Extension', weight: 2, score: band(m('ext'), 160, 180, 40), detail: `${Math.round(m('ext'))}° at release`, tip: `Lock out the shooting elbow at release (${Math.round(m('ext'))}° — aim for 160°+).` },
      { name: 'Follow-through', weight: 2, score: band(m('hold'), 0.5, 4, 0.5), detail: `${m('hold').toFixed(2)}s hold`, tip: `Hold the goose-neck follow-through until the ball lands (${m('hold').toFixed(1)}s, aim ≥0.5s).` },
      { name: 'High release', weight: 1, score: band(m('high'), 0.55, 3, 0.5), detail: 'release above forehead', tip: 'Release higher — the ball should leave your hand above your forehead.' },
      { name: 'Leg drive', weight: 1, score: dip < 179 ? band(dip, 110, 155, 30) : 50, detail: dip < 179 ? `${Math.round(dip)}° knee dip` : 'legs not visible', tip: 'Use your legs: dip your knees before you shoot.' },
      { name: 'Reps', weight: 1, score: band(n, 8, 99, 8), detail: `${n} reps`, tip: 'Get more reps in — keep a smooth, repeatable rhythm.' },
    ]);
  }
  stats(): StatLine[] {
    const m = (k: keyof FormAnalyzer['rec'][0]) => (this.rec.length ? median(this.rec.map((r) => r[k])) : 0);
    return [
      { label: 'Reps', value: String(this.rec.length) },
      { label: 'Set-point elbow', value: this.rec.length ? `${Math.round(m('set'))}°` : '—' },
      { label: 'Release extension', value: this.rec.length ? `${Math.round(m('ext'))}°` : '—' },
      { label: 'Follow-through', value: this.rec.length ? `${m('hold').toFixed(2)}s` : '—' },
    ];
  }
  metrics() { return { reps: this.rec.length }; }
}

class JumpAnalyzer implements Analyzer {
  jd = new JumpDetector(); body = new BodyScale(); heights: number[] = []; landKnees: number[] = []; pending: number | null = null; minKnee = 180;
  constructor(public heightIn: number) {}
  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    if (!this.jd.airborne) this.body.push(p);
    const ev = this.jd.update(p, f.t);
    if (ev) {
      const ppi = this.body.pxPerIn(this.heightIn);
      if (ppi > 0) { this.heights.push(ev.heightPx / ppi); this.pending = f.t; this.minKnee = 180; }
    }
    if (this.pending !== null && legsVisible(p)) {
      this.minKnee = Math.min(this.minKnee, kneeAngle(p));
      if (f.t - this.pending > 450) { this.landKnees.push(this.minKnee); this.pending = null; }
    }
  }
  reps() { return this.heights.length; }
  cue() { const k = this.landKnees[this.landKnees.length - 1]; return k && k > 155 ? 'Land soft — bend your knees!' : null; }
  grade() {
    if (!this.heights.length) return gradeCriteria([{ name: 'Jumps', weight: 1, score: 0, detail: 'no jumps detected', tip: 'Make sure your feet stay in view, then explode up.' }]);
    const avg = mean(this.heights), cv = std(this.heights) / Math.max(1, avg), land = median(this.landKnees);
    return gradeCriteria([
      { name: 'Height', weight: 3, score: band(avg, 16, 60, 14), detail: `${avg.toFixed(1)}" average`, tip: `Load deeper and swing your arms — ${avg.toFixed(1)}" average.` },
      { name: 'Soft landing', weight: 2, score: this.landKnees.length ? band(land, 95, 145, 40) : 50, detail: `${Math.round(land)}° knee flex on landing`, tip: 'Land softly on the balls of your feet, knees bent — protect your knees.' },
      { name: 'Consistency', weight: 1, score: band(cv, 0, 0.12, 0.4), detail: `${Math.round(cv * 100)}% variation`, tip: 'Make every jump max-effort and repeatable.' },
      { name: 'Reps', weight: 1, score: band(this.heights.length, 8, 99, 8), detail: `${this.heights.length} jumps`, tip: 'Complete all 8 reps.' },
    ]);
  }
  stats(): StatLine[] {
    return [
      { label: 'Jumps', value: String(this.heights.length) },
      { label: 'Best', value: this.heights.length ? `${Math.max(...this.heights).toFixed(1)}"` : '—' },
      { label: 'Average', value: this.heights.length ? `${mean(this.heights).toFixed(1)}"` : '—' },
    ];
  }
  metrics() { return { bestJump: this.heights.length ? Math.max(...this.heights) : 0, jumps: this.heights.length }; }
}

const floorSetup = 'Prop your device on the floor, front camera facing you, and step back until your whole body is on screen.';

export const WORKOUTS: Workout[] = [
  {
    id: 'pound', name: 'Power Pound', category: 'Handling', facing: 'user', view: 'front', duration: 30, needsLegs: true,
    blurb: 'Hard, fast one-hand pounds from a low stance with your eyes up.', setup: floorSetup, loop: 4,
    cues: [{ at: 0, text: 'Sit low — knees bent, chest up' }, { at: 1.5, text: 'Pound HARD to hip height' }, { at: 3, text: 'Eyes on the screen, never the ball' }],
    demo: poundDemo, analyzer: (h) => new PoundAnalyzer(h),
  },
  {
    id: 'cross', name: 'Low Crossover', category: 'Handling', facing: 'user', view: 'front', duration: 30, needsLegs: true,
    blurb: 'Quick, low side-to-side crossovers below the knees.', setup: floorSetup, loop: 4.4,
    cues: [{ at: 0, text: 'Wide stance, sit low' }, { at: 1.5, text: 'Cross it LOW — below your knees' }, { at: 3, text: 'Snap it quick, eyes up' }],
    demo: (t) => crossDemo(t), analyzer: () => new CrossAnalyzer(),
  },
  {
    id: 'legs', name: 'Between the Legs', category: 'Handling', facing: 'user', view: 'front', duration: 30, needsLegs: true,
    blurb: 'Rapid between-the-legs dribbles from a split stance — timed rep by rep.', setup: floorSetup, loop: 2.8,
    cues: [{ at: 0, text: 'Split stance — one foot forward' }, { at: 0.9, text: 'Push it LOW between your feet' }, { at: 1.8, text: 'Catch with the other hand, eyes up' }],
    demo: (t) => legsDemo(t), analyzer: () => new LegsAnalyzer(),
  },
  {
    id: 'slides', name: 'Defensive Slides', category: 'Defense', facing: 'user', view: 'front', duration: 30, needsLegs: true,
    blurb: 'Lateral slides with a wide base and level hips.', setup: floorSetup, loop: 5.2,
    cues: [{ at: 0, text: 'Low stance, hands wide' }, { at: 1.6, text: 'Push off the trail foot' }, { at: 3.2, text: 'Never click your heels, stay level' }],
    demo: (t) => slideDemo(t), analyzer: () => new SlideAnalyzer(),
  },
  {
    id: 'form', name: 'Form Shooting', category: 'Shooting', facing: 'user', view: 'side', duration: 45, targetReps: 12, needsLegs: false,
    blurb: 'Perfect your mechanics: dip, L-shaped set point, full extension, hold the follow-through.',
    setup: 'Prop your device up with the front camera. Stand SIDE-ON (shooting arm toward the camera), 6–8 ft away. Shoot straight up — no hoop needed.', loop: 3.4,
    cues: [{ at: 0, text: 'Ball at your shot pocket' }, { at: 0.6, text: 'Dip with your legs' }, { at: 1.1, text: 'Elbow in an "L" at the set point' }, { at: 1.6, text: 'Extend — snap the wrist' }, { at: 2.1, text: 'Hold the follow-through' }],
    demo: (t) => shootDemo(t), analyzer: (h) => new FormAnalyzer(h),
  },
  {
    id: 'jumps', name: 'Power Jumps', category: 'Athleticism', facing: 'user', view: 'front', duration: 40, targetReps: 8, needsLegs: true,
    blurb: 'Max-effort vertical jumps with soft, controlled landings.', setup: floorSetup, loop: 2.4,
    cues: [{ at: 0, text: 'Load: hips back, arms back' }, { at: 0.8, text: 'Explode — swing arms up' }, { at: 1.35, text: 'Land soft, knees bent' }],
    demo: (t) => jumpDemo(t), analyzer: (_h, hi) => new JumpAnalyzer(hi),
  },
];

export const workoutById = (id: string) => WORKOUTS.find((w) => w.id === id)!;
