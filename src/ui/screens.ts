import { h, mount, toast } from './dom';
import { store, levelFor, levelTitle, streak, BADGES, BEST_KEYS, todaysChallenge, todayIso } from '../core/storage';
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
import { drawDemo } from '../pro/demo';
import { floorSetupSvg, tripodSetupSvg } from './illus';
import { say } from '../core/audio';
import type { Drill } from '../drills/base';
import { compete } from './compete';
import { profilesScreen } from './profiles';
import { getDemo, setDemo, parseYouTube, youTubeEmbed, saveVideoFile, loadVideoFile, deleteVideoFile } from '../core/videos';

type Tab = 'train' | 'pro' | 'compete' | 'progress' | 'settings';

export function nav(active: Tab) {
  const b = (id: Tab, icon: string, label: string, go: () => void) => h(`button${active === id ? '.on' : ''}`, { onClick: go }, h('span', {}, icon), label);
  return h('nav.nav', {}, b('train', '🏀', 'Train', home), b('pro', '🎓', 'Pro', proList), b('compete', '🏆', 'Compete', compete), b('progress', '📈', 'Progress', progress), b('settings', '⚙️', 'Settings', settings));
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

// ------------------------------------------------------------------ Mode setup
export type HandlingKind = 'targets' | 'race' | 'legs' | 'rush';
export const HANDLING_INFO: Record<HandlingKind, { title: string; desc: string }> = {
  targets: { title: 'AR Targets', desc: 'Dribble with one hand; tag the glowing targets with the other. Hands switch at halftime.' },
  race: { title: 'Floor Spot Race', desc: 'Dribble side to side across the floor, stepping on point spots. Each spot shows the hand you must be dribbling with — switch hands on the move! Fastest finish earns a time bonus.' },
  rush: { title: '🎮 Dribble Rush', desc: 'Endless arcade mode: keep dribbling and smash the buttons. Every 5 hits is a new level and it gets FASTER. No clock — miss one button and it’s game over. Beat your best level!' },
  legs: { title: 'Between-the-Legs Timer', desc: 'Split stance, push the ball low between your feet. Every rep is timed — chase your fastest time between the legs.' },
};

export function setup(mode: 'handling' | 'agility' | 'shooting', preset?: string) {
  let duration = 60;
  let handling: HandlingKind = (mode === 'handling' && (preset as HandlingKind)) || 'targets';
  let lengths = 4;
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
    if (mode !== 'handling') return;
    if (handling === 'targets') extra.replaceChildren(
      h('h3', { style: { marginTop: '14px' } }, 'Duration'), chipRow<number>([[30, '30 s'], [60, '1 min'], [90, '90 s'], [120, '2 min']], () => duration, (v) => (duration = v)),
      h('h3', { style: { marginTop: '14px' } }, 'Hands'), chipRow<string>([['both', 'Both (switch)'], ['one', 'Strong hand only']], () => (switchHands ? 'both' : 'one'), (v) => (switchHands = v === 'both')));
    else if (handling === 'race') extra.replaceChildren(
      h('h3', { style: { marginTop: '14px' } }, 'Race length'), chipRow<number>([[2, '2 lengths'], [4, '4 lengths'], [6, '6 lengths']], () => lengths, (v) => (lengths = v)));
    else if (handling === 'rush') extra.replaceChildren(
      h('p', { style: { fontWeight: 800 } }, store.data.bests.rushLevel ? `Your best: Level ${store.data.bests.rushLevel} — can you beat it?` : 'No record yet — set the bar!'));
    else extra.replaceChildren(
      h('h3', { style: { marginTop: '14px' } }, 'Duration'), chipRow<number>([[20, '20 s'], [30, '30 s'], [45, '45 s'], [60, '1 min']], () => duration, (v) => (duration = v)));
  };
  if (mode === 'handling') {
    if (handling !== 'targets') duration = 30;
    opts.append(h('h3', {}, 'Drill'), chipRow<HandlingKind>(Object.entries(HANDLING_INFO).map(([k, v]) => [k as HandlingKind, v.title]), () => handling, (v) => { handling = v; if (v === 'legs') duration = 30; if (v === 'targets') duration = 60; }), extra);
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
      'Use a clear court — no other people moving in the background. Standard 10-ft hoop with a net.',
      'Tap the rim, then the floor directly below it. Then just shoot — makes, misses and your spot are tracked automatically.',
    ] },
  }[mode];

  const make = (): Drill => mode === 'handling'
    ? (handling === 'rush' ? new RushDrill(undefined, store.data.bests.rushLevel ?? 0) : handling === 'race' ? new FloorRaceDrill(lengths) : handling === 'legs' ? new BetweenLegsDrill(duration) : new HandlingDrill(duration, switchHands))
    : mode === 'agility' ? new AgilityDrill(agility, duration) : new ShootingDrill(shooting);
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
    proVideoCard(id, w.name),
    h('h3', { style: { margin: '16px 0 8px' } }, '🦴 Animated breakdown'),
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

/**
 * "Pro player demo" slot: plays an NBA player's clip of the move that the user links from
 * YouTube or picks from their device. (We don't ship NBA footage; you choose the clip.)
 */
function proVideoCard(id: string, name: string): HTMLElement {
  const card = h('div.card', { style: { marginTop: '12px' } });
  const render = async () => {
    const v = getDemo(id);
    const head = h('div.row.spread', {}, h('h3', {}, '🎬 Pro player demo'), v ? h('button.chip', { onClick: async () => { if (v.kind === 'file') await deleteVideoFile(id); setDemo(id, null); render(); } }, 'Remove') : null);
    if (v?.kind === 'youtube') {
      card.replaceChildren(head, h('div.video-wrap', {}, h('iframe', { src: youTubeEmbed(v.id, v.start), allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin', title: `${name} pro demo` })),
        h('p.mute.small', {}, 'Watch the pro, then hit Start — your reps are graded against the pro reference.'));
      return;
    }
    if (v?.kind === 'file') {
      const blob = await loadVideoFile(id);
      if (blob) {
        const vid = h('video', { controls: '', playsinline: '', loop: '', muted: '', src: URL.createObjectURL(blob) });
        card.replaceChildren(head, h('div.video-wrap.file', {}, vid), h('p.mute.small', {}, v.name));
        return;
      }
    }
    const input = h('input', { placeholder: 'Paste a YouTube link (e.g. an NBA player doing this move)', inputmode: 'url' }) as HTMLInputElement;
    const file = h('input', { type: 'file', accept: 'video/*', style: { display: 'none' }, onChange: async (e: Event) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      if (f.size > 200 * 1024 * 1024) return toast('Please choose a clip under 200 MB');
      await saveVideoFile(id, f); setDemo(id, { kind: 'file', name: f.name }); render();
    } }) as HTMLInputElement;
    const q = encodeURIComponent(`${name} NBA player breakdown basketball`);
    card.replaceChildren(head,
      h('p.mute.small', { style: { marginTop: 0 } }, 'Add a clip of an NBA player doing this move to watch before you start. Find one on YouTube, copy its link, and paste it here — or use a video from your device.'),
      h('a.btn.ghost.small', { href: `https://www.youtube.com/results?search_query=${q}`, target: '_blank', rel: 'noopener', style: { width: '100%', marginBottom: '10px' } }, '🔎 Find an NBA demo on YouTube'),
      h('div.row', {}, input, h('button.btn.small', { onClick: () => {
        const yt = parseYouTube(input.value);
        if (!yt) return toast('That doesn’t look like a YouTube link');
        setDemo(id, { kind: 'youtube', id: yt.id, start: yt.start, url: input.value.trim() }); render();
      } }, 'Save')),
      h('button.btn.ghost.small', { style: { width: '100%', marginTop: '10px' }, onClick: () => file.click() }, '📁 Choose a video from this device'),
      file,
    );
  };
  render();
  return card;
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
    h('button.item', { onClick: profilesScreen }, h('div.ic', {}, store.data.avatar), h('div.grow', {}, h('div.mute.small', {}, 'EDITING PLAYER'), h('b', {}, store.settings.name || 'Player')), h('span.mute', {}, 'Switch ›')),
    h('div.card', { style: { marginTop: '12px' } }, ...profileFields()),
    h('div.card', { style: { marginTop: '12px' } },
      toggleRow('Voice coaching', 'voice', 'Spoken feedback: release angle, arc, cues'),
      toggleRow('Sound effects', 'sounds'),
      toggleRow('Show skeleton', 'skeleton', 'Draw your tracked body on screen'),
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
    h('div.card', {}, h('h3', {}, 'Quick profile'), ...profileFields()),
    h('button.btn', { style: { marginTop: '16px' }, onClick: () => { store.data.onboarded = true; store.save(); unlockAudio(); home(); } }, 'Let’s go'),
  ));
}
