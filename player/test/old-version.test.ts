// A guide with a newer version (`old_version_of` in its job's header): it still plays, nothing leads to it, and what a
// bike kept under it (the days it was done, its to-dos) belongs to the new one.

import { describe, expect, it } from 'vitest';
import { moveJobs, type Finding } from '../../core/garage.js';
import { Journey } from '../../core/journey.js';
import { memoryKV, Store } from '../src/engine/store.js';
import { bundle, content } from './bundle.js';
import { journey, startWork, worldWith } from './helpers.js';

const OLD = 'adjust-rear-shifting';
const NEW = 'adjust-rear-gears';

describe('an old version of a guide', () => {
  it('stays in the menu after the new one, without a service clock; nothing leads to it', () => {
    expect(content.tutorialJobs().map((j) => [j.id, j.old_version_of])).toEqual([[NEW, undefined], [OLD, NEW]]);
    expect([!!content.job(OLD).service, !!content.job(NEW).service]).toEqual([false, true]);
    expect(JSON.stringify([bundle.diagnoses, bundle.checks])).not.toContain(OLD);
    expect(JSON.stringify([bundle.diagnoses, bundle.checks])).toContain(NEW);
  });

  it('finished, it marks the new one done and clears its to-do', () => {
    const todo: Finding = { inspection: 'shift-test-ride', state: 'slow-to-bigger', job: NEW, urgency: 'soon', source: 't', date: '2026-01-02' };
    const facts = { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.barrel_adjuster': 'shifter' };
    const j: Journey = journey(content, worldWith({ facts, findings: [todo] }), { tutorial: OLD });
    startWork(j);
    for (let s = j.screen(); s.kind === 'card'; s = j.screen()) {
      if (!s.card.nextEnabled) j.tap(s.card.buttons[0]!.id);
      j.next();
    }
    j.markDone();
    const b = j.garage().bike!;
    expect([Object.keys(b.done), b.findings[0]!.cleared]).toEqual([[NEW], '2026-01-15']);
  });

  it('the days and to-dos a stored bike kept under it move to the new one when the garage loads', () => {
    const kv = memoryKV();
    const f = (job: string): Finding => ({ inspection: 'i', state: 's', job, source: 't', date: '2026-01-02' });
    kv.set('bike-app/v2', JSON.stringify({ version: 2, bikes: [{ id: 'a', name: 'A', facts: {}, added: '2026-01-01', done: { [OLD]: ['2026-01-05', '2026-03-01'], [NEW]: ['2026-02-01'], other: ['2026-01-01'] }, findings: [f(OLD), f('other')] }] }));
    const b = new Store(kv, [], (x) => moveJobs(x, content.renamedJobs())).garage()[0]!;
    expect(b.done).toEqual({ [NEW]: ['2026-01-05', '2026-02-01', '2026-03-01'], other: ['2026-01-01'] });
    expect(b.findings.map((x) => x.job)).toEqual([NEW, 'other']);
  });
});
