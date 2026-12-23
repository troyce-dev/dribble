import type { Hand, SessionSummary } from './types';
import type { AgeGroup } from './kids';

export interface Settings {
  name: string;
  heightIn: number;
  hand: Hand;           // dominant / shooting hand
  voice: boolean;
  sounds: boolean;
  difficulty: 'rookie' | 'pro' | 'elite';
  camHeightFt: number;  // tripod height for shooting
  ageGroup: AgeGroup;   // Kid Mode for 12 and under
  hoopFt: number;       // rim height
  skipIntros: boolean;  // no demo before each Skill Challenge move
  times: Record<string, number>; // chosen length per skill (s)
  skeleton: boolean;    // draw tracked skeleton overlay
}

export interface Data {
  id: string;
  avatar: string;
  settings: Settings;
  history: SessionSummary[];
  xp: number;
  badges: Record<string, number>; // id -> unlocked timestamp
  bests: Record<string, number>;
  days: string[]; // ISO dates trained
  onboarded: boolean;
  challengeDone: string[]; // ISO dates the daily challenge was completed
  wins: number;   // head-to-head / tournament wins
  games: number;  // multiplayer games played
}
export type Profile = Data;

interface Root { profiles: Record<string, Data>; order: string[]; activeId: string }

const KEY = 'courtvision.v2';
const OLD_KEY = 'courtvision.v1';
export const AVATARS = ['🏀', '🔥', '⚡', '🦅', '🐐', '👑', '🚀', '🎯', '🦁', '🐺', '🌟', '💎'];
const newId = () => Math.random().toString(36).slice(2, 9);
export const defaultSettings = (): Settings => ({ name: '', heightIn: 70, hand: 'right', voice: true, sounds: true, difficulty: 'pro', camHeightFt: 5, ageGroup: 'adult', hoopFt: 10, skipIntros: false, times: {}, skeleton: true });
const defaults = (over: Partial<Data> = {}): Data => ({
  id: newId(), avatar: AVATARS[0], settings: defaultSettings(),
  history: [], xp: 0, badges: {}, bests: {}, days: [], onboarded: false, challengeDone: [], wins: 0, games: 0, ...over,
});
function normalize(d: any): Data {
  const def = defaults();
  return { ...def, ...d, settings: { ...def.settings, ...(d?.settings ?? {}) } };
}

function load(): Root {
  const fresh = (): Root => { const d = defaults(); return { profiles: { [d.id]: d }, order: [d.id], activeId: d.id }; };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const r = JSON.parse(raw) as Root;
      for (const id of Object.keys(r.profiles)) r.profiles[id] = normalize({ ...r.profiles[id], id });
      r.order = r.order.filter((id) => r.profiles[id]);
      if (!r.order.length) return fresh();
      if (!r.profiles[r.activeId]) r.activeId = r.order[0];
      return r;
    }
    const old = localStorage.getItem(OLD_KEY); // migrate the single-profile format
    if (old) { const d = normalize(JSON.parse(old)); d.id = newId(); return { profiles: { [d.id]: d }, order: [d.id], activeId: d.id }; }
  } catch { /* corrupted: start over */ }
  return fresh();
}

class Store {
  root: Root = typeof localStorage !== 'undefined' ? load() : (() => { const d = defaults(); return { profiles: { [d.id]: d }, order: [d.id], activeId: d.id }; })();
  /** The active profile. */
  get data(): Data { return this.root.profiles[this.root.activeId]; }
  get settings() { return this.data.settings; }
  get profiles(): Data[] { return this.root.order.map((id) => this.root.profiles[id]); }
  profile(id: string) { return this.root.profiles[id]; }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.root)); } catch { /* quota */ } }
  update(s: Partial<Settings>) { Object.assign(this.data.settings, s); this.save(); }
  setActive(id: string) { if (this.root.profiles[id]) { this.root.activeId = id; this.save(); } }
  addProfile(name: string, over: Partial<Settings> = {}): Data {
    const used = new Set(this.profiles.map((p) => p.avatar));
    const d = defaults({ avatar: AVATARS.find((a) => !used.has(a)) ?? AVATARS[this.profiles.length % AVATARS.length], onboarded: true });
    d.settings = { ...this.settings, ...over, name };
    this.root.profiles[d.id] = d; this.root.order.push(d.id); this.save();
    return d;
  }
  removeProfile(id: string) {
    if (this.root.order.length <= 1) return;
    delete this.root.profiles[id];
    this.root.order = this.root.order.filter((x) => x !== id);
    if (this.root.activeId === id) this.root.activeId = this.root.order[0];
    this.save();
  }
  /** Erase the active profile's stats (keeps name/settings). */
  reset() {
    const cur = this.data;
    this.root.profiles[cur.id] = defaults({ id: cur.id, avatar: cur.avatar, settings: cur.settings, onboarded: true });
    this.save();
  }
}
export const store = new Store();
export const displayName = (d: Data) => d.settings.name || 'Player';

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
  { id: 'legs', name: 'Ankle Breaker', desc: '10+ between-the-legs, fastest under 0.6 s', icon: '🦵', test: (s) => (s.metrics.legs ?? 0) >= 10 && (s.metrics.fastestLegs ?? 9) > 0 && (s.metrics.fastestLegs ?? 9) < 0.6 },
  { id: 'racer', name: 'Spot Racer', desc: 'Score 300+ in the Floor Spot Race', icon: '🏁', test: (s) => (s.metrics.racePoints ?? 0) >= 300 },
  { id: 'switch', name: 'Two-Way Handle', desc: '8+ hand switches in one race', icon: '🔄', test: (s) => (s.metrics.switches ?? 0) >= 8 },
  { id: 'rush10', name: 'Arcade Legend', desc: 'Reach level 10 in Dribble Rush', icon: '🎮', test: (s) => (s.metrics.rushLevel ?? 0) >= 10 },
  { id: 'bag', name: 'Deep Bag', desc: '3+ clean reps of all five moves in a Skill Challenge', icon: '🎒', test: (s) => s.drill.endsWith('skill-challenge') && (s.metrics.movesScored ?? 0) >= 5 },
  { id: 'champ', name: 'Champion', desc: 'Win a head-to-head game', icon: '🏆', test: (s) => !!s.versus?.won },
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
  skillPoints: { label: 'Best Skill Challenge', unit: 'pts', higher: true },
  skill_pound: { label: 'Best simple dribble', unit: 'pts', higher: true },
  skill_insideout: { label: 'Best inside-out', unit: 'pts', higher: true },
  skill_crossover: { label: 'Best crossover', unit: 'pts', higher: true },
  skill_legs: { label: 'Best between the legs', unit: 'pts', higher: true },
  skill_behind: { label: 'Best behind the back', unit: 'pts', higher: true },
  skill_figure8: { label: 'Best figure eights', unit: 'pts', higher: true },
  rushLevel: { label: 'Dribble Rush best level', unit: '', higher: true },
  racePoints: { label: 'Best spot-race score', unit: 'pts', higher: true },
  raceTime: { label: 'Fastest spot race', unit: 's', higher: false },
  legs: { label: 'Most between-the-legs', unit: '', higher: true },
  fastestLegs: { label: 'Fastest between-the-legs', unit: 's', higher: false },
};

/** Records a finished session; returns XP earned, new badges and new personal bests. */
export function recordSession(s: SessionSummary, d: Data = store.data) {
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
  { id: 'race300', text: 'Score 300 points in the Floor Spot Race', launch: { mode: 'handling', drill: 'race' }, test: (s) => (s.metrics.racePoints ?? 0) >= 300 },
  { id: 'legs25', text: '25 between-the-legs dribbles in one session', launch: { mode: 'handling', drill: 'legs' }, test: (s) => (s.metrics.legs ?? 0) >= 25 },
  { id: 'rush6', text: 'Reach level 6 in Dribble Rush', launch: { mode: 'handling', drill: 'rush' }, test: (s) => (s.metrics.rushLevel ?? 0) >= 6 },
  { id: 'skill1500', text: 'Score 1,500 in the Skill Challenge', launch: { mode: 'handling', drill: 'skill' }, test: (s) => (s.metrics.skillPoints ?? 0) >= 1500 },
  { id: 'formA', text: 'Get an A in Form Shooting', launch: { mode: 'pro', drill: 'form' }, test: (s) => s.drill === 'pro-form' && (s.grade?.score ?? 0) >= 87 },
];
const MINI_CHALLENGES: Challenge[] = [
  { id: 'm-targets', text: 'Tag 10 green rings', launch: { mode: 'handling' }, test: (s) => (s.metrics.targets ?? 0) >= 10 },
  { id: 'm-skill', text: 'Hit 30 spots in the Skill Challenge', launch: { mode: 'handling', drill: 'skill' }, test: (s) => (s.metrics.spotHits ?? 0) >= 30 },
  { id: 'm-rush', text: 'Reach level 3 in Dribble Rush', launch: { mode: 'handling', drill: 'rush' }, test: (s) => (s.metrics.rushLevel ?? 0) >= 3 },
  { id: 'm-shuffle', text: 'Go side to side 8 times', launch: { mode: 'agility', drill: 'shuffle' }, test: (s) => s.drill === 'agility-shuffle' && (s.metrics.reps ?? 0) >= 8 },
  { id: 'm-makes', text: 'Make 3 shots', launch: { mode: 'shooting' }, test: (s) => (s.metrics.makes ?? 0) >= 3 },
];
const KID_CHALLENGES: Challenge[] = [
  ...MINI_CHALLENGES.slice(0, 2).map((c) => ({ ...c })),
  { id: 'k-rush', text: 'Reach level 5 in Dribble Rush', launch: { mode: 'handling', drill: 'rush' }, test: (s) => (s.metrics.rushLevel ?? 0) >= 5 },
  { id: 'k-shuffle', text: 'Go side to side 14 times', launch: { mode: 'agility', drill: 'shuffle' }, test: (s) => s.drill === 'agility-shuffle' && (s.metrics.reps ?? 0) >= 14 },
  { id: 'k-makes', text: 'Make 6 shots', launch: { mode: 'shooting' }, test: (s) => (s.metrics.makes ?? 0) >= 6 },
  { id: 'k-race', text: 'Score 200 points in the Floor Spot Race', launch: { mode: 'handling', drill: 'race' }, test: (s) => (s.metrics.racePoints ?? 0) >= 200 },
];
export function todaysChallenge(d = new Date(), group: AgeGroup = store.settings.ageGroup) {
  const day = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);
  const list = group === 'mini' ? MINI_CHALLENGES : group !== 'adult' ? KID_CHALLENGES : CHALLENGES;
  return list[day % list.length];
}
export const todayIso = () => iso(new Date());
/** Awards the daily challenge bonus if this session completes it. */
export function checkChallenge(s: SessionSummary, d: Data = store.data): number {
  const c = todaysChallenge(new Date(), d.settings.ageGroup);
  const today = todayIso();
  if (d.challengeDone.includes(today) || !c.test(s)) return 0;
  d.challengeDone.push(today);
  d.xp += 150;
  store.save();
  return 150;
}
