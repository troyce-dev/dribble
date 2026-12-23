import { h, mount, toast } from './dom';
import { store, recordSession, displayName, levelFor, type Data, type Settings } from '../core/storage';
import { unlockAudio, say } from '../core/audio';
import { runSession } from './session';
import type { Drill } from '../drills/base';
import { HandlingDrill } from '../drills/handling';
import { FloorRaceDrill } from '../drills/race';
import { BetweenLegsDrill } from '../drills/legs';
import { AgilityDrill } from '../drills/agility';
import { ShootingDrill } from '../drills/shooting';
import { ProDrill } from '../drills/pro';
import { HeadToHeadDrill } from '../drills/h2h';
import { RushDrill } from '../drills/rush';
import { SkillDrill, introFor } from '../drills/skill';
import { savedTime, timePicker } from './time';
import { movesFor } from '../pro/moves';
import { isMini, youngest, type AgeGroup } from '../core/kids';
import { WORKOUTS } from '../pro/workouts';
import type { SessionSummary } from '../core/types';
import { floorSetupSvg } from './illus';
import { nav } from './screens';
import { addPlayerForm } from './profiles';

export interface CompeteDrill { id: string; name: string; h2h: boolean; /** `group` is the youngest age group playing. */
  make: (cfg: Settings, group: AgeGroup, secs: number) => Drill; /** Default length; set only for drills on a clock. */ secs?: number; mini?: boolean; note?: string }

export const COMPETE_DRILLS: CompeteDrill[] = [
  { id: 'race', name: 'Floor Spot Race', h2h: true, mini: true, make: (c, g) => new FloorRaceDrill(g === 'mini' ? 2 : 4, c), note: 'Step on spots for points; finish fast for a bonus' },
  { id: 'rush', name: '🎮 Dribble Rush', h2h: true, mini: true, make: (c) => new RushDrill(c), note: 'Keep hitting buttons. Most points wins' },
  { id: 'skill', name: '⭐ Skill Challenge', h2h: true, mini: true, secs: 15, make: (c, g, t) => new SkillDrill(t, c, movesFor(g), introFor({ ...c, skipIntros: store.settings.skipIntros, ageGroup: g })), note: 'Take the ball through squares 1, 2, 3. Most points wins' },
  { id: 'targets', name: 'AR Targets', h2h: true, mini: true, secs: 60, make: (c, _g, t) => new HandlingDrill(t, true, c) },
  { id: 'legs', name: 'Between-the-Legs', h2h: true, secs: 30, make: (c, _g, t) => new BetweenLegsDrill(t, c), note: 'Most between-the-legs wins (faster reps score more)' },
  { id: 'shuffle', name: 'Lateral Shuffle', h2h: true, mini: true, secs: 30, make: (c, _g, t) => new AgilityDrill('shuffle', t, c) },
  { id: 'reaction', name: 'Reaction Touch', h2h: true, secs: 30, make: (c, _g, t) => new AgilityDrill('reaction', t, c) },
  { id: 'star', name: 'Star Drill', h2h: false, secs: 30, make: (c, _g, t) => new AgilityDrill('star', t, c) },
  { id: 'shoot2', name: '2-Minute Shootout', h2h: false, mini: true, make: (c) => new ShootingDrill('timed2', c) },
  { id: 'shoot25', name: '25-Shot Challenge', h2h: false, make: (c) => new ShootingDrill('spot25', c) },
  ...WORKOUTS.map((w) => ({ id: `pro-${w.id}`, name: `${w.name} (graded)`, h2h: false, secs: w.duration, make: (c: Settings, _g: AgeGroup, t: number) => new ProDrill(w.id, c, t) })),
];

const secsFor = (d: CompeteDrill) => savedTime(`vs-${d.id}`, d.secs ?? 0);
const timeRow = (d: CompeteDrill) => (d.secs ? h('div', {}, h('h3', { style: { marginTop: '12px' } }, d.id === 'skill' ? 'Time per move' : 'How long?'), timePicker(`vs-${d.id}`, d.secs)) : null);

const WIN_XP = 100;

function playerChip(p: Data, on: boolean, onClick: () => void, badge?: string) {
  return h(`button.chip${on ? '.on' : ''}`, { onClick }, `${badge ? badge + ' ' : ''}${p.avatar} ${displayName(p)}`);
}

export function compete() {
  const profiles = store.profiles;
  const drills = COMPETE_DRILLS.filter((x) => x.mini || !isMini(store.settings));
  let a = profiles[0]?.id, b = profiles[1]?.id;
  let h2hDrill = 'race';
  let ppDrill = 'race';
  let ppPlayers = profiles.slice(0, Math.min(4, profiles.length)).map((p) => p.id);
  let rounds = 1;

  const h2hBox = h('div');
  const renderH2H = () => {
    if (profiles.length < 2) { h2hBox.replaceChildren(h('p.mute', {}, 'Add at least two players to go head-to-head.')); return; }
    const pick = (cur: () => string | undefined, set: (id: string) => void, other: () => string | undefined) =>
      h('div.chips', {}, ...profiles.map((p) => playerChip(p, cur() === p.id, () => { if (other() === p.id) return toast('Pick two different players'); set(p.id); renderH2H(); })));
    const d = COMPETE_DRILLS.find((x) => x.id === h2hDrill)!;
    h2hBox.replaceChildren(
      h('h3', {}, '⬅ Left side'), pick(() => a, (id) => (a = id), () => b),
      h('h3', { style: { marginTop: '12px' } }, '➡ Right side'), pick(() => b, (id) => (b = id), () => a),
      h('h3', { style: { marginTop: '12px' } }, 'Drill'),
      h('div.chips', {}, ...drills.filter((x) => x.h2h).map((x) => h(`button.chip${x.id === h2hDrill ? '.on' : ''}`, { onClick: () => { h2hDrill = x.id; renderH2H(); } }, x.name))),
      h('p.mute.small', {}, d.note ?? ''),
      timeRow(d) ?? '',
      h('button.btn', { style: { marginTop: '12px' }, onClick: () => startH2H(false) }, '⚔️ Start Head-to-Head'),
      h('button.btn.ghost', { style: { marginTop: '8px' }, onClick: () => startH2H(true) }, 'Try in Demo Mode'),
    );
  };
  const startH2H = (demo: boolean) => {
    unlockAudio();
    const pa = store.profile(a!), pb = store.profile(b!);
    const d = COMPETE_DRILLS.find((x) => x.id === h2hDrill)!;
    const secs = secsFor(d);
    const go = () => runSession(new HeadToHeadDrill((c) => d.make(c, youngest([pa.settings, pb.settings]), secs), [pa.settings, pb.settings], [displayName(pa), displayName(pb)]), {
      demo, onExit: compete, again: go,
      onComplete: (drill) => versusResults(drill as HeadToHeadDrill, [pa, pb], demo, go),
    });
    go();
  };

  const ppBox = h('div');
  const renderPP = () => {
    if (profiles.length < 2) { ppBox.replaceChildren(h('p.mute', {}, 'Add at least two players to start a tournament.')); return; }
    ppBox.replaceChildren(
      h('h3', {}, 'Players (tap in turn order)'),
      h('div.chips', {}, ...profiles.map((p) => {
        const idx = ppPlayers.indexOf(p.id);
        return playerChip(p, idx >= 0, () => { ppPlayers = idx >= 0 ? ppPlayers.filter((x) => x !== p.id) : [...ppPlayers, p.id]; renderPP(); }, idx >= 0 ? `${idx + 1}.` : undefined);
      })),
      h('h3', { style: { marginTop: '12px' } }, 'Drill'),
      h('div.chips', {}, ...drills.map((x) => h(`button.chip${x.id === ppDrill ? '.on' : ''}`, { onClick: () => { ppDrill = x.id; renderPP(); } }, x.name))),
      timeRow(COMPETE_DRILLS.find((x) => x.id === ppDrill)!) ?? '',
      h('h3', { style: { marginTop: '12px' } }, 'Rounds'),
      h('div.chips', {}, ...[1, 2, 3].map((r) => h(`button.chip${r === rounds ? '.on' : ''}`, { onClick: () => { rounds = r; renderPP(); } }, `${r}`))),
      h('button.btn', { style: { marginTop: '12px' }, onClick: () => {
        if (ppPlayers.length < 2) return toast('Pick at least two players');
        unlockAudio();
        const drill = COMPETE_DRILLS.find((x) => x.id === ppDrill)!;
        tournament({ players: ppPlayers, drill, secs: secsFor(drill), rounds, turn: 0, results: [] });
      } }, '🏆 Start Tournament'),
    );
  };
  renderH2H(); renderPP();

  const board = [...profiles].sort((x, y) => y.wins - x.wins || y.xp - x.xp);
  mount(h('div.screen', {},
    h('h1', {}, 'Compete'),
    h('p.mute', { style: { marginTop: 0 } }, 'Play friends and teammates on one device. Every player keeps their own profile, stats and XP.'),
    h('div.card', {},
      h('div.row.spread', {}, h('h3', {}, '⚔️ Head-to-Head'), h('span.pill', {}, '2 players · same time')),
      h('p.mute.small', {}, 'Prop the device on the floor in landscape. Stand side by side about 10 ft back — each player gets half the screen.'),
      h('div', { html: floorSetupSvg.replace('6–9 ft', '~10 ft'), style: { margin: '8px 0' } }),
      h2hBox),
    h('div.card', { style: { marginTop: '12px' } },
      h('div.row.spread', {}, h('h3', {}, '🏆 Pass & Play Tournament'), h('span.pill', {}, '2–8 players · take turns')),
      h('p.mute.small', {}, 'Each player takes a turn on the same drill; highest total score wins.'),
      ppBox),
    h('h2', {}, 'Players'),
    h('div.list', {}, ...board.map((p, i) => h('div.item', {},
      h('div.ic', {}, i === 0 && p.wins ? '👑' : p.avatar),
      h('div.grow', {}, h('b', {}, displayName(p)), h('div.mute.small', {}, `Level ${levelFor(p.xp).level} · ${p.xp} XP`)),
      h('b', {}, `${p.wins} W`)))),
    h('div', { style: { marginTop: '12px' } }, addPlayerForm(compete)),
    nav('compete'),
  ));
}

// ------------------------------------------------------------------ Head-to-head results
function versusResults(drill: HeadToHeadDrill, players: [Data, Data], demo: boolean, rematch: () => void) {
  const sums = drill.playerSummaries();
  const lead = drill.leader();
  sums.forEach((s, i) => {
    recordSession(s, players[i]);
    players[i].games++;
    if (lead === i) { players[i].wins++; players[i].xp += WIN_XP; }
  });
  store.save();
  say(lead === null ? "It's a tie!" : `${displayName(players[lead])} wins!`, true);
  const labels = sums[0].stats.map((s) => s.label);
  mount(h('div.screen.nonav', {},
    h('div', { style: { textAlign: 'center', marginTop: '10px' } },
      h('div', { style: { fontSize: '56px' } }, lead === null ? '🤝' : '🏆'),
      h('h1', {}, lead === null ? "It's a tie!" : `${players[lead].avatar} ${displayName(players[lead])} wins!`),
      h('p.mute', {}, `${drill.title} · +${WIN_XP} XP win bonus${demo ? ' · demo mode' : ''}`)),
    h('div.grid2', {}, ...players.map((p, i) => h('div.stat', { style: { textAlign: 'center', borderColor: lead === i ? 'var(--good)' : undefined } },
      h('div.l', {}, `${p.avatar} ${displayName(p)}`), h('div.v', { style: { fontSize: '34px' } }, String(sums[i].score)), h('div.h', {}, `${p.wins} career wins`)))),
    h('h2', {}, 'Stat by stat'),
    h('div.card', {}, h('table.vs', {},
      h('tr', {}, h('th', {}, ''), ...players.map((p) => h('th', {}, displayName(p)))),
      ...labels.map((l, r) => h('tr', {}, h('td', {}, l), ...sums.map((s) => h('td', {}, s.stats[r]?.value ?? '—')))))),
    h('div.grid2', { style: { marginTop: '16px' } },
      h('button.btn.ghost', { onClick: compete }, 'Done'),
      h('button.btn', { onClick: rematch }, 'Rematch')),
  ));
}

// ------------------------------------------------------------------ Pass & play tournament
interface Tourney { players: string[]; drill: CompeteDrill; secs: number; rounds: number; turn: number; results: { id: string; round: number; score: number; summary: SessionSummary }[] }

function tournament(t: Tourney) {
  const total = t.players.length * t.rounds;
  if (t.turn >= total) return tournamentResults(t);
  const round = Math.floor(t.turn / t.players.length) + 1;
  const p = store.profile(t.players[t.turn % t.players.length]);
  const standings = standingsOf(t);
  const play = (demo: boolean) => {
    store.setActive(p.id);
    runSession(t.drill.make(p.settings, youngest(t.players.map((id) => store.profile(id).settings)), t.secs), {
      demo, banner: `${p.avatar} ${displayName(p).toUpperCase()} · ROUND ${round}/${t.rounds}`,
      onExit: () => tournament(t), again: () => play(demo),
      onComplete: (drill) => {
        const s = drill.summary();
        recordSession(s, p);
        t.results.push({ id: p.id, round, score: s.score, summary: s });
        t.turn++;
        say(`${displayName(p)} scored ${s.score}`, true);
        tournament(t);
      },
    });
  };
  const last = t.results[t.results.length - 1];
  mount(h('div.screen.nonav', {},
    h('button.back', { onClick: () => { if (confirm('Quit the tournament?')) compete(); } }, '‹ Quit'),
    h('p.mute', { style: { textAlign: 'center' } }, `${t.drill.name} · Round ${round} of ${t.rounds} · Turn ${t.turn + 1} of ${total}`),
    last ? h('div.card', { style: { textAlign: 'center' } }, h('div.mute.small', {}, 'LAST TURN'), h('b', {}, `${store.profile(last.id).avatar} ${displayName(store.profile(last.id))}: ${last.score} pts`)) : null,
    h('div', { style: { textAlign: 'center', margin: '28px 0' } },
      h('div.mute', {}, 'Up next'),
      h('div', { style: { fontSize: '72px' } }, p.avatar),
      h('h1', {}, displayName(p)),
      h('p.mute', {}, 'Hand the device over and get set up.')),
    h('button.btn', { onClick: () => play(false) }, `Start ${displayName(p)}'s turn`),
    h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => play(true) }, 'Simulate turn (Demo Mode)'),
    standings.length ? h('h2', {}, 'Standings') : null,
    h('div.list', {}, ...standings.map((s, i) => h('div.item', {}, h('div.ic', {}, ['🥇', '🥈', '🥉'][i] ?? `${i + 1}`), h('div.grow', {}, h('b', {}, `${s.p.avatar} ${displayName(s.p)}`)), h('b', {}, String(s.total))))),
  ));
}

function standingsOf(t: Tourney) {
  return t.players.map((id) => ({ p: store.profile(id), total: t.results.filter((r) => r.id === id).reduce((a, r) => a + r.score, 0), turns: t.results.filter((r) => r.id === id).length }))
    .filter((s) => s.turns > 0).sort((x, y) => y.total - x.total);
}

function tournamentResults(t: Tourney) {
  const st = standingsOf(t);
  const top = st[0];
  const tie = st.length > 1 && st[1].total === top.total;
  for (const s of st) { s.p.games++; }
  if (!tie) { top.p.wins++; top.p.xp += WIN_XP; }
  store.save();
  say(tie ? "It's a tie!" : `${displayName(top.p)} wins the tournament!`, true);
  mount(h('div.screen.nonav', {},
    h('div', { style: { textAlign: 'center', marginTop: '10px' } },
      h('div', { style: { fontSize: '60px' } }, tie ? '🤝' : '🏆'),
      h('h1', {}, tie ? "It's a tie!" : `${top.p.avatar} ${displayName(top.p)} wins!`),
      h('p.mute', {}, `${t.drill.name} · ${t.rounds} round${t.rounds > 1 ? 's' : ''}${tie ? '' : ` · +${WIN_XP} XP`}`)),
    h('h2', {}, 'Final standings'),
    h('div.list', {}, ...st.map((s, i) => h('div.item', {},
      h('div.ic', {}, ['🥇', '🥈', '🥉'][i] ?? `${i + 1}`),
      h('div.grow', {}, h('b', {}, `${s.p.avatar} ${displayName(s.p)}`),
        h('div.mute.small', {}, t.results.filter((r) => r.id === s.p.id).map((r) => `R${r.round}: ${r.score}`).join(' · '))),
      h('b', {}, String(s.total))))),
    h('div.grid2', { style: { marginTop: '16px' } },
      h('button.btn.ghost', { onClick: compete }, 'Done'),
      h('button.btn', { onClick: () => tournament({ ...t, turn: 0, results: [] }) }, 'Play again')),
  ));
}
