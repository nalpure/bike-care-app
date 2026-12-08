// Every flow starts with a short intro (owner, 2026-12-07): its kind, its title and what it takes (time, checks or
// steps, test rides), right after the bike is chosen, and again when one flow hands over to the next. Times are
// rough: never under 5 minutes, in steps of 5, a range like "20–30 min", never "at most".

import { describe, expect, it } from 'vitest';
import { Journey, roughMinutes, type Screen } from '../../core/journey.js';
import { content } from './bundle.js';
import { worldWith } from './helpers.js';

const bike = { facts: { 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 } };
const intro = (s: Screen) => (s.kind === 'intro' ? s : null);

describe('the intro of a flow', () => {
  it('rounds times roughly: never under 5, steps of 5, a range or "~"', () => {
    expect(roughMinutes(3, 4)).toBe('~5 min');
    expect(roughMinutes(7, 7)).toBe('~5 min');
    expect(roughMinutes(18, 18)).toBe('~20 min');
    expect(roughMinutes(12, 27)).toBe('10–30 min');
    expect(roughMinutes(20, 30)).toBe('20–30 min');
  });

  it('opens a diagnosis: its symptom, its checks and test rides, then the flow; Back returns to it', () => {
    const j = new Journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    const s = intro(j.screen());
    expect(s).toMatchObject({ flowKind: 'diagnosis', title: "My gears don't shift cleanly", count: 3, rides: 1, canBack: false });
    expect(s!.minutes).toMatch(/^(~\d+|\d+–\d+) min$/);
    j.startFlow();
    expect(j.screen().kind).not.toBe('intro');
    j.back();
    expect(j.screen().kind).toBe('intro');
  });

  it('opens the routine check and a tutorial; a tutorial counts its steps and has a difficulty', () => {
    const r = new Journey(content, worldWith(bike), { check: 'routine-check' });
    expect(intro(r.screen())).toMatchObject({ flowKind: 'routine', count: expect.any(Number) });
    const t = new Journey(content, worldWith(bike), { tutorial: 'adjust-rear-shifting' });
    const s = intro(t.screen());
    expect(s).toMatchObject({ flowKind: 'tutorial', title: 'Adjust the rear gears', from: undefined });
    expect(s!.count).toBeGreaterThan(3);
    expect(s!.difficulty).toBeGreaterThan(0);
  });

  it('ends the routine check with how many checks were looked at, as many as its cards', () => {
    const j = new Journey(content, worldWith(bike), { check: 'routine-check' });
    j.startFlow();
    let cards = 0;
    for (let guard = 0; guard < 40 && j.screen().kind === 'card'; guard++) {
      const s = j.screen();
      if (s.kind !== 'card') break;
      cards++;
      j.tap(s.card.buttons[0].id);
      if (j.screen().kind === 'card') j.next();
    }
    const end = j.screen();
    expect(end.kind).toBe('todo');
    expect(cards).toBeGreaterThan(1);
    expect(end.kind === 'todo' && end.looked).toBe(cards);
  });

  it('hands a diagnosis over to its tutorial with the tutorial\'s own intro, from the diagnosis', () => {
    const j = new Journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    j.startFlow();
    for (let guard = 0; guard < 20 && j.screen().kind !== 'job'; guard++) {
      const s = j.screen();
      if (s.kind !== 'card') throw new Error(`unexpected ${s.kind}`);
      // the shift test ride finds a problem; the other checks are fine
      j.tap(s.card.id === 'shift-test-ride' ? 'slow-to-bigger' : s.card.buttons[0].id);
      j.next();
    }
    j.jobDiy();
    expect(intro(j.screen())).toMatchObject({ flowKind: 'tutorial', from: 'diagnosis' });
    j.startFlow();
    expect(j.screen().kind).not.toBe('intro');
  });
});
