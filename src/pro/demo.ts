import type { Hand } from '../core/types';
import { drawFig, type P2 } from './figure';
import type { Workout } from './workouts';

/**
 * Renders a workout's demonstration "clip" into a box. The athlete is drawn mirrored
 * (like the selfie view) so you can copy it like a mirror.
 */
export function drawDemo(g: CanvasRenderingContext2D, w: Workout, t: number, hand: Hand, box: { x: number; y: number; w: number; h: number }, opts: { court?: boolean; caption?: boolean } = {}) {
  const fig = w.demo(t, hand);
  g.save();
  g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip();
  // Gym backdrop
  const grad = g.createLinearGradient(0, box.y, 0, box.y + box.h);
  grad.addColorStop(0, '#1b2333'); grad.addColorStop(0.62, '#263247'); grad.addColorStop(0.62, '#b9824b'); grad.addColorStop(1, '#8f5f33');
  g.fillStyle = grad; g.fillRect(box.x, box.y, box.w, box.h);
  if (opts.court !== false) {
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = Math.max(1, box.w / 200);
    g.beginPath(); g.moveTo(box.x, box.y + box.h * 0.8); g.lineTo(box.x + box.w, box.y + box.h * 0.8); g.stroke();
  }
  const floorY = box.y + box.h * 0.88;
  const s = box.h * 0.72;
  const cx = box.x + box.w / 2;
  const mirror = w.view === 'front';
  const place = (p: P2): P2 => ({ x: cx + (mirror ? -p.x : p.x) * s, y: floorY - p.y * s });
  // Shadow
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath(); g.ellipse(place({ x: (fig.aL.x + fig.aR.x) / 2, y: 0 }).x, floorY + s * 0.02, s * 0.16, s * 0.025, 0, 0, Math.PI * 2); g.fill();
  drawFig(g, fig, place, s);
  if (opts.caption !== false) {
    const tt = t % w.loop;
    const cue = [...w.cues].reverse().find((c) => tt >= c.at);
    if (cue) {
      const fs = Math.max(12, box.w / 22);
      g.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = g.measureText(cue.text).width + fs * 1.4;
      g.fillStyle = 'rgba(0,0,0,0.6)';
      roundRect(g, cx - tw / 2, box.y + box.h - fs * 2.6, tw, fs * 1.9, fs * 0.5); g.fill();
      g.fillStyle = '#fff'; g.fillText(cue.text, cx, box.y + box.h - fs * 1.65);
    }
  }
  g.restore();
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
