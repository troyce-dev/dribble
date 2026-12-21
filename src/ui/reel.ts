import { h, mount, toast } from './dom';
import { reel, type Clip } from '../core/highlights';

/** Plays auto-cut highlight clips back-to-back with captions; can export to a video file. */
export function showReel(back: () => void) {
  const canvas = h('canvas') as HTMLCanvasElement;
  const g = canvas.getContext('2d')!;
  const info = h('div.mute.small', { style: { marginTop: '8px' } });
  let filter: 'all' | 'makes' = 'makes';
  let playing = true;
  let raf = 0;
  let clips: Clip[] = [];
  let bitmaps: ImageBitmap[][] = [];
  let ci = 0, fi = 0, lastT = 0;

  const load = async () => {
    clips = reel.clips.filter((c) => filter === 'all' || c.good);
    if (!clips.length) clips = reel.clips;
    bitmaps = await Promise.all(clips.map((c) => Promise.all(c.frames.map((b) => createImageBitmap(b)))));
    ci = 0; fi = 0;
    if (bitmaps[0]?.[0]) { canvas.width = bitmaps[0][0].width * 2; canvas.height = bitmaps[0][0].height * 2; }
  };

  const drawFrame = () => {
    const c = clips[ci], b = bitmaps[ci]?.[fi];
    if (!c || !b) return;
    g.drawImage(b, 0, 0, canvas.width, canvas.height);
    const fs = canvas.width / 16;
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, canvas.height - fs * 2.8, canvas.width, fs * 2.8);
    g.font = `900 ${fs}px system-ui, sans-serif`; g.fillStyle = c.good ? '#2bd46f' : '#ff6b6b'; g.textAlign = 'left';
    g.fillText(c.title, fs * 0.6, canvas.height - fs * 1.55);
    g.font = `700 ${fs * 0.55}px system-ui, sans-serif`; g.fillStyle = '#fff';
    g.fillText(c.subtitle, fs * 0.6, canvas.height - fs * 0.6);
    g.font = `900 ${fs * 0.45}px system-ui, sans-serif`; g.textAlign = 'right'; g.fillStyle = '#ff7a1a';
    g.fillText('COURTVISION', canvas.width - fs * 0.5, fs * 0.8);
    info.textContent = `Clip ${ci + 1} of ${clips.length}`;
  };

  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (!playing || !clips.length) return;
    const fps = clips[ci].fps;
    if (t - lastT < 1000 / fps) return;
    lastT = t;
    drawFrame();
    fi++;
    if (fi >= bitmaps[ci].length) { fi = 0; ci = (ci + 1) % clips.length; }
  };

  const exportVideo = async () => {
    if (!('MediaRecorder' in window) || !canvas.captureStream) { toast('Video export is not supported on this browser'); return; }
    const types = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const mime = types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const stream = canvas.captureStream(30);
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    toast('Rendering highlight video…', 4000);
    playing = false;
    rec.start();
    for (ci = 0; ci < clips.length; ci++) {
      for (fi = 0; fi < bitmaps[ci].length; fi++) { drawFrame(); await new Promise((r) => setTimeout(r, 1000 / clips[ci].fps)); }
    }
    rec.stop();
    await new Promise((r) => (rec.onstop = r));
    ci = 0; fi = 0; playing = true;
    const blob = new Blob(chunks, { type: mime || 'video/webm' });
    const file = new File([blob], `courtvision-highlights.${mime.includes('mp4') ? 'mp4' : 'webm'}`, { type: blob.type });
    if ((navigator as any).canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My CourtVision highlights' }); return; } catch { /* fall through */ }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: file.name }) as HTMLAnchorElement;
    document.body.append(a); a.click(); a.remove();
  };

  const tabs = h('div.chips', { style: { margin: '12px 0' } });
  const renderTabs = () => tabs.replaceChildren(
    ...(['makes', 'all'] as const).map((k) => h(`button.chip${filter === k ? '.on' : ''}`, { onClick: async () => { filter = k; renderTabs(); await load(); } }, k === 'makes' ? 'Makes only' : 'All shots')),
  );
  renderTabs();

  const screen = h('div.screen.nonav.reel', {},
    h('button.back', { onClick: () => { cancelAnimationFrame(raf); back(); } }, '‹ Results'),
    h('h1', {}, 'Highlight reel'),
    h('p.mute', { style: { marginTop: 0 } }, 'Clips are cut automatically around every shot.'),
    tabs, canvas, info,
    h('div.grid2', { style: { marginTop: '14px' } },
      h('button.btn.ghost', { onClick: () => { playing = !playing; } }, '⏯ Play / Pause'),
      h('button.btn', { onClick: exportVideo }, '⬇ Save video'),
    ),
  );
  mount(screen, () => cancelAnimationFrame(raf));
  load().then(() => { drawFrame(); raf = requestAnimationFrame(tick); });
}
