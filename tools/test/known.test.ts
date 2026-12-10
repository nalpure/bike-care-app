// knownBike (core/known.ts): what is known about a bike from what the user told, its catalog model and the
// components in its slots. Hand-made catalog data in the bundle's shapes; the names are made up.

import { describe, expect, it } from 'vitest';
import { disagreement, knownBike, lostParts, sourceLine, type CatalogData, type Source, type SourceNames } from '../../core/known.js';

const RD = 'drive.rear_derailleur_model';
const SH = 'drive.shifter_model';
const BAR = 'cockpit.handlebar_model';

const DATA: CatalogData = {
  components: [
    { id: 'velox-r11-rd', slot: RD, name: 'Velox R11', facts: { 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 } },
    { id: 'velox-r12-rd', slot: RD, name: 'Velox R12', facts: { 'drive.shifting': 'mechanical', 'drive.rear_speeds': 12 } },
    { id: 'volta-e12-sh', slot: SH, name: 'Volta E-12 Shifter', facts: { 'drive.shifting': 'electronic', 'drive.rear_speeds': 12 } },
    { id: 'arc-drop', slot: BAR, name: 'Arc Drop', facts: { 'bike.handlebar': 'drop' } },
  ],
  models: [
    {
      id: 'corvana-strada-sl3', brand: 'Corvana', model: 'Strada', version: 'SL 3', years: [2021, 2022, 2023],
      facts: { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'bike.colour': 'black' },
      components: { [RD]: 'velox-r11-rd', [BAR]: 'arc-drop' },
      year_changes: { 2023: { facts: { 'bike.colour': 'red' }, components: { [RD]: 'velox-r12-rd' } } },
      sizes: { '56': { 'geometry.stack_mm': 560 } },
    },
    { id: 'lindholm-etour', brand: 'Lindholm', model: 'E-Tour', years: [2022], facts: { 'bike.ebike': true } },
  ],
  systems: [{ id: 'gears', parts: [{ fact: RD }, { fact: SH }] }, { id: 'cockpit', parts: [{ fact: BAR }] }],
};

const strada = (year?: number, size?: string) => ({ model: 'corvana-strada-sl3', ...(year ? { year } : {}), ...(size ? { size } : {}) });
const model = (year?: number): Source => ({ kind: 'model', model: 'corvana-strada-sl3', ...(year ? { year } : {}) });
const comp = (slot: string, component: string): Source => ({ kind: 'component', slot, component });

describe('knownBike: told facts', () => {
  it('a told fact is known, with its date and flow; a told "unknown" is not', () => {
    const k = knownBike({}, {
      facts: { 'drive.gear_type': 'derailleur', 'drive.shifting': 'unknown', 'bike.colour': 'blue' },
      from: { 'drive.gear_type': { date: '2026-12-01', flow: 'adjust-rear-shifting' } },
    });
    expect(k.values).toEqual({ 'drive.gear_type': 'derailleur', 'bike.colour': 'blue' });
    expect(k.from['drive.gear_type']).toEqual([{ kind: 'told', date: '2026-12-01', flow: 'adjust-rear-shifting' }]);
    expect(k.from['bike.colour']).toEqual([{ kind: 'told' }]);
    expect(k.open).toEqual({});
  });

  it('a bundle without models and components (today\'s) changes nothing', () => {
    const k = knownBike({}, { facts: { 'drive.gear_type': 'derailleur' }, spec: strada(2022) });
    expect(k.values).toEqual({ 'drive.gear_type': 'derailleur' });
  });

  it('a told fact wins outright over the model and its components', () => {
    const k = knownBike(DATA, { facts: { 'bike.handlebar': 'flat', 'drive.rear_speeds': 9 }, spec: strada(2022) });
    expect(k.values['bike.handlebar']).toBe('flat');
    expect(k.from['bike.handlebar']).toEqual([{ kind: 'told' }]);
    expect(k.values['drive.rear_speeds']).toBe(9);
    expect(k.open).toEqual({});
  });
});

describe('knownBike: the model', () => {
  it('gives brand, model, version, year and the model\'s facts', () => {
    const k = knownBike(DATA, { facts: {}, spec: strada(2022) });
    expect(k.values).toMatchObject({
      'bike.brand': 'Corvana', 'bike.model': 'Strada', 'bike.version': 'SL 3', 'bike.year': 2022,
      'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'bike.colour': 'black',
    });
    expect(k.from['bike.brand']).toEqual([model(2022)]);
    expect(k.from['bike.category']).toEqual([model(2022)]);
  });

  it('a model without a version gives none', () => {
    const k = knownBike(DATA, { facts: {}, spec: { model: 'lindholm-etour', year: 2022 } });
    expect(k.values).toEqual({ 'bike.brand': 'Lindholm', 'bike.model': 'E-Tour', 'bike.year': 2022, 'bike.ebike': true });
  });

  it('a model id that is not in the catalog gives nothing', () => {
    const k = knownBike(DATA, { facts: { 'bike.colour': 'blue' }, spec: { model: 'no-such-model', year: 2022 } });
    expect(k.values).toEqual({ 'bike.colour': 'blue' });
  });

  it('the year\'s changes replace facts and components', () => {
    const k = knownBike(DATA, { facts: {}, spec: strada(2023) });
    expect(k.values).toMatchObject({ 'bike.colour': 'red', [RD]: 'Velox R12', 'drive.rear_speeds': 12, 'bike.year': 2023 });
  });

  it('year not given: only what is the same in every listed year', () => {
    const k = knownBike(DATA, { facts: {}, spec: strada() });
    expect(k.values).toMatchObject({ 'bike.brand': 'Corvana', 'bike.handlebar': 'drop', [BAR]: 'Arc Drop', 'drive.gear_type': 'derailleur' });
    for (const key of ['bike.year', 'bike.colour', RD, 'drive.rear_speeds', 'drive.shifting']) expect(k.values, key).not.toHaveProperty(key);
    expect(k.from['bike.brand']).toEqual([model()]);
    expect(k.open).toEqual({});
  });

  it('a listed frame size gives its geometry; another size gives none', () => {
    const k = knownBike(DATA, { facts: {}, spec: strada(2022, '56') });
    expect(k.values['geometry.stack_mm']).toBe(560);
    expect(k.from['geometry.stack_mm']).toEqual([{ kind: 'model', model: 'corvana-strada-sl3', year: 2022, size: '56' }]);
    expect(knownBike(DATA, { facts: {}, spec: strada(2022, '58') }).values).not.toHaveProperty('geometry.stack_mm');
  });
});

describe('knownBike: components in slots', () => {
  it('a slot of the model holds its component\'s name, and the component\'s facts are known', () => {
    const k = knownBike(DATA, { facts: {}, spec: strada(2022) });
    expect(k.values[RD]).toBe('Velox R11');
    expect(k.from[RD]).toEqual([model(2022), comp(RD, 'velox-r11-rd')]);
    expect(k.values['drive.rear_speeds']).toBe(11);
    expect(k.from['drive.rear_speeds']).toEqual([comp(RD, 'velox-r11-rd')]);
  });

  it('a value given by several sources that agree lists every one', () => {
    const k = knownBike(DATA, { facts: {}, spec: strada(2022) });
    expect(k.values['bike.handlebar']).toBe('drop');
    expect(k.from['bike.handlebar']).toEqual([model(2022), comp(BAR, 'arc-drop')]);
  });

  it('a told name that matches a component of the slot (case, spaces, punctuation ignored) counts as that component', () => {
    const k = knownBike(DATA, { facts: { [RD]: 'VELOX r-12' }, spec: strada(2022) });
    expect(k.values[RD]).toBe('VELOX r-12');
    expect(k.from[RD]).toEqual([{ kind: 'told' }, comp(RD, 'velox-r12-rd')]);
    expect(k.values['drive.rear_speeds']).toBe(12);
    expect(k.from['drive.rear_speeds']).toEqual([comp(RD, 'velox-r12-rd')]);
  });

  it('a told name that matches no component replaces the model\'s component and gives no facts', () => {
    const k = knownBike(DATA, { facts: { [RD]: 'Shimano 105' }, spec: strada(2022) });
    expect(k.values[RD]).toBe('Shimano 105');
    expect(k.from[RD]).toEqual([{ kind: 'told' }]);
    expect(k.values).not.toHaveProperty('drive.rear_speeds');
    expect(k.values).not.toHaveProperty('drive.shifting');
  });

  it('a told name matches only a component of its own slot', () => {
    const k = knownBike(DATA, { facts: { [SH]: 'Velox R12' } });
    expect(k.from[SH]).toEqual([{ kind: 'told' }]);
    expect(k.values).not.toHaveProperty('drive.rear_speeds');
  });

  it('a told "unknown" in a slot drops the model\'s component: no name, no facts', () => {
    const k = knownBike(DATA, { facts: { [RD]: 'unknown' }, spec: strada(2022) });
    expect(k.values).not.toHaveProperty(RD);
    expect(k.values).not.toHaveProperty('drive.rear_speeds');
    expect(k.values).not.toHaveProperty('drive.shifting');
    expect(k.values['bike.handlebar']).toBe('drop');
  });

  it('a told "unknown" in a fact that is no slot is ignored: the model\'s value stays', () => {
    const k = knownBike(DATA, { facts: { 'bike.colour': 'unknown' }, spec: strada(2022) });
    expect(k.values['bike.colour']).toBe('black');
    expect(k.from['bike.colour']).toEqual([model(2022)]);
  });

  it('sources that disagree leave the key open, each value with its sources', () => {
    const k = knownBike(DATA, { facts: { [SH]: 'Volta E-12 Shifter' }, spec: strada(2022) });
    expect(k.values).not.toHaveProperty('drive.rear_speeds');
    expect(k.values).not.toHaveProperty('drive.shifting');
    expect(k.open['drive.rear_speeds']).toEqual([
      { value: 11, from: [comp(RD, 'velox-r11-rd')] },
      { value: 12, from: [comp(SH, 'volta-e12-sh')] },
    ]);
    expect(k.open['drive.shifting']).toEqual([
      { value: 'mechanical', from: [comp(RD, 'velox-r11-rd')] },
      { value: 'electronic', from: [comp(SH, 'volta-e12-sh')] },
    ]);
  });

  it('a told value settles a key its sources disagree on', () => {
    const k = knownBike(DATA, { facts: { [SH]: 'Volta E-12 Shifter', 'drive.rear_speeds': 12 }, spec: strada(2022) });
    expect(k.values['drive.rear_speeds']).toBe(12);
    expect(k.open).not.toHaveProperty('drive.rear_speeds');
    expect(k.open).toHaveProperty('drive.shifting');
  });

  it('is pure: same input, same result, and the input is not changed', () => {
    const bike = { facts: { [SH]: 'Volta E-12 Shifter' }, spec: strada(2022, '56') };
    const before = JSON.stringify([DATA, bike]);
    expect(knownBike(DATA, bike)).toEqual(knownBike(DATA, bike));
    expect(JSON.stringify([DATA, bike])).toBe(before);
  });
});

describe('sourceLine: where a known value came from, in words', () => {
  const names: SourceNames = {
    model: (id) => ({ 'corvana-strada-sl3': 'Corvana Strada SL 3' } as Record<string, string>)[id] ?? id,
    component: (id) => DATA.components!.find((c) => c.id === id)?.name ?? id,
    slot: (key) => ({ [RD]: 'rear derailleur', [SH]: 'shifter' } as Record<string, string>)[key] ?? key,
    flow: (id) => ({ 'adjust-rear-shifting': 'Adjust the rear gears' } as Record<string, string>)[id] ?? id,
  };
  const line = (from: Source[]) => sourceLine(from, names, '2026-12-09');

  it('a told value names the flow and the day it was told; another year adds the year', () => {
    expect(line([{ kind: 'told', date: '2026-12-03', flow: 'adjust-rear-shifting' }])).toBe('You said so in "Adjust the rear gears", 3 Dec');
    expect(line([{ kind: 'told', date: '2025-11-30', flow: 'adjust-rear-shifting' }])).toBe('You said so in "Adjust the rear gears", 30 Nov 2025');
  });

  it('a value set in the garage (typed, tapped or picked), and one stored before sources were kept', () => {
    expect(line([{ kind: 'told', date: '2026-12-03' }])).toBe('You set it here');
    expect(line([{ kind: 'told' }])).toBe('You told us earlier');
  });

  it('the bike model wins over its components; components alone are named once each', () => {
    expect(line([model(2022), comp(RD, 'velox-r11-rd')])).toBe('From the Corvana Strada SL 3 spec');
    expect(line([comp(RD, 'velox-r11-rd'), comp(SH, 'volta-e12-sh'), comp(RD, 'velox-r11-rd')])).toBe('From your Velox R11 and Volta E-12 Shifter');
  });

  it('what the user told comes first, before the model and the components', () => {
    expect(line([comp(RD, 'velox-r11-rd'), { kind: 'told', date: '2026-12-03' }])).toBe('You set it here');
  });
});

describe('disagreement: what each source says, and which parts lost', () => {
  const names: SourceNames = {
    model: () => 'Corvana Strada SL 3',
    component: (id) => DATA.components!.find((c) => c.id === id)?.name ?? id,
    slot: (key) => ({ [RD]: 'rear derailleur', [SH]: 'shifter' } as Record<string, string>)[key] ?? key,
    flow: (id) => id,
  };
  const text = (v: unknown) => (v === 'mechanical' ? 'With a cable' : 'Electronically');
  const groups = [
    { value: 'mechanical', from: [model(2022), comp(RD, 'velox-r11-rd')] },
    { value: 'electronic', from: [comp(SH, 'volta-e12-sh')] },
  ];

  it('says what each side says, in plain words; several sources on one side say it together', () => {
    const open = knownBike(DATA, { facts: { [SH]: 'Volta E-12 Shifter' }, spec: strada(2022) }).open['drive.shifting'];
    expect(disagreement(open, names, text)).toBe('What we know about your bike disagrees here: your Velox R11 rear derailleur says “With a cable”, your Volta E-12 Shifter shifter says “Electronically”.');
    expect(disagreement(groups, names, text)).toBe('What we know about your bike disagrees here: the Corvana Strada SL 3 spec and your Velox R11 rear derailleur say “With a cable”, your Volta E-12 Shifter shifter says “Electronically”.');
  });

  it('the parts that lost against an answer: each slot once, never the model, none for "unknown"', () => {
    expect(lostParts(groups, 'mechanical')).toEqual([comp(SH, 'volta-e12-sh')]);
    expect(lostParts(groups, 'electronic')).toEqual([comp(RD, 'velox-r11-rd')]);
    expect(lostParts([...groups, { value: 'other', from: [comp(SH, 'volta-e12-sh')] }], 'mechanical')).toEqual([comp(SH, 'volta-e12-sh')]);
    expect(lostParts(groups, 'unknown')).toEqual([]);
  });
});
