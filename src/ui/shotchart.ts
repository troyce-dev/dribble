import type { ShotRecord } from '../core/types';

export const THREE_PT = 19.75; // high-school arc, ft

/** Draws a half court (hoop at top) and shots. Court units are feet; hoop at (0,0). */
export function drawCourt(g: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, shots: ShotRecord[], mini = false) {
  const viewW = 50, viewH = 32; // ft shown
  const s = Math.min(box.w / viewW, box.h / viewH);
  const ox = box.x + box.w / 2, oy = box.y + 5.25 * s + (box.h - viewH * s) / 2;
  const P = (x: number, y: number) => ({ x: ox + x * s, y: oy + y * s });
  g.save();
  g.fillStyle = mini ? 'rgba(10,14,22,0.7)' : '#c98b4f';
  g.fillRect(ox - 25 * s, oy - 5.25 * s, 50 * s, viewH * s);
  g.strokeStyle = mini ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.9)';
  g.lineWidth = mini ? 1 : 2;
  g.strokeRect(ox - 25 * s, oy - 5.25 * s, 50 * s, viewH * s);
  // Lane + FT circle
  const lane = P(-6, -5.25);
  g.fillStyle = mini ? 'rgba(255,122,26,0.18)' : 'rgba(180,60,20,0.35)';
  g.fillRect(lane.x, lane.y, 12 * s, 19 * s);
  g.strokeRect(lane.x, lane.y, 12 * s, 19 * s);
  const ft = P(0, 13.75);
  g.beginPath(); g.arc(ft.x, ft.y, 6 * s, 0, Math.PI); g.stroke();
  // 3pt arc (meets the baseline; hoop centre is 5.25 ft from the baseline)
  const xb = Math.sqrt(THREE_PT ** 2 - 5.25 ** 2);
  const th = Math.atan2(-5.25, xb);
  g.beginPath();
  g.arc(ox, oy, THREE_PT * s, th, Math.PI - th, false);
  g.stroke();
  // Backboard + hoop
  g.strokeStyle = '#fff'; g.lineWidth = mini ? 2 : 3;
  g.beginPath(); g.moveTo(P(-3, -1.25).x, P(0, -1.25).y); g.lineTo(P(3, -1.25).x, P(0, -1.25).y); g.stroke();
  g.strokeStyle = '#FF7A1A';
  g.beginPath(); g.arc(ox, oy, 0.75 * s, 0, Math.PI * 2); g.stroke();
  // Shots
  for (const sh of shots) {
    if (!sh.spot) continue;
    const p = P(Math.max(-24.5, Math.min(24.5, sh.spot.x)), Math.max(-5, Math.min(viewH - 5.5, sh.spot.y)));
    const r = mini ? 3 : 7;
    if (sh.made) {
      g.fillStyle = '#2BD46F'; g.strokeStyle = '#0b3'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(p.x, p.y, r, 0, Math.PI * 2); g.fill(); g.stroke();
    } else {
      g.strokeStyle = '#FF4B4B'; g.lineWidth = mini ? 1.5 : 2.5;
      g.beginPath(); g.moveTo(p.x - r, p.y - r); g.lineTo(p.x + r, p.y + r); g.moveTo(p.x + r, p.y - r); g.lineTo(p.x - r, p.y + r); g.stroke();
    }
  }
  g.restore();
}

export function drawMiniChart(g: CanvasRenderingContext2D, shots: ShotRecord[], box: { x: number; y: number; w: number; h: number }) {
  drawCourt(g, box, shots.slice(-40), true);
}

export interface Zone { name: string; makes: number; att: number }
export function zones(shots: ShotRecord[]): Zone[] {
  const z: Record<string, Zone> = {
    paint: { name: 'Paint (<8 ft)', makes: 0, att: 0 },
    mid: { name: 'Mid-range', makes: 0, att: 0 },
    three: { name: '3-pointers', makes: 0, att: 0 },
    unknown: { name: 'Untracked spot', makes: 0, att: 0 },
  };
  for (const s of shots) {
    const d = s.distanceFt;
    const k = d === null ? 'unknown' : d < 8 ? 'paint' : d < THREE_PT ? 'mid' : 'three';
    z[k].att++; if (s.made) z[k].makes++;
  }
  return Object.values(z).filter((x) => x.att > 0);
}
