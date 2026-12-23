import { h, mount } from './dom';
import { BallHalo, type Drill } from '../drills/base';
import { ShootingDrill } from '../drills/shooting';
import { Viewport } from '../core/viewport';
import { BallFinder } from '../core/ball';
import { Vision, type Detections } from '../core/vision';
import { openCamera, closeCamera, keepAwake } from '../core/camera';
import { SimSource } from '../core/sim';
import { FrameRing, resetReel } from '../core/highlights';
import { say, sfx } from '../core/audio';
import { BONES } from '../core/pose';
import type { Ball, Frame, Pt } from '../core/types';
import { showResults } from './results';
import { store } from '../core/storage';
import { isKid } from '../core/kids';

export interface SessionOpts {
  demo: boolean; onExit: () => void; again: () => void;
  /** Multiplayer flows take over the results screen. */
  onComplete?: (drill: Drill) => void;
  /** Optional banner shown during the session (e.g. whose turn it is). */
  banner?: string;
}

let visionCache: { v: Vision; ball: boolean; poses: number } | null = null;

export async function runSession(drill: Drill, opts: SessionOpts) {
  const canvas = h('canvas') as HTMLCanvasElement;
  const g = canvas.getContext('2d')!;
  const closeBtn = h('button.hbtn', { 'aria-label': 'End', onClick: () => endEarly() }, '✕');
  const scoreEl = h('div.hud-score');
  const timerEl = h('div.hud-timer', {}, '');
  const chipsEl = h('div.hud-chips');
  const msgEl = h('div.overlay-msg', { style: { display: 'none' } });
  const cdEl = h('div.countdown', { style: { display: 'none' } });
  const actionsEl = h('div.actions');
  const loading = h('div.loading', {}, h('div', {}, h('div.spinner'), h('div', { id: 'loadmsg' }, 'Starting camera…'), h('div.mute.small', { style: { marginTop: '8px' } }, 'Everything runs on your device — no video leaves it.')));
  const root = h('div.session', {}, canvas, h('div.hud-top', {}, closeBtn, scoreEl, timerEl), chipsEl, msgEl, cdEl, actionsEl, opts.demo ? h('div.demo-tag', {}, drill.players > 1 ? 'DEMO MODE · SIMULATED ATHLETES' : 'DEMO MODE · SIMULATED ATHLETE') : null,
    opts.banner ? h('div.turn-tag', {}, opts.banner) : null, loading);

  let running = true;
  let video: HTMLVideoElement | null = null;
  let sim: SimSource | null = null;
  let vision: Vision | null = null;
  let raf = 0;
  const stop = () => {
    running = false; cancelAnimationFrame(raf);
    closeCamera(video); keepAwake(false); drill.dispose();
    window.removeEventListener('resize', onResize);
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  };
  mount(root, stop);
  keepAwake(true);
  resetReel();

  // Size canvas to the screen.
  let cw = 0, ch = 0;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => {
    cw = root.clientWidth || window.innerWidth; ch = root.clientHeight || window.innerHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size();

  const setLoad = (m: string) => { const e = loading.querySelector('#loadmsg'); if (e) e.textContent = m; };
  try {
    if (opts.demo) {
      sim = new SimSource(drill, Math.round(cw), Math.round(ch));
    } else {
      const ball = drill.needsBall;
      const np = drill.players;
      const vp = visionCache && (visionCache.ball || !ball) && visionCache.poses === np ? Promise.resolve(visionCache.v)
        : Vision.create(ball, setLoad, np).then((v) => { visionCache?.v.close(); visionCache = { v, ball, poses: np }; return v; });
      [video, vision] = await Promise.all([openCamera(drill.facing), vp]);
    }
  } catch (e: any) {
    console.error(e);
    loading.replaceChildren(h('div', {},
      h('div', { style: { fontSize: '44px' } }, '📷'),
      h('h2', {}, 'Camera unavailable'),
      h('p.mute', {}, e?.name === 'NotAllowedError' ? 'Camera permission was denied. Enable it in Settings › Safari › Camera, then try again.' : String(e?.message || e)),
      h('button.btn', { onClick: () => { stop(); runSession(drill, { ...opts, demo: true }); } }, 'Try Demo Mode instead'),
      h('button.btn.ghost', { style: { marginTop: '10px' }, onClick: () => { stop(); opts.onExit(); } }, 'Back'),
    ));
    return;
  }
  if (!running) return;
  loading.remove();

  const srcW = sim ? sim.w : video!.videoWidth, srcH = sim ? sim.h : video!.videoHeight;
  const mirror = drill.facing === 'user';
  const vp = new Viewport(srcW, srcH, cw, ch, mirror);
  const onResize = () => { size(); const w = sim ? sim.w : video!.videoWidth, hh = sim ? sim.h : video!.videoHeight; vp.resize(w, hh, cw, ch); };
  window.addEventListener('resize', onResize);
  const ring = new FrameRing();
  if (drill instanceof ShootingDrill) {
    drill.vp = vp; drill.srcSize = { w: srcW, h: srcH }; drill.ring = ring;
    if (sim) drill.presetCalib = sim.calibPreset();
  }

  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    if (drill.onTap({ x: e.clientX - r.left, y: e.clientY - r.top }, last)) renderButtons(true);
  });

  const finder = new BallFinder(drill.players);
  // Seeing the ball held still first teaches the tracker its colour.
  const showBall = drill.needsBall && !sim && !(drill instanceof ShootingDrill);
  const halos = Array.from({ length: drill.players }, () => new BallHalo());
  let ballSeen = 0, askedT = 0;
  let phase: 'setup' | 'countdown' | 'run' | 'done' = 'setup';
  let readySince = 0, cdStart = 0, lastT = performance.now(), lastVideoTime = -1;
  let det: Detections = { pose: null, balls: [] };
  let netMotion = 0;
  let last: Frame | null = null;
  let frameNo = 0;
  let hudT = 0;
  let btnSig = '';

  function renderButtons(force = false) {
    const bs = drill.buttons();
    const sig = bs.map((b) => b.id).join('|');
    if (!force && sig === btnSig) return;
    btnSig = sig;
    actionsEl.replaceChildren(...bs.map((b) => h(`button.${b.tone ?? 'plain'}`, { onClick: () => { b.onClick(); renderButtons(true); } }, b.label)));
  }

  function toScreen(d: Detections): { pose: Pt[] | null; poses: Pt[][]; balls: Ball[] } {
    const map = (pp: Pt[]) => pp.map((p) => ({ ...vp.toScreen(p.x, p.y), v: p.v }));
    const poses = (d.poses ?? (d.pose ? [d.pose] : [])).map(map);
    const balls = d.balls.map((b) => ({ ...vp.toScreen(b.x, b.y), r: vp.len(b.r * Math.max(srcW, srcH)), score: b.score }));
    return { pose: poses[0] ?? null, poses, balls };
  }

  const srcW0 = () => video!.videoWidth, srcH0 = () => video!.videoHeight;

  function loop() {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const t = performance.now();
    const dt = Math.min(0.1, (t - lastT) / 1000);
    lastT = t;
    frameNo++;
    // ---- detect
    let extraBalls: Ball[] = [];
    if (sim) {
      const out = sim.step(t, phase === 'run' ? drill.simHint() : null, phase === 'run');
      det = { pose: out.pose, poses: out.poses, balls: out.balls };
      netMotion = out.netMotion;
    } else if (video && vision && video.currentTime !== lastVideoTime && video.readyState >= 2) {
      lastVideoTime = video.currentTime;
      // Ball detection alternates: full frame on even frames, zoomed hoop region (shooting) on odd ones.
      const shoot = drill instanceof ShootingDrill && drill.calibrated;
      const wantBall = drill.needsBall && (drill.trackBallClosely || frameNo % 2 === 0 || (drill instanceof ShootingDrill && !drill.calibrated));
      try {
        det = vision.detect(video, t, wantBall && drill instanceof ShootingDrill);
        if (showBall) {
          const v = vision;
          det.balls = finder.find(video, srcW0(), srcH0(), det.poses ?? [], t, wantBall ? (img) => v.detectBalls(img, t, img.width, img.height, 0.1) : null,
            drill.zones().map((z) => ({ ...vp.toNorm(z), w: z.w / vp.scale / srcW0(), h: z.h / vp.scale / srcH0() })));
        }
        if (shoot) {
          const pre = (drill as ShootingDrill).preprocess(video, frameNo % 2 === 1 ? vision : null, t);
          extraBalls = pre.balls; netMotion = pre.netMotion;
        }
      } catch (e) { console.warn(e); }
    }
    const s = toScreen(det);
    let ball: Ball | null = null;
    if (drill instanceof ShootingDrill) ball = drill.chooseBall([...s.balls, ...extraBalls]);
    else ball = s.balls.sort((a, b) => b.score - a.score)[0] ?? null;
    const f: Frame = { t, dt, pose: s.pose, ball, w: cw, h: ch, netMotion, poses: s.poses, balls: s.balls };
    last = f;

    // ---- draw camera
    g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
    vp.draw(g, sim ? sim.canvas : video!);
    if (store.settings.skeleton && drill.mode !== 'shooting') for (const p of s.poses) drawSkeleton(g, p);
    if (drill.needsBall && !(drill instanceof ShootingDrill)) halos.forEach((hl, i) => hl.draw(g, halos.length < 2 ? ball : s.balls.find((b) => (b.x >= cw / 2) === (i === 1)) ?? null, t));

    // ---- phases
    if (phase === 'setup') {
      const m = drill.setupMessage(f);
      if (m) {
        readySince = 0;
        msgEl.style.display = '';
        msgEl.replaceChildren(h('div', {}, m), h('div.sub', {}, drill.mode === 'shooting' ? 'Rear camera ~5 ft high, hoop and shooter in frame' : 'Device propped up, front camera facing you'));
      } else if (showBall && ballSeen < 4 && t - (askedT ||= t) < 6000) {
        if (s.balls.length && s.balls.length >= drill.players && s.balls.every((b) => b.score > 0.3)) ballSeen++;
        msgEl.style.display = '';
        msgEl.replaceChildren(h('div', {}, '🏀 Hold the ball out to the side'), h('div.sub', {}, 'So I can learn what it looks like'));
      } else {
        readySince ||= t;
        msgEl.style.display = '';
        msgEl.replaceChildren(h('div', {}, '✓ Got you! Hold still…'));
        if (t - readySince > 700) { phase = 'countdown'; cdStart = t; msgEl.style.display = 'none'; say(drill.mode === 'handling' ? 'Look at the screen. Get ready.' : 'Get ready.', true); }
      }
    } else if (phase === 'countdown') {
      drill.onCountdown(f);
      const left = 3 - Math.floor((t - cdStart) / 1000);
      if (cdEl.textContent !== String(left) && left > 0) { cdEl.textContent = String(left); sfx.tick(); }
      cdEl.style.display = '';
      if (left <= 0) { cdEl.style.display = 'none'; phase = 'run'; sfx.go(); say('Go!', true); }
    } else if (phase === 'run') {
      drill.elapsed += dt;
      drill.update(f);
      if (drill.duration && drill.elapsed >= drill.duration) drill.done = true;
      if (drill.duration && drill.duration - drill.elapsed < 3.05 && Math.ceil(drill.duration - drill.elapsed) !== Math.ceil(drill.duration - drill.elapsed + dt)) sfx.tick();
      if (drill.done) { phase = 'done'; finish(); return; }
    }
    drill.render(g, f);
    ring.capture(canvas, t);

    if (t - hudT > 100) { hudT = t; updateHud(f); renderButtons(); }
  }

  function updateHud(f: Frame) {
    const hd = drill.hud(f);
    scoreEl.replaceChildren(h('div.big', {}, hd.big ?? ''), h('div.lbl', {}, hd.bigLabel ?? ''));
    timerEl.textContent = phase === 'run' || drill.mode === 'shooting' ? hd.timer ?? '' : drill.duration ? `${Math.floor(drill.duration / 60)}:${String(drill.duration % 60).padStart(2, '0')}` : '';
    timerEl.classList.toggle('hurry', phase === 'run' && !!drill.duration && /^0:0[0-5]$/.test(timerEl.textContent ?? ''));
    timerEl.style.visibility = timerEl.textContent ? 'visible' : 'hidden';
    chipsEl.replaceChildren(...hd.chips.map((c) => h(`div.hud-chip${c.tone ? '.' + c.tone : ''}`, {}, c.label, h('b', {}, c.value))));
  }

  function finish() {
    const summary = drill.summary();
    say(isKid(drill.cfg) ? 'Great job!' : 'Workout complete.', true);
    sfx.go();
    stop();
    if (opts.onComplete) opts.onComplete(drill);
    else showResults(summary, { onHome: opts.onExit, again: opts.again, demo: opts.demo });
  }

  function endEarly() {
    if (phase === 'run' && drill.elapsed > 8) {
      if (confirm('End this workout and see your results?')) { phase = 'done'; finish(); }
      return;
    }
    stop();
    opts.onExit();
  }

  renderButtons(true);
  loop();
}

function drawSkeleton(g: CanvasRenderingContext2D, p: Pt[]) {
  g.save();
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 3; g.lineCap = 'round';
  for (const [a, b] of BONES) {
    if ((p[a].v ?? 1) < 0.5 || (p[b].v ?? 1) < 0.5) continue;
    g.beginPath(); g.moveTo(p[a].x, p[a].y); g.lineTo(p[b].x, p[b].y); g.stroke();
  }
  g.fillStyle = '#FF7A1A';
  for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if ((p[i].v ?? 1) < 0.5) continue;
    g.beginPath(); g.arc(p[i].x, p[i].y, 4, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}
