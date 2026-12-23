import type { Facing } from '../core/camera';
import type { Zone } from '../core/ball';
import type { Frame, Pt, SessionSummary, StatLine } from '../core/types';
import { store, type Settings } from '../core/storage';
import { ease } from '../core/kids';
import { say as speak } from '../core/audio';

export interface Hud {
  big?: string;          // large centre-top number (score / reps)
  bigLabel?: string;
  timer?: string;
  chips: { label: string; value: string; tone?: 'good' | 'bad' | 'warn' }[];
  banner?: { text: string; tone: 'good' | 'bad' | 'warn' | 'info' } | null;
}

export interface SimHint { kind: 'reach' | 'move' | 'jump' | 'forward' | 'back' | 'center' | 'race' | 'legs' | 'skill'; target?: Pt; hand?: 'left' | 'right' }

export interface ActionButton { id: string; label: string; tone?: 'good' | 'bad' | 'plain'; onClick: () => void }

export abstract class Drill {
  abstract mode: SessionSummary['mode'];
  abstract id: string;
  abstract title: string;
  abstract facing: Facing;
  needsBall = false;
  needsLegs = false;
  /** Look for the ball on every camera frame, for drills that follow its path. */
  trackBallClosely = false;
  /** How many athletes the camera must track. */
  players = 1;
  /** The athlete's profile settings (hand, height, difficulty…). */
  cfg: Settings;
  /** Prefix for spoken cues (used to tell players apart in head-to-head). */
  voiceTag = '';
  /** Set by head-to-head so only one side talks at a time. */
  muted = false;
  constructor(cfg?: Settings) { this.cfg = cfg ?? store.settings; }
  protected say(text: string, priority = false) { if (!this.muted) speak(this.voiceTag ? `${this.voiceTag}, ${text}` : text, priority); }
  /** Seconds; null = open-ended (athlete ends it). */
  duration: number | null = 60;
  elapsed = 0;
  done = false;
  score = 0;
  /** Messages for the setup phase; returning null means ready for countdown. */
  setupMessage(f: Frame): string | null { return f.pose ? null : 'Step into view so your whole upper body is on screen'; }
  onCountdown(_f: Frame) {}
  abstract update(f: Frame): void;
  abstract render(g: CanvasRenderingContext2D, f: Frame): void;
  abstract hud(f: Frame): Hud;
  abstract stats(): StatLine[];
  abstract metrics(): Record<string, number>;
  summary(): SessionSummary {
    return {
      mode: this.mode, drill: this.id, title: this.title, date: Date.now(),
      durationSec: Math.round(this.elapsed), score: Math.round(this.score), stats: this.stats(), metrics: this.metrics(),
    };
  }
  /** Places on screen where the ball matters right now; the tracker looks there extra carefully. */
  zones(): Zone[] { return []; }
  simHint(): SimHint | null { return null; }
  onTap(_p: Pt, _f: Frame | null): boolean { return false; }
  buttons(): ActionButton[] { return []; }
  dispose() {}
}

// ---------- drawing helpers ----------
export function fmtTime(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const RING_GREEN = '#39FF6A';
export const BALL_YELLOW = '#FFE81A';

/**
 * The app's target marker: a thick, open green ring. A dark edge on both sides keeps it
 * readable on any gym floor or wall. `frac` (0..1) drains the ring as time runs out.
 */
export function openRing(g: CanvasRenderingContext2D, p: Pt, r: number, o: { color?: string; frac?: number; ry?: number; lw?: number } = {}) {
  const lw = o.lw ?? Math.max(6, r * 0.17), ry = o.ry ?? r, color = o.color ?? RING_GREEN;
  const path = (k = 1) => { g.beginPath(); g.ellipse(p.x, p.y, r, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); };
  g.save();
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = lw + 5; path(); g.stroke();
  if (o.frac !== undefined) { g.globalAlpha = 0.35; g.strokeStyle = color; g.lineWidth = lw; path(); g.stroke(); g.globalAlpha = 1; }
  const k = Math.max(0, Math.min(1, o.frac ?? 1));
  if (k > 0) { g.strokeStyle = color; g.lineWidth = lw; path(k); g.stroke(); }
  g.restore();
}

/** Skill Challenge zone: an open green square that fills when the ball is inside it. */
export function openSquare(g: CanvasRenderingContext2D, p: Pt, r: { w: number; h: number }, o: { color?: string; lw?: number; fill?: number } = {}) {
  const lw = o.lw ?? Math.max(6, r.h * 0.17), color = o.color ?? RING_GREEN;
  const path = () => { g.beginPath(); g.roundRect(p.x - r.w, p.y - r.h, r.w * 2, r.h * 2, Math.min(r.w, r.h) * 0.22); };
  g.save();
  if (o.fill) { const a = g.globalAlpha; g.globalAlpha = a * o.fill; g.fillStyle = color; path(); g.fill(); g.globalAlpha = a; }
  g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = lw + 5; path(); g.stroke();
  g.strokeStyle = color; g.lineWidth = lw; path(); g.stroke();
  g.restore();
}

/** Follows the ball with a bold outline and a fading trail, so the player can see it is being tracked. */
export class BallHalo {
  private trail: { x: number; y: number; r: number; t: number }[] = [];
  draw(g: CanvasRenderingContext2D, b: { x: number; y: number; r: number } | null, t: number) {
    const prev = this.trail[this.trail.length - 1];
    if (b) {
      if (prev && Math.hypot(b.x - prev.x, b.y - prev.y) > b.r * 9) this.trail = [];
      // The measured size flickers, so ease it.
      this.trail.push({ x: b.x, y: b.y, r: prev ? prev.r + (b.r - prev.r) * 0.25 : b.r, t });
    }
    this.trail = this.trail.filter((q) => t - q.t < 380);
    const now = this.trail[this.trail.length - 1];
    if (!now) return;
    g.save();
    g.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1], q = this.trail[i], k = 1 - (t - q.t) / 380;
      g.globalAlpha = 0.4 * k; g.strokeStyle = BALL_YELLOW; g.lineWidth = Math.max(2, q.r * 1.5 * k);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(q.x, q.y); g.stroke();
    }
    g.globalAlpha = 1 - (t - now.t) / 380;
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = Math.max(8, now.r * 0.34);
    g.beginPath(); g.arc(now.x, now.y, now.r * 1.15, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = BALL_YELLOW; g.lineWidth = Math.max(5, now.r * 0.22);
    g.beginPath(); g.arc(now.x, now.y, now.r * 1.15, 0, Math.PI * 2); g.stroke();
    g.restore();
  }
}

export function label(g: CanvasRenderingContext2D, text: string, p: Pt, size = 18, color = '#fff', align: CanvasTextAlign = 'center') {
  g.save();
  g.font = `800 ${size}px system-ui, -apple-system, sans-serif`;
  g.textAlign = align; g.textBaseline = 'middle';
  g.lineWidth = Math.max(3, size / 5); g.strokeStyle = 'rgba(0,0,0,0.65)';
  g.strokeText(text, p.x, p.y);
  g.fillStyle = color; g.fillText(text, p.x, p.y);
  g.restore();
}

/** Floating "+100" style popups. */
export class Popups {
  items: { text: string; p: Pt; t: number; color: string }[] = [];
  add(text: string, p: Pt, color = '#7CFFB2') { this.items.push({ text, p: { ...p }, t: 0, color }); }
  draw(g: CanvasRenderingContext2D, dt: number) {
    this.items = this.items.filter((i) => (i.t += dt) < 0.9);
    for (const i of this.items) {
      g.save(); g.globalAlpha = 1 - i.t / 0.9;
      label(g, i.text, { x: i.p.x, y: i.p.y - i.t * 60 }, 26, i.color);
      g.restore();
    }
  }
}

/** Difficulty numbers for a player, eased for kids. */
export function diffFor(s: Settings) {
  const d = DIFF[s.difficulty], e = ease(s);
  return { life: d.life * e.life, size: d.size * e.size, cones: d.cones * (s.ageGroup === 'mini' ? 0.85 : 1) };
}

export const DIFF = {
  rookie: { life: 4.2, size: 1.3, cones: 0.26 },
  pro: { life: 3.0, size: 1.0, cones: 0.32 },
  elite: { life: 2.1, size: 0.82, cones: 0.38 },
};
