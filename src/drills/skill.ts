import { Drill, Popups, RING_GREEN, fmtTime, label, openSquare, type ActionButton, type Hud, type SimHint } from './base';
import type { Frame, StatLine } from '../core/types';
import type { Settings } from '../core/storage';
import { ease, isKid, isMini } from '../core/kids';
import { legsVisible, mean } from '../core/pose';
import { SpotTracker } from '../analysis/spots';
import { movesFor, type Move } from '../pro/moves';
import { drawMove } from '../pro/demo';
import { sfx } from '../core/audio';

/** Rep goal for a move: how many a player at this level and age should finish in the time given. */
export function repGoal(m: Move, secs: number, s: Settings) {
  const pace = { rookie: 2.2, pro: 1.6, elite: 1.2 }[s.difficulty] * { mini: 1.6, eight: 1.35, kid: 1.15, adult: 1 }[s.ageGroup];
  return Math.max(3, Math.round(secs / (m.period * pace)));
}
export const stars = (reps: number, goal: number) => (reps >= goal ? 3 : reps >= goal * 0.7 ? 2 : reps >= goal * 0.35 ? 1 : 0);

/** Demo length before each move; with intros off there is just time to get set. */
export const introFor = (s: Settings) => (s.skipIntros ? 3 : ease(s).intro);
const SIZE = { rookie: 1.25, pro: 1, elite: 0.85 };

/**
 * Skill Challenge: five moves back to back. Each move shows three numbered squares around the
 * body; take the ball through 1, 2, 3 for points. Give it one move to use it as practice.
 */
export class SkillDrill extends Drill {
  mode = 'handling' as const;
  id: string;
  title: string;
  facing = 'user' as const;
  needsBall = true;
  needsLegs = true;
  trackBallClosely = true;
  stages: { move: Move; tr: SpotTracker }[];
  private popups = new Popups();
  private announced = -1;
  private started = -1;
  private flash = [0, 0, 0];

  /** Seconds of work: one number for all moves, or one per move. Pass `intro` when several players must stay in step (head-to-head). */
  constructor(work: number | number[] = 20, cfg?: Settings, moves?: Move[], intro?: number) {
    super(cfg);
    moves ??= movesFor(this.cfg.ageGroup);
    const e = ease(this.cfg);
    this.intros = moves.map(() => intro ?? introFor(this.cfg));
    this.works = moves.map((_, i) => (typeof work === 'number' ? work : work[i] ?? 20));
    this.full = moves.length > 1;
    this.id = this.full ? 'skill-challenge' : `skill-${moves[0].id}`;
    this.title = this.full ? 'Skill Challenge' : `${moves[0].name} Spots`;
    this.stages = moves.map((move) => ({ move, tr: new SpotTracker(move, SIZE[this.cfg.difficulty] * e.size, e.stepMs) }));
    this.goals = moves.map((m, i) => repGoal(m, this.works[i], this.cfg));
    this.duration = this.total();
  }
  full: boolean;
  /** Seconds of demonstration, then of work, for each move. */
  intros: number[];
  works: number[];
  goals: number[];
  private total(n = this.works.length) { let s = 0; for (let i = 0; i < n; i++) s += this.intros[i] + this.works[i]; return s; }

  get index() { let i = 0; while (i < this.works.length - 1 && this.elapsed >= this.total(i + 1)) i++; return i; }
  get stage() { return this.stages[this.index]; }
  /** Seconds into the current stage; negative while the demo is showing. */
  get stageT() { const i = this.index; return this.elapsed - this.total(i) - this.intros[i]; }

  get canSkip() { return this.elapsed > 0 && this.stageT < 0 && !this.done; }
  /** Cuts the demo short: the move starts now. */
  skipIntro() {
    if (!this.canSkip) return;
    const i = this.index;
    this.announced = i;
    this.intros[i] = this.elapsed - this.total(i);
    this.duration = this.total();
  }
  buttons(): ActionButton[] { return this.canSkip ? [{ id: 'skip', label: 'Skip intro ⏭', tone: 'good', onClick: () => this.skipIntro() }] : []; }

  setupMessage(f: Frame) {
    if (!f.pose) return 'Step into view — whole body, ball in hand';
    if (!legsVisible(f.pose)) return 'Move back: we need to see your feet';
    return null;
  }
  // Measure size while the athlete stands tall and faces the camera.
  onCountdown(f: Frame) { for (const s of this.stages) s.tr.body.update(f.pose, true); }

  update(f: Frame) {
    const { move, tr } = this.stage;
    if (this.announced !== this.index) {
      this.announced = this.index;
      this.say(`${this.index ? 'Next up: ' : ''}${move.name}. ${this.cfg.skipIntros ? '' : isKid(this.cfg) ? move.easy : move.stand}`, true);
    }
    if (this.stageT < 0) {
      // Keep following the athlete during the demo so the squares start in the right place.
      for (const s of this.stages.slice(this.index)) s.tr.body.update(f.pose);
      return;
    }
    if (this.started !== this.index) { this.started = this.index; sfx.go(); this.say('Go!', true); }
    for (const e of tr.update(f)) {
      this.flash[e.index] = 1;
      if (e.points) this.popups.add(`+${e.points}`, { x: e.at.x, y: e.at.y - tr.half.h }, e.complete ? '#FFD84D' : '#7CFFB2');
      if (e.complete && tr.reps === this.goals[this.index]) { sfx.go(); this.popups.add('GOAL!', { x: f.w / 2, y: f.h * 0.35 }, '#FFD84D'); this.say('Goal! Keep going!', true); }
      else if (e.complete) { sfx.make(); if (tr.reps % 5 === 0) this.say(`${tr.reps} ${move.name}s!`); } else if (e.points) sfx.hit();
    }
    this.score = this.stages.reduce((a, s) => a + s.tr.points, 0);
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const { move, tr } = this.stage;
    if (this.stageT < 0 && !this.done) {
      const w = Math.min(f.w - 32, 340), h = Math.min(f.h * 0.5, w * 0.95), x = (f.w - w) / 2, y = Math.max(150, (f.h - h) / 2);
      const bh = Math.min(h, f.h - y - 12);
      if (this.elapsed > 0) {
        drawMove(g, move, this.intros[this.index] + this.stageT, this.cfg.hand, { x, y, w, h: bh });
        label(g, `${this.full ? `${this.index + 1}/${this.stages.length} · ` : ''}${move.name}`, { x: f.w / 2, y: y + 22 }, 22);
        label(g, `GO IN ${Math.ceil(-this.stageT)}`, { x: f.w / 2, y: y + bh - 20 }, 20, RING_GREEN);
      }
      return;
    }
    this.counters(g, f);
    if (this.showCoach) this.coach(g, f);
    if (tr.body.ready) {
      tr.spots().forEach((p, i) => {
        const active = i === tr.next, fl = this.flash[i];
        g.save();
        g.globalAlpha = active || fl > 0 ? 1 : 0.85;
        const pulse = active ? 1 + 0.06 * Math.sin(f.t / 90) : 1;
        openSquare(g, p, { w: tr.half.w * pulse, h: tr.half.h * pulse }, { fill: active ? 0.16 : fl * 0.6, lw: active ? Math.max(7, tr.half.h * 0.2) : 4, color: fl > 0 ? '#FFFFFF' : RING_GREEN });
        label(g, String(i + 1), p, Math.max(14, tr.half.h * 0.7), active ? '#fff' : '#d8ffe4');
        g.restore();
        this.flash[i] = Math.max(0, fl - f.dt * 4);
      });
      const tip = f.t - tr.lastBallT > 2500 ? 'SHOW ME THE BALL'
        : move.split && !tr.splitOk ? 'SPLIT YOUR FEET'
        : move.yaw && Math.abs(tr.body.yaw) < 0.25 ? 'TURN SIDEWAYS' : null;
      if (tip && this.stageT > 1.5) label(g, tip, { x: f.w / 2, y: f.h * 0.27 }, 26, '#FFD84D');
    }
    this.popups.draw(g, f.dt);
  }

  /** The coach keeps doing the move beside you, so there is always someone to copy. */
  showCoach = true;
  private coach(g: CanvasRenderingContext2D, f: Frame) {
    const wide = f.w > f.h, w = wide ? Math.min(190, f.w * 0.22) : Math.min(118, f.w * 0.29), h = w * 1.2;
    const x = f.w - w - 10, y = wide ? 72 : 138;
    g.save(); g.globalAlpha = 0.92;
    drawMove(g, this.stage.move, this.stageT, this.cfg.hand, { x, y, w, h });
    g.restore();
    label(g, 'COACH', { x: x + w / 2, y: y + 12 }, 11, '#fff');
  }

  /** Reps against the goal and live speed, big enough to read from across the room. */
  private counters(g: CanvasRenderingContext2D, f: Frame) {
    const { tr } = this.stage, goal = this.goals[this.index], k = Math.max(0.7, Math.min(1.2, f.h / 760)), met = tr.reps >= goal;
    const w = 104 * k, h = 66 * k, x = 10, y0 = Math.max(f.h * 0.34, 172);
    const box = (i: number, big: string, small: string, name: string, color: string) => {
      const y = y0 + i * (h + 8);
      g.save();
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill();
      g.font = `800 ${34 * k}px system-ui, -apple-system, sans-serif`;
      const bw = g.measureText(big).width;
      g.font = `800 ${17 * k}px system-ui, -apple-system, sans-serif`;
      const left = x + (w - bw - g.measureText(small).width) / 2;
      label(g, big, { x: left, y: y + 25 * k }, 34 * k, color, 'left');
      if (small) label(g, small, { x: left + bw, y: y + 31 * k }, 17 * k, color, 'left');
      label(g, name, { x: x + w / 2, y: y + 53 * k }, 12 * k, '#fff');
      g.restore();
    };
    box(0, String(tr.reps), `/${goal}`, 'REPS', met ? RING_GREEN : '#fff');
    if (y0 + 2 * h + 8 < f.h - 10) box(1, tr.speed(f.t).toFixed(1), '', 'REPS A SEC', '#fff');
  }

  hud(): Hud {
    const { move, tr } = this.stage;
    return {
      big: String(this.score), bigLabel: 'POINTS',
      timer: fmtTime(this.works[this.index] - Math.max(0, this.stageT)),
      chips: [
        ...(this.full ? [{ label: 'Move', value: `${this.index + 1}/${this.stages.length}` }] : []),
        { label: move.name, value: `${tr.points}`, tone: 'good' as const },
        ...(tr.streak > 1 ? [{ label: 'Streak', value: String(tr.streak) }] : []),
      ],
    };
  }

  zones() { const { tr } = this.stage; return this.stageT >= 0 && tr.body.ready ? tr.spots().map((p) => ({ ...p, ...tr.half })) : []; }
  simHint(): SimHint { return { kind: 'skill' }; }

  metrics() {
    const m: Record<string, number> = {
      spotHits: this.stages.reduce((a, s) => a + s.tr.hits, 0),
      cleanMoves: this.stages.reduce((a, s) => a + s.tr.reps, 0),
      stars: this.stages.reduce((a, s, i) => a + stars(s.tr.reps, this.goals[i]), 0),
      movesScored: this.stages.filter((s) => s.tr.reps >= 3).length,
    };
    // Points per 20 s, so records are comparable whichever stage length was picked.
    const per20 = this.stages.map((s, i) => (s.tr.points * 20) / this.works[i]);
    this.stages.forEach((s, i) => { m[`skill_${s.move.id}`] = Math.round(per20[i]); });
    if (this.full) m.skillPoints = Math.round(per20.reduce((a, b) => a + b, 0));
    return m;
  }

  stats(): StatLine[] {
    const m = this.metrics();
    const weak = this.stages.map((s, i) => ({ ...s, k: s.tr.reps / this.goals[i] })).sort((a, b) => a.k - b.k)[0];
    const reps = m.cleanMoves, tries = reps + this.stages.reduce((a, s) => a + s.tr.misses, 0);
    const even = this.stages.map((s) => s.tr.consistency).filter((v): v is number => v !== null);
    const secs = this.works.reduce((a, b, i) => a + Math.max(0, Math.min(b, this.elapsed - this.total(i) - this.intros[i])), 0);
    return [
      { label: 'Stars', value: `⭐ ${m.stars}/${this.stages.length * 3}`, hint: '3 for reaching the rep goal' },
      { label: 'Speed', value: secs ? (reps / secs).toFixed(1) : '—', hint: 'Reps a second' },
      { label: 'Accuracy', value: tries ? `${Math.round((100 * reps) / tries)}%` : '—', hint: 'Reps started that you finished' },
      { label: 'Consistency', value: even.length ? `${Math.round(mean(even))}%` : '—', hint: 'How even your rhythm was' },
      { label: 'Spots hit', value: String(m.spotHits), hint: '10 points each' },
      { label: 'Clean reps', value: String(m.cleanMoves), hint: 'All 3 spots in order: +20' },
      ...this.stages.map(({ move, tr }, i) => ({ label: `${move.icon} ${move.name}`, value: '★'.repeat(stars(tr.reps, this.goals[i])).padEnd(3, '☆'), hint: `${tr.reps}/${this.goals[i]} reps · ${tr.points} pts · best streak ${tr.bestStreak}` })),
      ...(this.full && !isMini(this.cfg) ? [{ label: 'Work on next', value: weak.move.name, hint: weak.move.steps[1] }] : []),
    ];
  }
}
