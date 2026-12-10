// The garage's bike page as data: a value typed in the garage keeps where it came from.

import { describe, expect, it } from 'vitest';
import { memoryKV, Store, today } from '../src/engine/store.js';

describe('a value set in the garage', () => {
  it('is dated today with no flow, and clearing it forgets where it came from', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Test');
    store.setFact(b, 'wheels.valve', 'presta');
    expect(b.facts['wheels.valve']).toBe('presta');
    expect(b.from?.['wheels.valve']).toEqual({ date: today() });
    store.setFact(b, 'wheels.valve', undefined);
    expect(b.facts['wheels.valve']).toBeUndefined();
    expect(b.from?.['wheels.valve']).toBeUndefined();
  });

  it('replaces where an answer from a flow came from', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Test');
    b.facts['drive.shifting'] = 'mechanical';
    b.from = { 'drive.shifting': { date: '2026-12-01', flow: 'adjust-rear-shifting' } };
    store.setFact(b, 'drive.shifting', 'electronic');
    expect(b.from['drive.shifting']).toEqual({ date: today() });
  });
});
