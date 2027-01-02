// The garage's bike page as data: a value typed in the garage keeps where it came from; which systems and parts a
// bike shows, which can be added and taken away, a system's summary, the line under the name, how a value is answered (src/engine/systems.ts), and where each value came from
// (core/known.ts's sourceLine, shared with "Made for your bike").
// The real bundle's systems, header and texts, with one hand-made model and component (made-up names).

import { describe, expect, it } from 'vitest';
import { decide } from '../../core/conditions.js';
import { knownBike, sourceLine, type KnownInput } from '../../core/known.js';
import { aboutLine, addChoice, addable, answerParts, answerWay, geometryNote, headerSystem, knownShare, measuresSystem, shareText, systemsOf, systemView } from '../src/engine/systems.js';
import { memoryKV, Store, today } from '../src/engine/store.js';
import { content as c } from './bundle.js';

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

const RD = 'drive.rear_derailleur_model';
const catalog = {
  systems: c.bundle.systems,
  components: [{ id: 'velox-r11-rd', slot: RD, name: 'Velox R11', facts: { 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 } }],
  models: [{
    id: 'corvana-strada-sl3', brand: 'Corvana', model: 'Strada', version: 'SL 3', years: [2022],
    facts: { 'drive.gear_type': 'derailleur', 'bike.category': 'road_gravel', 'bike.ebike': false }, components: { [RD]: 'velox-r11-rd' },
  }],
};
const verdict = (bike: Partial<KnownInput>) => knownBike(catalog, { facts: {}, ...bike });
const strada = verdict({ spec: { model: 'corvana-strada-sl3', year: 2022 } });
const system = (id: string) => c.bundle.systems.find((s: any) => s.id === id);
const view = (id: string, known = strada) => systemView(system(id), known, decide, c);
const ids = (known: ReturnType<typeof verdict>) => systemsOf(c.bundle.systems, known, decide).map((s) => s.id);

describe('the systems a bike shows', () => {
  it('shows the E-system only when the bike is known to be an e-bike', () => {
    expect(ids(verdict({}))).not.toContain('esystem');
    expect(ids(verdict({ facts: { 'bike.ebike': false } }))).not.toContain('esystem');
    expect(ids(verdict({ facts: { 'bike.ebike': true } }))).toContain('esystem');
    expect(ids(verdict({}))).toEqual(['frame', 'cockpit', 'gears', 'brakes', 'wheels']);
  });

  it('hides a part the known values rule out, never one whose value is not known', () => {
    const parts = (facts: Record<string, string>) => view('gears', verdict({ facts })).parts.map((p) => p.key);
    expect(parts({})).toEqual(expect.arrayContaining([RD, 'drive.hub_gear_model']));
    expect(parts({ 'drive.gear_type': 'hub_gear' })).not.toContain(RD);
    expect(parts({ 'drive.gear_type': 'hub_gear' })).toContain('drive.hub_gear_model');
  });
});

const shown = (id: string, facts: Record<string, string | boolean>) => view(id, verdict({ facts })).parts.map((p) => p.key);
const offers = (known: ReturnType<typeof verdict>) => addable(c.bundle.systems, known, decide).map((s: any) => s.id);

describe('systems only some bikes have', () => {
  it('suspension shows only on a bike known to have it', () => {
    expect(ids(verdict({}))).not.toContain('suspension');
    expect(ids(verdict({ facts: { 'frame.suspension': 'rigid' } }))).not.toContain('suspension');
    for (const v of ['front', 'full']) expect(ids(verdict({ facts: { 'frame.suspension': v } }))).toContain('suspension');
  });

  it('a bike is offered what it lacks, and nothing once it has all', () => {
    expect(offers(verdict({}))).toEqual(['esystem', 'suspension']);
    expect(offers(strada)).toEqual(['esystem', 'suspension']);
    expect(offers(verdict({ facts: { 'bike.ebike': true } }))).toEqual(['suspension']);
    expect(offers(verdict({ facts: { 'bike.ebike': true, 'frame.suspension': 'full' } }))).toEqual([]);
  });

  it('says which value adds a system: one is set at once, of several the user is asked', () => {
    expect(addChoice(system('esystem'))).toEqual({ fact: 'bike.ebike', values: [true] });
    expect(addChoice(system('suspension'))).toEqual({ fact: 'frame.suspension', values: ['front', 'full'] });
  });

  it('the fork is a part of the suspension when there is one, else of the frame, never of both', () => {
    const fork = 'frame.fork_model';
    for (const facts of [{}, { 'frame.suspension': 'rigid' }, { 'frame.suspension': 'front' }, { 'frame.suspension': 'full' }] as Array<Record<string, string>>) {
      const sprung = ids(verdict({ facts })).includes('suspension');
      expect(shown('frame', facts).includes(fork), JSON.stringify(facts)).toBe(!sprung);
      if (sprung) expect(shown('suspension', facts)).toContain(fork);
    }
    expect(shown('suspension', { 'frame.suspension': 'front' })).not.toContain('frame.shock_model');
    expect(shown('suspension', { 'frame.suspension': 'full' })).toContain('frame.shock_model');
  });

  it('taking a system away overrides the catalog, and keeps the names that were typed', () => {
    const model = { ...catalog.models[0], id: 'e-tour', facts: { 'bike.ebike': true, 'frame.suspension': 'front' } };
    const own = knownBike({ ...catalog, models: [model] }, { facts: {}, spec: { model: 'e-tour', year: 2022 } });
    expect(ids(own)).toEqual(expect.arrayContaining(['esystem', 'suspension']));
    const facts: Record<string, string | boolean> = { 'esystem.battery_model': 'My battery', 'frame.fork_model': 'My fork' };
    for (const id of ['esystem', 'suspension']) facts[addChoice(system(id)).fact] = system(id).add.without;
    const without = knownBike({ ...catalog, models: [model] }, { facts, spec: { model: 'e-tour', year: 2022 } });
    expect(ids(without)).toEqual(['frame', 'cockpit', 'gears', 'brakes', 'wheels']);
    expect(offers(without)).toEqual(['esystem', 'suspension']);
    expect(without.values).toMatchObject({ 'esystem.battery_model': 'My battery', 'frame.fork_model': 'My fork' });
  });

  it('bikes stored before these systems could be added show them at once, with every fact kept', () => {
    const facts = { 'bike.category': 'trekking_city', 'bike.version': 'SL 3', 'bike.ebike': true, 'esystem.motor': 'hub', 'frame.suspension': 'front', 'frame.fork_travel_mm': 80, 'frame.fork_model': 'My fork' };
    const kv = memoryKV();
    kv.set('bike-app/v2', JSON.stringify({ version: 2, tools: [], notes: [], noticeSeen: true, textOnly: false, bikes: [
      { id: 'old', name: 'Old', facts, findings: [], added: '2026-12-01', done: {} },
      { id: 'plain', name: 'Plain', facts: { 'bike.ebike': false, 'frame.suspension': 'rigid', 'frame.fork_model': 'Steel' }, findings: [], added: '2026-12-01', done: {} },
    ] }));
    const [old, plain] = new Store(kv).garage();
    expect(old.facts).toEqual(facts);
    expect(ids(verdict(old))).toEqual(['frame', 'cockpit', 'gears', 'brakes', 'wheels', 'esystem', 'suspension']);
    expect(ids(verdict(plain))).toEqual(['frame', 'cockpit', 'gears', 'brakes', 'wheels']);
    expect(shown('frame', plain.facts as Record<string, string>)).toEqual(['frame.fork_model']);
  });
});

describe('the frame', () => {
  it('says which bike it is, then its colour; type, version and e-bike are on no page', () => {
    expect(system('frame').values).toEqual(['bike.brand', 'bike.model', 'bike.year', 'bike.colour']);
    const all = c.bundle.systems.flatMap((s: any) => [...s.values, ...s.parts.map((p: any) => p.fact)]);
    for (const k of ['bike.category', 'bike.version', 'bike.ebike']) expect(all).not.toContain(k);
  });
  it('is what the line under the name opens, and where the measures have their row', () => {
    expect(headerSystem(c.bundle.systems, c.bundle.header)).toBe('frame');
    expect(measuresSystem(c.bundle.systems)).toBe('frame');
    expect(system('frame').measures_after).toBe('bike.year');
  });
});

describe("a system's summary", () => {
  it('lists the known values and part names, from the model and its components', () => {
    expect(view('gears').summary).toBe('Chain and derailleur · With a cable · Rear speeds 11 · Velox R11');
  });

  it('names parts that share a name once (a groupset names several parts alike)', () => {
    const known = verdict({ spec: { model: 'corvana-strada-sl3', year: 2022 }, facts: { 'drive.shifter_model': 'Velox R11', 'drive.chain_model': 'Velox R11' } });
    expect(view('gears', known).summary).toBe('Chain and derailleur · With a cable · Rear speeds 11 · Velox R11');
  });

  it('is empty when nothing is known, and never says so', () => {
    expect(view('brakes').summary).toBe('');
    expect(view('gears', verdict({})).summary).toBe('');
  });

  it('lists the known values first, then the rest in the system order', () => {
    const v = view('gears');
    expect(v.values.map((x) => [x.key, x.known])).toEqual([
      ['drive.gear_type', true], ['drive.shifting', true], ['drive.rear_speeds', true], ['drive.barrel_adjuster', false],
    ]);
    expect(v.parts.find((p) => p.key === RD)?.known).toBe(true);
    expect(v.parts.find((p) => p.key === 'drive.chain_model')?.known).toBe(false);
  });

  it('gives a colour as a swatch, not as text', () => {
    const v = view('frame', verdict({ facts: { 'bike.colour': '#c0392b', 'frame.fork_model': 'Steel' } }));
    expect(v.colour).toBe('#c0392b');
    expect(v.summary).toBe('Steel');
  });
});

describe('the line under the name', () => {
  const line = (known: ReturnType<typeof verdict>) => aboutLine(c.bundle.header, known, c);

  it('says brand, model and year, as far as they are known, and no version', () => {
    expect(line(strada)).toBe('Corvana Strada, 2022');
    expect(line(verdict({ facts: { 'bike.brand': 'Corvana' } }))).toBe('Corvana');
    expect(line(verdict({ facts: { 'bike.year': 2019 } }))).toBe('2019');
  });

  it('asks for brand, model and year while none of them is known', () => {
    expect(line(verdict({}))).toBe('Add brand, model and year');
    expect(line(verdict({ facts: { 'drive.shifting': 'mechanical', 'bike.version': 'SL 3', 'bike.ebike': true } }))).toBe('Add brand, model and year');
  });
});

describe('how much of a system is known', () => {
  const share = (id: string, known = strada) => knownShare(c.bundle.systems.find((s: any) => s.id === id).values, known);
  it('counts its answers, not the names of its parts', () => {
    expect(share('gears')).toEqual({ known: 3, of: 4 });
    expect(share('gears', verdict({ facts: { 'drive.chain_model': 'X' } }))).toEqual({ known: 0, of: 4 });
  });
});

describe('a share in words', () => {
  it('says "All known" once nothing is missing', () => {
    expect(shareText({ known: 10, of: 10 })).toBe('All known');
    expect(shareText({ known: 3, of: 10 })).toBe('3 of 10 known');
  });
});

describe('how a value is answered', () => {
  const how = (key: string) => answerWay(c.fact(key), c.factValues(key), c);
  it('by its answers, as numbers side by side, by a typed number or a typed text', () => {
    expect(how('drive.gear_type')).toEqual({ way: 'list', values: c.factValues('drive.gear_type') });
    expect(how('bike.ebike').way).toBe('list');
    expect(how('geometry.wheel_bsd_mm').way).toBe('list');
    expect(how('drive.rear_speeds')).toEqual({ way: 'numbers', values: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13] });
    expect(how('bike.year').way).toBe('number');
    expect(how('geometry.stack_mm').way).toBe('number');
    expect(how('bike.brand').way).toBe('text');
  });
  it('an answer with a remark in brackets is split, so a row shows the short part', () => {
    expect(answerParts('27.5 inch, 650B (584 mm)')).toEqual(['27.5 inch, 650B', '584 mm']);
    expect(answerParts('Tubeless')).toEqual(['Tubeless', '']);
  });
});

describe('what Geometry says about its picture', () => {
  it('nothing when every number is drawn, else what is estimated, or that the closest bike is shown and why', () => {
    expect(geometryNote('typed', 0)).toBe('');
    for (const missing of [0, 3]) {
      expect(geometryNote('closest', missing)).toBe('The app cannot draw this bike exactly. The picture shows the closest one.');
      expect(geometryNote('contradiction', missing)).toBe('These numbers do not fit together. Check them for a typo. The picture shows the closest bike.');
    }
    expect(geometryNote('typed', 3)).toBe('The picture estimates the measures you have not added.');
    expect(geometryNote('typed', 1)).toBe('The picture estimates the measure you have not added.');
  });
  it('names the numbers no bike has, also without a picture', () => {
    expect(geometryNote('contradiction', 3, ['Reach'])).toBe('Reach is outside what bikes have. Check it for a typo. The picture shows the closest bike.');
    expect(geometryNote('contradiction', 0, ['Reach', 'Stack', 'Wheelbase'])).toBe('Reach, Stack and Wheelbase are outside what bikes have. Check them for a typo. The picture shows the closest bike.');
    expect(geometryNote(undefined, 3, ['Reach'])).toBe('Reach is outside what bikes have. Check it for a typo.');
    expect(geometryNote(undefined, 3)).toBe('');
  });
});

describe('where a value came from', () => {
  const names = {
    flow: (id: string) => (id === 'adjust-rear-shifting' ? 'Adjust the rear gears' : id),
    model: (id: string) => (id === 'corvana-strada-sl3' ? 'Corvana Strada SL 3' : id),
    component: (id: string) => (id === 'velox-r11-rd' ? 'Velox R11' : id),
    slot: (key: string) => key,
  };
  const line = (key: string, known = strada) => sourceLine(known.from[key] ?? [], names, '2026-12-09');

  it('names the flow and the day of an answer', () => {
    const k = verdict({ facts: { 'drive.shifting': 'mechanical' }, from: { 'drive.shifting': { date: '2026-12-03', flow: 'adjust-rear-shifting' } } });
    expect(line('drive.shifting', k)).toBe('You said so in "Adjust the rear gears", 3 Dec');
  });

  it('adds the year of a day in another year', () => {
    const k = verdict({ facts: { 'drive.shifting': 'mechanical' }, from: { 'drive.shifting': { date: '2025-11-30', flow: 'adjust-rear-shifting' } } });
    expect(line('drive.shifting', k)).toBe('You said so in "Adjust the rear gears", 30 Nov 2025');
  });

  it('says a value set in the garage was set here, and one stored before sources were kept was told earlier', () => {
    expect(line('wheels.valve', verdict({ facts: { 'wheels.valve': 'presta' }, from: { 'wheels.valve': { date: '2026-12-03' } } }))).toBe('You set it here');
    expect(line('wheels.valve', verdict({ facts: { 'wheels.valve': 'presta' } }))).toBe('You told us earlier');
  });

  it("names the model's spec, and a component", () => {
    expect(line('drive.gear_type')).toBe('From the Corvana Strada SL 3 spec');
    expect(line(RD)).toBe('From the Corvana Strada SL 3 spec');
    expect(line('drive.shifting')).toBe('From your Velox R11');
  });

  it('is empty for a value not known', () => {
    expect(line('drive.barrel_adjuster')).toBe('');
  });
});
