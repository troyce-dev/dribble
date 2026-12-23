/** Kid Mode: everything that changes with a player's age group lives here. */
import type { Settings } from './storage';

/** `mini` 5–7, `eight` 8 (every skill, gentle timing), `kid` 9–12, `adult` 13+. */
export type AgeGroup = 'mini' | 'eight' | 'kid' | 'adult';
export const AGE_LABELS: [AgeGroup, string][] = [['mini', 'Ages 5–7'], ['eight', 'Age 8'], ['kid', 'Ages 9–12'], ['adult', '13 and up']];

export interface Ease {
  /** Multiplies how long targets stay up. */
  life: number;
  /** Multiplies ring size, on top of the difficulty setting. */
  size: number;
  /** Time allowed between Skill Challenge rings (ms). */
  stepMs: number;
  /** Multiplies how long a dribble counts as "still dribbling". */
  gap: number;
  /** Misses allowed in Dribble Rush. */
  lives: number;
  /** Seconds of demo before each Skill Challenge move. */
  intro: number;
}
const EASE: Record<AgeGroup, Ease> = {
  mini: { life: 1.5, size: 1.2, stepMs: 4500, gap: 1.7, lives: 3, intro: 9 },
  eight: { life: 1.3, size: 1.12, stepMs: 3800, gap: 1.5, lives: 3, intro: 8 },
  kid: { life: 1.15, size: 1.05, stepMs: 3000, gap: 1.25, lives: 3, intro: 7 },
  adult: { life: 1, size: 1, stepMs: 1800, gap: 1, lives: 1, intro: 6 },
};
export const ease = (s: Pick<Settings, 'ageGroup'>) => EASE[s.ageGroup] ?? EASE.adult;
export const isKid = (s: Pick<Settings, 'ageGroup'>) => s.ageGroup !== 'adult';
export const isMini = (s: Pick<Settings, 'ageGroup'>) => s.ageGroup === 'mini';

/** The youngest group in a game decides its format, so everyone plays the same thing. */
export function youngest(all: Pick<Settings, 'ageGroup'>[]): AgeGroup {
  return (['mini', 'eight', 'kid', 'adult'] as const).find((g) => all.some((s) => s.ageGroup === g)) ?? 'adult';
}

export const PRESETS: Record<AgeGroup, Pick<Settings, 'heightIn' | 'hoopFt' | 'difficulty'>> = {
  mini: { heightIn: 48, hoopFt: 8, difficulty: 'rookie' },
  eight: { heightIn: 51, hoopFt: 8, difficulty: 'rookie' },
  kid: { heightIn: 55, hoopFt: 10, difficulty: 'rookie' },
  adult: { heightIn: 70, hoopFt: 10, difficulty: 'pro' },
};
/** Settings to apply when the age group changes. A height someone typed in is kept. */
export function settingsForAge(group: AgeGroup, cur: Settings): Partial<Settings> {
  const p = PRESETS[group];
  return { ageGroup: group, difficulty: p.difficulty, hoopFt: p.hoopFt, heightIn: cur.heightIn === PRESETS[cur.ageGroup].heightIn ? p.heightIn : cur.heightIn };
}
