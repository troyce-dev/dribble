import type { Hand, SessionSummary } from './types';

export interface Settings {
  name: string;
  heightIn: number;
  hand: Hand;           // dominant / shooting hand
  voice: boolean;
  sounds: boolean;
  difficulty: 'rookie' | 'pro' | 'elite';
  camHeightFt: number;  // tripod height for shooting
  skeleton: boolean;    // draw tracked skeleton overlay
}

interface Data {
  settings: Settings;
  history: SessionSummary[];
  xp: number;
  badges: Record<string, number>; // id -> unlocked timestamp
  bests: Record<string, number>;
  days: string[]; // ISO dates trained
  onboarded: boolean;
  challengeDone: string[]; // ISO dates the daily challenge was completed
}

const KEY = 'courtvision.v1';
const defaults = (): Data => ({
  settings: { name: '', heightIn: 70, hand: 'right', voice: true, sounds: true, difficulty: 'pro', camHeightFt: 5, skeleton: true },
  history: [], xp: 0, badges: {}, bests: {}, days: [], onboarded: false, challengeDone: [],
});

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    const d = JSON.parse(raw);
    const def = defaults();
    return { ...def, ...d, settings: { ...def.settings, ...d.settings } };
  } catch { return defaults(); }
}

class Store {
  data: Data = typeof localStorage !== 'undefined' ? load() : defaults();
  get settings() { return this.data.settings; }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* quota */ } }
  update(s: Partial<Settings>) { Object.assign(this.data.settings, s); this.save(); }
  reset() { this.data = defaults(); this.save(); }
}
export const store = new Store();

// ---------- Progression ----------
export function levelFor(xp: number) {
  let level = 1, need = 500, acc = 0;
  while (xp >= acc + need) { acc += need; level++; need = Math.round(need * 1.18); }
  return { level, into: xp - acc, need };
}

export const LEVEL_TITLES = ['Rookie', 'Hooper', 'Starter', 'Sixth Man', 'Floor General', 'All-Conference', 'All-State', 'All-American', 'Pro Prospect', 'Franchise Player', 'MVP', 'Legend'];
export const levelTitle = (lvl: number) => LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.floor((lvl - 1) / 2))];

export interface Badge { id: string; name: string; desc: string; icon: string; test: (s: SessionSummary, d: Data) => boolean }

export const BADGES: Badge[] = [
  { id: 'first', name: 'First Rep', desc: 'Finish your first session', icon: '🏀', test: () => true },
  { id: 'eyes', name: 'Eyes Up', desc: 'Ball-handling with 90%+ eyes up', icon: '👀', test: (s) => s.mode === 'handling' && (s.metrics.eyesUp ?? 0) >= 90 && (s.metrics.dribbles ?? 0) >= 30 },
  { id: 'century', name: 'Century', desc: '100 dribbles in one session', icon: '💯', test: (s) => (s.metrics.dribbles ?? 0) >= 100 },
  { id: 'combo', name: 'Combo King', desc: '15-target combo', icon: '🔥', test: (s) => (s.metrics.bestCombo ?? 0) >= 15 },
  { id: 'quick', name: 'Lightning', desc: 'Average reaction under 0.9 s', icon: '⚡', test: (s) => (s.metrics.avgReaction ?? 9) < 0.9 && (s.metrics.targets ?? 0) >= 10 },
  { id: 'hot', name: 'Hot Hand', desc: '5 makes in a row', icon: '🎯', test: (s) => (s.metrics.bestStreak ?? 0) >= 5 },
  { id: 'sniper', name: 'Sniper', desc: '10+ makes at 60% or better', icon: '🏹', test: (s) => (s.metrics.makes ?? 0) >= 10 && (s.metrics.fgPct ?? 0) >= 60 },
  { id: 'hops', name: 'Hops', desc: '20-inch vertical', icon: '🦘', test: (s) => (s.metrics.bestJump ?? 0) >= 20 },
  { id: 'grade', name: 'Honor Roll', desc: 'Earn an A in a Pro Workout', icon: '🅰️', test: (s) => (s.grade?.score ?? 0) >= 87 },
  { id: 'agile', name: 'Quick Feet', desc: '25 reps in an agility drill', icon: '👟', test: (s) => s.mode === 'agility' && (s.metrics.reps ?? 0) >= 25 },
  { id: 'streak3', name: 'Grinder', desc: 'Train 3 days in a row', icon: '📅', test: (_s, d) => streak(d.days) >= 3 },
  { id: 'streak7', name: 'Gym Rat', desc: 'Train 7 days in a row', icon: '🐀', test: (_s, d) => streak(d.days) >= 7 },
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function streak(days: string[], today = new Date()): number {
  const set = new Set(days);
  let n = 0;
  const d = new Date(today);
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  while (set.has(iso(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const BEST_KEYS: Record<string, { label: string; unit: string; higher: boolean }> = {
  dribbles: { label: 'Most dribbles', unit: '', higher: true },
  bestCombo: { label: 'Best target combo', unit: 'x', higher: true },
  avgReaction: { label: 'Fastest avg reaction', unit: 's', higher: false },
  reps: { label: 'Most agility reps', unit: '', higher: true },
  makes: { label: 'Most makes', unit: '', higher: true },
  bestStreak: { label: 'Longest make streak', unit: '', higher: true },
  bestJump: { label: 'Highest vertical', unit: 'in', higher: true },
  gradeScore: { label: 'Best workout grade', unit: '', higher: true },
};

/** Records a finished session; returns XP earned, new badges and new personal bests. */
export function recordSession(s: SessionSummary) {
  const d = store.data;
  d.history.unshift(s);
  if (d.history.length > 200) d.history.length = 200;
  const today = iso(new Date(s.date));
  if (!d.days.includes(today)) d.days.push(today);
  if (d.days.length > 400) d.days.splice(0, d.days.length - 400);

  const before = levelFor(d.xp).level;
  const xp = Math.max(25, Math.round(s.score / 4 + s.durationSec * 2));
  d.xp += xp;
  const after = levelFor(d.xp).level;

  if (s.grade) s.metrics.gradeScore = s.grade.score;
  const newBests: string[] = [];
  for (const [k, meta] of Object.entries(BEST_KEYS)) {
    const v = s.metrics[k];
    if (v === undefined || !isFinite(v) || v <= 0) continue;
    const prev = d.bests[k];
    if (prev === undefined || (meta.higher ? v > prev : v < prev)) { d.bests[k] = v; if (prev !== undefined) newBests.push(k); }
  }
  const newBadges: Badge[] = [];
  for (const b of BADGES) {
    if (d.badges[b.id]) continue;
    if (b.test(s, d)) { d.badges[b.id] = Date.now(); newBadges.push(b); }
  }
  store.save();
  return { xp, leveledUp: after > before, level: after, newBadges, newBests };
}

// ---------- Daily challenge ----------
export interface Challenge { id: string; text: string; launch: { mode: 'handling' | 'agility' | 'shooting' | 'pro'; drill?: string }; test: (s: SessionSummary) => boolean }
export const CHALLENGES: Challenge[] = [
  { id: 'targets30', text: 'Hit 30 AR targets in one session', launch: { mode: 'handling' }, test: (s) => (s.metrics.targets ?? 0) >= 30 },
  { id: 'makes15', text: 'Make 15 shots in one workout', launch: { mode: 'shooting' }, test: (s) => (s.metrics.makes ?? 0) >= 15 },
  { id: 'shuffle20', text: '20 reps of Lateral Shuffle in 30 s', launch: { mode: 'agility', drill: 'shuffle' }, test: (s) => s.drill === 'agility-shuffle' && (s.metrics.reps ?? 0) >= 20 },
  { id: 'poundB', text: 'Earn a B or better in Power Pound', launch: { mode: 'pro', drill: 'pound' }, test: (s) => s.drill === 'pro-pound' && (s.grade?.score ?? 0) >= 73 },
  { id: 'eyes90', text: 'Dribble with eyes up 90% of the time', launch: { mode: 'handling' }, test: (s) => s.mode === 'handling' && (s.metrics.eyesUp ?? 0) >= 90 && (s.metrics.dribbles ?? 0) >= 30 },
  { id: 'jump18', text: 'Record an 18-inch vertical', launch: { mode: 'pro', drill: 'jumps' }, test: (s) => (s.metrics.bestJump ?? 0) >= 18 },
  { id: 'combo10', text: 'Reach a 10x target combo', launch: { mode: 'handling' }, test: (s) => (s.metrics.bestCombo ?? 0) >= 10 },
  { id: 'formA', text: 'Get an A in Form Shooting', launch: { mode: 'pro', drill: 'form' }, test: (s) => s.drill === 'pro-form' && (s.grade?.score ?? 0) >= 87 },
];
export function todaysChallenge(d = new Date()) {
  const day = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  return CHALLENGES[day % CHALLENGES.length];
}
export const todayIso = () => iso(new Date());
/** Awards the daily challenge bonus if this session completes it. */
export function checkChallenge(s: SessionSummary): number {
  const c = todaysChallenge();
  const today = todayIso();
  if (store.data.challengeDone.includes(today) || !c.test(s)) return 0;
  store.data.challengeDone.push(today);
  store.data.xp += 150;
  store.save();
  return 150;
}
