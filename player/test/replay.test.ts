// A journey records its actions, and replaying the recording on a fresh journey leads to the very same
// state: the link of any state of any flow (see "Bikes and flows" in src/engine/CLAUDE.md).
//
// A second journey is kept beside the live one and gets every action the owner takes; after each one the
// two are compared. The live journey settles after each action the way the UI does (it renders), so the
// replay must settle the same way.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';
import { Content } from '../src/engine/content.js';
import { Journey, type World } from '../src/engine/journey.js';
import { drive, startOf, worldOf, type Driven } from './drive.js';

const check = runCheck(REPO, { write: false });
const content = new Content(JSON.parse(readFileSync(join(REPO, 'build/bundle.json'), 'utf8')));

/** What a user sees and the app reads: the same on both journeys, or the replay is not exact. */
const state = (j: Journey) => JSON.stringify([j.screen(), j.canBack, j.context(), j.minutes, j.garage()]);

/** Drives a journey with a second one beside it, and compares both after every action. Returns the live drive and the number of actions. */
function driveBeside(p: any, j: any, world: World): { driven: Driven; actions: number } {
  expect(Journey.replay).toBeTypeOf('function');
  const beside = new Journey(content, world, startOf(j));
  let actions = 0;
  const driven = drive(content, p, j, undefined, world, (live, name, args) => {
    (beside as any)[name](...args);
    actions++;
    expect(`${p.id}/${j.id} after ${name}: ${state(beside)}`).toBe(`${p.id}/${j.id} after ${name}: ${state(live)}`);
  });
  expect(driven.error).toBeUndefined();
  expect(beside.recording()).toEqual(driven.journey.recording());
  return { driven, actions };
}

/** The link: the recording through JSON, as it would be written into a URL. */
const linked = (j: Journey) => JSON.parse(JSON.stringify(j.recording()));

describe('replaying a recorded journey', () => {
  const cases = [...check.content!.profiles.values()].flatMap((p) => (p.def.journeys as any[]).map((j) => ({ p: p.def, j })));

  it.each(cases.map((x) => [`${x.p.id}/${x.j.id}`, x] as const))('%s: a second journey beside the live one, and the replay at the end', (_name, { p, j }) => {
    const { driven, actions } = driveBeside(p, j, worldOf(p));
    expect(actions).toBeGreaterThan(0);
    const rec = linked(driven.journey);
    expect(rec.log).toHaveLength(actions);
    const rep = Journey.replay(content, rec);
    expect(rep.error).toBeUndefined();
    expect(state(rep.journey)).toBe(state(driven.journey));
    expect(rep.journey.recording()).toEqual(rec);
  });

  it('a flow that starts from a sitting with answers in it (the routine check, then a diagnosis) replays the same', () => {
    const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
    const routine = driveBeside(p, p.journeys.find((x: any) => x.id === 'routine-check-slow-shifting'), worldOf(p));
    const g = routine.driven.journey.garage();
    expect(Object.keys(g.session.answers).length).toBeGreaterThan(0);
    const first = worldOf(p);
    const world: World = { ...first, bike: { ...first.bike!, ...g.bike! }, tools: g.tools, session: g.session };
    const second = driveBeside(p, p.journeys.find((x: any) => x.id === 'slow-shifting-upside-down'), world);
    const rec = linked(second.driven.journey);
    // The recording keeps the world it started from, answers included.
    expect(rec.world.session.answers).toEqual(g.session.answers);
    const rep = Journey.replay(content, rec);
    expect(rep.error).toBeUndefined();
    expect(state(rep.journey)).toBe(state(second.driven.journey));
  });

  it('an action that does not fit the content stops the replay at the last good state, with an error', () => {
    expect(Journey.replay).toBeTypeOf('function');
    const p = check.content!.profiles.get('road-bike-stand')!.def;
    const j = p.journeys[0];
    const rec = linked(drive(content, p, j).journey);
    const good = rec.log.findIndex((a: any[]) => a[0] === 'tap');
    expect(good).toBeGreaterThan(0);
    // A link made with other content: the button is not on the card.
    const missingButton = { ...rec, log: rec.log.map((a: any[], i: number) => (i === good ? ['tap', 'no-such-button'] : a)) };
    // A link made with other content: the fact is not asked for.
    const missingFact = { ...rec, log: [['answerFact', 'no-such-fact', 'x'], ...rec.log] };
    for (const bad of [missingButton, missingFact]) {
      const rep = Journey.replay(content, bad);
      expect(rep.error).toBeDefined();
      const at = bad === missingFact ? 0 : good;
      expect(rep.journey.recording().log).toEqual(bad.log.slice(0, at));
      expect(rep.journey.screen().kind).not.toBe('closed');
    }
  });
});
