import { Drill, Popups, label, openRing, type Hud, type SimHint } from './base';
import type { Frame, Hand, Pt, StatLine } from '../core/types';
import type { Settings } from '../core/storage';
import { ease } from '../core/kids';
import { L, clamp, handTip, mean, torso, torsoVisible } from '../core/pose';
import { DribbleTracker } from '../analysis/dribble';
import { sfx } from '../core/audio';

const HITS_PER_LEVEL = 5;

/** Button lifetime (ms) for a level: starts relaxed, gets faster every level. */
export function lifeForLevel(level: number, s?: Settings) {
  const k = s ? ease(s).life * (s.difficulty === 'rookie' ? 1.2 : 1) : 1;
  return Math.max(650, 3000 * Math.pow(0.87, level - 1)) * k;
}

interface Btn { p: Pt; r: number; born: number; life: number; hand: Hand | 'any'; rel: { dx: number; dy: number } }

/**
 * Dribble Rush: an endless arcade game. Keep dribbling and smash the buttons that pop up
 * around you. Every 5 hits is a new level and everything speeds up. No clock — one missed
 * button and it's game over. Beat your best level.
 */
export class RushDrill extends Drill {
  mode = 'handling' as const;
  id = 'rush';
  title = 'Dribble Rush';
  facing = 'user' as const;
  needsBall = true;

  level = 1;
  hits = 0;
  lives = ease(this.cfg).lives;
  private readonly maxLives = this.lives;
  private btn: Btn | null = null;
  private nextAt = 0;
  private dribble = new DribbleTracker('any');
  private popups = new Popups();
  private reactions: number[] = [];
  private flash = 0;
  private levelFlashT = -9999;
  gameOverReason = '';

  constructor(cfg?: Settings, public best = 0) { super(cfg); this.duration = null; }

  private spawn(f: Frame, p: Pt[]) {
    const tor = torso(p);
    const sh = { x: (p[L.leftShoulder].x + p[L.rightShoulder].x) / 2, y: (p[L.leftShoulder].y + p[L.rightShoulder].y) / 2 };
    // Anywhere in reach around the upper body, alternating sides so both hands work.
    const side = this.hits % 2 === 0 ? 1 : -1;
    const ang = (-50 + Math.random() * 150) * (Math.PI / 180);
    const rad = (0.9 + Math.random() * 0.55) * tor * 1.1;
    const rel = { dx: side * Math.cos(ang) * rad, dy: -Math.sin(ang) * rad };
    const life = lifeForLevel(this.level, this.cfg);
    const r = Math.max(0.2, 0.34 - (this.level - 1) * 0.012) * ease(this.cfg).size * tor;
    this.btn = { p: { x: clamp(sh.x + rel.dx, 64, f.w - 64), y: clamp(sh.y + rel.dy, Math.min(200, f.h * 0.3), f.h - 60) }, r, born: f.t, life, hand: 'any', rel };
  }

  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    this.bodyX = (p[L.leftShoulder].x + p[L.rightShoulder].x) / 2;
    if (this.dribble.update(f)) this.score += 1;
    const dribbling = this.dribble.isDribbling(f.t, 1500 * ease(this.cfg).gap);
    if (!this.btn) {
      if (f.t >= this.nextAt && dribbling) this.spawn(f, p);
      return;
    }
    const b = this.btn;
    // Follow the body so the button stays reachable.
    const sh = { x: (p[L.leftShoulder].x + p[L.rightShoulder].x) / 2, y: (p[L.leftShoulder].y + p[L.rightShoulder].y) / 2 };
    b.p.x += (clamp(sh.x + b.rel.dx, 64, f.w - 64) - b.p.x) * 0.15;
    b.p.y += (clamp(sh.y + b.rel.dy, Math.min(200, f.h * 0.3), f.h - 60) - b.p.y) * 0.15;
    if (!dribbling) { b.born += f.dt * 1000; return; } // frozen until you dribble again
    const tips = [handTip(p, 'left'), handTip(p, 'right')];
    if (tips.some((t) => Math.hypot(t.x - b.p.x, t.y - b.p.y) < b.r * 1.15)) {
      this.hits++;
      this.reactions.push((f.t - b.born) / 1000);
      const pts = 50 + this.level * 10;
      this.score += pts;
      this.popups.add(`+${pts}`, b.p);
      sfx.hit();
      this.btn = null;
      this.nextAt = f.t + Math.max(120, 450 - this.level * 25);
      if (this.hits % HITS_PER_LEVEL === 0) {
        this.level++;
        this.levelFlashT = f.t;
        sfx.go();
        this.say(`Level ${this.level}!`, true);
      }
      this.flash = 1;
    } else if (f.t - b.born > b.life) {
      this.gameOverReason = 'Missed a button';
      this.popups.add('MISS', b.p, '#FF6B6B');
      sfx.miss();
      this.btn = null;
      if (--this.lives > 0) {
        this.nextAt = f.t + 1500;
        this.say(this.lives === 1 ? 'Oops! Last life. You can do it!' : `Oops! ${this.lives} lives left. Keep going!`, true);
        return;
      }
      this.say(`Game over. You made it to level ${this.level}.${this.level > this.best && this.best ? ' New record!' : ''}`, true);
      this.done = true;
    }
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    if (this.btn) {
      const b = this.btn;
      const frac = 1 - (f.t - b.born) / b.life;
      const pulse = 1 + 0.08 * Math.sin(f.t / (60 - Math.min(40, this.level * 3)));
      openRing(g, b.p, b.r * pulse, { frac });
    }
    if (!this.dribble.isDribbling(f.t, 1500 * ease(this.cfg).gap) && this.elapsed > 1.5 && !this.done) label(g, 'KEEP DRIBBLING', { x: f.w / 2, y: f.h * 0.3 }, 30, '#FFD84D');
    const since = f.t - this.levelFlashT;
    if (since < 1200) {
      g.save(); g.globalAlpha = 1 - since / 1200;
      label(g, `LEVEL ${this.level}`, { x: f.w / 2, y: f.h * 0.42 }, 56 + since / 40, '#FFD84D');
      label(g, 'FASTER!', { x: f.w / 2, y: f.h * 0.42 + 54 }, 26, '#FF7A1A');
      g.restore();
    }
    // Level progress pips
    const into = this.hits % HITS_PER_LEVEL;
    for (let i = 0; i < HITS_PER_LEVEL; i++) {
      g.beginPath(); g.arc(f.w / 2 - 40 + i * 20, f.h - 100, 6, 0, Math.PI * 2);
      g.fillStyle = i < into ? '#7CFFB2' : 'rgba(255,255,255,0.3)'; g.fill();
    }
    if (this.flash > 0) { g.save(); g.fillStyle = `rgba(124,255,178,${this.flash * 0.15})`; g.fillRect(0, 0, f.w, f.h); g.restore(); this.flash -= f.dt * 4; }
    this.popups.draw(g, f.dt);
  }

  hud(): Hud {
    return {
      big: `LV ${this.level}`, bigLabel: `${this.score} PTS`,
      timer: undefined,
      chips: [
        ...(this.maxLives > 1 ? [{ label: 'Lives', value: '❤️'.repeat(this.lives) || '—' }] : []),
        { label: 'Hits', value: String(this.hits) },
        { label: 'Best', value: this.best ? `LV ${this.best}` : '—', tone: this.level > this.best && this.best ? 'good' : undefined },
        { label: 'Speed', value: `${(lifeForLevel(this.level, this.cfg) / 1000).toFixed(1)}s` },
        { label: 'Dribbles', value: String(this.dribble.count) },
      ],
    };
  }

  simHint(): SimHint | null {
    if (!this.btn) return { kind: 'reach' };
    // Mirrored selfie view: the athlete's left hand is on the left of the screen.
    return { kind: 'reach', target: this.btn.p, hand: this.btn.p.x < this.bodyX ? 'left' : 'right' };
  }
  private bodyX = 0;

  metrics() {
    return { rushLevel: this.level, rushPrevBest: this.best, rushHits: this.hits, avgReaction: this.reactions.length ? mean(this.reactions) : 0, dribbles: this.dribble.count };
  }

  stats(): StatLine[] {
    const m = this.metrics();
    return [
      { label: 'Level reached', value: String(m.rushLevel), hint: this.best ? (m.rushLevel > this.best ? `New record! (was ${this.best})` : `Best: level ${this.best}`) : 'First game — set the bar!' },
      { label: 'Buttons hit', value: String(m.rushHits) },
      { label: 'Avg reaction', value: m.avgReaction ? `${m.avgReaction.toFixed(2)}s` : '—' },
      { label: 'Top speed', value: `${(lifeForLevel(m.rushLevel, this.cfg) / 1000).toFixed(2)}s per button` },
      { label: 'Dribbles', value: String(m.dribbles) },
    ];
  }
}
