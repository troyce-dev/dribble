import { Drill, fmtTime, label, type Hud, type SimHint } from './base';
import type { Frame, SessionSummary, StatLine } from '../core/types';
import { workoutById, type Analyzer, type Workout } from '../pro/workouts';
import { drawDemo } from '../pro/demo';
import { legsVisible } from '../core/pose';
import type { Settings } from '../core/storage';

export class ProDrill extends Drill {
  mode = 'pro' as const;
  facing: 'user' | 'environment';
  id: string;
  title: string;
  w: Workout;
  an: Analyzer;
  private lastCue = '';
  private lastCueT = 0;

  private target?: number;

  /** Without `secs` the workout uses its own length and stops at its rep target. */
  constructor(workoutId: string, cfg?: Settings, secs?: number) {
    super(cfg);
    this.w = workoutById(workoutId);
    this.id = `pro-${this.w.id}`;
    this.title = this.w.name;
    this.facing = this.w.facing;
    this.duration = secs ?? this.w.duration;
    this.target = secs ? undefined : this.w.targetReps;
    this.needsLegs = this.w.needsLegs;
    this.needsBall = this.w.category === 'Handling';
    this.an = this.w.analyzer(this.cfg.hand, this.cfg.heightIn);
  }

  setupMessage(f: Frame) {
    if (!f.pose) return this.w.view === 'side' ? 'Stand side-on so your whole upper body is on screen' : 'Step into view';
    if (this.needsLegs && !legsVisible(f.pose)) return 'Move back: we need to see your feet';
    return null;
  }

  update(f: Frame) {
    this.an.update(f);
    if (this.target && this.an.reps() >= this.target) this.done = true;
    const c = this.an.cue();
    if (c && (c !== this.lastCue || f.t - this.lastCueT > 5000) && f.t - this.lastCueT > 2500) { this.say(c); this.lastCue = c; this.lastCueT = f.t; }
    this.score = this.an.reps() * 10;
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const bw = Math.min(170, f.w * 0.34), bh = bw * 1.25;
    const box = { x: f.w - bw - 12, y: 120, w: bw, h: bh };
    g.save(); g.globalAlpha = 0.92;
    drawDemo(g, this.w, this.elapsed, this.cfg.hand, box, { caption: false });
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.strokeRect(box.x, box.y, box.w, box.h);
    label(g, 'PRO', { x: box.x + 22, y: box.y + 14 }, 12, '#FF7A1A');
    const c = this.an.cue();
    if (c && f.t - this.lastCueT < 2500) label(g, c, { x: f.w / 2, y: f.h * 0.82 }, 30, '#FFD84D');
  }

  hud(): Hud {
    return {
      big: String(this.an.reps()), bigLabel: this.target ? `OF ${this.target} REPS` : 'REPS',
      timer: fmtTime((this.duration ?? 0) - this.elapsed),
      chips: this.an.stats().slice(1).map((s) => ({ label: s.label, value: s.value })),
    };
  }

  simHint(): SimHint | null { return null; }
  stats(): StatLine[] { return this.an.stats(); }
  metrics() { return this.an.metrics(); }
  summary(): SessionSummary {
    const s = super.summary();
    const g = this.an.grade();
    s.grade = { letter: g.letter, score: g.score, feedback: g.feedback, breakdown: g.breakdown };
    s.score = g.score * 10;
    return s;
  }
}
