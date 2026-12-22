import { describe, it, expect } from 'vitest';
import { store, recordSession, displayName } from '../src/core/storage';
import type { SessionSummary } from '../src/core/types';

const sum = (score: number): SessionSummary => ({ mode: 'handling', drill: 'floor-race', title: 'Race', date: Date.now(), durationSec: 40, score, stats: [], metrics: { racePoints: score } });

describe('profiles', () => {
  it('keeps separate stats per player', () => {
    store.update({ name: 'Ava' });
    const ava = store.data;
    const ben = store.addProfile('Ben', { hand: 'left' });
    expect(store.profiles.map(displayName)).toEqual(['Ava', 'Ben']);
    expect(ben.settings.hand).toBe('left');
    recordSession(sum(320), ben);
    expect(ben.history).toHaveLength(1);
    expect(ava.history).toHaveLength(0);
    expect(ben.bests.racePoints).toBe(320);
    expect(ben.badges.racer).toBeTruthy();
    store.setActive(ben.id);
    expect(store.settings.name).toBe('Ben');
    store.removeProfile(ben.id);
    expect(store.data.id).toBe(ava.id);
    expect(store.profiles).toHaveLength(1);
  });
});
