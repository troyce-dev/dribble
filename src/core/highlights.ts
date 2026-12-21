/** Rolling frame buffer of the composited session canvas, used to cut automatic highlight clips. */
export interface Clip { id: number; frames: Blob[]; fps: number; title: string; subtitle: string; good: boolean }

const FPS = 12;
const SECONDS = 4.5;

export class FrameRing {
  private pool: HTMLCanvasElement[] = [];
  private times: number[] = [];
  private head = 0;
  private size = 0;
  private lastT = -Infinity;
  private w = 0; private h = 0;

  capture(src: HTMLCanvasElement, t: number) {
    if (t - this.lastT < 1000 / FPS) return;
    this.lastT = t;
    const short = 300;
    const s = short / Math.min(src.width, src.height);
    const w = Math.round(src.width * s), h = Math.round(src.height * s);
    if (w !== this.w || h !== this.h) { this.pool = []; this.times = []; this.head = 0; this.size = 0; this.w = w; this.h = h; }
    const cap = Math.round(FPS * SECONDS);
    if (this.pool.length < cap) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; this.pool.push(c); this.times.push(0);
    }
    const idx = this.head % this.pool.length;
    this.pool[idx].getContext('2d')!.drawImage(src, 0, 0, w, h);
    this.times[idx] = t;
    this.head = idx + 1;
    this.size = Math.min(this.size + 1, this.pool.length);
  }

  /** Snapshot frames in [t0, t1] (ms) into JPEG blobs. */
  async cut(t0: number, t1: number): Promise<Blob[]> {
    const order: number[] = [];
    for (let i = 0; i < this.size; i++) {
      const idx = (this.head - this.size + i + this.pool.length * 2) % this.pool.length;
      if (this.times[idx] >= t0 && this.times[idx] <= t1) order.push(idx);
    }
    // toBlob snapshots synchronously at call time, so later overwrites are safe.
    const blobs = order.map((idx) => new Promise<Blob | null>((res) => this.pool[idx].toBlob(res, 'image/jpeg', 0.72)));
    return (await Promise.all(blobs)).filter((b): b is Blob => !!b);
  }
}

let nextId = 1;
export const reel: { clips: Clip[] } = { clips: [] };
export function resetReel() { reel.clips = []; }
export async function saveClip(ring: FrameRing, t0: number, t1: number, title: string, subtitle: string, good: boolean) {
  const frames = await ring.cut(t0, t1);
  if (frames.length < 6) return null;
  const clip = { id: nextId++, frames, fps: FPS, title, subtitle, good };
  reel.clips.push(clip);
  if (reel.clips.length > 25) reel.clips.shift();
  return clip.id;
}
