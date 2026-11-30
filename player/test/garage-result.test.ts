// A journey works on a copy of the world it is given and says in one place, `garage()`, what the
// garage should hold after the flow so far. Reproducing a flow therefore never changes the garage.
//
// The table below was taken from the player before this change: what the store held at the end of
// each profile journey (the owner skips the keep screen, as in drive.ts).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';
import { Content } from '../../core/content.js';
import { Journey, Session } from '../../core/journey.js';
import type { Finding } from '../../core/garage.js';
import { memoryKV, Store } from '../src/engine/store.js';
import { DATE, drive, startOf, worldWith } from './drive.js';

const check = runCheck(REPO, { write: false });
const content = new Content(JSON.parse(readFileSync(join(REPO, 'build/bundle.json'), 'utf8')));
const cases = [...check.content!.profiles.values()].flatMap((p) => (p.def.journeys as any[]).map((j) => ({ id: `${p.def.id}/${j.id}`, p: p.def, j })));

/** First line of every test: a missing method fails here, by name, before any setup can fail instead. */
function needGarage(): void {
  expect(typeof (Journey.prototype as any).garage, 'Journey.garage() is missing').toBe('function');
}

/** inspection[.pos] | state | job | urgency | source | open or cleared */
const row = (f: Finding) => [f.inspection + (f.pos ? `.${f.pos}` : ''), f.state, f.job ?? '-', f.urgency ?? '-', f.source, f.cleared ? 'cleared' : 'open'].join('|');

const DIAG = 'gears-shift-badly';
const straight = (src: string) => `derailleur-alignment|straight|-|-|${src}|open`;
const clean = (src: string) => `chain-condition|clean|-|-|${src}|open`;
const slow = (state: string, src: string, end: string) => `shift-test-ride|${state}|adjust-rear-shifting|soon|${src}|${end}`;
const answers = (a: string, c: string, s: string) => ({ 'derailleur-alignment': a, 'chain-condition': c, 'shift-test-ride': s });

const EXPECTED: Record<string, { findings: string[]; done: string[]; tools: string[]; answers: Record<string, string> }> = {
  'city-derailleur-no-stand/slow-shifting-upside-down': {
    findings: [straight(DIAG), clean(DIAG), slow('slow-to-bigger', DIAG, 'cleared')],
    done: ['adjust-rear-shifting'], tools: [], answers: answers('straight', 'clean', 'slow-to-bigger'),
  },
  'city-derailleur-no-stand/bent-derailleur': {
    findings: [`derailleur-alignment|crooked|derailleur-check-at-shop|do_not_ride|${DIAG}|open`],
    done: [], tools: [], answers: { 'derailleur-alignment': 'crooked' },
  },
  'city-derailleur-no-stand/routine-check-slow-shifting': {
    findings: [straight('routine-check'), clean('routine-check'), slow('slow-to-bigger', 'routine-check', 'open')],
    done: [], tools: [], answers: answers('straight', 'clean', 'slow-to-bigger'),
  },
  'e-trekking-hub-gear/hub-gear-not-covered': { findings: [], done: [], tools: [], answers: {} },
  'road-bike-stand/chain-falls-off-on-test-ride': {
    findings: [straight(DIAG), clean(DIAG), slow('slow-to-smaller', DIAG, 'open')],
    done: [], tools: ['bike-stand'], answers: answers('straight', 'clean', 'slow-to-smaller'),
  },
  'road-bike-stand/routine-check-dirty-chain': {
    findings: [straight('routine-check'), 'chain-condition|dirty|chain-care|soon|routine-check|open', 'shift-test-ride|fine|-|-|routine-check|open'],
    done: [], tools: ['bike-stand'], answers: answers('straight', 'dirty', 'fine'),
  },
  'unknown-bike/test-rides': {
    findings: [straight(DIAG), clean(DIAG), slow('slow-to-bigger', DIAG, 'cleared')],
    done: ['adjust-rear-shifting'], tools: [], answers: answers('straight', 'clean', 'slow-to-bigger'),
  },
};

describe('a journey on a copied world', () => {
  it('has a garage() result', () => {
    needGarage();
  });

  it.each(cases.map((x) => [x.id, x] as const))('%s: neither the world nor the store changes during the flow', (_name, { p, j }) => {
    needGarage();
    // The world is built from a store the way the app does, so its bike and tools are the store's own objects.
    const store = new Store(memoryKV());
    const bike = store.addBike(p.name, p.facts ?? {});
    store.setTools(p.tools ?? []);
    const world = { bike, tools: store.data.tools, session: new Session(), date: DATE };
    const worldBefore = JSON.stringify(world);
    const storeBefore = JSON.stringify(store.data);
    const got = drive(content, p, j, () => expect(JSON.stringify(store.data)).toBe(storeBefore), world);
    expect(got.error).toBeUndefined();
    expect(JSON.stringify(world)).toBe(worldBefore);
    expect(JSON.stringify(store.data)).toBe(storeBefore);
  });

  it('has a row for every profile journey', () => {
    needGarage();
    expect(Object.keys(EXPECTED).sort()).toEqual(cases.map((x) => x.id).sort());
  });

  it.each(cases.map((x) => [x.id, x] as const))('%s: garage() holds what the store held at the end', (name, { p, j }) => {
    needGarage();
    const got = drive(content, p, j);
    expect(got.error).toBeUndefined();
    const g = got.journey.garage();
    const want = EXPECTED[name];
    // the owner skips the keep screen: the bike's facts are the ones it came with
    expect(g.bike!.facts).toEqual(p.facts ?? {});
    expect(g.bike!.findings.map(row)).toEqual(want.findings);
    for (const f of g.bike!.findings) {
      expect(f.date).toBe(DATE);
      if (f.cleared) expect(f.cleared).toBe(DATE);
    }
    expect(g.bike!.done).toEqual(Object.fromEntries(want.done.map((job) => [job, DATE])));
    expect(g.tools).toEqual(want.tools);
    expect(g.session).toEqual({ answers: want.answers, unknown: [] });
    expect(g.newBike).toBeUndefined();
  });
});

describe('Back and the garage result', () => {
  it('a finding taken back by Back leaves garage()', () => {
    needGarage();
    const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
    const j = p.journeys.find((x: any) => x.id === 'routine-check-slow-shifting');
    const journey = new Journey(content, worldWith({ facts: { ...p.facts, ...p.answers } }), startOf(j));
    const s = journey.screen();
    expect(s.kind).toBe('card');
    if (s.kind !== 'card') return;
    journey.tap(j.sees[s.card.id]);
    journey.next();
    expect(journey.garage().bike!.findings).toHaveLength(1);
    journey.back();
    expect(journey.garage().bike!.findings).toHaveLength(0);
  });

  it('a fact saved on the keep screen stays saved after Back', () => {
    needGarage();
    const LEARNED = { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.barrel_adjuster': 'derailleur' };
    const journey = new Journey(content, worldWith({ name: 'Blue' }), { tutorial: 'adjust-rear-shifting' });
    for (const [k, v] of Object.entries(LEARNED)) journey.answerFact(k, v);
    expect(journey.screen().kind).toBe('keep');
    expect(journey.garage().bike!.facts).toEqual({});
    journey.keepSave();
    expect(journey.garage().bike!.facts).toEqual(LEARNED);
    journey.back();
    // the last answer is undone for the flow, the offer is not, and the garage keeps what was saved
    const s = journey.screen();
    expect(s.kind === 'question' && s.key).toBe('drive.barrel_adjuster');
    expect(journey.garage().bike!.facts).toEqual(LEARNED);
  });

  it('tools ticked for a guide are part of the journey: Back past "Start the guide" takes them out again', () => {
    needGarage();
    const KNOWN = { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.barrel_adjuster': 'derailleur' };
    const journey = new Journey(content, worldWith({ facts: KNOWN }), { tutorial: 'adjust-rear-shifting' });
    journey.choose('hold_bike', 'stand');
    const s = journey.screen();
    expect(s.kind).toBe('tools');
    if (s.kind !== 'tools') return;
    const tool = [...s.required, ...s.oneOf.flatMap((u) => u.options), ...s.helpful][0];
    journey.toggleTool(tool);
    journey.startTutorial();
    expect(journey.garage().tools).toEqual([tool]);
    journey.back();
    expect(journey.garage().tools).toEqual([]);
  });
});
