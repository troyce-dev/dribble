import { Drill, label, type ActionButton, type Hud } from './base';
import type { Ball, Frame, Pt, SessionSummary, StatLine } from '../core/types';
import type { Settings } from '../core/storage';
import { SkillDrill } from './skill';
import { hipMid, torsoVisible } from '../core/pose';

const COLORS = ['#FF7A1A', '#4DD2FF'];

/**
 * Head-to-Head: two athletes side by side in front of one camera. Each gets their own half of
 * the screen and their own copy of the drill; scores go up live and the higher score wins.
 */
export class HeadToHeadDrill extends Drill {
  mode: SessionSummary['mode'];
  id: string;
  title: string;
  facing = 'user' as const;
  players = 2;
  subs: Drill[];
  private halfW = 0;
  private frames: Frame[] = [];
  private firstDoneT: number | null = null;

  constructor(make: (cfg: Settings) => Drill, public cfgs: [Settings, Settings], public names: [string, string]) {
    super(cfgs[0]);
    this.subs = cfgs.map((c) => make(c));
    this.subs.forEach((s, i) => { s.voiceTag = names[i]; if (s instanceof SkillDrill) s.showCoach = false; });
    const a = this.subs[0];
    this.mode = a.mode; this.id = `h2h-${a.id}`; this.title = `Head-to-Head: ${a.title}`;
    this.needsBall = a.needsBall; this.needsLegs = a.needsLegs; this.duration = a.duration;
  }

  /** Split the full frame into each player's half (sub-drills see a narrower screen). */
  private split(f: Frame): Frame[] {
    const half = this.halfW = f.w / 2;
    const poses = (f.poses ?? (f.pose ? [f.pose] : [])).filter((p) => torsoVisible(p));
    const balls = f.balls ?? (f.ball ? [f.ball] : []);
    const used = new Set<number>();
    return [0, 1].map((i) => {
      const ox = i * half, cx = ox + half / 2;
      let best = -1, bd = Infinity;
      poses.forEach((p, j) => {
        if (used.has(j)) return;
        const hx = hipMid(p).x;
        const d = Math.abs(hx - cx) + (hx >= ox && hx < ox + half ? 0 : half);
        if (d < bd) { bd = d; best = j; }
      });
      let pose: Pt[] | null = null;
      if (best >= 0 && bd < half) { used.add(best); pose = poses[best].map((q) => ({ ...q, x: q.x - ox })); }
      const b: Ball | undefined = balls.filter((x) => x.x >= ox && x.x < ox + half).sort((a, c) => c.score - a.score)[0];
      return { ...f, w: half, pose, ball: b ? { ...b, x: b.x - ox } : null, poses: undefined, balls: undefined };
    });
  }

  setupMessage(f: Frame) {
    const fr = this.split(f);
    for (let i = 0; i < 2; i++) {
      const m = this.subs[i].setupMessage(fr[i]);
      if (m) return `${i === 0 ? '⬅' : '➡'} ${this.names[i]}: ${m}`;
    }
    return null;
  }

  onCountdown(f: Frame) { this.split(f).forEach((sf, i) => this.subs[i].onCountdown(sf)); }

  update(f: Frame) {
    this.frames = this.split(f);
    this.subs.forEach((s, i) => {
      s.elapsed = this.elapsed;
      if (!s.done) s.update(this.frames[i]);
    });
    if (this.subs.every((s) => s.done)) this.done = true;
    if (this.firstDoneT === null && this.subs.some((s) => s.done)) {
      this.firstDoneT = this.elapsed;
      const w = this.subs.findIndex((s) => s.done);
      if (this.subs[0].id === 'floor-race') this.say(`${this.names[w]} finished first!`, true);
      else if (this.subs[0].id === 'rush') this.say(`${this.names[w]} is out!`, true);
    }
    // Races: the other player gets 20 seconds to finish once someone is done.
    if (this.subs[0].id === 'floor-race' && this.firstDoneT !== null && this.elapsed - this.firstDoneT > 20) this.done = true;
    this.score = Math.max(...this.subs.map((s) => s.score));
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const frames = this.frames.length ? this.frames : this.split(f);
    const half = f.w / 2;
    this.subs.forEach((s, i) => {
      g.save();
      g.translate(i * half, 0);
      g.beginPath(); g.rect(0, 0, half, f.h); g.clip();
      s.render(g, frames[i]);
      g.restore();
    });
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3; g.setLineDash([14, 10]);
    g.beginPath(); g.moveTo(half, 0); g.lineTo(half, f.h); g.stroke();
    g.restore();
    const lead = this.leader();
    this.names.forEach((n, i) => label(g, `${lead === i ? '👑 ' : ''}${n}`, { x: i * half + half / 2, y: 150 }, 20, COLORS[i]));
  }

  zones() { return this.subs.flatMap((s, i) => s.zones().map((z) => ({ ...z, x: z.x + i * this.halfW }))); }

  /** Skipping the demo skips it for both players, so they stay in step. */
  buttons(): ActionButton[] {
    const skill = this.subs.filter((s): s is SkillDrill => s instanceof SkillDrill);
    if (!skill.length || !skill[0].canSkip) return [];
    return [{ id: 'skip', label: 'Skip intro ⏭', tone: 'good', onClick: () => { skill.forEach((s) => s.skipIntro()); this.duration = skill[0].duration; } }];
  }

  leader(): number | null {
    const [a, b] = this.subs.map((s) => s.score);
    return a === b ? null : a > b ? 0 : 1;
  }

  hud(f: Frame): Hud {
    const frames = this.frames.length ? this.frames : this.split(f);
    const h = this.subs.map((s, i) => s.hud(frames[i]));
    return {
      big: `${this.subs[0].score} – ${this.subs[1].score}`, bigLabel: `${this.names[0]} vs ${this.names[1]}`.toUpperCase(),
      timer: h[0].timer,
      chips: [0, 1].flatMap((i) => [{ label: this.names[i], value: h[i].big ?? '' , tone: this.leader() === i ? 'good' as const : undefined }, ...h[i].chips.slice(0, 2).map((c) => ({ ...c, label: `${c.label}` }))]),
    };
  }

  stats(): StatLine[] { return this.subs[0].stats(); }
  metrics() { return this.subs[0].metrics(); }

  /** One summary per player, ready to record on their own profile. */
  playerSummaries(): SessionSummary[] {
    const lead = this.leader();
    return this.subs.map((s, i) => {
      s.elapsed = this.elapsed;
      const sum = s.summary();
      sum.title = `${this.title.replace('Head-to-Head: ', '')} (vs ${this.names[1 - i]})`;
      sum.versus = { opponent: this.names[1 - i], won: lead === i, tie: lead === null };
      return sum;
    });
  }
}
