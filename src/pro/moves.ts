/**
 * The five Skill Challenge moves. Each one is described once, in 3-D body space, and that
 * single description drives the on-screen rings, the demonstration player and Demo Mode.
 *
 * Body space (units: body heights): x = toward the ball-hand side, y = up from the floor,
 * z = forward (the way the athlete's chest points).
 */
import type { Hand } from '../core/types';
import type { AgeGroup } from '../core/kids';
import { FORE, SHIN, THIGH, UPPER, type Fig, type P2 } from './figure';

export interface V3 { x: number; y: number; z: number }
export type MoveId = 'pound' | 'insideout' | 'crossover' | 'legs' | 'behind' | 'figure8';

export interface Move {
  id: MoveId;
  name: string;
  icon: string;
  blurb: string;
  /** How to stand. */
  stand: string;
  /** One short line for kids, also read aloud. */
  easy: string;
  /** Largest ring size that keeps this move's rings apart. */
  maxSize?: number;
  /** Demo viewing angle in degrees (0 = facing the camera). */
  yaw: number;
  /** True when the ball ends in the other hand, so the next rep starts from that side. */
  alternates: boolean;
  /** Needs a split stance for the middle spot to count. */
  split?: boolean;
  /** The middle spot is behind the body, where the camera can lose the ball. */
  hidden?: boolean;
  /** The three spots, in the order the ball must visit them. */
  spots: [V3, V3, V3];
  steps: [string, string, string];
  /** Demo: seconds per rep, ball path over one rep (0..1), body shape. */
  period: number;
  ball: (u: number) => V3;
  crouch: number;
  pitch: number;
  feet: (lead: number) => { l: V3; r: V3 };
}

const v = (x: number, y: number, z = 0): V3 => ({ x, y, z });
const sm = (t: number) => t * t * (3 - 2 * t);
const seg = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const mix = (a: V3, b: V3, k: number): V3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const wide = () => ({ l: v(0.17, 0.04), r: v(-0.17, 0.04) });

/** Side-to-side bounce: hold, down to the floor in the middle, up to the other hand. */
const bounce = (u: number, z: number): V3 => {
  const k = seg(u, 0.25, 1);
  return v(0.25 * (1 - 2 * k), 0.07 + 0.25 * (2 * k - 1) ** 2, z * Math.sin(Math.PI * k));
};

const IO: [V3, V3, V3] = [v(0.27, 0.33, 0.08), v(0.06, 0.33, 0.2), v(0.33, 0.1, 0.1)];

export const MOVES: Move[] = [
  {
    id: 'insideout', name: 'Inside-Out', icon: '↩️', blurb: 'Fake the crossover, then push it back out — all with one hand.',
    stand: 'Turn sideways, about halfway, with your dribbling hand closest to the camera.', easy: 'Stand sideways. Push the ball in, then back out.', yaw: 50, alternates: false,
    spots: IO, steps: ['Start outside your foot', 'Roll it in toward the middle', 'Push it back out and down'],
    period: 1.15, crouch: 0.45, pitch: 0.35, feet: wide,
    ball: (u) => (u < 0.35 ? mix(IO[0], IO[1], sm(u / 0.35)) : u < 0.68 ? mix(IO[1], IO[2], sm((u - 0.35) / 0.33)) : mix(IO[2], IO[0], sm((u - 0.68) / 0.32))),
  },
  {
    id: 'crossover', name: 'Crossover', icon: '↔️', blurb: 'Snap the ball low across your body to the other hand.',
    stand: 'Face the camera, feet wide.', easy: 'Bounce the ball across to your other hand.', yaw: 0, alternates: true,
    spots: [v(0.25, 0.3, 0.1), v(0, 0.08, 0.16), v(-0.25, 0.3, 0.1)], steps: ['Ball outside your knee', 'Low bounce in the middle', 'Catch it outside the other knee'],
    period: 0.95, crouch: 0.55, pitch: 0.3, feet: wide,
    ball: (u) => { const b = bounce(u, 0.06); return { ...b, z: b.z + 0.1 }; },
  },
  {
    id: 'legs', name: 'Between the Legs', icon: '🦵', blurb: 'Split your feet and bounce it through the gap.',
    stand: 'Face the camera with one foot well in front of the other.', easy: 'Big step. Bounce the ball between your feet.', yaw: 0, alternates: true, split: true,
    spots: [v(0.25, 0.3), v(0, 0.08), v(-0.25, 0.3)], steps: ['Ball outside your hip', 'Bounce it between your feet', 'Catch it on the other side'],
    period: 1.05, crouch: 0.6, pitch: 0.3,
    feet: (lead) => ({ l: v(0.17, lead > 0 ? -0.02 : 0.06, 0.17 * lead), r: v(-0.17, lead > 0 ? 0.06 : -0.02, -0.17 * lead) }),
    ball: (u) => bounce(u, 0),
  },
  {
    id: 'behind', name: 'Behind the Back', icon: '🔙', blurb: 'Wrap it around your hips and bounce it behind you.',
    stand: 'Face the camera, feet wide so the ball can be seen behind you.', easy: 'Bounce the ball behind you to your other hand.', yaw: 0, alternates: true, hidden: true,
    spots: [v(0.25, 0.3), v(0, 0.09, -0.2), v(-0.25, 0.3)], steps: ['Ball beside your hip', 'Bounce it behind you', 'Catch it at the other hip'],
    period: 1.1, crouch: 0.4, pitch: 0.12, feet: wide,
    ball: (u) => bounce(u, -0.2),
  },
  {
    id: 'figure8', name: 'Figure Eights', icon: '♾️', blurb: 'Weave the ball around both legs in an 8.',
    stand: 'Face the camera, feet very wide, and stay low.', easy: 'Feet wide. Roll the ball around both legs.', yaw: 0, alternates: true,
    spots: [v(0.29, 0.14), v(0, 0.14), v(-0.29, 0.14)], steps: ['Outside one leg', 'Through the middle', 'Outside the other leg'],
    period: 1.0, crouch: 0.7, pitch: 0.85, feet: wide,
    ball: (u) => v(0.29 * Math.cos(Math.PI * u), 0.09 + 0.1 * Math.abs(Math.cos(2 * Math.PI * u)), 0.15 * Math.sin(2 * Math.PI * u)),
  },
];

/** A plain dribble, for the youngest players. */
export const POUND: Move = {
  id: 'pound', name: 'Simple Dribble', icon: '⛹️', blurb: 'Push the ball down, let it bounce back up.',
  stand: 'Face the camera, knees bent.', easy: 'Push the ball down to the floor. Use one hand.', yaw: 0, alternates: false, maxSize: 1.1,
  spots: [v(0.28, 0.44, 0.08), v(0.28, 0.25, 0.08), v(0.28, 0.06, 0.08)], steps: ['Ball by your hip', 'Push it down', 'Bounce it on the floor'],
  period: 0.85, crouch: 0.3, pitch: 0.15, feet: wide,
  ball: (u) => v(0.28, 0.06 + 0.4 * Math.abs(Math.cos(Math.PI * u)), 0.08),
};
/** The moves each age group plays. */
export const movesFor = (g: AgeGroup): Move[] => (g === 'mini' ? [POUND, moveById('crossover'), moveById('insideout')] : MOVES);
export const moveById = (id: string) => [...MOVES, POUND].find((m) => m.id === id) ?? MOVES[0];

/** A spot for a rep that starts on `side` (+1 = athlete's left), with x along the athlete's left. */
export const sided = (p: V3, side: number): V3 => ({ ...p, x: p.x * side });

/** Two-bone IK in 3-D; the middle joint bends toward `pole`. */
function ik3(a: V3, target: V3, l1: number, l2: number, pole: V3): { mid: V3; end: V3 } {
  let d = { x: target.x - a.x, y: target.y - a.y, z: target.z - a.z };
  let len = Math.hypot(d.x, d.y, d.z) || 1e-6;
  const max = (l1 + l2) * 0.998;
  if (len > max) { const k = max / len; d = { x: d.x * k, y: d.y * k, z: d.z * k }; len = max; }
  const n = { x: d.x / len, y: d.y / len, z: d.z / len };
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const dot = pole.x * n.x + pole.y * n.y + pole.z * n.z;
  const q = { x: pole.x - n.x * dot, y: pole.y - n.y * dot, z: pole.z - n.z * dot };
  const ql = Math.hypot(q.x, q.y, q.z) || 1;
  return {
    mid: { x: a.x + n.x * along + (q.x / ql) * off, y: a.y + n.y * along + (q.y / ql) * off, z: a.z + n.z * along + (q.z / ql) * off },
    end: { x: a.x + d.x, y: a.y + d.y, z: a.z + d.z },
  };
}

/** Body space (x = athlete's left) to figure space, for a body turned by `yaw` radians. */
export function project(p: V3, yaw: number): P2 & { z: number } {
  return { x: p.x * Math.cos(yaw) - p.z * Math.sin(yaw), y: p.y, z: p.z * Math.cos(yaw) + p.x * Math.sin(yaw) };
}

/** Which way to turn so the dribbling hand is nearest the camera. */
export const yawFor = (m: Move, hand: Hand) => ((hand === 'left' ? 1 : -1) * m.yaw * Math.PI) / 180;

/** Demonstration pose at time t. `idle` stands ready with the ball on the starting side. */
export function movePose(m: Move, t: number, hand: Hand, yaw = yawFor(m, hand), idle = false): Fig & { side: number; u: number } {
  const rep = idle ? 0 : Math.floor(t / m.period), u = idle ? 0 : (t / m.period) % 1;
  const start = hand === 'left' ? 1 : -1;
  const side = m.alternates && rep % 2 ? -start : start;
  const ball = sided(m.ball(u), side);
  const pitch = idle ? 0 : m.pitch, hipY = 0.53 - m.crouch * 0.17;
  // Hips sit back as the chest leans forward, to stay balanced.
  const hz = -Math.sin(pitch) * 0.1;
  const up = (k: number): V3 => ({ x: 0, y: hipY + k * Math.cos(pitch), z: hz + k * Math.sin(pitch) });
  const chest = up(0.29);
  const head = { x: 0, y: chest.y + 0.05 + 0.06 * Math.cos(pitch), z: chest.z + 0.1 * Math.sin(pitch) };
  const foot = m.feet(-side);
  const hip = { l: v(0.08, hipY, hz), r: v(-0.08, hipY, hz) };
  const sh = { l: { ...chest, x: 0.115 }, r: { ...chest, x: -0.115 } };
  // The hand on the ball's side works it; the other waits where the ball will arrive.
  const armFor = (s: 1 | -1) => {
    const own = m.alternates ? Math.max(0, Math.min(1, 0.5 + (ball.x * s) / 0.16)) : s === side ? 1 : 0;
    const top: V3 = { x: ball.x, y: Math.max(ball.y + 0.08, m.id === 'figure8' ? 0.2 : 0.36), z: ball.z };
    const rest: V3 = m.alternates ? { x: 0.25 * s, y: m.id === 'figure8' ? 0.26 : 0.4, z: m.id === 'behind' ? 0 : 0.1 } : { x: 0.2 * s, y: 0.62, z: 0.2 };
    return ik3(s > 0 ? sh.l : sh.r, mix(rest, top, own), UPPER, FORE, { x: 0.7 * s, y: 0, z: -1 });
  };
  const legL = ik3(hip.l, foot.l, THIGH, SHIN, { x: 0.5, y: 0, z: 1 }), legR = ik3(hip.r, foot.r, THIGH, SHIN, { x: -0.5, y: 0, z: 1 });
  const aL = armFor(1), aR = armFor(-1);
  const joints = { head, sL: sh.l, sR: sh.r, eL: aL.mid, eR: aR.mid, wL: aL.end, wR: aR.end, hL: hip.l, hR: hip.r, kL: legL.mid, kR: legR.mid, aL: legL.end, aR: legR.end, ball };
  const out = Object.fromEntries(Object.entries(joints).map(([k, p]) => [k, project(p, yaw)])) as unknown as Fig;
  return { ...out, ballR: 0.055, view: 'front', yaw, side, u };
}
