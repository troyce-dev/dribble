/**
 * A tiny procedural athlete used for (1) the Pro Workout demonstration clips and
 * (2) the no-camera Demo mode. Units: body heights, origin on the floor, y up.
 */
import type { Pt } from '../core/types';

/** `z` (optional) is depth toward the camera, used to draw near parts over far ones. */
export interface P2 { x: number; y: number; z?: number }
export interface Fig {
  head: P2; sL: P2; sR: P2; eL: P2; eR: P2; wL: P2; wR: P2;
  hL: P2; hR: P2; kL: P2; kR: P2; aL: P2; aR: P2;
  ball?: P2; ballR?: number; view: 'front' | 'side';
  /** Body turn in radians (0 = facing the camera). */
  yaw?: number;
}

export const UPPER = 0.17, FORE = 0.165, THIGH = 0.245, SHIN = 0.25;

/** Two-bone IK in 2-D. `bend` picks which side the middle joint goes to (+1/-1). */
export function ik(root: P2, target: P2, l1: number, l2: number, bend: number): { mid: P2; end: P2 } {
  let dx = target.x - root.x, dy = target.y - root.y;
  let d = Math.hypot(dx, dy);
  const maxD = (l1 + l2) * 0.999;
  if (d > maxD) { dx *= maxD / d; dy *= maxD / d; d = maxD; }
  if (d < 1e-6) { d = 1e-6; }
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / d, uy = dy / d;
  const mx = root.x + ux * a, my = root.y + uy * a;
  return { mid: { x: mx - uy * h * bend, y: my + ux * h * bend }, end: { x: root.x + dx, y: root.y + dy } };
}

export interface PoseParams {
  crouch?: number;     // 0..1 hip drop
  hipX?: number;       // horizontal body offset
  lift?: number;       // airborne height
  feet?: number;       // half-distance between feet
  footL?: P2; footR?: P2; // explicit foot positions (override feet)
  wristL: P2; wristR: P2; // targets, relative to the body origin
  lean?: number;       // torso lean (front view: sideways; side view: forward)
  headDrop?: number;   // looking down (0..1)
  view?: 'front' | 'side';
  ball?: P2; ballR?: number;
}

export function buildFig(p: PoseParams): Fig {
  const view = p.view ?? 'front';
  const cx = p.hipX ?? 0, lift = p.lift ?? 0, crouch = p.crouch ?? 0;
  const hipY = 0.53 - crouch * 0.17 + lift;
  const lean = p.lean ?? 0;
  const hw = view === 'front' ? 0.08 : 0.015, sw = view === 'front' ? 0.115 : 0.02;
  const torsoLen = 0.29;
  const sCx = cx + lean * torsoLen, sCy = hipY + torsoLen * Math.sqrt(Math.max(0, 1 - lean * lean));
  const hL = { x: cx + hw, y: hipY }, hR = { x: cx - hw, y: hipY };
  const sL = { x: sCx + sw, y: sCy }, sR = { x: sCx - sw, y: sCy };
  const feet = p.feet ?? 0.11;
  const aL = p.footL ? { x: p.footL.x, y: p.footL.y + lift } : { x: cx + feet, y: 0.04 + lift };
  const aR = p.footR ? { x: p.footR.x, y: p.footR.y + lift } : { x: cx - feet, y: 0.04 + lift };
  // Knees bend outward in front view, forward in side view.
  const legL = ik(hL, aL, THIGH, SHIN, view === 'front' ? 1 : 1);
  const legR = ik(hR, aR, THIGH, SHIN, view === 'front' ? -1 : 1);
  const armL = ik(sL, { x: cx + p.wristL.x, y: p.wristL.y + lift }, UPPER, FORE, view === 'front' ? 1 : -1);
  const armR = ik(sR, { x: cx + p.wristR.x, y: p.wristR.y + lift }, UPPER, FORE, view === 'front' ? -1 : -1);
  const hd = p.headDrop ?? 0;
  const head = { x: sCx + lean * 0.11 + (view === 'side' ? hd * 0.04 : 0), y: sCy + 0.11 - hd * 0.04 };
  return {
    head, sL, sR, hL, hR, view,
    eL: armL.mid, wL: armL.end, eR: armR.mid, wR: armR.end,
    kL: legL.mid, aL: legL.end, kR: legR.mid, aR: legR.end,
    ball: p.ball ? { x: cx + p.ball.x, y: p.ball.y } : undefined, ballR: p.ballR ?? 0.06,
  };
}

/**
 * Convert to the 33 MediaPipe landmarks in normalized image coordinates.
 * `place` maps body units to normalized image coords. The figure faces the camera, so the
 * athlete's left appears on image-right in the (unmirrored) camera frame when `faceCamera`.
 */
export function toLandmarks(f: Fig, place: (p: P2) => Pt, headDrop = 0): Pt[] {
  const P = (p: P2, v = 0.99) => ({ ...place(p), v });
  const out: Pt[] = new Array(33);
  const h = f.head;
  const yaw = f.yaw ?? 0, turn = -Math.sin(yaw) * 0.05;
  const sideX = f.view === 'front' ? 0.035 * Math.cos(yaw) : 0.01;
  out[0] = P({ x: h.x + (f.view === 'side' ? 0.03 : turn), y: h.y - 0.005 - headDrop * 0.05 });
  for (const i of [1, 2, 3]) out[i] = P({ x: h.x + 0.017, y: h.y + 0.012 });
  for (const i of [4, 5, 6]) out[i] = P({ x: h.x - 0.017, y: h.y + 0.012 });
  out[7] = P({ x: h.x + sideX, y: h.y + 0.004 });
  out[8] = P({ x: h.x - sideX, y: h.y + 0.004 });
  out[9] = P({ x: h.x + 0.012, y: h.y - 0.03 });
  out[10] = P({ x: h.x - 0.012, y: h.y - 0.03 });
  out[11] = P(f.sL); out[12] = P(f.sR); out[13] = P(f.eL); out[14] = P(f.eR); out[15] = P(f.wL); out[16] = P(f.wR);
  const ext = (w: P2, e: P2, k: number, dx = 0) => ({ x: w.x + (w.x - e.x) * k + dx, y: w.y + (w.y - e.y) * k });
  out[17] = P(ext(f.wL, f.eL, 0.35, 0.01)); out[18] = P(ext(f.wR, f.eR, 0.35, -0.01));
  out[19] = P(ext(f.wL, f.eL, 0.45)); out[20] = P(ext(f.wR, f.eR, 0.45));
  out[21] = P(ext(f.wL, f.eL, 0.2)); out[22] = P(ext(f.wR, f.eR, 0.2));
  out[23] = P(f.hL); out[24] = P(f.hR); out[25] = P(f.kL); out[26] = P(f.kR); out[27] = P(f.aL); out[28] = P(f.aR);
  out[29] = P({ x: f.aL.x, y: f.aL.y - 0.03 }); out[30] = P({ x: f.aR.x, y: f.aR.y - 0.03 });
  out[31] = P({ x: f.aL.x + (f.view === 'side' ? 0.06 : 0.02), y: f.aL.y - 0.04 });
  out[32] = P({ x: f.aR.x + (f.view === 'side' ? 0.06 : -0.02), y: f.aR.y - 0.04 });
  return out;
}

const SKIN = '#a9683f', SKIN_DARK = '#7d4a2b', TRIM = '#ffffff';

/** Draws the athlete on a canvas. `place` maps body units to canvas pixels. */
export function drawFig(g: CanvasRenderingContext2D, f: Fig, place: (p: P2) => P2, scale: number, jersey = '#ff7a1a') {
  const side = f.view === 'side';
  const at = (a: P2, b: P2, k: number): P2 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  const stroke = (a: P2, b: P2, w: number, c: string) => {
    const A = place(a), B = place(b);
    g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
  };
  /** Limb segment with a dark edge so crossing limbs stay readable. */
  const limb = (a: P2, b: P2, w: number, c: string) => { stroke(a, b, w * scale + Math.max(2, scale * 0.012), 'rgba(15,18,28,0.9)'); stroke(a, b, w * scale, c); };
  const depth = (...ps: P2[]) => ps.reduce((n, p) => n + (p.z ?? 0), 0) / ps.length;
  const parts: { z: number; draw: () => void }[] = [];
  const add = (z: number, draw: () => void) => parts.push({ z, draw });

  g.save();
  g.lineCap = 'round'; g.lineJoin = 'round';
  // Without depth information the right side is the far side and the body faces us.
  const far = side ? -0.2 : 0;
  for (const [h, k, a, bias] of [[f.hR, f.kR, f.aR, far], [f.hL, f.kL, f.aL, 0]] as [P2, P2, P2, number][]) {
    const c = bias ? SKIN_DARK : SKIN;
    add(depth(k, a) + bias - 0.01, () => {
      limb(k, a, 0.042, c);
      stroke(at(k, a, 0.72), a, scale * 0.044, TRIM); // sock
      const A = place(a);
      g.fillStyle = '#12151f'; g.strokeStyle = TRIM; g.lineWidth = Math.max(1, scale * 0.006);
      g.beginPath(); g.ellipse(A.x + (side ? scale * 0.025 : 0), A.y + scale * 0.014, scale * 0.045, scale * 0.024, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    });
    add(depth(h, k) + bias, () => { limb(h, k, 0.052, c); limb(h, at(h, k, 0.72), 0.078, jersey); });
  }
  for (const [s, e, w, bias] of [[f.sR, f.eR, f.wR, far], [f.sL, f.eL, f.wL, side ? 0.2 : 0]] as [P2, P2, P2, number][]) {
    const c = bias < 0 ? SKIN_DARK : SKIN;
    // Arms hang in front of the chest unless depth says they are behind it.
    add(depth(e, w) + bias + 0.03, () => {
      limb(s, e, 0.042, c); limb(e, w, 0.035, c);
      const W = place(w); g.fillStyle = c; g.beginPath(); g.arc(W.x, W.y, scale * 0.024, 0, Math.PI * 2); g.fill();
    });
  }
  add(depth(f.sL, f.sR, f.hL, f.hR), () => {
    const q = [f.sL, f.sR, f.hR, f.hL].map(place);
    const pad = scale * (side ? 0.1 : 0.055);
    g.beginPath(); q.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath();
    g.strokeStyle = 'rgba(15,18,28,0.9)'; g.lineWidth = pad + Math.max(2, scale * 0.012); g.stroke();
    g.strokeStyle = jersey; g.fillStyle = jersey; g.lineWidth = pad; g.stroke(); g.fill();
    stroke(at(f.hL, f.sL, 0.04), at(f.hR, f.sR, 0.04), scale * 0.016, TRIM); // waistband
  });
  add(depth(f.head) + 0.02, () => {
    stroke(at(f.sL, f.sR, 0.5), f.head, scale * 0.045, SKIN_DARK);
    const H = place(f.head), r = scale * 0.058;
    g.fillStyle = SKIN; g.strokeStyle = 'rgba(15,18,28,0.9)'; g.lineWidth = Math.max(1, scale * 0.006);
    g.beginPath(); g.ellipse(H.x, H.y, r * 0.86, r, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#1b130e'; g.beginPath(); g.ellipse(H.x, H.y, r * 0.88, r * 1.02, 0, Math.PI * 1.06, Math.PI * 1.94); g.fill();
    g.fillStyle = TRIM; g.fillRect(H.x - r * 0.84, H.y - r * 0.36, r * 1.68, r * 0.2); // headband
  });
  if (f.ball) { const b = f.ball; add((b.z ?? 0.5) + 0.02, () => drawBall(g, place(b), (f.ballR ?? 0.06) * scale)); }
  parts.sort((a, b) => a.z - b.z).forEach((p) => p.draw());
  g.restore();
}

export function drawBall(g: CanvasRenderingContext2D, c: P2, r: number) {
  const grad = g.createRadialGradient(c.x - r * 0.35, c.y - r * 0.35, r * 0.1, c.x, c.y, r);
  grad.addColorStop(0, '#ffb066'); grad.addColorStop(1, '#d4500b');
  g.fillStyle = grad;
  g.beginPath(); g.arc(c.x, c.y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(30,10,0,0.8)'; g.lineWidth = Math.max(1, r * 0.08);
  g.beginPath(); g.arc(c.x, c.y, r, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(c.x - r, c.y); g.lineTo(c.x + r, c.y); g.stroke();
  g.beginPath(); g.ellipse(c.x, c.y, r * 0.45, r, 0, 0, Math.PI * 2); g.stroke();
}
