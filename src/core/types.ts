export interface Pt { x: number; y: number; v?: number }

export interface Ball { x: number; y: number; r: number; score: number }

/** One processed camera frame. All coordinates are in screen (canvas CSS) pixels. */
export interface Frame {
  t: number;          // ms timestamp
  dt: number;         // seconds since previous frame
  pose: Pt[] | null;  // 33 MediaPipe landmarks
  ball: Ball | null;
  w: number;          // canvas width (css px)
  h: number;          // canvas height (css px)
  /** Net-motion energy under the rim (shooting only), 0 when unavailable. */
  netMotion?: number;
  /** All tracked athletes / balls (multi-player). */
  poses?: Pt[][];
  balls?: Ball[];
}

export type Hand = 'left' | 'right';

export interface StatLine { label: string; value: string; hint?: string }

export interface ShotRecord {
  t: number;
  made: boolean;
  /** Floor position relative to the hoop, feet. x: + = shooter's right when facing the hoop; y: distance out from hoop. */
  spot: { x: number; y: number } | null;
  distanceFt: number | null;
  releaseAngle: number | null;  // degrees
  releaseSpeed: number | null;  // mph
  arcFt: number | null;         // apex height above rim, ft
  entryAngle: number | null;    // degrees
  jumpIn: number | null;        // vertical jump, inches
  manual?: boolean;
  clipId?: number;
}

export interface SessionSummary {
  mode: 'handling' | 'agility' | 'shooting' | 'pro';
  drill: string;
  title: string;
  date: number;
  durationSec: number;
  score: number;
  stats: StatLine[];
  /** Raw numbers used for badges / personal bests. */
  metrics: Record<string, number>;
  shots?: ShotRecord[];
  grade?: { letter: string; score: number; feedback: string[]; breakdown: { name: string; score: number; detail: string }[] };
  hasHighlights?: boolean;
  /** Multiplayer context. */
  versus?: { opponent: string; won: boolean; tie?: boolean };
}
