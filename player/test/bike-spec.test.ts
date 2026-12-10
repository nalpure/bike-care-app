// A bike added as a catalog model (`Bike.spec`, core/known.ts): what the model and its components say is known
// in every flow, so its question is never asked, and it never reaches the garage as something the flow learned.
// The real bundle plus one hand-made model and component (made-up names, in the bundle's shapes).

import { describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import type { Bike } from '../../core/garage.js';
import type { Journey } from '../../core/journey.js';
import { memoryKV, Store } from '../src/engine/store.js';
import { bundleText } from './bundle.js';
import { DATE, journey, worldWith } from './helpers.js';

const RD = 'drive.rear_derailleur_model';
const bundle = JSON.parse(bundleText);
bundle.components = [
  { id: 'velox-r11-rd', slot: RD, name: 'Velox R11', facts: { 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 } },
];
bundle.models = [
  {
    id: 'corvana-strada-sl3', brand: 'Corvana', model: 'Strada', version: 'SL 3', years: [2022],
    facts: { 'drive.gear_type': 'derailleur', 'bike.handlebar': 'drop' }, components: { [RD]: 'velox-r11-rd' },
  },
];
const c = new Content(bundle);
const spec = { model: 'corvana-strada-sl3', year: 2022 };
const shifting = { tutorial: 'adjust-rear-shifting' };

/** The fact asked on screen now, or the screen's kind. */
const asked = (j: Journey) => {
  const s = j.screen();
  return s.kind === 'question' ? s.key : s.kind;
};

describe('a bike with a catalog model', () => {
  it('a value from the model or a component is never asked', () => {
    // the shifting guide asks gear type, shifting and the barrel adjuster of a bike nothing is known about
    const j = journey(c, worldWith({ spec }), shifting);
    expect(asked(j)).toBe('drive.barrel_adjuster');
    expect(j.bikeFacts).toMatchObject({ 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', [RD]: 'Velox R11' });
  });

  it('an unknown bike named by model before the flow (world.spec) is known the same way', () => {
    const j = journey(c, worldWith(null, { spec }), shifting);
    expect(asked(j)).toBe('drive.barrel_adjuster');
  });

  it('a told fact still wins over the model', () => {
    const j = journey(c, worldWith({ spec, facts: { 'drive.shifting': 'electronic' } }), shifting);
    expect(j.bikeFacts['drive.shifting']).toBe('electronic');
  });

  it('exposes what is known at the start, with its sources', () => {
    const j = journey(c, worldWith({ spec }), shifting);
    expect(j.known.values).toMatchObject({ 'bike.brand': 'Corvana', 'bike.version': 'SL 3', 'drive.rear_speeds': 11 });
    expect(j.known.from['drive.rear_speeds']).toEqual([{ kind: 'component', slot: RD, component: 'velox-r11-rd' }]);
  });

  it('garage() returns only told facts: the keep screen offers and saves only what was answered', () => {
    const j = journey(c, worldWith({ spec, facts: { 'bike.colour': 'blue' } }), shifting);
    expect(j.garage().bike!.facts).toEqual({ 'bike.colour': 'blue' });
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    const s = j.screen();
    expect(s.kind === 'keep' && s.learned).toEqual([['drive.barrel_adjuster', 'derailleur']]);
    j.keepSave();
    expect(j.garage().bike!.facts).toEqual({ 'bike.colour': 'blue', 'drive.barrel_adjuster': 'derailleur' });
  });

  it('a new bike saved on the keep screen gets only what was answered', () => {
    const j = journey(c, worldWith(null, { spec }), shifting);
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.keepSave('Red one');
    expect(j.garage().bike!.facts).toEqual({ 'drive.barrel_adjuster': 'derailleur' });
  });

  it('a new bike saved on the keep screen keeps the catalog model it was named by', () => {
    const j = journey(c, worldWith(null, { spec }), shifting);
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    expect(j.garage().bike).toBeNull();
    j.keepSave('Red one');
    expect(j.garage().bike!.spec).toEqual(spec);
  });

  it('the store gives the new bike that catalog model, so its parts are known in the next flow', () => {
    const store = new Store(memoryKV());
    const j = journey(c, worldWith(null, { spec }), shifting);
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.keepSave('Red one');
    const b = store.apply(j.garage(), null)!;
    expect(b.spec).toEqual(spec);
    // the gear type comes from the model, so the next flow does not ask it
    expect(asked(journey(c, worldWith(b), shifting))).not.toBe('drive.gear_type');
  });

  it('a garage bike\'s catalog model is never changed by a flow', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Blue');
    const j = journey(c, worldWith(b, { spec }), shifting);
    j.answerFact('drive.gear_type', 'derailleur');
    j.keepSave();
    store.apply(j.garage(), b.id);
    expect(b.spec).toBeUndefined();
  });
});

describe('where a saved fact came from', () => {
  const old = { 'bike.colour': { date: '2026-01-01' } };

  it('what the keep screen saves is dated and names the flow; the bike\'s own sources stay', () => {
    const j = journey(c, worldWith({ facts: { 'bike.colour': 'blue' }, from: old }), shifting);
    expect(j.garage().bike!.from).toEqual(old);
    j.answerFact('drive.gear_type', 'derailleur');
    j.answerFact('drive.shifting', 'mechanical');
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.keepSave();
    const at = { date: DATE, flow: 'adjust-rear-shifting' };
    expect(j.garage().bike!.from).toEqual({ ...old, 'drive.gear_type': at, 'drive.shifting': at, 'drive.barrel_adjuster': at });
  });

  it('skipping the keep screen records no source', () => {
    const j = journey(c, worldWith({}), shifting);
    j.answerFact('drive.gear_type', 'derailleur');
    j.answerFact('drive.shifting', 'mechanical');
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.keepSkip();
    expect(j.garage().bike!.from).toEqual({});
  });

  it('a peek at saving records nothing', () => {
    const j = journey(c, worldWith({}), shifting);
    j.answerFact('drive.gear_type', 'derailleur');
    j.answerFact('drive.shifting', 'mechanical');
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.peek((x) => x.keepSave());
    expect(j.garage().bike!.from).toEqual({});
  });

  it('the store merges the sources into the bike', () => {
    const store = new Store(memoryKV());
    const b: Bike = store.addBike('Blue', { 'bike.colour': 'blue' });
    b.from = { ...old };
    const j = journey(c, worldWith(b), shifting);
    j.answerFact('drive.gear_type', 'derailleur');
    j.keepSave();
    store.apply(j.garage(), b.id);
    expect(b.from).toEqual({ ...old, 'drive.gear_type': { date: DATE, flow: 'adjust-rear-shifting' } });
  });
});
