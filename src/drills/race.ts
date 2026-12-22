import { Drill, diffFor, Popups, RING_GREEN, fmtTime, label, openRing, type Hud, type SimHint } from './base';
import type { Frame, Hand, Pt, StatLine } from '../core/types';
import type { Settings } from '../core/storage';
import { ease, isMini } from '../core/kids';
import { L, ankleMid, hipMid, legsVisible, median, other, torso, torsoVisible } from '../core/pose';
import { DribbleTracker } from '../analysis/dribble';
import { ActiveHand } from '../analysis/hands';
import { sfx } from '../core/audio';

interface Spot { x: number; row: 0 | 1; value: number; hand: Hand; hit: boolean; gold: boolean }

const HAND_COLOR: Record<Hand, string> = { left: '#4DD2FF', right: '#FF7A1A' };

/**
 * Floor Spot Race: dribble from one side to the other, stepping on floor spots worth points.
 * Each spot says which hand you must be dribbling with — spots alternate, so you have to
 * switch hands on the move. Finish all lengths fast for a time bonus.
 */
export class FloorRaceDrill extends Drill {
  mode = 'handling' as const;
  id = 'floor-race';
  title = 'Floor Spot Race';
  facing = 'user' as const;
  needsBall = true;
  needsLegs = true;

  private dribble = new DribbleTracker('any');
  private active = new ActiveHand();
  private popups = new Popups();
  private spots: Spot[] = [];
  private length = 0;              // lengths completed
  private dir: 1 | -1 = 1;         // +1 = heading to screen-right
  private floorY: number | null = null;
  private floorHist: number[] = [];
  private tor = 100;
  points = 0;
  private hits = 0; private total = 0; private wrong = 0; private wrongT = 0;
  finishTime: number | null = null;
  private diff = diffFor(this.cfg);

  constructor(public lengths = 4, cfg?: Settings) {
    super(cfg);
    this.duration = null;
  }

  private startX(w: number) { return w * 0.16; }
  private finishX(w: number) { return w * 0.84; }
  private goalX(w: number) { return this.dir > 0 ? this.finishX(w) : this.startX(w); }
  /** Little ones can use either hand. */
  private get anyHand() { return isMini(this.cfg); }
  get leadHand(): Hand { return this.dir > 0 ? 'right' : 'left'; }

  setupMessage(f: Frame) {
    if (!f.pose) return 'Step into view — whole body, ball in hand';
    if (!legsVisible(f.pose)) return 'Move back: we need to see your feet';
    if (hipMid(f.pose).x > f.w * 0.36) return '⬅ Start on the LEFT side of the screen';
    return null;
  }

  onCountdown(f: Frame) { this.trackFloor(f); }

  private trackFloor(f: Frame) {
    const p = f.pose;
    if (!p || !legsVisible(p)) return;
    this.tor = torso(p);
    this.floorHist.push(ankleMid(p).y);
    if (this.floorHist.length > 60) this.floorHist.shift();
    this.floorY = median(this.floorHist);
  }

  private layLength(w: number) {
    const a = this.startX(w), b = this.finishX(w);
    const n = 4;
    this.spots = [];
    let hand = this.leadHand;
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / (n + 1);
      const x = this.dir > 0 ? a + (b - a) * k : b - (b - a) * k;
      const gold = Math.random() < 0.15;
      this.spots.push({ x, row: (i % 2) as 0 | 1, value: gold ? 100 : [10, 20, 30, 50][Math.floor(Math.random() * 4)], hand, hit: false, gold });
      hand = other(hand);
    }
    this.total += n;
    this.say(this.anyHand ? 'Dribble and step on the green spots!' : `${this.leadHand} hand. Switch on the colored spots!`);
  }

  private spotPos(s: Spot, f: Frame): Pt {
    const fy = this.floorY ?? f.h * 0.85;
    return { x: s.x, y: fy + (s.row ? this.tor * 0.28 : 0) };
  }

  update(f: Frame) {
    const p = f.pose;
    if (!torsoVisible(p)) return;
    this.dribble.update(f);
    const hand = this.active.update(f);
    if (!this.spots.length) this.layLength(f.w);
    if (legsVisible(p)) {
      this.tor = torso(p);
      // Only refresh the floor line while both feet are down (not mid-stride toward the camera).
      if (Math.abs(p[L.leftAnkle].y - p[L.rightAnkle].y) < this.tor * 0.08) this.trackFloor(f);
    }
    const dribbling = this.dribble.isDribbling(f.t, 1300 * ease(this.cfg).gap);
    // Spot hits: either foot inside the spot ellipse.
    const feet = [p[L.leftAnkle], p[L.rightAnkle], p[L.leftFoot], p[L.rightFoot]].filter(Boolean);
    const rx = this.tor * 0.5 * this.diff.size, ry = this.tor * 0.2 * this.diff.size + 10;
    for (const s of this.spots) {
      if (s.hit) continue;
      const c = this.spotPos(s, f);
      const on = feet.some((ft) => ((ft.x - c.x) / rx) ** 2 + ((ft.y - c.y) / ry) ** 2 < 1);
      if (!on) continue;
      if (!dribbling) continue;
      if (!this.anyHand && hand !== s.hand) {
        if (f.t - this.wrongT > 1200) { this.wrong++; this.wrongT = f.t; this.popups.add(`${s.hand === 'left' ? 'LEFT' : 'RIGHT'} HAND!`, c, '#FF6B6B'); sfx.miss(); }
        continue;
      }
      s.hit = true; this.hits++;
      this.points += s.value;
      this.score = this.points;
      this.popups.add(`+${s.value}`, { x: c.x, y: c.y - 30 }, s.gold ? '#FFD84D' : '#7CFFB2');
      sfx.hit();
    }
    // Reached the other side?
    const hx = hipMid(p).x;
    const gx = this.goalX(f.w);
    if ((this.dir > 0 && hx > gx) || (this.dir < 0 && hx < gx)) {
      this.length++;
      sfx.go();
      if (this.length >= this.lengths) {
        this.finishTime = this.elapsed;
        const bonus = Math.max(0, Math.round((this.lengths * (this.anyHand ? 12 : 6) - this.elapsed) * 15));
        this.points += bonus;
        this.score = this.points;
        if (bonus) this.popups.add(`TIME BONUS +${bonus}`, { x: f.w / 2, y: f.h * 0.3 }, '#FFD84D');
        this.say(`Finished in ${this.elapsed.toFixed(1)} seconds`, true);
        this.done = true;
        return;
      }
      this.dir = (this.dir * -1) as 1 | -1;
      this.layLength(f.w);
    }
    if (this.elapsed > 150) this.done = true;
  }

  render(g: CanvasRenderingContext2D, f: Frame) {
    const fy = this.floorY ?? f.h * 0.85;
    // Start / finish lines
    for (const [x, isGoal] of [[this.startX(f.w), this.dir < 0], [this.finishX(f.w), this.dir > 0]] as [number, boolean][]) {
      g.save();
      g.strokeStyle = isGoal ? '#7CFFB2' : 'rgba(255,255,255,0.35)'; g.lineWidth = isGoal ? 6 : 3; g.setLineDash(isGoal ? [] : [10, 10]);
      g.beginPath(); g.moveTo(x, fy - this.tor * 2.6); g.lineTo(x, fy + this.tor * 0.6); g.stroke();
      g.restore();
      if (isGoal) label(g, this.length === this.lengths - 1 ? 'FINISH' : 'TURN', { x, y: fy - this.tor * 2.8 }, 20, '#7CFFB2');
    }
    // Spots
    for (const s of this.spots) {
      const c = this.spotPos(s, f);
      const rx = this.tor * 0.5 * this.diff.size, ry = this.tor * 0.2 * this.diff.size + 10;
      g.save();
      g.globalAlpha = s.hit ? 0.2 : 1;
      openRing(g, c, rx, { ry, lw: 6, color: s.gold ? '#FFD84D' : RING_GREEN });
      g.restore();
      if (!s.hit) {
        label(g, String(s.value), { x: c.x, y: c.y - ry - 16 }, 24, s.gold ? '#FFD84D' : '#fff');
        if (!this.anyHand) label(g, s.hand === 'left' ? 'L' : 'R', c, Math.min(26, ry * 1.4), HAND_COLOR[s.hand]);
      }
    }
    // Direction arrow + lead hand
    label(g, this.dir > 0 ? '➡' : '⬅', { x: f.w / 2, y: f.h * 0.2 }, 54, '#FF7A1A');
    if (!this.dribble.isDribbling(f.t, 1300 * ease(this.cfg).gap) && this.elapsed > 1.5) label(g, 'KEEP DRIBBLING', { x: f.w / 2, y: f.h * 0.3 }, 30, '#FFD84D');
    const h = this.active.hand;
    if (h && f.pose) {
      const w = f.pose[h === 'left' ? L.leftWrist : L.rightWrist];
      g.save(); g.strokeStyle = HAND_COLOR[h]; g.lineWidth = 4; g.beginPath(); g.arc(w.x, w.y, 18, 0, Math.PI * 2); g.stroke(); g.restore();
    }
    this.popups.draw(g, f.dt);
  }

  hud(): Hud {
    const h = this.active.hand;
    return {
      big: String(this.points), bigLabel: 'POINTS',
      timer: fmtTime(this.elapsed),
      chips: [
        { label: 'Length', value: `${Math.min(this.length + 1, this.lengths)}/${this.lengths}` },
        { label: 'Dribbling', value: h ? (h === 'left' ? 'L' : 'R') : '—', tone: h ? 'good' : 'warn' },
        { label: 'Spots', value: `${this.hits}/${this.total}` },
        { label: 'Switches', value: String(this.active.switches) },
      ],
    };
  }

  simHint(): SimHint | null {
    const next = this.spots.find((s) => !s.hit);
    const fy = this.floorY ?? 0;
    if (next) return { kind: 'race', target: { x: next.x, y: fy + (next.row ? this.tor * 0.28 : 0) }, hand: next.hand };
    return { kind: 'race', target: { x: this.dir > 0 ? 99999 : -99999, y: fy }, hand: this.leadHand };
  }

  metrics() {
    return {
      racePoints: this.points, raceTime: this.finishTime ?? 0, spotsHit: this.hits, spots: this.total,
      switches: this.active.switches, wrongHand: this.wrong, dribbles: this.dribble.count, lengths: this.length,
    };
  }

  stats(): StatLine[] {
    const m = this.metrics();
    return [
      { label: 'Points', value: String(m.racePoints) },
      { label: 'Finish time', value: m.raceTime ? `${m.raceTime.toFixed(1)}s` : 'DNF', hint: `${m.lengths}/${this.lengths} lengths` },
      { label: 'Spots hit', value: `${m.spotsHit}/${m.spots}`, hint: m.spots ? `${Math.round((100 * m.spotsHit) / m.spots)}%` : undefined },
      { label: 'Hand switches', value: String(m.switches), hint: m.wrongHand ? `${m.wrongHand} wrong-hand steps` : 'Clean hands' },
      { label: 'Dribbles', value: String(m.dribbles) },
    ];
  }
}
