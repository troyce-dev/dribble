import { Drill, DIFF, Popups, fmtTime, glowCircle, label, ringProgress, type Hud, type SimHint } from './base';
import type { Frame, Pt, StatLine } from '../core/types';
import { L, clamp, handTip, hipMid, legsVisible, mean, median, shoulderWidth, torso, torsoVisible, ankleMid } from '../core/pose';
import { JumpDetector } from '../analysis/jump';
import { sfx } from '../core/audio';
import type { Settings } from '../core/storage';

export type AgilityKind = 'shuffle' | 'reaction' | 'star';

export const AGILITY_INFO: Record<AgilityKind, { title: string; desc: string }> = {
  shuffle: { title: 'Lateral Shuffle', desc: 'Defensive-slide between virtual cones. Get your hips past each cone.' },
  reaction: { title: 'Reaction Touch', desc: 'Touch markers as they pop up — high ones need a jump, low ones a deep squat.' },
  star: { title: 'Star Drill', desc: 'Follow the arrows: slide left/right, sprint toward the camera, backpedal, jump.' },
};

type Cue = 'LEFT' | 'RIGHT' | 'FORWARD' | 'BACK' | 'JUMP';

/** Converts pixels to inches using the athlete's height and their standing pixel height. */
export class BodyScale {
  private samples: number[] = [];
  push(p: Pt[]) {
    if (!legsVisible(p)) return;
    const h = ankleMid(p).y - p[L.nose].y;
    if (h > 0) { this.samples.push(h); if (this.samples.length > 120) this.samples.shift(); }
  }
  pxPerIn(heightIn: number) {
    const m = median(this.samples);
    return m > 0 ? m / (0.89 * heightIn) : 0;
  }
}

export class AgilityDrill extends Drill {
  mode = 'agility' as const;
  facing = 'user' as const;
  needsLegs = true;
  id: string;
  title: string;

  private reps = 0;
  private repTimes: number[] = [];
  private popups = new Popups();
  private jump = new JumpDetector();
  private body = new BodyScale();
  private jumpsIn: number[] = [];
  private diff = DIFF[this.cfg.difficulty];
  // shuffle
  private side: -1 | 1 = 1;
  private cueT = 0;
  // reaction
  private marker: { p: Pt; r: number; born: number; type: 'hand' | 'jump' | 'low' } | null = null;
  private nextAt = 0;
  private missed = 0;
  // star
  private cue: Cue | null = null;
  private needCenter = false;
  private baseScale = 0;
  private baseX = 0;

  constructor(public kind: AgilityKind, duration = 30, cfg?: Settings) {
    super(cfg);
    this.duration = duration;
    this.id = `agility-${kind}`;
    this.title = AGILITY_INFO[kind].title;
  }

  setupMessage(f: Frame) {
    if (!f.pose) return 'Step back until your whole body — head to feet — is on screen';
    if (!legsVisible(f.pose)) return 'Move back: we need to see your feet';
    return null;
  }

  onCountdown(f: Frame) {
    if (!torsoVisible(f.pose)) return;
    this.body.push(f.pose);
    this.baseScale = shoulderWidth(f.pose);
    this.baseX = hipMid(f.pose).x;
    this.jump.update(f.pose, f.t);
  }

  private rep(f: Frame, p: Pt, txt = 'NICE') {
    this.reps++;
    const rt = (f.t - this.cueT) / 1000;
    this.repTimes.push(rt);
    this.score += Math.round(100 + Math.max(0, 2 - rt) * 50);
    this.popups.add(`${txt} ${rt.toFixed(2)}s`, p);
    sfx.hit();
    this.cueT = f.t;
  }

  private coneX(f: Frame, s: number) { return f.w / 2 + s * f.w * this.diff.cones; }

  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    this.body.push(p);
    const ev = this.jump.update(p, f.t);
    if (ev) {
      const ppi = this.body.pxPerIn(this.cfg.heightIn);
      if (ppi > 0) {
        const inches = ev.heightPx / ppi;
        if (inches > 2) { this.jumpsIn.push(inches); this.popups.add(`${inches.toFixed(1)}" jump`, { x: f.w / 2, y: f.h * 0.2 }, '#FFD84D'); }
      }
    }
    const hip = hipMid(p);
    if (this.kind === 'shuffle') {
      if (!this.cueT) { this.cueT = f.t; this.say(this.side > 0 ? 'Go right' : 'Go left'); }
      const cx = this.coneX(f, this.side);
      if ((this.side > 0 && hip.x > cx) || (this.side < 0 && hip.x < cx)) {
        this.rep(f, { x: cx, y: f.h * 0.75 });
        this.side = (this.side * -1) as -1 | 1;
      }
    } else if (this.kind === 'reaction') {
      this.updateReaction(f, p);
    } else {
      this.updateStar(f, p, hip);
    }
  }

  private updateReaction(f: Frame, p: Pt[]) {
    const tor = torso(p), hip = hipMid(p);
    if (!this.marker && f.t >= this.nextAt) {
      const roll = Math.random();
      const type = roll < 0.18 ? 'jump' : roll < 0.36 ? 'low' : 'hand';
      const x = clamp(hip.x + (Math.random() * 2 - 1) * tor * 2.1, 50, f.w - 50);
      const headY = p[L.nose].y;
      const y = type === 'jump' ? headY - tor * 1.25 : type === 'low' ? hip.y + tor * 0.55 : headY + (Math.random() * 1.6 - 0.6) * tor;
      this.marker = { p: { x: type === 'jump' ? hip.x : x, y: clamp(y, 70, f.h - 50) }, r: 0.33 * tor * this.diff.size, born: f.t, type };
      this.cueT = f.t;
      if (type === 'jump') this.say('Jump!'); else if (type === 'low') this.say('Get low!');
      sfx.tick();
    }
    const m = this.marker;
    if (!m) return;
    const hands = [handTip(p, 'left'), handTip(p, 'right')];
    const jumpedNow = this.jump.airborne && this.jump.takeoffT >= m.born - 50 && this.jump.current() > tor * 0.25;
    const touched = (m.type !== 'jump' && hands.some((h) => Math.hypot(h.x - m.p.x, h.y - m.p.y) < m.r * 1.2)) || (m.type === 'jump' && (jumpedNow || hands.some((h) => Math.hypot(h.x - m.p.x, h.y - m.p.y) < m.r * 1.2)));
    if (touched) { this.rep(f, m.p, m.type === 'jump' ? 'UP!' : 'HIT'); this.marker = null; this.nextAt = f.t + 350; }
    else if (f.t - m.born > this.diff.life * 1000 + 800) { this.missed++; this.popups.add('MISS', m.p, '#FF6B6B'); sfx.miss(); this.marker = null; this.nextAt = f.t + 500; }
  }

  private updateStar(f: Frame, p: Pt[], hip: Pt) {
    const sc = shoulderWidth(p);
    const dx = hip.x - this.baseX;
    const centered = !this.jump.airborne && Math.abs(dx) < f.w * 0.09 && Math.abs(sc / this.baseScale - 1) < 0.14;
    if (this.needCenter) {
      if (centered) { this.needCenter = false; this.cue = null; this.nextAt = f.t + 300; }
      return;
    }
    if (!this.cue && f.t >= this.nextAt) {
      const opts: Cue[] = ['LEFT', 'RIGHT', 'FORWARD', 'JUMP'];
      this.cue = opts[Math.floor(Math.random() * opts.length)];
      this.cueT = f.t;
      this.say(this.cue === 'FORWARD' ? 'Sprint up' : this.cue.toLowerCase(), true);
    }
    if (!this.cue) return;
    // On a mirrored selfie view, "LEFT" means screen-left.
    const done =
      (this.cue === 'LEFT' && dx < -f.w * this.diff.cones * 0.8) ||
      (this.cue === 'RIGHT' && dx > f.w * this.diff.cones * 0.8) ||
      (this.cue === 'FORWARD' && sc / this.baseScale > 1.3) ||
      (this.cue === 'JUMP' && this.jump.airborne && this.jump.takeoffT >= this.cueT - 50 && this.jump.current() > torso(p) * 0.2);
    if (done) { this.rep(f, hip, this.cue); this.needCenter = true; this.cue = 'BACK'; }
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const p = f.pose;
    if (this.kind === 'shuffle') {
      for (const s of [-1, 1] as const) {
        const x = this.coneX(f, s);
        const active = s === this.side;
        const y = p && legsVisible(p) ? ankleMid(p).y : f.h * 0.8;
        drawCone(g, { x, y }, active ? 46 : 34, active ? '#FF7A1A' : 'rgba(255,255,255,0.4)');
        g.save(); g.setLineDash([10, 10]); g.strokeStyle = active ? 'rgba(255,122,26,0.8)' : 'rgba(255,255,255,0.25)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(x, 80); g.lineTo(x, f.h - 20); g.stroke(); g.restore();
      }
      label(g, this.side > 0 ? '➡' : '⬅', { x: f.w / 2 + this.side * 70, y: f.h * 0.22 }, 64, '#FF7A1A');
    } else if (this.kind === 'reaction' && this.marker) {
      const m = this.marker;
      const col = m.type === 'jump' ? '#FFD84D' : m.type === 'low' ? '#B98CFF' : '#4DD2FF';
      glowCircle(g, m.p, m.r, col, 0.25, 4);
      ringProgress(g, m.p, m.r * 1.2, 1 - (f.t - m.born) / (this.diff.life * 1000 + 800), '#fff');
      label(g, m.type === 'jump' ? 'JUMP' : m.type === 'low' ? 'LOW' : 'TAP', m.p, m.r * 0.5);
    } else if (this.kind === 'star') {
      const txt = this.cue === 'BACK' ? '⟲ BACK TO CENTER' : this.cue ? { LEFT: '⬅ LEFT', RIGHT: 'RIGHT ➡', FORWARD: '⬆ SPRINT UP', JUMP: '⤒ JUMP', BACK: '' }[this.cue] : '';
      if (txt) label(g, txt, { x: f.w / 2, y: f.h * 0.24 }, 48, this.cue === 'BACK' ? '#aaa' : '#FF7A1A');
      g.save(); g.strokeStyle = 'rgba(255,255,255,0.35)'; g.setLineDash([8, 8]); g.lineWidth = 3;
      g.strokeRect(this.baseX - f.w * 0.09, f.h * 0.35, f.w * 0.18, f.h * 0.55); g.restore();
    }
    const jh = this.jump.current();
    if (jh > 0) label(g, 'AIR!', { x: f.w / 2, y: f.h * 0.12 }, 30, '#FFD84D');
    this.popups.draw(g, f.dt);
  }

  hud(): Hud {
    const best = this.jumpsIn.length ? Math.max(...this.jumpsIn) : 0;
    return {
      big: String(this.reps), bigLabel: 'REPS',
      timer: this.duration ? fmtTime(this.duration - this.elapsed) : undefined,
      chips: [
        { label: 'Score', value: String(Math.round(this.score)) },
        { label: 'Avg', value: this.repTimes.length ? `${mean(this.repTimes).toFixed(2)}s` : '—' },
        ...(this.kind === 'reaction' ? [{ label: 'Missed', value: String(this.missed), tone: this.missed ? 'bad' as const : undefined }] : []),
        { label: 'Best jump', value: best ? `${best.toFixed(1)}"` : '—' },
      ],
    };
  }

  simHint(): SimHint | null {
    if (this.kind === 'shuffle') return { kind: 'move', target: { x: this.side, y: 0 } };
    if (this.kind === 'reaction' && this.marker) {
      return this.marker.type === 'jump' ? { kind: 'jump' } : { kind: 'reach', target: this.marker.p };
    }
    if (this.kind === 'star') {
      if (this.cue === 'BACK' || !this.cue) return { kind: 'center' };
      if (this.cue === 'JUMP') return { kind: 'jump' };
      if (this.cue === 'FORWARD') return { kind: 'forward' };
      return { kind: 'move', target: { x: this.cue === 'LEFT' ? -1 : 1, y: 0 } };
    }
    return null;
  }

  metrics() {
    return {
      reps: this.reps,
      avgReaction: this.repTimes.length ? mean(this.repTimes) : 0,
      bestJump: this.jumpsIn.length ? Math.max(...this.jumpsIn) : 0,
      jumps: this.jumpsIn.length,
      missed: this.missed,
    };
  }

  stats(): StatLine[] {
    const m = this.metrics();
    const rate = this.elapsed ? (m.reps * 60) / this.elapsed : 0;
    return [
      { label: 'Reps', value: `${m.reps}`, hint: `${rate.toFixed(0)} per minute` },
      { label: 'Avg rep time', value: m.avgReaction ? `${m.avgReaction.toFixed(2)}s` : '—', hint: 'Cue to touch' },
      { label: 'Fastest rep', value: this.repTimes.length ? `${Math.min(...this.repTimes).toFixed(2)}s` : '—' },
      { label: 'Best vertical', value: m.bestJump ? `${m.bestJump.toFixed(1)} in` : '—', hint: m.jumps ? `${m.jumps} jumps tracked` : 'No jumps tracked' },
      ...(this.kind === 'reaction' ? [{ label: 'Missed markers', value: `${m.missed}` }] : []),
    ];
  }
}

export function drawCone(g: CanvasRenderingContext2D, base: Pt, h: number, color: string) {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(base.x - h * 0.45, base.y); g.lineTo(base.x + h * 0.45, base.y); g.lineTo(base.x + h * 0.08, base.y - h); g.lineTo(base.x - h * 0.08, base.y - h);
  g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(base.x - h * 0.25, base.y - h * 0.55, h * 0.5, h * 0.12);
  g.restore();
}
