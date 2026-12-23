import { isKid } from './kids';
import { store } from './storage';

let ctx: AudioContext | null = null;
let lastSpeech = 0;

/** Must be called from a user gesture on iOS to unlock audio + speech. */
export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      speechSynthesis.speak(u);
    }
  } catch { /* ignore */ }
}

export function beep(freq = 880, ms = 90, type: OscillatorType = 'sine', vol = 0.25) {
  if (!ctx || !store.settings.sounds) return;
  const o = ctx.createOscillator(), gn = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  gn.gain.setValueAtTime(vol, ctx.currentTime);
  gn.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + ms / 1000);
  o.connect(gn).connect(ctx.destination);
  o.start(); o.stop(ctx.currentTime + ms / 1000 + 0.02);
}

export const sfx = {
  hit: () => { beep(988, 70, 'triangle'); setTimeout(() => beep(1319, 90, 'triangle'), 60); },
  miss: () => beep(196, 160, 'sawtooth', 0.12),
  tick: () => beep(660, 70, 'square', 0.12),
  go: () => beep(1046, 260, 'triangle', 0.3),
  make: () => { beep(784, 80, 'triangle'); setTimeout(() => beep(1175, 140, 'triangle'), 80); },
  warn: () => beep(330, 120, 'square', 0.1),
};

/** Spoken coaching. `priority` interrupts whatever is being said. */
export function say(text: string, priority = false) {
  if (typeof window === 'undefined' || !store.settings.voice || !('speechSynthesis' in window)) return;
  const now = performance.now();
  if (!priority && (speechSynthesis.speaking || now - lastSpeech < 900)) return;
  if (priority) speechSynthesis.cancel();
  lastSpeech = now;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = isKid(store.settings) ? 0.95 : 1.08;
  u.pitch = 1;
  speechSynthesis.speak(u);
}

/** Reads instructions out loud because someone asked for it (ignores the voice setting). */
export function readAloud(text: string, onEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return onEnd?.();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.9;
  if (onEnd) u.onend = u.onerror = onEnd;
  speechSynthesis.speak(u);
}
export const stopReading = () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); };
