import { Drill, Popups, fmtTime, label, type Hud, type SimHint } from './base';
import type { Frame, StatLine } from '../core/types';
import type { Settings } from '../core/storage';
import { legsVisible, mean, torsoVisible } from '../core/pose';
import { BetweenLegsDetector } from '../analysis/hands';
import { DribbleTracker } from '../analysis/dribble';
import { HeadTracker } from '../analysis/head';
import { sfx } from '../core/audio';

/** Between-the-Legs Timer: counts between-the-legs dribbles and times each one. */
export class BetweenLegsDrill extends Drill {
  mode = 'handling' as const;
  id = 'between-legs';
  title = 'Between-the-Legs Timer';
  facing = 'user' as const;
  needsBall = true;
  needsLegs = true;
  det = new BetweenLegsDetector();
  private dribble = new DribbleTracker('any');
  private head = new HeadTracker();
  private popups = new Popups();
  private last: number | null = null;

  constructor(duration = 30, cfg?: Settings) { super(cfg); this.duration = duration; }

  setupMessage(f: Frame) {
    if (!f.pose) return 'Step into view — whole body, ball in hand';
    if (!legsVisible(f.pose)) return 'Move back: we need to see your feet';
    return null;
  }
  onCountdown(f: Frame) { this.head.calibrate(f.pose); }

  update(f: Frame) {
    if (!torsoVisible(f.pose)) return;
    this.dribble.update(f);
    this.head.update(f.pose, f.t);
    const iv = this.det.update(f);
    if (iv !== null) {
      this.last = iv || null;
      this.score += 50 + (iv > 0 ? Math.max(0, Math.round((1.2 - iv) * 100)) : 0);
      sfx.hit();
      this.popups.add(iv ? `${iv.toFixed(2)}s` : 'GO!', { x: f.w / 2, y: f.h * 0.3 }, iv && iv <= this.best ? '#FFD84D' : '#7CFFB2');
      const n = this.det.times.length;
      if (n % 10 === 0) this.say(`${n}. Average ${this.avg.toFixed(2)}`);
    }
  }

  get best() { return this.det.intervals.length ? Math.min(...this.det.intervals) : Infinity; }
  get avg() { return mean(this.det.intervals); }

  render(g: CanvasRenderingContext2D, f: Frame) {
    if (!this.det.stance && this.elapsed > 1) label(g, 'WIDER STANCE — SPLIT YOUR FEET', { x: f.w / 2, y: f.h * 0.36 }, 22, '#FFD84D');
    // Interval bars (last 12)
    const iv = this.det.intervals.slice(-12);
    if (iv.length) {
      const bw = Math.min(22, (f.w - 40) / 12 - 4), base = f.h - 110, maxH = 90;
      iv.forEach((v, i) => {
        const hgt = Math.min(maxH, (v / 1.5) * maxH);
        const x = 20 + i * (bw + 4);
        g.fillStyle = v <= this.best + 1e-6 ? '#FFD84D' : v < 0.8 ? '#2BD46F' : v < 1.1 ? '#FFB347' : '#FF6B6B';
        g.fillRect(x, base - hgt, bw, hgt);
      });
      label(g, 'time between legs', { x: 20, y: base + 14 }, 12, '#ccc', 'left');
    }
    if (this.last) label(g, `${this.last.toFixed(2)}s`, { x: f.w / 2, y: f.h * 0.2 }, 46, '#fff');
    this.popups.draw(g, f.dt);
  }

  hud(f: Frame): Hud {
    const n = this.det.times.length;
    return {
      big: String(n), bigLabel: 'BETWEEN LEGS',
      timer: fmtTime((this.duration ?? 0) - this.elapsed),
      chips: [
        { label: 'Best', value: isFinite(this.best) ? `${this.best.toFixed(2)}s` : '—', tone: 'good' },
        { label: 'Avg', value: this.det.intervals.length ? `${this.avg.toFixed(2)}s` : '—' },
        { label: '/min', value: this.elapsed > 2 ? String(Math.round((n * 60) / this.elapsed)) : '—' },
        { label: 'Dribbles', value: String(this.dribble.count) },
        { label: 'Eyes up', value: `${Math.round(this.head.pct)}%`, tone: this.head.pct >= 85 ? 'good' : 'warn' },
      ],
    };
  }

  simHint(): SimHint { return { kind: 'legs' }; }

  metrics() {
    const n = this.det.times.length;
    return {
      legs: n, avgLegs: this.avg, fastestLegs: isFinite(this.best) ? this.best : 0,
      legsPerMin: this.elapsed ? (n * 60) / this.elapsed : 0, eyesUp: Math.round(this.head.pct), dribbles: this.dribble.count,
    };
  }

  stats(): StatLine[] {
    const m = this.metrics();
    return [
      { label: 'Between the legs', value: String(m.legs), hint: `${Math.round(m.legsPerMin)} per minute` },
      { label: 'Fastest', value: m.fastestLegs ? `${m.fastestLegs.toFixed(2)}s` : '—', hint: 'Time between legs' },
      { label: 'Average', value: m.avgLegs ? `${m.avgLegs.toFixed(2)}s` : '—' },
      { label: 'Eyes up', value: `${m.eyesUp}%` },
      { label: 'Dribbles', value: String(m.dribbles) },
    ];
  }
}
