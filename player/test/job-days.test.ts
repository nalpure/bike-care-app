// The days a job was done (core/garage.ts): adding and taking back a day, and the to-do items that go and come with
// it; and what the app stored before a job could have several days or a distance per month.

import { describe, expect, it } from 'vitest';
import * as garage from '../../core/garage.js';
import type { Bike, Finding } from '../../core/garage.js';
import { Journey, type Recording } from '../../core/journey.js';
import { decodeLink, encodeLink } from '../../core/link.js';
import { memoryKV, Store } from '../src/engine/store.js';
import { content } from './bundle.js';
import { worldWith } from './helpers.js';

const { addFinding, clearJob, lastDone, todos, undoJob } = garage;
const JOB = 'chain-care';
const bike = (extra: Partial<Bike> = {}): Bike => ({ id: 'x', name: 'X', facts: {}, findings: [], added: '2026-01-01', done: {}, ...extra });
const found = (date: string, extra: Partial<Finding> = {}): Finding => ({ inspection: 'chain-wear', state: 'dirty', job: JOB, source: 't', date, ...extra });
const open = (b: Bike) => todos(b).map((f) => f.inspection + (f.pos ? `.${f.pos}` : ''));

describe('the days a job was done', () => {
  it('are kept in order, each once; the last one is when it was last done', () => {
    const b = bike();
    expect(lastDone(b, JOB)).toBeUndefined();
    for (const day of ['2026-03-01', '2026-01-10', '2026-02-05', '2026-03-01']) clearJob(b, JOB, day);
    expect(b.done).toEqual({ [JOB]: ['2026-01-10', '2026-02-05', '2026-03-01'] });
    expect(lastDone(b, JOB)).toBe('2026-03-01');
  });

  it('the only day taken back leaves the job never done', () => {
    const b = bike({ done: { [JOB]: ['2026-03-01'] } });
    undoJob(b, JOB, '2026-03-01');
    expect(b.done).toEqual({});
    undoJob(b, JOB, '2026-03-01');
    expect(b.done).toEqual({});
  });

  it('a day clears what was found up to it, not what was found after it', () => {
    const b = bike({ findings: [found('2026-01-05'), found('2026-02-05', { inspection: 'chain-sound' }), found('2026-01-05', { inspection: 'rim', job: 'other' })] });
    clearJob(b, JOB, '2026-01-20');
    expect(open(b)).toEqual(['chain-sound', 'rim']);
    clearJob(b, JOB, '2026-02-05');
    expect(open(b)).toEqual(['rim']);
  });

  it('taking the day back brings back what it cleared, and nothing else', () => {
    const b = bike({ findings: [found('2026-01-05', { inspection: 'old', cleared: '2026-01-06' }), found('2026-01-07', { pos: 'front' }), found('2026-01-07', { pos: 'rear' })] });
    clearJob(b, JOB, '2026-01-20');
    expect(open(b)).toEqual([]);
    undoJob(b, JOB, '2026-01-20');
    expect(open(b)).toEqual(['chain-wear.front', 'chain-wear.rear']);
  });

  it('an item a later check replaced stays away, also when that check was fine or on the same day', () => {
    for (const later of ['2026-01-20', '2026-02-01']) {
      const b = bike({ findings: [found('2026-01-05'), found('2026-01-05', { inspection: 'chain-sound' })] });
      clearJob(b, JOB, '2026-01-20');
      addFinding(b, found(later, { state: 'fine', job: undefined }));
      undoJob(b, JOB, '2026-01-20');
      expect(open(b)).toEqual(['chain-sound']);
    }
  });

  it('a day moved in the history: the to-do item goes with the new day', () => {
    const b = bike({ findings: [found('2026-01-10')] });
    clearJob(b, JOB, '2026-01-20');
    undoJob(b, JOB, '2026-01-20');
    clearJob(b, JOB, '2026-01-15');
    expect(open(b)).toEqual([]);
    // moved to before the finding, the job was not done since it was found
    undoJob(b, JOB, '2026-01-15');
    clearJob(b, JOB, '2026-01-05');
    expect(open(b)).toEqual(['chain-wear']);
  });

  it('a day taken back while the job was done again since: the item stays cleared, by that later day', () => {
    const b = bike({ findings: [found('2026-01-10')] });
    clearJob(b, JOB, '2026-01-20');
    clearJob(b, JOB, '2026-03-01');
    undoJob(b, JOB, '2026-01-20');
    expect(open(b)).toEqual([]);
    undoJob(b, JOB, '2026-03-01');
    expect(open(b)).toEqual(['chain-wear']);
  });

  it('found and done on one day, found again, done again: undo brings the second one back', () => {
    const b = bike({ findings: [found('2026-01-10')] });
    clearJob(b, JOB, '2026-01-10');
    addFinding(b, found('2026-01-10'));
    clearJob(b, JOB, '2026-01-20');
    undoJob(b, JOB, '2026-01-20');
    expect(open(b)).toEqual(['chain-wear']);
  });
});

describe('a flow and the days of a job', () => {
  it('hands out days of its own: changing them changes neither the journey nor its world', () => {
    const world = worldWith({ done: { [JOB]: ['2026-01-01'] } });
    const j = new Journey(content, world, { tutorial: 'adjust-rear-shifting' });
    j.garage().bike!.done[JOB].push('2026-01-02');
    expect(j.garage().bike!.done).toEqual({ [JOB]: ['2026-01-01'] });
    expect(world.bike!.done).toEqual({ [JOB]: ['2026-01-01'] });
  });

  it('the store keeps days of its own', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Blue');
    b.done = { [JOB]: ['2026-01-01'] };
    const g = new Journey(content, worldWith(b), { tutorial: 'adjust-rear-shifting' }).garage();
    store.apply(g, b.id);
    g.bike!.done[JOB].push('2026-01-02');
    expect(b.done).toEqual({ [JOB]: ['2026-01-01'] });
  });
});

describe('what was kept before', () => {
  it('a link with one day per job opens with a list of days', () => {
    const old = { world: worldWith({ done: { [JOB]: '2026-01-01' } } as any), start: { tutorial: 'adjust-rear-shifting' }, log: [] } as Recording;
    const link = encodeLink('https://example.org/', old, 'h');
    const rec = decodeLink(new URL(link).hash)!.recording;
    expect(rec.world.bike!.done).toEqual({ [JOB]: ['2026-01-01'] });
    expect(Journey.replay(content, rec).journey.garage().bike!.done).toEqual({ [JOB]: ['2026-01-01'] });
  });

  it('a stored bike: one day becomes a list, km per week become km per month from the day it was added', () => {
    const kv = memoryKV();
    const stored = (id: string, extra: object) => ({ id, name: id, facts: {}, findings: [], added: '2026-01-10', done: {}, ...extra });
    kv.set('bike-app/v2', JSON.stringify({
      version: 2, tools: [], notes: [], noticeSeen: true, textOnly: false,
      bikes: [
        stored('old', { kmPerWeek: 57, done: { [JOB]: '2026-02-01' } }),
        stored('resting', { kmPerWeek: 0 }),
        stored('no-km', {}),
        stored('new', { pace: [{ from: '2026-03-01', km: 120 }], done: { [JOB]: ['2026-02-01', '2026-02-09'] } }),
      ],
    }));
    const check = (store: Store) => {
      const [old, resting, noKm, now] = store.garage();
      expect(old.done).toEqual({ [JOB]: ['2026-02-01'] });
      expect(old.pace).toEqual([{ from: '2026-01-10', km: 245 }]);
      expect(resting.pace).toEqual([{ from: '2026-01-10', km: 0 }]);
      expect(noKm.pace).toBeUndefined();
      expect(now).toMatchObject({ pace: [{ from: '2026-03-01', km: 120 }], done: { [JOB]: ['2026-02-01', '2026-02-09'] } });
      for (const b of store.garage()) expect(b).not.toHaveProperty('kmPerWeek');
    };
    const store = new Store(kv);
    check(store);
    store.save();
    check(new Store(kv));
  });
});
