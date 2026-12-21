import type { Pt } from './types';

/** Maps normalized source coordinates (0..1 of the video frame) to canvas pixels with "cover" cropping. */
export class Viewport {
  scale = 1; ox = 0; oy = 0;
  constructor(public vw: number, public vh: number, public cw: number, public ch: number, public mirror: boolean) { this.recalc(); }

  resize(vw: number, vh: number, cw: number, ch: number) {
    this.vw = vw; this.vh = vh; this.cw = cw; this.ch = ch; this.recalc();
  }
  private recalc() {
    this.scale = Math.max(this.cw / this.vw, this.ch / this.vh);
    this.ox = (this.cw - this.vw * this.scale) / 2;
    this.oy = (this.ch - this.vh * this.scale) / 2;
  }
  toScreen(nx: number, ny: number): Pt {
    const x = this.ox + nx * this.vw * this.scale;
    return { x: this.mirror ? this.cw - x : x, y: this.oy + ny * this.vh * this.scale };
  }
  toNorm(p: Pt): Pt {
    const x = this.mirror ? this.cw - p.x : p.x;
    return { x: (x - this.ox) / (this.vw * this.scale), y: (p.y - this.oy) / (this.vh * this.scale) };
  }
  /** Source-pixel length -> screen length. */
  len(px: number) { return px * this.scale; }

  draw(g: CanvasRenderingContext2D, src: CanvasImageSource) {
    g.save();
    if (this.mirror) { g.translate(this.cw, 0); g.scale(-1, 1); }
    g.drawImage(src, this.ox, this.oy, this.vw * this.scale, this.vh * this.scale);
    g.restore();
  }
}
