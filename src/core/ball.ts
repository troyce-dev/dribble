import type { Ball, Pt } from './types';
import { L, dist, hipMid, shoulderWidth, torso, torsoVisible, vis } from './pose';

/** Runs the ball model on a square image; coordinates are 0..1 of that image. */
export type DetectFn = (img: HTMLCanvasElement) => Ball[];
/** A target zone: centre, half width and half height. */
export interface Zone { x: number; y: number; w: number; h: number }
type Seg = [Pt, Pt, number];
interface Blob { x: number; y: number; n: number; fill: number }

const DET = 320, GRID = 144;
/** Ball radius in body heights: a big ball on a small child to a small ball on a tall adult. */
const R_MIN = 0.04, R_MAX = 0.15, R_TYPICAL = 0.072;
/** Colour as shares of red and green, which barely change with brightness. Starts as a typical
 * orange-brown leather game ball (measured from a Wilson Evolution) until the real one has been seen. */
const ORANGE = { r: 0.53, g: 0.272, lum: 300 };

function makeCanvas(size: number, read = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return { c, g: c.getContext('2d', { willReadFrequently: read })! };
}

/**
 * Finds one player's ball. The model is good at a clear ball that fills enough of the picture, so it gets a
 * zoomed-in square around the ball or the player instead of the whole frame. A bouncing ball is often just a
 * streak the model misses; those frames use the ball's own colour (learned from clear views) plus movement.
 */
class PlayerBall {
  /** Standing height in source pixels. */
  size = 0;
  hip: Pt = { x: 0, y: 0 };
  seen = -Infinity;
  color = { ...ORANGE };
  learned = 0;
  private last: Ball | null = null;
  private vel: Pt = { x: 0, y: 0 };
  private lastT = -Infinity;
  private r = R_TYPICAL;
  private sweep = 0;
  private area: { x: number; y: number; s: number } | null = null;
  private prev: Uint8ClampedArray | null = null;
  /** How much ball colour each zone shows without the ball in it (floor, clothes, skin). */
  private empty: (number | null)[] = [];
  private det = makeCanvas(DET, false);
  private grid = makeCanvas(GRID);
  private swatch = makeCanvas(8);

  follow(p: Pt[], t: number) {
    // Bending over shortens the torso on screen, so shrink the estimate only slowly.
    const now = Math.max(torso(p) / 0.29, shoulderWidth(p) / 0.24);
    this.size = !this.size || t - this.seen > 1500 ? now : now > this.size ? this.size + (now - this.size) * 0.2 : this.size * 0.997 + now * 0.003;
    this.hip = hipMid(p);
    this.seen = t;
  }

  private predict(t: number): Pt | null {
    if (!this.last || t - this.lastT > 350) return null;
    const dt = Math.min(80, t - this.lastT);
    return { x: this.last.x + this.vel.x * dt, y: this.last.y + this.vel.y * dt };
  }

  /** Everything here is in source pixels. */
  find(src: CanvasImageSource, p: Pt[], t: number, detect: DetectFn | null, zones: Zone[] = []): Ball | null {
    const H = this.size, at = this.predict(t);
    const blobs = this.moving(src, p);
    let ball: Ball | null = null;
    if (detect) {
      const [c, s] = this.lookAt(p, at);
      const x0 = c.x - s / 2, y0 = c.y - s / 2;
      this.det.g.fillStyle = '#777'; this.det.g.fillRect(0, 0, DET, DET);
      this.det.g.drawImage(src, x0, y0, s, s, 0, 0, DET, DET);
      const cands = detect(this.det.c)
        .map((b) => ({ x: x0 + b.x * s, y: y0 + b.y * s, r: b.r * s, score: b.score }))
        .filter((b) => b.r > Math.max(R_MIN, this.learned > 2 ? this.r * 0.6 : 0) * H && b.r < R_MAX * H && (b.score > 0.5 || dist(b, p[L.nose]) > 0.1 * H));
      const worth = (b: Ball) => b.score - (at ? Math.min(0.3, dist(b, at) / H) : 0);
      ball = cands.sort((a, b) => worth(b) - worth(a))[0] ?? null;
      if (ball && ball.score > 0.3) this.learn(src, ball);
    }
    ball ??= this.pick(blobs, at) ?? this.resting(src, t);
    ball = this.inZone(p, zones, ball);
    if (ball) {
      const dt = t - this.lastT;
      this.vel = this.last && dt > 0 && dt < 150 ? { x: (ball.x - this.last.x) / dt, y: (ball.y - this.last.y) / dt } : { x: 0, y: 0 };
      this.last = ball; this.lastT = t;
    }
    return ball;
  }

  /** Where to point the model: at the ball if we know where it is, otherwise around the player in turn. */
  private lookAt(p: Pt[], at: Pt | null): [Pt, number] {
    const H = this.size;
    if (at) return [at, 0.8 * H];
    const lw = p[L.leftWrist], rw = p[L.rightWrist], low = lw.y > rw.y ? lw : rw, high = low === lw ? rw : lw;
    const views: [Pt, number][] = [
      [{ x: this.hip.x, y: this.hip.y + 0.1 * H }, 1.15 * H],
      [{ x: low.x, y: low.y + 0.12 * H }, 0.75 * H],
      [{ x: this.hip.x, y: this.hip.y + 0.25 * H }, 0.85 * H],
      [high, 0.75 * H],
    ];
    return views[this.sweep++ % views.length];
  }

  /** A ball that pauses in the hand doesn't move, so check whether it is still where it was. */
  private resting(src: CanvasImageSource, t: number): Ball | null {
    const b = this.last;
    if (!b || !this.learned || t - this.lastT > 120 || Math.hypot(this.vel.x, this.vel.y) * 33 > 0.03 * this.size) return null;
    const c = this.sample(src, b);
    return c && Math.hypot(c.r - this.color.r, c.g - this.color.g) < 0.035 && Math.abs(c.lum / this.color.lum - 1) < 0.3 ? { ...b, score: 0.3 } : null;
  }

  /** Average colour of the middle of a ball. */
  private sample(src: CanvasImageSource, b: Ball) {
    const s = b.r;
    this.swatch.g.drawImage(src, b.x - s / 2, b.y - s / 2, s, s, 0, 0, 8, 8);
    const d = this.swatch.g.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, l = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; l += d[i] + d[i + 1] + d[i + 2]; }
    return l < 64 * 40 ? null : { r: r / l, g: g / l, lum: l / 64 };
  }

  private learn(src: CanvasImageSource, b: Ball) {
    const c = this.sample(src, b);
    if (!c) return;
    const k = this.learned ? 0.15 : 1;
    this.color.r += (c.r - this.color.r) * k;
    this.color.g += (c.g - this.color.g) * k;
    this.color.lum += (c.lum - this.color.lum) * k;
    this.r += (b.r / this.size - this.r) * k;
    this.learned++;
  }

  /** Ball-coloured things that moved since the last frame. */
  private moving(src: CanvasImageSource, p: Pt[]): Blob[] {
    const H = this.size, want = { x: this.hip.x, y: this.hip.y + 0.08 * H, s: 1.5 * H };
    const a = this.area;
    // The comparison only works if both frames show the same area, so move it only when needed.
    const keep = a && Math.hypot(a.x - want.x, a.y - want.y) < 0.15 * H && Math.abs(a.s / want.s - 1) < 0.15;
    const area = keep ? a : (this.area = want);
    if (!keep) this.prev = null;
    const x0 = area.x - area.s / 2, y0 = area.y - area.s / 2, k = area.s / GRID;
    const g = this.grid.g;
    g.fillStyle = '#000'; g.fillRect(0, 0, GRID, GRID);
    g.drawImage(src, x0, y0, area.s, area.s, 0, 0, GRID, GRID);
    const d = g.getImageData(0, 0, GRID, GRID).data, prev = this.prev;
    this.prev = d;
    if (!prev) return [];
    const mask = new Uint8Array(GRID * GRID), tol = this.learned > 2 ? 0.055 : 0.07, c = this.color;
    const limbs = this.limbs(p);
    for (let i = 0, n = 0; n < mask.length; i += 4, n++) {
      const r = d[i], gr = d[i + 1], b = d[i + 2], l = r + gr + b;
      if (l < c.lum * 0.4 || l > c.lum * 1.9 || l < 60) continue;
      if (Math.abs(r - prev[i]) + Math.abs(gr - prev[i + 1]) + Math.abs(b - prev[i + 2]) < 36) continue;
      if (Math.hypot(r / l - c.r, gr / l - c.g) > tol) continue;
      const q = { x: x0 + ((n % GRID) + 0.5) * k, y: y0 + (Math.floor(n / GRID) + 0.5) * k };
      if (limbs.some(([a1, b1, w]) => segDist(q, a1, b1) < w)) continue;
      mask[n] = 1;
    }
    return components(mask).map((o) => ({ ...o, x: x0 + (o.x + 0.5) * k, y: y0 + (o.y + 0.5) * k, n: o.n * k * k }));
  }

  /**
   * Looks inside each target square for the ball's colour, moving or not. This catches the frames that
   * matter most when the ball is too blurred, or half hidden by a hand, for the other checks.
   */
  private inZone(p: Pt[], zones: Zone[], known: Ball | null): Ball | null {
    const d = this.prev, a = this.area, H = this.size, c = this.color;
    if (!d || !a || this.learned < 3) return known;
    if (this.empty.length !== zones.length) this.empty = zones.map(() => null);
    const k = a.s / GRID, x0 = a.x - a.s / 2, y0 = a.y - a.s / 2, limbs = this.limbs(p), full = Math.PI * (this.r * H) ** 2 / (k * k);
    const seen: { n: number; x: number; y: number; sure: boolean }[] = [];
    zones.forEach((z, i) => {
      let n = 0, sx = 0, sy = 0;
      const X0 = Math.max(0, Math.floor((z.x - z.w - x0) / k)), X1 = Math.min(GRID - 1, Math.ceil((z.x + z.w - x0) / k));
      const Y0 = Math.max(0, Math.floor((z.y - z.h - y0) / k)), Y1 = Math.min(GRID - 1, Math.ceil((z.y + z.h - y0) / k));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const j = (y * GRID + x) * 4, l = d[j] + d[j + 1] + d[j + 2];
        if (l < 60 || l < c.lum * 0.4 || l > c.lum * 1.9 || Math.hypot(d[j] / l - c.r, d[j + 1] / l - c.g) > 0.06) continue;
        const q = { x: x0 + (x + 0.5) * k, y: y0 + (y + 0.5) * k };
        if (limbs.some(([a1, b1, w]) => segDist(q, a1, b1) < w)) continue;
        n++; sx += q.x; sy += q.y;
      }
      const base = this.empty[i];
      if (known) {
        // The ball is somewhere else, so whatever is here is background.
        if (Math.max(Math.abs(known.x - z.x) - z.w, Math.abs(known.y - z.y) - z.h) > known.r * 1.3) this.empty[i] = base === null ? n : base + (n - base) * 0.15;
        return;
      }
      const extra = n - (base ?? 0);
      if (extra > 0) seen.push({ n: extra, x: sx / n, y: sy / n, sure: base !== null });
    });
    if (known || !seen.length) return known;
    // The ball can sit across two zones, so add up what neighbouring zones show.
    const top = seen.reduce((a, b) => (b.n > a.n ? b : a)), near = seen.filter((q) => dist(q, top) < 2.2 * this.r * H);
    const n = near.reduce((a, q) => a + q.n, 0), part = n / full;
    // Where the background isn't measured yet, only trust a ball-sized patch, not a floor of the same colour.
    // (A real ball in motion measures about 0.45-0.5: blur and the hand hide its edges.)
    const sure = near.reduce((a, q) => a + (q.sure ? q.n : 0), 0) > 0.8 * n;
    if (part < (sure ? 0.32 : 0.42) || part > 2.2) return null; // a fast ball smears to about twice its size
    return { x: near.reduce((a, q) => a + q.x * q.n, 0) / n, y: near.reduce((a, q) => a + q.y * q.n, 0) / n, r: this.r * H, score: 0.28 };
  }

  /** Skin can look like a basketball, so arms, legs and head are left out. */
  private limbs(p: Pt[]): Seg[] {
    const H = this.size, out: Seg[] = [[p[L.nose], p[L.nose], 0.09 * H]];
    const add = (a: number, b: number, w: number) => { if (vis(p[a], 0.4) && vis(p[b], 0.4)) out.push([p[a], p[b], w * H]); };
    add(L.leftShoulder, L.leftElbow, 0.035); add(L.rightShoulder, L.rightElbow, 0.035);
    add(L.leftElbow, L.leftWrist, 0.03); add(L.rightElbow, L.rightWrist, 0.03);
    add(L.leftWrist, L.leftIndex, 0.022); add(L.rightWrist, L.rightIndex, 0.022);
    add(L.leftKnee, L.leftAnkle, 0.035); add(L.rightKnee, L.rightAnkle, 0.035);
    add(L.leftHip, L.leftKnee, 0.045); add(L.rightHip, L.rightKnee, 0.045);
    return out;
  }

  private pick(blobs: Blob[], at: Pt | null): Ball | null {
    const H = this.size, full = Math.PI * (this.r * H) ** 2;
    let best: Blob | null = null, top = 0;
    for (const b of blobs) {
      const part = b.n / full;
      if (part < 0.22 || part > 3 || b.fill < 0.35) continue;
      const near = at ? 1 - dist(b, at) / (0.5 * H) : 0.3;
      if (near <= 0) continue;
      const s = Math.min(1, part) * b.fill * (0.4 + near);
      if (s > top) { top = s; best = b; }
    }
    return best && { x: best.x, y: best.y, r: this.r * H, score: 0.3 };
  }
}

function segDist(q: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const k = l ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / l)) : 0;
  return Math.hypot(q.x - a.x - k * dx, q.y - a.y - k * dy);
}

/** Connected groups of set cells, with centre, cell count and how much of their box they fill. */
export function components(mask: Uint8Array, w = GRID): Blob[] {
  const out: Blob[] = [], stack: number[] = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s]) continue;
    let n = 0, sx = 0, sy = 0, x1 = w, x2 = 0, y1 = Infinity, y2 = 0;
    mask[s] = 0; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      n++; sx += x; sy += y;
      x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
      for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
        const j = yy * w + xx;
        if (xx >= 0 && xx < w && yy >= 0 && j < mask.length && mask[j]) { mask[j] = 0; stack.push(j); }
      }
    }
    if (n >= 6) out.push({ x: sx / n, y: sy / n, n, fill: n / ((x2 - x1 + 1) * (y2 - y1 + 1)) });
  }
  return out;
}

/** Ball tracking for every player on camera. The model runs once per frame, taking players in turn. */
export class BallFinder {
  private players: PlayerBall[] = [];
  private turn = 0;
  constructor(private count = 1) {}

  /** `poses` and the result use 0..1 frame coordinates (ball radius relative to the longer side). */
  find(src: CanvasImageSource, w: number, h: number, poses: Pt[][], t: number, detect: DetectFn | null, zones: Zone[] = []): Ball[] {
    const zs = zones.map((z) => ({ x: z.x * w, y: z.y * h, w: z.w * w, h: z.h * h }));
    const px = poses.filter((p) => torsoVisible(p)).map((p) => p.map((q) => ({ x: q.x * w, y: q.y * h, v: q.v })));
    const free = new Set(this.players), pairs: [PlayerBall, Pt[]][] = [];
    for (const p of px) {
      const hip = hipMid(p);
      let who = [...free].sort((a, b) => dist(a.hip, hip) - dist(b.hip, hip))[0];
      if (!who || (this.players.length < this.count && dist(who.hip, hip) > who.size * 0.5)) {
        if (this.players.length >= this.count) continue;
        this.players.push(who = new PlayerBall());
      }
      free.delete(who); who.follow(p, t); pairs.push([who, p]);
    }
    this.turn++;
    const out: Ball[] = [];
    pairs.forEach(([who, p], i) => {
      const b = who.find(src, p, t, i === this.turn % pairs.length ? detect : null, pairs.length < 2 ? zs : zs.filter((z) => pairs.every(([o]) => o === who || Math.abs(o.hip.x - z.x) > Math.abs(who.hip.x - z.x))));
      if (b) out.push({ x: b.x / w, y: b.y / h, r: b.r / Math.max(w, h), score: b.score });
    });
    return out;
  }
}
