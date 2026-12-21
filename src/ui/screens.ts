import { h, mount, toast } from './dom';
import { store, levelFor, levelTitle, streak, BADGES, BEST_KEYS, todaysChallenge, todayIso } from '../core/storage';
import { unlockAudio } from '../core/audio';
import { runSession } from './session';
import { HandlingDrill } from '../drills/handling';
import { AgilityDrill, AGILITY_INFO, type AgilityKind } from '../drills/agility';
import { ShootingDrill, SHOOTING_INFO, type ShootingKind } from '../drills/shooting';
import { ProDrill } from '../drills/pro';
import { WORKOUTS, workoutById } from '../pro/workouts';
import { drawDemo } from '../pro/demo';
import { floorSetupSvg, tripodSetupSvg } from './illus';
import { say } from '../core/audio';
import type { Drill } from '../drills/base';

type Tab = 'train' | 'pro' | 'progress' | 'settings';

function nav(active: Tab) {
  const b = (id: Tab, icon: string, label: string, go: () => void) => h(`button${active === id ? '.on' : ''}`, { onClick: go }, h('span', {}, icon), label);
  return h('nav.nav', {}, b('train', '🏀', 'Train', home), b('pro', '🎓', 'Pro', proList), b('progress', '📈', 'Progress', progress), b('settings', '⚙️', 'Settings', settings));
}

function start(make: () => Drill, demo: boolean, back: () => void) {
  unlockAudio();
  const go = (d: boolean) => runSession(make(), { demo: d, onExit: back, again: () => go(d) });
  go(demo);
}

// ------------------------------------------------------------------ Home
export function home() {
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
    else if (l.mode !== 'pro') setup(l.mode);
    else proList();
  };
  mount(h('div.screen', {},
    h('div.header', {},
      h('div', {}, h('div.logo', {}, 'Court', h('b', {}, 'Vision')), h('div.mute.small', {}, s.name ? `Let's work, ${s.name}.` : 'AI basketball trainer')),
      h('div.row', {}, h('span.pill', {}, `🔥 ${st}`), h('span.pill', {}, `Lv ${lv.level}`)),
    ),
    h('div.card', { style: { marginTop: '14px' } },
      h('div.row.spread', {}, h('b', {}, levelTitle(lv.level)), h('span.mute.small', {}, `${lv.into} / ${lv.need} XP`)),
      h('div.xpbar', {}, h('i', { style: { width: `${(100 * lv.into) / lv.need}%` } })),
    ),
    h('button.item', { style: { marginTop: '12px', borderColor: chDone ? 'var(--good)' : 'var(--accent)' }, onClick: launchChallenge },
      h('div.ic', {}, chDone ? '✅' : '🎯'),
      h('div.grow', {}, h('div.small.mute', {}, 'DAILY CHALLENGE · +150 XP'), h('b', {}, ch.text)),
      h('span.mute', {}, '›')),
    h('h2', {}, 'Train'),
    h('div.grid2', {},
      modeCard('m-handling', '🏀', 'Ball Handling', 'AR targets — dribble & tag with your off-hand', () => setup('handling')),
      modeCard('m-agility', '⚡', 'Agility', 'Cones, cues & jumps against the clock', () => setup('agility')),
      modeCard('m-shooting', '🎯', 'Shooting', 'Auto makes/misses, shot chart & shot science', () => setup('shooting')),
      modeCard('m-pro', '🎓', 'Pro Workouts', 'Watch the move, do it, get graded', proList),
    ),
    recent.length ? h('h2', {}, 'Recent') : null,
    h('div.list', {}, ...recent.map(historyItem)),
    nav('train'),
  ));
}

function historyItem(s: (typeof store.data.history)[0]) {
  const icon = { handling: '🏀', agility: '⚡', shooting: '🎯', pro: '🎓' }[s.mode];
  const main = s.grade ? `Grade ${s.grade.letter}` : s.mode === 'shooting' ? `${s.metrics.makes ?? 0}/${s.metrics.attempts ?? 0} FG` : `${s.score} pts`;
  return h('div.item', {}, h('div.ic', {}, icon), h('div.grow', {}, h('b', {}, s.title), h('div.mute.small', {}, new Date(s.date).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))), h('b', {}, main));
}

// ------------------------------------------------------------------ Mode setup
export function setup(mode: 'handling' | 'agility' | 'shooting', preset?: string) {
  let duration = 60;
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
    desc.textContent = mode === 'agility' ? AGILITY_INFO[agility].desc : mode === 'shooting' ? SHOOTING_INFO[shooting].desc : `Dribble with your ${switchHands ? 'strong hand, then switch at halftime' : store.settings.hand + ' hand'}; tag targets with the other.`;
  };
  if (mode === 'handling') {
    opts.append(h('h3', {}, 'Duration'), chipRow<number>([[30, '30 s'], [60, '1 min'], [90, '90 s'], [120, '2 min']], () => duration, (v) => (duration = v)),
      h('h3', { style: { marginTop: '14px' } }, 'Hands'), chipRow<string>([['both', 'Both (switch)'], ['one', 'Strong hand only']], () => (switchHands ? 'both' : 'one'), (v) => (switchHands = v === 'both')));
  } else if (mode === 'agility') {
    duration = 30;
    opts.append(h('h3', {}, 'Drill'), chipRow<AgilityKind>(Object.entries(AGILITY_INFO).map(([k, v]) => [k as AgilityKind, v.title]), () => agility, (v) => (agility = v)),
      h('h3', { style: { marginTop: '14px' } }, 'Duration'), chipRow<number>([[30, '30 s'], [45, '45 s'], [60, '1 min']], () => duration, (v) => (duration = v)));
  } else {
    opts.append(h('h3', {}, 'Workout'), chipRow<ShootingKind>(Object.entries(SHOOTING_INFO).map(([k, v]) => [k as ShootingKind, v.title]), () => shooting, (v) => (shooting = v)));
  }
  renderDesc();
  opts.append(desc);

  const info = {
    handling: { title: 'Ball Handling', svg: floorSetupSvg, steps: [
      'Prop your iPhone or iPad up on the floor or a low surface with the front camera facing you.',
      'Step back 6–9 ft so your upper body and the ball are on screen (feet are a bonus).',
      'Look at the screen during the countdown — that’s your “eyes up” baseline.',
      'Keep dribbling with one hand. Tag the glowing targets with the other. Targets freeze if you stop dribbling.',
    ] },
    agility: { title: 'Agility & Conditioning', svg: floorSetupSvg, steps: [
      'Prop your device on the floor with the front camera facing you.',
      'Back up until your whole body — head to feet — is on screen, with room to move side to side.',
      'Follow the cones and cues. Your height (Settings) is used to measure your vertical jump.',
    ] },
    shooting: { title: 'Shooting', svg: tripodSetupSvg, steps: [
      'Mount your device ~5 ft high on a tripod (or lean it on a water bottle on a bench) using the rear camera.',
      'Frame the hoop, the court lines, and yourself. Landscape works best.',
      'Use a clear court — no other people moving in the background. Standard 10-ft hoop with a net.',
      'Tap the rim, then the floor directly below it. Then just shoot — makes, misses and your spot are tracked automatically.',
    ] },
  }[mode];

  const make = (): Drill => mode === 'handling' ? new HandlingDrill(duration, switchHands) : mode === 'agility' ? new AgilityDrill(agility, duration) : new ShootingDrill(shooting);
  const back = () => setup(mode, mode === 'agility' ? agility : undefined);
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
    h('p.mute', { style: { marginTop: 0 } }, `${w.category} · ${w.duration}s${w.targetReps ? ` · ${w.targetReps} reps` : ''}`),
    c,
    h('div.row', { style: { marginTop: '10px' } },
      h('button.btn.ghost.small', { onClick: () => { unlockAudio(); voiceOn = !voiceOn; lastCue = ''; } }, '🔊 Coach voice'),
      h('span.mute.small', {}, 'Mirror the demo like a mirror.')),
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'Coaching points'), h('ol.steps', {}, ...w.cues.map((q) => h('li', {}, q.text)))),
    h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'Setup'), h('p.mute', { style: { margin: 0 } }, w.setup)),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => { cancelAnimationFrame(raf); start(() => new ProDrill(id), false, back); } }, 'Start workout'),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => { cancelAnimationFrame(raf); start(() => new ProDrill(id), true, back); } }, 'Try Demo Mode (no camera)'),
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
  const fmtBest = (k: string, v: number) => { const m = BEST_KEYS[k]; return `${k === 'avgReaction' ? v.toFixed(2) : k === 'bestJump' ? v.toFixed(1) : Math.round(v)}${m.unit ? ' ' + m.unit : ''}`; };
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
function profileFields() {
  const s = store.settings;
  const ft = Math.floor(s.heightIn / 12), inch = s.heightIn % 12;
  const ftSel = h('select', { onChange: (e: Event) => store.update({ heightIn: +(e.target as HTMLSelectElement).value * 12 + (store.settings.heightIn % 12) }) },
    ...[4, 5, 6, 7].map((v) => h('option', { value: v, selected: v === ft || undefined }, `${v} ft`)));
  const inSel = h('select', { onChange: (e: Event) => store.update({ heightIn: Math.floor(store.settings.heightIn / 12) * 12 + +(e.target as HTMLSelectElement).value }) },
    ...Array.from({ length: 12 }, (_, v) => h('option', { value: v, selected: v === inch || undefined }, `${v} in`)));
  const chips = <T extends string>(vals: [T, string][], cur: () => T, set: (v: T) => void) => {
    const row = h('div.chips');
    const render = () => row.replaceChildren(...vals.map(([v, l]) => h(`button.chip${cur() === v ? '.on' : ''}`, { onClick: () => { set(v); render(); } }, l)));
    render(); return row;
  };
  return [
    h('div.field', {}, h('label', {}, 'Name'), h('input', { value: s.name, placeholder: 'Your name', onInput: (e: Event) => store.update({ name: (e.target as HTMLInputElement).value }) })),
    h('div.field', {}, h('label', {}, 'Height (used to measure your vertical)'), h('div.row', {}, ftSel, inSel)),
    h('div.field', {}, h('label', {}, 'Strong / shooting hand'), chips<'left' | 'right'>([['right', 'Right'], ['left', 'Left']], () => store.settings.hand, (v) => store.update({ hand: v }))),
    h('div.field', {}, h('label', {}, 'Difficulty'), chips<'rookie' | 'pro' | 'elite'>([['rookie', 'Rookie'], ['pro', 'Pro'], ['elite', 'Elite']], () => store.settings.difficulty, (v) => store.update({ difficulty: v }))),
  ];
}

function toggleRow(label: string, key: 'voice' | 'sounds' | 'skeleton', sub?: string) {
  const t = h(`button.toggle${store.settings[key] ? '.on' : ''}`, { 'aria-label': label });
  t.onclick = () => { store.update({ [key]: !store.settings[key] } as any); t.classList.toggle('on', store.settings[key]); };
  return h('div.switch', {}, h('div', {}, h('b', {}, label), sub ? h('div.mute.small', {}, sub) : null), t);
}

export function settings() {
  const cam = h('select', { onChange: (e: Event) => store.update({ camHeightFt: +(e.target as HTMLSelectElement).value }) },
    ...[3, 3.5, 4, 4.5, 5, 5.5, 6].map((v) => h('option', { value: v, selected: v === store.settings.camHeightFt || undefined }, `${v} ft`)));
  mount(h('div.screen', {},
    h('h1', {}, 'Settings'),
    h('div.card', {}, ...profileFields()),
    h('div.card', { style: { marginTop: '12px' } },
      toggleRow('Voice coaching', 'voice', 'Spoken feedback: release angle, arc, cues'),
      toggleRow('Sound effects', 'sounds'),
      toggleRow('Show skeleton', 'skeleton', 'Draw your tracked body on screen'),
      h('div.field', {}, h('label', {}, 'Shooting camera height (tripod)'), cam)),
    h('div.card', { style: { marginTop: '12px' } },
      h('h3', {}, 'Privacy'),
      h('p.mute.small', { style: { margin: 0 } }, 'All computer vision runs on your device. Video never leaves your phone; your stats are stored only in this browser.')),
    h('button.btn.ghost', { style: { marginTop: '16px' }, onClick: () => { if (confirm('Erase all stats, badges and history?')) { store.reset(); toast('Data reset'); onboarding(); } } }, 'Reset all data'),
    h('p.mute.small', { style: { textAlign: 'center' } }, 'Tip: in Safari tap Share › Add to Home Screen to install CourtVision as an app.'),
    nav('settings'),
  ));
}

export function onboarding() {
  mount(h('div.screen.nonav', {},
    h('div', { style: { textAlign: 'center', marginTop: '20px' } }, h('div', { style: { fontSize: '64px' } }, '🏀'), h('div.logo', { style: { fontSize: '34px' } }, 'Court', h('b', {}, 'Vision')),
      h('p.mute', {}, 'Your phone is the coach. Computer vision turns your real dribbles, moves and shots into drills and live stats.')),
    h('div.card', {}, h('h3', {}, 'Quick profile'), ...profileFields()),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => { store.data.onboarded = true; store.save(); unlockAudio(); home(); } }, 'Let’s go'),
  ));
}
