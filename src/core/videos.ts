/**
 * User-supplied "pro" demo videos for Pro Workouts: a YouTube link (e.g. an NBA player's
 * breakdown of the move) or a video file from the device (kept in IndexedDB).
 */
export type DemoVideo = { kind: 'youtube'; id: string; start: number; url: string } | { kind: 'file'; name: string };

const KEY = 'courtvision.demos';
const read = (): Record<string, DemoVideo> => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const write = (d: Record<string, DemoVideo>) => localStorage.setItem(KEY, JSON.stringify(d));

export function getDemo(workoutId: string): DemoVideo | null { return read()[workoutId] ?? null; }
export function setDemo(workoutId: string, v: DemoVideo | null) {
  const d = read();
  if (v) d[workoutId] = v; else delete d[workoutId];
  write(d);
}

/** Extracts a YouTube video id and start time from any common URL form. */
export function parseYouTube(url: string): { id: string; start: number } | null {
  const u = url.trim();
  let m = u.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{11})/);
  if (!m && /^[A-Za-z0-9_-]{11}$/.test(u)) m = [u, u];
  if (!m) return null;
  const t = u.match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(\d+)?s?/);
  const start = t ? (+(t[1] ?? 0)) * 3600 + (+(t[2] ?? 0)) * 60 + (+(t[3] ?? 0)) : 0;
  return { id: m[1], start };
}

export const youTubeEmbed = (id: string, start = 0) =>
  `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&modestbranding=1${start ? `&start=${start}` : ''}`;

// ---------- IndexedDB for local video files ----------
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('courtvision-media', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('videos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function saveVideoFile(workoutId: string, file: Blob) {
  const d = await db();
  await new Promise<void>((res, rej) => { const tx = d.transaction('videos', 'readwrite'); tx.objectStore('videos').put(file, workoutId); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
}
export async function loadVideoFile(workoutId: string): Promise<Blob | null> {
  const d = await db();
  return new Promise((res) => { const r = d.transaction('videos').objectStore('videos').get(workoutId); r.onsuccess = () => res(r.result ?? null); r.onerror = () => res(null); });
}
export async function deleteVideoFile(workoutId: string) {
  const d = await db();
  await new Promise<void>((res) => { const tx = d.transaction('videos', 'readwrite'); tx.objectStore('videos').delete(workoutId); tx.oncomplete = () => res(); tx.onerror = () => res(); });
}
