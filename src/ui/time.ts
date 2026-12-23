import { h } from './dom';
import { store } from '../core/storage';

/** Lengths offered for anything on a clock (seconds). */
export const TIMES = [15, 20, 30, 45, 60, 90, 120, 180, 300];
/** Open-ended shooting: 0 means no clock. */
export const SHOOT_TIMES = [0, 60, 120, 300, 600, 900];
export const timeLabel = (s: number) => (!s ? 'No limit' : s < 60 || s % 60 ? `${s} s` : `${s / 60} min`);

/** Each player's last choice for each skill is remembered. */
export const savedTime = (key: string, def: number) => store.settings.times[key] ?? def;
export const saveTime = (key: string, v: number) => store.update({ times: { ...store.settings.times, [key]: v } });

export function timePicker(key: string, def: number, times = TIMES, onPick?: () => void) {
  const row = h('div.chips');
  const render = () => row.replaceChildren(...times.map((v) => h(`button.chip${savedTime(key, def) === v ? '.on' : ''}`, { onClick: () => { saveTime(key, v); render(); onPick?.(); } }, timeLabel(v))));
  render();
  return row;
}
export const timeCard = (key: string, def: number, times = TIMES) => h('div.card', { style: { marginTop: '12px' } }, h('h3', {}, 'How long?'), timePicker(key, def, times));
