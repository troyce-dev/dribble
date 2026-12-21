export type Facing = 'user' | 'environment';

export async function openCamera(facing: Facing): Promise<HTMLVideoElement> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera access needs Safari/Chrome over HTTPS. Open the app from its https:// link.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60, max: 60 },
    },
  });
  const video = document.createElement('video');
  video.setAttribute('playsinline', '');
  video.setAttribute('autoplay', '');
  video.muted = true;
  video.srcObject = stream;
  await video.play();
  if (!video.videoWidth) await new Promise((r) => video.addEventListener('loadedmetadata', r, { once: true }));
  return video;
}

export function closeCamera(video: HTMLVideoElement | null) {
  const s = video?.srcObject as MediaStream | null;
  s?.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
}

let wakeLock: { release(): Promise<void> } | null = null;
export async function keepAwake(on: boolean) {
  try {
    if (on && 'wakeLock' in navigator) wakeLock = await (navigator as any).wakeLock.request('screen');
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* not critical */ }
}
