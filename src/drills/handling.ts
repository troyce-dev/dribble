import { Drill, diffFor, Popups, RING_GREEN, fmtTime, label, openRing, type Hud, type SimHint } from './base';
import type { Frame, Hand, Pt, StatLine } from '../core/types';
import { L, clamp, handTip, mean, other, torso, torsoVisible } from '../core/pose';
import { DribbleTracker } from '../analysis/dribble';
import { HeadTracker } from '../analysis/head';
import { sfx } from '../core/audio';
import type { Settings } from '../core/storage';
import { ease, isMini } from '../core/kids';

interface Target { p: Pt; r: number; born: number; life: number; gold: boolean; rel: { ang: number; rad: number } }

/**
 * Ball-Handling AR Targets: keep dribbling with one hand while tagging virtual targets with
 * the other. Targets are placed relative to the body so they stay reachable; you can only
 * see them by keeping your eyes on the screen, not the ball.
 */
export class HandlingDrill extends Drill {
  mode = 'handling' as const;
  id = 'ar-targets';
  title = 'AR Target Dribble';
  facing = 'user' as const;
  needsBall = true;

  private dribbleHand: Hand;
  private dribble: DribbleTracker;
  private head = new HeadTracker();
  private target: Target | null = null;
  private nextSpawn = 0;
  private hits = 0; private misses = 0; private combo = 0; private bestCombo = 0;
  private reactions: number[] = [];
  private popups = new Popups();
  private switched = false;
  private totalDribbles = 0;
  private warnT = 0;
  private flash = 0;
  private diff = diffFor(this.cfg);

  constructor(duration = 60, public switchHands = true, cfg?: Settings) {
    super(cfg);
    this.duration = duration;
    this.dribbleHand = this.cfg.hand;
    this.dribble = new DribbleTracker(this.dribbleHand);
  }

  private get gap() { return 1600 * ease(this.cfg).gap; }
  /** Little ones still need to look at the ball. */
  private get coachEyes() { return !isMini(this.cfg); }
  get offHand(): Hand { return other(this.dribbleHand); }

  onCountdown(f: Frame) { this.head.calibrate(f.pose); }

  private spawn(f: Frame, p: Pt[]) {
    const tor = torso(p);
    const off = this.offHand;
    const sh = p[off === 'left' ? L.leftShoulder : L.rightShoulder];
    const osh = p[off === 'left' ? L.rightShoulder : L.leftShoulder];
    const dir = Math.sign(sh.x - osh.x) || 1;
    // Mostly on the off-hand side; occasionally overhead or across the body.
    const roll = Math.random();
    const ang = roll < 0.75 ? -60 + Math.random() * 140 : 85 + Math.random() * 50; // degrees above horizontal
    const rad = (0.85 + Math.random() * 0.4) * tor * 1.15;
    const rel = { ang, rad };
    const pos = this.place(sh, dir, rel, f);
    const n = this.hits + this.misses;
    this.target = {
      p: pos, r: 0.34 * tor * this.diff.size, born: f.t,
      life: Math.max(1.4, this.diff.life - Math.min(this.combo, 10) * 0.06) * 1000,
      gold: n > 0 && n % 7 === 6, rel,
    };
  }

  private place(sh: Pt, dir: number, rel: { ang: number; rad: number }, f: Frame): Pt {
    const a = (rel.ang * Math.PI) / 180;
    return {
      x: clamp(sh.x + dir * Math.cos(a) * rel.rad, 64, f.w - 64),
      y: clamp(sh.y - Math.sin(a) * rel.rad, Math.min(200, f.h * 0.3), f.h - 60),
    };
  }

  update(f: Frame) {
    if (this.duration && !this.switched && this.switchHands && this.elapsed >= this.duration / 2) {
      this.switched = true;
      this.totalDribbles += this.dribble.count;
      this.dribbleHand = other(this.dribbleHand);
      this.dribble = new DribbleTracker(this.dribbleHand);
      this.dribble.lastDribbleT = f.t; // grace period
      this.target = null; this.nextSpawn = f.t + 1500;
      this.say(`Switch hands! Dribble with your ${this.dribbleHand}.`, true);
      sfx.go();
    }
    const p = f.pose;
    if (!torsoVisible(p)) return;
    if (this.dribble.update(f)) this.score += 2;
    const eyesUp = this.head.update(p, f.t);
    if (!eyesUp && this.coachEyes && f.t - this.warnT > 3500) { this.warnT = f.t; this.say('Eyes up!'); sfx.warn(); }

    const dribbling = this.dribble.isDribbling(f.t, this.gap);
    if (!this.target) {
      if (f.t >= this.nextSpawn && dribbling) this.spawn(f, p);
      return;
    }
    const tg = this.target;
    // Keep the target anchored to the body as the athlete moves.
    const off = this.offHand;
    const sh = p[off === 'left' ? L.leftShoulder : L.rightShoulder];
    const osh = p[off === 'left' ? L.rightShoulder : L.leftShoulder];
    const want = this.place(sh, Math.sign(sh.x - osh.x) || 1, tg.rel, f);
    tg.p.x += (want.x - tg.p.x) * 0.15; tg.p.y += (want.y - tg.p.y) * 0.15;
    if (!dribbling) { tg.born += f.dt * 1000; return; } // paused until dribbling resumes

    const tip = handTip(p, off);
    if (Math.hypot(tip.x - tg.p.x, tip.y - tg.p.y) < tg.r * 1.15) {
      const rt = (f.t - tg.born) / 1000;
      this.reactions.push(rt);
      this.hits++; this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
      const speed = Math.max(0, 1 - (f.t - tg.born) / tg.life);
      let pts = Math.round((100 + this.combo * 10 + speed * 60) * (tg.gold ? 3 : 1) * (eyesUp || !this.coachEyes ? 1 : 0.5));
      this.score += pts;
      this.popups.add(`+${pts}`, tg.p, tg.gold ? '#FFD84D' : '#7CFFB2');
      sfx.hit();
      if (this.combo > 0 && this.combo % 5 === 0) this.say(`${this.combo} combo!`);
      this.target = null; this.nextSpawn = f.t + 250;
      this.flash = 1;
    } else if (f.t - tg.born > tg.life) {
      this.misses++; this.combo = 0;
      this.popups.add('MISS', tg.p, '#FF6B6B');
      sfx.miss();
      this.target = null; this.nextSpawn = f.t + 400;
    }
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const p = f.pose;
    if (this.head.down && this.coachEyes) {
      g.save(); g.strokeStyle = 'rgba(255,60,60,0.85)'; g.lineWidth = 14; g.strokeRect(7, 7, f.w - 14, f.h - 14); g.restore();
      label(g, 'EYES UP!', { x: f.w / 2, y: f.h * 0.42 }, 44, '#FF5A5A');
    }
    if (p && torsoVisible(p)) {
      const tip = handTip(p, this.offHand);
      openRing(g, tip, 0.1 * torso(p), { color: '#4DD2FF', lw: 3 });
    }
    if (this.target) {
      const tg = this.target;
      const frac = 1 - (f.t - tg.born) / tg.life;
      const pulse = 1 + 0.06 * Math.sin(f.t / 90);
      const col = tg.gold ? '#FFD84D' : RING_GREEN;
      const dribbling = this.dribble.isDribbling(f.t, this.gap);
      openRing(g, tg.p, tg.r * pulse, { color: dribbling ? col : '#999', frac });
      if (tg.gold) label(g, '★', tg.p, tg.r * 0.8, col);
    }
    if (!this.dribble.isDribbling(f.t, this.gap) && this.elapsed > 1.5) label(g, 'KEEP DRIBBLING', { x: f.w / 2, y: f.h * 0.3 }, 34, '#FFD84D');
    if (this.flash > 0) { g.save(); g.fillStyle = `rgba(124,255,178,${this.flash * 0.18})`; g.fillRect(0, 0, f.w, f.h); g.restore(); this.flash -= f.dt * 4; }
    this.popups.draw(g, f.dt);
  }

  hud(f: Frame): Hud {
    const dr = this.totalDribbles + this.dribble.count;
    return {
      big: String(Math.round(this.score)), bigLabel: 'SCORE',
      timer: this.duration ? fmtTime(this.duration - this.elapsed) : undefined,
      chips: [
        { label: 'Targets', value: `${this.hits}` },
        { label: 'Combo', value: `${this.combo}x`, tone: this.combo >= 5 ? 'good' : undefined },
        { label: 'Dribbles', value: `${dr}` },
        { label: '/min', value: `${Math.round(this.dribble.rate(f.t))}` },
        { label: 'Eyes up', value: `${Math.round(this.head.pct)}%`, tone: this.head.pct >= 85 ? 'good' : this.head.pct < 65 ? 'bad' : 'warn' },
        { label: 'Hand', value: this.dribbleHand === 'left' ? 'L' : 'R' },
      ],
    };
  }

  simHint(): SimHint | null {
    return { kind: 'reach', target: this.target?.p, hand: this.offHand };
  }

  metrics() {
    const dr = this.totalDribbles + this.dribble.count;
    return {
      targets: this.hits, missed: this.misses, bestCombo: this.bestCombo,
      avgReaction: this.reactions.length ? mean(this.reactions) : 0,
      dribbles: dr, dribblesPerMin: this.elapsed > 0 ? (dr * 60) / this.elapsed : 0,
      eyesUp: Math.round(this.head.pct),
    };
  }

  stats(): StatLine[] {
    const m = this.metrics();
    const acc = m.targets + m.missed ? Math.round((100 * m.targets) / (m.targets + m.missed)) : 0;
    return [
      { label: 'Targets hit', value: `${m.targets}`, hint: `${acc}% accuracy` },
      { label: 'Avg reaction', value: m.avgReaction ? `${m.avgReaction.toFixed(2)}s` : '—' },
      { label: 'Best combo', value: `${m.bestCombo}x` },
      { label: 'Dribbles', value: `${m.dribbles}`, hint: `${Math.round(m.dribblesPerMin)} per min` },
      { label: 'Eyes up', value: `${m.eyesUp}%`, hint: m.eyesUp >= 90 ? 'Elite vision' : m.eyesUp >= 75 ? 'Good — keep the chin up' : 'Trust your handle, look at the screen' },
    ];
  }
}
