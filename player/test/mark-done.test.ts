// A guide does not mark its job done by itself: at the end the app asks, and only a yes (`markDone`) clears
// the to-do and writes the date. After a guide started from a diagnosis, "Did it fix it?" is that ask
// (owner, 2026-11-29; "How a flow runs" in docs/architecture/content-model.md).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';
import { Content } from '../src/engine/content.js';
import { Journey } from '../src/engine/journey.js';
import { DATE, drive } from './drive.js';

const check = runCheck(REPO, { write: false });
const bundle = JSON.parse(readFileSync(join(REPO, 'build/bundle.json'), 'utf8'));
const content = new Content(bundle);
const JOB = 'adjust-rear-shifting';

/** First line of every test: a missing method fails here, by name, before any setup can fail instead. */
function needMarkDone(): void {
  expect(typeof (Journey.prototype as any).markDone, 'Journey.markDone() is missing').toBe('function');
}

/**
 * The journey of the profile's diagnosis flow on the guide's "done" screen, nothing confirmed yet.
 * With `askFixed` the diagnosis gets a check after the shift test, so the guide it ends in is asked about.
 */
function atDone(askFixed: boolean): Journey {
  const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
  const j = p.journeys.find((x: any) => x.id === 'slow-shifting-upside-down');
  const b = JSON.parse(JSON.stringify(bundle));
  if (askFixed) {
    const d = b.diagnoses.find((x: any) => x.id === 'gears-shift-badly');
    d.checks = [d.checks[0], d.checks[2], d.checks[1]]; // alignment, shift test, chain: the hit is not the last check
  }
  const c = new Content(b);
  let rec: any;
  drive(c, p, j, (journey) => {
    if (!rec && journey.screen().kind === 'done') rec = JSON.parse(JSON.stringify(journey.recording()));
  });
  expect(rec, 'the journey never reached the done screen').toBeDefined();
  const rep = Journey.replay(c, rec);
  expect(rep.error).toBeUndefined();
  return rep.journey;
}

const open = (j: Journey) => j.garage().bike!.findings.filter((f) => f.job === JOB && !f.cleared).length;

describe('marking a job done', () => {
  it('passing the last card leaves the to-do open and nothing done', () => {
    needMarkDone();
    const j = atDone(false);
    const s = j.screen();
    expect(s.kind).toBe('done');
    if (s.kind !== 'done') return;
    expect(s.job).toBe(JOB);
    expect(s.marked).toBe(false);
    expect(open(j)).toBe(1);
    expect(j.garage().bike!.done).toEqual({});
  });

  it('markDone clears the to-do and sets the date, once', () => {
    needMarkDone();
    const j = atDone(false);
    j.markDone();
    expect(open(j)).toBe(0);
    expect(j.garage().bike!.done).toEqual({ [JOB]: DATE });
    const s = j.screen();
    expect(s.kind === 'done' && s.marked).toBe(true);
    j.markDone();
    j.back(); // one Back undoes the one mark; the second call took no snapshot
    expect(j.garage().bike!.done).toEqual({});
  });

  it('Back after markDone gives the to-do and the empty date back', () => {
    needMarkDone();
    const j = atDone(false);
    j.markDone();
    j.back();
    expect(open(j)).toBe(1);
    expect(j.garage().bike!.done).toEqual({});
    const s = j.screen();
    expect(s.kind === 'done' && s.marked).toBe(false);
  });

  it('a recording with markDone replays to the same garage', () => {
    needMarkDone();
    const j = atDone(false);
    j.markDone();
    const rep = Journey.replay(content, JSON.parse(JSON.stringify(j.recording())));
    expect(rep.error).toBeUndefined();
    expect(rep.journey.garage()).toEqual(j.garage());
  });

  it('after a diagnosis with checks left, the guide asks "Did it fix it?"; "No" marks nothing, "Yes" marks it', () => {
    needMarkDone();
    const no = atDone(true);
    const s = no.screen();
    expect(s.kind === 'done' && s.askFixed).toBe(true);
    no.notFixed();
    expect(no.garage().bike!.done).toEqual({});
    expect(open(no)).toBe(1);
    const yes = atDone(true);
    yes.markDone();
    expect(yes.garage().bike!.done).toEqual({ [JOB]: DATE });
    expect(open(yes)).toBe(0);
  });
});
