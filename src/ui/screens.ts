import { h, mount, toast } from './dom';
import { store, displayName, levelFor, levelTitle, streak, BADGES, BEST_KEYS, todaysChallenge, todayIso } from '../core/storage';
import { unlockAudio } from '../core/audio';
import { runSession } from './session';
import { HandlingDrill } from '../drills/handling';
import { AgilityDrill, AGILITY_INFO, type AgilityKind } from '../drills/agility';
import { ShootingDrill, SHOOTING_INFO, type ShootingKind } from '../drills/shooting';
import { ProDrill } from '../drills/pro';
import { FloorRaceDrill } from '../drills/race';
import { BetweenLegsDrill } from '../drills/legs';
import { RushDrill } from '../drills/rush';
import { WORKOUTS, workoutById } from '../pro/workouts';
import { drawDemo, drawMove } from '../pro/demo';
import { floorSetupSvg, tripodSetupSvg } from './illus';
import { readAloud, say, stopReading } from '../core/audio';
import { SHOOT_TIMES, TIMES, saveTime, savedTime, timeCard, timeLabel, timePicker } from './time';
import { AGE_LABELS, isKid, isMini, settingsForAge, type AgeGroup } from '../core/kids';
import type { Drill } from '../drills/base';
import { compete } from './compete';
import { profilesScreen } from './profiles';
import { SkillDrill } from '../drills/skill';
import { movesFor, moveById, yawFor } from '../pro/moves';

type Tab = 'train' | 'pro' | 'compete' | 'progress' | 'settings';

export function nav(active: Tab) {
  const b = (id: Tab, icon: string, label: string, go: () => void) => h(`button${active === id ? '.on' : ''}`, { onClick: go }, h('span', {}, icon), label);
  const kid = isKid(store.settings);
  return h('nav.nav', {}, b('train', '🏀', kid ? 'Play' : 'Train', home), isMini(store.settings) ? null : b('pro', '🎓', 'Pro', proList), b('compete', '🏆', 'Compete', compete), b('progress', '📈', 'Progress', progress), b('settings', '⚙️', 'Settings', settings));
}

function start(make: () => Drill, demo: boolean, back: () => void) {
  unlockAudio();
  const go = (d: boolean) => runSession(make(), { demo: d, onExit: back, again: () => go(d) });
  go(demo);
}

// ------------------------------------------------------------------ Home
export function home() {
  if (isKid(store.settings)) return kidHome();
  const s = store.settings;
  const lv = levelFor(store.data.xp);
  const st = streak(store.data.days);
  const ch = todaysChallenge();
  const chDone = store.data.challengeDone.includes(todayIso());
  const modeCard = (cls: string, icon: string, title: string, desc: string, go: () => void) =>
    h(`button.mode.${cls}`, { onClick: go }, h('div.ico', {}, icon), h('h3', {}, title), h('p', {}, desc));
  const recent = store.data.history.slice(0, 4);
  const launchChallenge = () => {
    const l = ch.launch;
    if (l.mode === 'pro' && l.drill) proDetail(l.drill);
    else if (l.mode === 'agility') setup('agility', l.drill);
    else if (l.drill === 'skill') skillChallenge();
    else if (l.mode === 'handling') setup('handling', l.drill);
    else if (l.mode !== 'pro') setup(l.mode);
    else proList();
  };
  mount(h('div.screen', {},
    h('div.header', {},
      h('div', {}, h('div.logo', {}, 'Court', h('b', {}, 'Vision')), h('div.mute.small', {}, s.name ? `Let's work, ${s.name}.` : 'AI basketball trainer')),
      h('div.row', {}, h('span.pill', {}, `🔥 ${st}`),
        h('button.profile-chip', { onClick: profilesScreen, 'aria-label': 'Switch player' }, h('span.a', {}, store.data.avatar), `Lv ${lv.level}`, store.profiles.length > 1 ? h('span.mute', {}, '⇄') : null)),
    ),
    h('div.card', { style: { marginTop: '14px' } },
      h('div.row.spread', {}, h('b', {}, levelTitle(lv.level)), h('span.mute.small', {}, `${lv.into} / ${lv.need} XP`)),
      h('div.xpbar', {}, h('i', { style: { width: `${(100 * lv.into) / lv.need}%` } })),
    ),
    h('button.item', { style: { marginTop: '12px', borderColor: chDone ? 'var(--good)' : 'var(--accent)' }, onClick: launchChallenge },
      h('div.ic', {}, chDone ? '✅' : '🎯'),
      h('div.grow', {}, h('div.small.mute', {}, 'DAILY CHALLENGE · +150 XP'), h('b', {}, ch.text)),
      h('span.mute', {}, '›')),
    h('button.item.skill', { style: { marginTop: '12px' }, onClick: skillChallenge },
      h('div.ic', {}, '⭐'),
      h('div.grow', {}, h('b', {}, 'Skill Challenge'), h('div.small', {}, store.data.bests.skillPoints ? `5 moves · Your best: ${store.data.bests.skillPoints} pts` : '5 moves · hit squares 1, 2, 3 for points')),
      h('span', {}, 'PLAY ›')),
    h('button.item.arcade', { style: { marginTop: '12px' }, onClick: () => setup('handling', 'rush') },
      h('div.ic', {}, '🎮'),
      h('div.grow', {}, h('b', {}, 'Dribble Rush'), h('div.small', {}, store.data.bests.rushLevel ? `Endless arcade · Your best: Level ${store.data.bests.rushLevel}` : 'Endless arcade · gets faster every level')),
      h('span', {}, 'PLAY ›')),
    h('h2', {}, 'Train'),
    h('div.grid2', {},
      modeCard('m-handling', '🏀', 'Ball Handling', 'AR targets — dribble & tag with your off-hand', () => setup('handling')),
      modeCard('m-agility', '⚡', 'Agility', 'Cones, cues & jumps against the clock', () => setup('agility')),
      modeCard('m-shooting', '🎯', 'Shooting', 'Auto makes/misses, shot chart & shot science', () => setup('shooting')),
      modeCard('m-pro', '🎓', 'Pro Workouts', 'Watch the move, do it, get graded', proList),
    ),
    h('button.item', { style: { marginTop: '12px' }, onClick: compete },
      h('div.ic', {}, '🏆'), h('div.grow', {}, h('b', {}, 'Compete with friends'), h('div.mute.small', {}, `Head-to-head or pass & play · ${store.profiles.length} player${store.profiles.length === 1 ? '' : 's'}`)), h('span.mute', {}, '›')),
    recent.length ? h('h2', {}, 'Recent') : null,
    h('div.list', {}, ...recent.map(historyItem)),
    nav('train'),
  ));
}

function historyItem(s: (typeof store.data.history)[0]) {
  const icon = s.versus ? (s.versus.won ? '🏆' : '⚔️') : { handling: '🏀', agility: '⚡', shooting: '🎯', pro: '🎓' }[s.mode];
  const main = s.grade ? `Grade ${s.grade.letter}` : s.mode === 'shooting' ? `${s.metrics.makes ?? 0}/${s.metrics.attempts ?? 0} FG` : `${s.score} pts`;
  return h('div.item', {}, h('div.ic', {}, icon), h('div.grow', {}, h('b', {}, s.title), h('div.mute.small', {}, new Date(s.date).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))), h('b', {}, main));
}

// ------------------------------------------------------------------ Kid Mode
interface Play { icon: string; title: string; line: string; cls: string; tripod?: boolean; steps: [string, string, string]; make: () => Drill; /** Saved-time key and default (s). */ time?: [string, number] }
type PlayId = 'skill' | 'rush' | 'targets' | 'race' | 'shuffle' | 'shoot';
/** The full challenge with the length picked for each move. */
const challenge = () => new SkillDrill(movesFor(store.settings.ageGroup).map((m) => savedTime(`ch_${m.id}`, 20)));
/** One length per move, with a shortcut to set them all. */
function challengeTimes() {
  const moves = movesFor(store.settings.ageGroup), box = h('div.card', { style: { marginTop: '12px' } });
  const render = () => {
    const cur = moves.map((m) => savedTime(`ch_${m.id}`, 20)), all = cur.every((v) => v === cur[0]) ? cur[0] : -1;
    box.replaceChildren(h('h3', {}, 'How long for each move?'),
      h('div.chips', {}, ...TIMES.map((v) => h(`button.chip${v === all ? '.on' : ''}`, { onClick: () => { moves.forEach((m) => saveTime(`ch_${m.id}`, v)); render(); } }, timeLabel(v)))),
      ...moves.map((m, i) => h('div.row.spread', { style: { marginTop: '10px' } }, h('b', {}, `${m.icon} ${m.name}`),
        h('select', { 'aria-label': `Time for ${m.name}`, onChange: (e: Event) => { saveTime(`ch_${m.id}`, +(e.target as HTMLSelectElement).value); render(); } },
          ...TIMES.map((v) => h('option', { value: v, selected: v === cur[i] || undefined }, timeLabel(v)))))));
  };
  render();
  return box;
}
const introToggle = () => h('div.card', { style: { marginTop: '12px' } }, toggleRow('Skip intros', 'skipIntros', 'Go straight into each move, without the demo'));
const FEET = 'Back up until you see your feet.';
const PLAYS: Record<PlayId, Play> = {
  skill: { icon: '⭐', title: 'Skill Challenge', line: 'Hit 1, 2, 3', cls: 'm-shooting', steps: [FEET, 'Watch the player.', 'Move the ball to 1, 2, 3!'], make: challenge },
  rush: { icon: '🎮', title: 'Dribble Rush', line: 'You get 3 lives', cls: 'm-pro', steps: ['Keep dribbling.', 'Hit the green ring.', 'You have 3 lives!'], make: () => new RushDrill(undefined, store.data.bests.rushLevel ?? 0) },
  targets: { icon: '🟢', title: 'Tag the Rings', line: 'Dribble and tag', cls: 'm-handling', steps: ['Dribble with one hand.', 'Tag rings with the other hand.', 'Go fast!'], time: ['targets', 45], make: () => new HandlingDrill(savedTime('targets', 45), false) },
  race: { icon: '🏁', title: 'Spot Race', line: 'Step on the spots', cls: 'm-agility', steps: [FEET, 'Start on the left.', 'Dribble and step on the spots!'], make: () => new FloorRaceDrill(savedTime('raceLengths', isMini(store.settings) ? 2 : 4)) },
  shuffle: { icon: '⚡', title: 'Side to Side', line: 'Slide to the cones', cls: 'm-agility', steps: [FEET, 'Slide to the orange cone.', 'Then slide back!'], time: ['shuffle', 30], make: () => new AgilityDrill('shuffle', savedTime('shuffle', 30)) },
  shoot: { icon: '🏀', title: 'Shoot', line: 'Make some baskets', cls: 'm-shooting', tripod: true, steps: ['Get a grown-up to set up the camera.', 'They tap the hoop and the floor.', 'Shoot!'], time: ['shoot', 0], make: () => new ShootingDrill('free', undefined, savedTime('shoot', 0)) },
};

function kidHome() {
  const s = store.settings, ch = todaysChallenge(), done = store.data.challengeDone.includes(todayIso());
  const lv = levelFor(store.data.xp);
  const from: PlayId = ch.launch.drill ? (ch.launch.drill as PlayId) : ch.launch.mode === 'shooting' ? 'shoot' : 'targets';
  mount(h('div.screen', {},
    h('div.header', {},
      h('h1', {}, s.name ? `Hi, ${s.name}!` : 'Let’s play!'),
      h('button.profile-chip', { onClick: profilesScreen, 'aria-label': 'Switch player' }, h('span.a', {}, store.data.avatar), `Lv ${lv.level}`, store.profiles.length > 1 ? h('span.mute', {}, '⇄') : null)),
    h('button.item', { style: { margin: '14px 0', borderColor: done ? 'var(--good)' : 'var(--accent)' }, onClick: () => kidPlay(from) },
      h('div.ic', {}, done ? '✅' : '🎯'), h('div.grow', {}, h('div.mute', {}, done ? 'You did it!' : 'Today’s goal'), h('b', {}, ch.text))),
    h('div.grid2', {}, ...(Object.entries(PLAYS) as [PlayId, Play][]).map(([id, p]) =>
      h(`button.mode.${p.cls}`, { onClick: () => kidPlay(id) }, h('div.ico', {}, p.icon), h('h3', {}, p.title), h('p', {}, p.line)))),
    h('button.item', { style: { marginTop: '14px' }, onClick: compete }, h('div.ic', {}, '🏆'), h('div.grow', {}, h('b', {}, 'Play with a friend')), h('span.mute', {}, '›')),
    nav('train'),
  ));
}

function lengthPicker(def: number) {
  const row = h('div.chips');
  const render = () => row.replaceChildren(...[2, 4, 6, 8, 10].map((v) => h(`button.chip${savedTime('raceLengths', def) === v ? '.on' : ''}`, { onClick: () => { saveTime('raceLengths', v); render(); } }, `${v} lengths`)));
  render();
  return row;
}

function kidPlay(id: PlayId) {
  const p = PLAYS[id];
  const speech = `${p.title}. ${p.steps.join(' ')}`;
  const best = id === 'rush' && store.data.bests.rushLevel ? `Your best: Level ${store.data.bests.rushLevel}` : id === 'skill' && store.data.bests.skillPoints ? `Your best: ${store.data.bests.skillPoints}` : '';
  const readBtn = h('button.btn.ghost', { style: { marginTop: '10px' } });
  let reading = false;
  const read = (on: boolean) => {
    reading = on;
    readBtn.textContent = on ? '⏹ Stop reading' : '🔊 Read it to me';
    if (on) readAloud(speech, () => { if (reading) read(false); }); else stopReading();
  };
  readBtn.onclick = () => read(!reading);
  read(false);
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: home }, '‹ Back'),
    h('h1', {}, `${p.icon} ${p.title}`),
    best ? h('p', { style: { margin: '4px 0', fontWeight: 800, color: 'var(--accent2)' } }, best) : null,
    h('div', { html: p.tripod ? tripodSetupSvg : floorSetupSvg, style: { margin: '12px 0' } }),
    h('div.card', {}, h('ol.steps', {}, ...p.steps.map((t) => h('li', {}, t)))),
    p.time ? timeCard(...p.time, id === 'shoot' ? SHOOT_TIMES : TIMES) : id === 'race' ? h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'How far?'), lengthPicker(isMini(store.settings) ? 2 : 4)) : null,
    ...(id === 'skill' ? [challengeTimes(), introToggle()] : []),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => start(p.make, false, () => kidPlay(id)) }, '▶ Start'),
    readBtn,
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => start(p.make, true, () => kidPlay(id)) }, '👀 Watch how it works'),
    id === 'skill' ? h('div', {}, h('h2', {}, 'Practice one move'), moveList(() => kidPlay('skill')), leaderboard('skillPoints')) : null,
  ), stopReading);
  if (isMini(store.settings) && store.settings.voice && !store.settings.skipIntros) read(true);
}

// ------------------------------------------------------------------ Mode setup
export type HandlingKind = 'targets' | 'race' | 'legs' | 'rush';
export const HANDLING_INFO: Record<HandlingKind, { title: string; desc: string }> = {
  targets: { title: 'AR Targets', desc: 'Dribble with one hand; tag the glowing targets with the other. Hands switch at halftime.' },
  race: { title: 'Floor Spot Race', desc: 'Dribble side to side across the floor, stepping on point spots. Each spot shows the hand you must be dribbling with — switch hands on the move! Fastest finish earns a time bonus.' },
  rush: { title: '🎮 Dribble Rush', desc: 'Endless arcade mode: keep dribbling and smash the buttons. Every 5 hits is a new level and it gets FASTER. No clock — miss one button and it’s game over. Beat your best level!' },
  legs: { title: 'Between-the-Legs Timer', desc: 'Split stance, push the ball low between your feet. Every rep is timed — chase your fastest time between the legs.' },
};

export function setup(mode: 'handling' | 'agility' | 'shooting', preset?: string) {
  let handling: HandlingKind = (mode === 'handling' && (preset as HandlingKind)) || 'targets';
  let agility: AgilityKind = (preset as AgilityKind) || 'shuffle';
  let shooting: ShootingKind = 'free';
  let switchHands = true;
  const opts = h('div');
  const chipRow = <T extends string | number>(vals: [T, string][], cur: () => T, set: (v: T) => void) => {
    const row = h('div.chips');
    const render = () => row.replaceChildren(...vals.map(([v, l]) => h(`button.chip${cur() === v ? '.on' : ''}`, { onClick: () => { set(v); render(); renderDesc(); } }, l)));
    render();
    return row;
  };
  const desc = h('p.mute.small');
  const renderDesc = () => {
    desc.textContent = mode === 'agility' ? AGILITY_INFO[agility].desc : mode === 'shooting' ? SHOOTING_INFO[shooting].desc : HANDLING_INFO[handling].desc;
    renderExtra();
  };
  const extra = h('div');
  const renderExtra = () => {
    if (mode === 'agility') extra.replaceChildren(h('h3', { style: { marginTop: '14px' } }, 'Duration'), timePicker(agility, 30));
    else if (mode === 'shooting') extra.replaceChildren(...(shooting === 'free' ? [h('h3', { style: { marginTop: '14px' } }, 'Duration'), timePicker('shoot', 0, SHOOT_TIMES)] : []));
    else if (handling === 'targets') extra.replaceChildren(
      h('h3', { style: { marginTop: '14px' } }, 'Duration'), timePicker('targets', 60),
      h('h3', { style: { marginTop: '14px' } }, 'Hands'), chipRow<string>([['both', 'Both (switch)'], ['one', 'Strong hand only']], () => (switchHands ? 'both' : 'one'), (v) => (switchHands = v === 'both')));
    else if (handling === 'race') extra.replaceChildren(
      h('h3', { style: { marginTop: '14px' } }, 'Race length'), lengthPicker(4));
    else if (handling === 'rush') extra.replaceChildren(
      h('p', { style: { fontWeight: 800 } }, store.data.bests.rushLevel ? `Your best: Level ${store.data.bests.rushLevel} — can you beat it?` : 'No record yet — set the bar!'));
    else extra.replaceChildren(
      h('h3', { style: { marginTop: '14px' } }, 'Duration'), timePicker('legs', 30));
  };
  if (mode === 'handling') {
    opts.append(h('h3', {}, 'Drill'), chipRow<HandlingKind>(Object.entries(HANDLING_INFO).map(([k, v]) => [k as HandlingKind, v.title]), () => handling, (v) => (handling = v)), extra);
  } else if (mode === 'agility') {
    opts.append(h('h3', {}, 'Drill'), chipRow<AgilityKind>(Object.entries(AGILITY_INFO).map(([k, v]) => [k as AgilityKind, v.title]), () => agility, (v) => (agility = v)), extra);
  } else {
    opts.append(h('h3', {}, 'Workout'), chipRow<ShootingKind>(Object.entries(SHOOTING_INFO).map(([k, v]) => [k as ShootingKind, v.title]), () => shooting, (v) => (shooting = v)), extra);
  }
  renderDesc();
  opts.append(desc);

  const info = {
    handling: { title: 'Ball Handling', svg: floorSetupSvg, steps: [
      'Prop your iPhone or iPad up on the floor or a low surface with the front camera facing you.',
      'Step back 6–9 ft so your upper body and the ball are on screen (feet are a bonus).',
      'Look at the screen during the countdown — that’s your “eyes up” baseline.',
      'AR Targets: tag targets with your off-hand. Floor Spot Race & Between-the-Legs: step back so your feet are visible.',
      'Floor Spot Race: start on the LEFT of the screen. Step on spots while dribbling with the hand shown (L/R) to score.',
    ] },
    agility: { title: 'Agility & Conditioning', svg: floorSetupSvg, steps: [
      'Prop your device on the floor with the front camera facing you.',
      'Back up until your whole body — head to feet — is on screen, with room to move side to side.',
      'Follow the cones and cues. Your height (Settings) is used to measure your vertical jump.',
    ] },
    shooting: { title: 'Shooting', svg: tripodSetupSvg, steps: [
      'Mount your device ~5 ft high on a tripod (or lean it on a water bottle on a bench) using the rear camera.',
      'Frame the hoop, the court lines, and yourself. Landscape works best.',
      'Use a clear court — no other people moving in the background. Set your hoop height in Settings if it isn’t 10 ft.',
      'Tap the rim, then the floor directly below it. Then just shoot — makes, misses and your spot are tracked automatically.',
    ] },
  }[mode];

  const make = (): Drill => mode === 'handling'
    ? (handling === 'rush' ? new RushDrill(undefined, store.data.bests.rushLevel ?? 0) : handling === 'race' ? new FloorRaceDrill(savedTime('raceLengths', 4)) : handling === 'legs' ? new BetweenLegsDrill(savedTime('legs', 30)) : new HandlingDrill(savedTime('targets', 60), switchHands))
    : mode === 'agility' ? new AgilityDrill(agility, savedTime(agility, 30)) : new ShootingDrill(shooting, undefined, savedTime('shoot', 0));
  const back = () => setup(mode, mode === 'agility' ? agility : mode === 'handling' ? handling : undefined);
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: home }, '‹ Back'),
    h('h1', {}, info.title),
    h('div', { html: info.svg, style: { margin: '12px 0' } }),
    h('div.card', {}, h('h3', {}, 'Setup'), h('ol.steps', {}, ...info.steps.map((s) => h('li', {}, s)))),
    h('div.card', { style: { marginTop: '12px' } }, opts),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => start(make, false, back) }, 'Start with camera'),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => start(make, true, back) }, 'Try Demo Mode (no camera)'),
  ));
}

// ------------------------------------------------------------------ Pro workouts
export function proList() {
  const bestGrade = (id: string) => store.data.history.filter((s) => s.drill === `pro-${id}` && s.grade).sort((a, b) => b.grade!.score - a.grade!.score)[0]?.grade?.letter;
  const cats = [...new Set(WORKOUTS.map((w) => w.category))];
  mount(h('div.screen', {},
    h('h1', {}, 'Pro Workouts'),
    h('p.mute', { style: { marginTop: 0 } }, 'Watch the demonstration, perform the move, and get graded on your execution.'),
    h('h2', {}, 'Dribble moves'), moveList(proList),
    ...cats.map((c) => h('div', {}, h('h2', {}, c), h('div.list', {}, ...WORKOUTS.filter((w) => w.category === c).map((w) => {
      const gr = bestGrade(w.id);
      return h('button.item', { onClick: () => proDetail(w.id) },
        h('div.ic', {}, { Handling: '🏀', Defense: '🛡️', Shooting: '🎯', Athleticism: '🦘' }[w.category]),
        h('div.grow', {}, h('b', {}, w.name), h('div.mute.small', {}, w.blurb)),
        gr ? h('span.pill', {}, gr) : h('span.mute', {}, '›'));
    })))),
    nav('pro'),
  ));
}

export function proDetail(id: string) {
  const w = workoutById(id);
  const c = h('canvas') as HTMLCanvasElement;
  const W = 340, H = 300;
  c.width = W * 2; c.height = H * 2; c.style.width = '100%'; c.style.borderRadius = '16px';
  const g = c.getContext('2d')!; g.scale(2, 2);
  let raf = 0; const t0 = performance.now();
  let lastCue = '';
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const t = (performance.now() - t0) / 1000;
    drawDemo(g, w, t, store.settings.hand, { x: 0, y: 0, w: W, h: H });
    const tt = t % w.loop;
    const cue = [...w.cues].reverse().find((x) => tt >= x.at)?.text ?? '';
    if (cue !== lastCue && voiceOn) { lastCue = cue; say(cue); }
  };
  let voiceOn = false;
  const back = () => proDetail(id);
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: () => { cancelAnimationFrame(raf); proList(); } }, '‹ Pro Workouts'),
    h('h1', {}, w.name),
    h('p.mute', { style: { marginTop: 0 } }, w.category),
    c,
    h('div.row', { style: { marginTop: '10px' } },
      h('button.btn.ghost.small', { onClick: () => { unlockAudio(); voiceOn = !voiceOn; lastCue = ''; } }, '🔊 Coach voice'),
      h('span.mute.small', {}, 'Mirror the demo like a mirror.')),
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'Coaching points'), h('ol.steps', {}, ...w.cues.map((q) => h('li', {}, q.text)))),
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'Setup'), h('p.mute', { style: { margin: 0 } }, w.setup)),
    timeCard(`pro-${id}`, w.duration),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => { cancelAnimationFrame(raf); start(() => new ProDrill(id, undefined, savedTime(`pro-${id}`, w.duration)), false, back); } }, 'Start workout'),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => { cancelAnimationFrame(raf); start(() => new ProDrill(id, undefined, savedTime(`pro-${id}`, w.duration)), true, back); } }, 'Try Demo Mode (no camera)'),
  ), () => cancelAnimationFrame(raf));
  tick();
}

// ------------------------------------------------------------------ Skill Challenge
export function skillChallenge() {
  if (isKid(store.settings)) return kidPlay('skill');
  const best = store.data.bests;
  const go = (demo: boolean) => start(challenge, demo, skillChallenge);
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: home }, '‹ Back'),
    h('h1', {}, 'Skill Challenge'),
    h('p.mute', { style: { marginTop: 0 } }, 'Five moves in a row. Take the ball through green squares 1, 2 and 3 in order. Each square is 10 points, and finishing all three adds 20.'),
    best.skillPoints ? h('p', { style: { fontWeight: 800 } }, `Your best: ${best.skillPoints} points (per 20 s a move)`) : null,
    challengeTimes(), introToggle(),
    h('button.btn', { style: { marginTop: '14px' }, onClick: () => go(false) }, 'Start with camera'),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => go(true) }, 'Try Demo Mode (no camera)'),
    leaderboard('skillPoints'),
    h('h2', {}, 'The moves'),
    h('p.mute.small', { style: { marginTop: 0 } }, 'Tap a move to watch it and practice it on its own.'),
    moveList(skillChallenge),
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'Setup'), h('ol.steps', {},
      h('li', {}, 'Prop the device on the floor with the front camera facing you.'),
      h('li', {}, "Stand back until you can see your feet. It’s OK if the top of your head is cut off."),
      h('li', {}, 'Stand tall and face the camera for the countdown. A short demo plays before each move.'))),
  ));
}

function moveList(back: () => void) {
  return h('div.list', {}, ...movesFor(store.settings.ageGroup).map((m) => {
    const b = store.data.bests[`skill_${m.id}`];
    return h('button.item', { onClick: () => moveDetail(m.id, back) },
      h('div.ic', {}, m.icon), h('div.grow', {}, h('b', {}, m.name), h('div.mute.small', {}, m.blurb)),
      b ? h('span.pill', {}, `${b} pts`) : h('span.mute', {}, '›'));
  }));
}

/** Everyone on this device ranked on one move. */
function leaderboard(key: string) {
  const rows = store.profiles.filter((p) => p.bests[key]).sort((a, b) => b.bests[key] - a.bests[key]);
  if (store.profiles.length < 2 || !rows.length) return null;
  return h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, '🏆 Leaderboard'),
    ...rows.map((p, i) => h('div.row.spread', { style: { padding: '6px 0' } }, h('b', {}, `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${p.avatar} ${displayName(p)}`), h('span', {}, `${p.bests[key]} pts`))),
    h('p.mute.small', { style: { margin: '6px 0 0' } }, 'Best points per 20 seconds, so any length counts.'));
}

export function moveDetail(id: string, from: () => void) {
  const m = moveById(id);
  const c = h('canvas') as HTMLCanvasElement;
  const W = 340, H = 320;
  c.width = W * 2; c.height = H * 2; c.style.width = '100%'; c.style.borderRadius = '16px';
  const g = c.getContext('2d')!; g.scale(2, 2);
  let raf = 0, t = 0, last = performance.now(), slow = false, hand = store.settings.hand;
  let side = m.yaw > 0, turn = yawFor(m, hand);
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const now = performance.now();
    t += (Math.min(100, now - last) / 1000) * (slow ? 0.35 : 1); last = now;
    const want = side ? ((hand === 'left' ? 1 : -1) * 50 * Math.PI) / 180 : 0;
    turn += (want - turn) * 0.12;
    drawMove(g, m, t, hand, { x: 0, y: 0, w: W, h: H }, turn);
  };
  const controls = h('div.chips', { style: { marginTop: '10px' } });
  const render = () => controls.replaceChildren(
    h(`button.chip${slow ? '.on' : ''}`, { onClick: () => { slow = !slow; render(); } }, 'Slow motion'),
    h(`button.chip${side ? '.on' : ''}`, { onClick: () => { side = !side; render(); } }, 'Side angle'),
    h('button.chip', { onClick: () => { hand = hand === 'left' ? 'right' : 'left'; render(); } }, `${hand === 'left' ? 'Left' : 'Right'} hand`));
  render();
  const back = () => moveDetail(id, from);
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: from }, '‹ Back'),
    h('h1', {}, m.name),
    h('p.mute', { style: { marginTop: 0 } }, m.blurb),
    c, controls,
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'Your three spots'), h('ol.steps', {}, ...m.steps.map((s) => h('li', {}, s)))),
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'How to stand'), h('p.mute', { style: { margin: 0 } }, m.stand)),
    timeCard(`skill_${id}`, 30), introToggle(),
    leaderboard(`skill_${id}`),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => start(() => new SkillDrill(savedTime(`skill_${id}`, 30), undefined, [m]), false, back) }, 'Start with camera'),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => start(() => new SkillDrill(savedTime(`skill_${id}`, 30), undefined, [m]), true, back) }, 'Try Demo Mode (no camera)'),
  ), () => cancelAnimationFrame(raf));
  tick();
}

// ------------------------------------------------------------------ Progress
export function progress() {
  const d = store.data;
  const lv = levelFor(d.xp);
  const total = d.history.length;
  const mins = Math.round(d.history.reduce((a, s) => a + s.durationSec, 0) / 60);
  const shots = d.history.filter((s) => s.mode === 'shooting');
  const makes = shots.reduce((a, s) => a + (s.metrics.makes ?? 0), 0), att = shots.reduce((a, s) => a + (s.metrics.attempts ?? 0), 0);
  const fmtBest = (k: string, v: number) => { const m = BEST_KEYS[k]; return `${k === 'avgReaction' || k === 'fastestLegs' ? v.toFixed(2) : k === 'bestJump' || k === 'raceTime' ? v.toFixed(1) : Math.round(v)}${m.unit ? ' ' + m.unit : ''}`; };
  mount(h('div.screen', {},
    h('h1', {}, 'Progress'),
    h('div.card', {},
      h('div.row.spread', {}, h('b', {}, `Level ${lv.level} · ${levelTitle(lv.level)}`), h('span.mute.small', {}, `${d.xp} XP`)),
      h('div.xpbar', {}, h('i', { style: { width: `${(100 * lv.into) / lv.need}%` } }))),
    h('div.grid2', { style: { marginTop: '12px' } },
      stat('Sessions', String(total)), stat('Minutes trained', String(mins)),
      stat('Day streak', `🔥 ${streak(d.days)}`), stat('Career FG', att ? `${makes}/${att}` : '—', att ? `${Math.round((100 * makes) / att)}%` : undefined)),
    h('h2', {}, 'Personal bests'),
    Object.keys(d.bests).length
      ? h('div.grid2', {}, ...Object.entries(d.bests).filter(([k]) => BEST_KEYS[k]).map(([k, v]) => stat(BEST_KEYS[k].label, fmtBest(k, v))))
      : h('p.mute', {}, 'Finish a session to set your first personal bests.'),
    h('h2', {}, 'Badges'),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' } },
      ...BADGES.map((b) => h(`div.badge${d.badges[b.id] ? '' : '.off'}`, {}, h('div.e', {}, b.icon), h('div.n', {}, b.name), h('div.d', {}, b.desc)))),
    h('h2', {}, 'History'),
    d.history.length ? h('div.list', {}, ...d.history.slice(0, 30).map(historyItem)) : h('p.mute', {}, 'No sessions yet.'),
    nav('progress'),
  ));
}
const stat = (l: string, v: string, hint?: string) => h('div.stat', {}, h('div.l', {}, l), h('div.v', {}, v), hint ? h('div.h', {}, hint) : null);

// ------------------------------------------------------------------ Settings / onboarding
function profileFields(redraw: () => void) {
  const s = store.settings;
  const ft = Math.floor(s.heightIn / 12), inch = s.heightIn % 12;
  const ftSel = h('select', { onChange: (e: Event) => store.update({ heightIn: +(e.target as HTMLSelectElement).value * 12 + (store.settings.heightIn % 12) }) },
    ...[3, 4, 5, 6, 7].map((v) => h('option', { value: v, selected: v === ft || undefined }, `${v} ft`)));
  const inSel = h('select', { onChange: (e: Event) => store.update({ heightIn: Math.floor(store.settings.heightIn / 12) * 12 + +(e.target as HTMLSelectElement).value }) },
    ...Array.from({ length: 12 }, (_, v) => h('option', { value: v, selected: v === inch || undefined }, `${v} in`)));
  const chips = <T extends string>(vals: [T, string][], cur: () => T, set: (v: T) => void) => {
    const row = h('div.chips');
    const render = () => row.replaceChildren(...vals.map(([v, l]) => h(`button.chip${cur() === v ? '.on' : ''}`, { onClick: () => { set(v); render(); } }, l)));
    render(); return row;
  };
  return [
    h('div.field', {}, h('label', {}, 'Name'), h('input', { value: s.name, placeholder: 'Your name', onInput: (e: Event) => store.update({ name: (e.target as HTMLInputElement).value }) })),
    h('div.field', {}, h('label', {}, 'Age (younger players get Kid Mode)'), chips<AgeGroup>(AGE_LABELS, () => store.settings.ageGroup, (v) => { store.update(settingsForAge(v, store.settings)); redraw(); })),
    h('div.field', {}, h('label', {}, 'Height (used to measure jumps)'), h('div.row', {}, ftSel, inSel)),
    h('div.field', {}, h('label', {}, 'Strong / shooting hand'), chips<'left' | 'right'>([['right', 'Right'], ['left', 'Left']], () => store.settings.hand, (v) => store.update({ hand: v }))),
    h('div.field', {}, h('label', {}, 'Difficulty'), chips<'rookie' | 'pro' | 'elite'>([['rookie', 'Rookie'], ['pro', 'Pro'], ['elite', 'Elite']], () => store.settings.difficulty, (v) => store.update({ difficulty: v }))),
  ];
}

function toggleRow(label: string, key: 'voice' | 'sounds' | 'skeleton' | 'skipIntros', sub?: string) {
  const t = h(`button.toggle${store.settings[key] ? '.on' : ''}`, { 'aria-label': label });
  t.onclick = () => { store.update({ [key]: !store.settings[key] } as any); t.classList.toggle('on', store.settings[key]); };
  return h('div.switch', {}, h('div', {}, h('b', {}, label), sub ? h('div.mute.small', {}, sub) : null), t);
}

export function settings() {
  const cam = h('select', { onChange: (e: Event) => store.update({ camHeightFt: +(e.target as HTMLSelectElement).value }) },
    ...[3, 3.5, 4, 4.5, 5, 5.5, 6].map((v) => h('option', { value: v, selected: v === store.settings.camHeightFt || undefined }, `${v} ft`)));
  const hoop = h('select', { onChange: (e: Event) => store.update({ hoopFt: +(e.target as HTMLSelectElement).value }) },
    ...[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => h('option', { value: v, selected: v === store.settings.hoopFt || undefined }, `${v} ft`)));
  mount(h('div.screen', {},
    h('h1', {}, 'Settings'),
    h('button.item', { onClick: profilesScreen }, h('div.ic', {}, store.data.avatar), h('div.grow', {}, h('div.mute.small', {}, 'EDITING PLAYER'), h('b', {}, store.settings.name || 'Player')), h('span.mute', {}, 'Switch ›')),
    h('div.card', { style: { marginTop: '12px' } }, ...profileFields(settings)),
    h('div.card', { style: { marginTop: '12px' } },
      toggleRow('Voice coaching', 'voice', 'Spoken feedback: release angle, arc, cues'),
      toggleRow('Sound effects', 'sounds'),
      toggleRow('Show skeleton', 'skeleton', 'Draw your tracked body on screen'),
      toggleRow('Skip intros', 'skipIntros', 'No demo or read-aloud before a skill starts'),
      h('div.field', {}, h('label', {}, 'Hoop height'), hoop),
      h('div.field', {}, h('label', {}, 'Shooting camera height (tripod)'), cam)),
    h('div.card', { style: { marginTop: '12px' } },
      h('h3', {}, 'Privacy'),
      h('p.mute.small', { style: { margin: 0 } }, 'All computer vision runs on your device. Video never leaves your phone; your stats are stored only in this browser.')),
    h('button.btn.ghost', { style: { marginTop: '16px' }, onClick: () => { if (confirm(`Erase ${store.settings.name || 'this player'}'s stats, badges and history?`)) { store.reset(); toast('Stats reset'); settings(); } } }, 'Reset this player’s stats'),
    h('p.mute.small', { style: { textAlign: 'center' } }, 'Tip: in Safari tap Share › Add to Home Screen to install CourtVision as an app.'),
    nav('settings'),
  ));
}

export function onboarding() {
  mount(h('div.screen.nonav', {},
    h('div', { style: { textAlign: 'center', marginTop: '20px' } }, h('div', { style: { fontSize: '64px' } }, '🏀'), h('div.logo', { style: { fontSize: '34px' } }, 'Court', h('b', {}, 'Vision')),
      h('p.mute', {}, 'Your phone is the coach. Computer vision turns your real dribbles, moves and shots into drills and live stats.')),
    h('div.card', {}, h('h3', {}, 'Quick profile'), ...profileFields(onboarding)),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => { store.data.onboarded = true; store.save(); unlockAudio(); home(); } }, 'Let’s go'),
  ));
}
