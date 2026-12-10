// The garage's bike page as data: a value typed in the garage keeps where it came from; which systems and parts a
// bike shows, a system's summary and the header line (src/engine/systems.ts), and where each value came from
// (core/known.ts's sourceLine, shared with "Made for your bike").
// The real bundle's systems, header and texts, with one hand-made model and component (made-up names).

import { describe, expect, it } from 'vitest';
import { decide } from '../../core/conditions.js';
import { knownBike, sourceLine, type KnownInput } from '../../core/known.js';
import { headerLine, systemsOf, systemView } from '../src/engine/systems.js';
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
    const v = view('frame', verdict({ facts: { 'bike.colour': '#c0392b', 'frame.suspension': 'rigid' } }));
    expect(v.colour).toBe('#c0392b');
    expect(v.summary).toBe('No suspension');
  });
});

describe('the header line', () => {
  it('names the bike, then its year and type; a no is left out', () => {
    expect(headerLine(c.bundle.header, strada, c)).toBe('Corvana Strada SL 3 · 2022 · Road or gravel bike');
  });

  it('says E-bike for an e-bike', () => {
    expect(headerLine(c.bundle.header, verdict({ facts: { 'bike.ebike': true } }), c)).toBe('E-bike');
  });

  it('leaves out the name when the bike is called that already, and is empty when nothing is known', () => {
    expect(headerLine(c.bundle.header, strada, c, 'corvana strada SL3')).toBe('2022 · Road or gravel bike');
    expect(headerLine(c.bundle.header, verdict({}), c)).toBe('');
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
