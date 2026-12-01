// The journey digest (tools/journey-digest.ts): every screen of every walk, to prove a refactor of core or
// content changes nothing the user sees, and to say where it does.

import { afterEach, describe, expect, it } from 'vitest';
import { diffDigests, journeyDigest } from '../journey-digest.js';
import { JOB, REPO, Sandbox, step } from './helpers.js';

let box: Sandbox | undefined;
afterEach(() => {
  box?.dispose();
  box = undefined;
});

describe('journey digest', () => {
  const real = journeyDigest(REPO);

  it('holds every profile journey and every variant of every flow, the same on every run', () => {
    const ids = Object.keys(real);
    expect(ids).toContain('profile:road-bike-stand/chain-falls-off-on-test-ride');
    expect(ids).toContain('flow:adjust-rear-shifting/road-bike-stand/stand');
    expect(ids).toContain('flow:routine-check/road-bike-stand');
    expect(JSON.stringify(journeyDigest(REPO))).toBe(JSON.stringify(real));
    expect(diffDigests(real, real)).toEqual([]);
  });

  it('a changed card text shows as a difference: the walk, the step and the path, old and new', () => {
    box = new Sandbox().edit(JOB, (d) => (step(d, 'check-b-gap').text = 'Look at the gap.'));
    const lines = diffDigests(real, journeyDigest(box.root));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).toMatch(/flow:adjust-rear-shifting\/road-bike-stand\/stand: step \d+/);
    expect(lines.join('\n')).toMatch(/card\.text: .*-> "Look at the gap\."/);
  });
});
