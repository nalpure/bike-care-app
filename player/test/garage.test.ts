// The garage: test bikes from the bundle, the complete-bike lookup stub, number ranges, and the
// offer to keep what a flow learned (on a garage bike or as a new one).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNKNOWN } from '../../core/conditions.js';
import { bikeTitle, fitProblem, fittingValue, numberProblem } from '../src/engine/bikes.js';
import { bikeStatus, serviceItems } from '../src/engine/service.js';
import { Journey } from '../../core/journey.js';
import { memoryKV, Store, today } from '../src/engine/store.js';
import { content } from './bundle.js';
import { journey, worldWith } from './helpers.js';

const c = content;
const demos = c.bundle.demo_bikes;
const shifting = { tutorial: 'adjust-rear-shifting' };

/** Answers the three questions the shifting guide asks a bike nothing is known about (the barrel's last, with 3D). */
function answerShifting(j: Journey, gear: string = 'derailleur'): void {
  let s = j.screen();
  expect(s.kind === 'question' && s.key).toBe('drive.gear_type');
  j.answerFact('drive.gear_type', gear);
  s = j.screen();
  expect(s.kind === 'question' && s.key).toBe('drive.shifting');
  j.answerFact('drive.shifting', 'mechanical');
  s = j.screen();
  expect(s.kind === 'question' && s.key).toBe('drive.barrel_adjuster');
  j.answerFact('drive.barrel_adjuster', 'derailleur');
}

const LEARNED = { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.barrel_adjuster': 'derailleur' };

describe('store', () => {
  it('fills the garage with the test bikes, and a reset brings them back', () => {
    const kv = memoryKV();
    const store = new Store(kv, demos);
    expect(store.garage().map((b) => b.name)).toEqual(demos.map((d) => d.name));
    store.removeBike(demos[0].id);
    store.addBike('Mine');
    expect(new Store(kv, demos).garage().map((b) => b.name)).toEqual([...demos.slice(1).map((d) => d.name), 'Mine']);
    store.reset();
    expect(new Store(kv, demos).garage().map((b) => b.id)).toEqual(demos.map((d) => d.id));
  });

  it('starts fresh over data of the old version', () => {
    const kv = memoryKV();
    kv.set('bike-app/v1', JSON.stringify({ version: 1, bikes: [{ id: 'unknown', name: 'Unknown bike', facts: {}, findings: [] }], current: 'unknown' }));
    expect(new Store(kv, demos).garage()).toHaveLength(demos.length);
  });

  it('moves a stored series (bike.line) into the model, and the old model into the version', () => {
    const kv = memoryKV();
    const bike = (id: string, facts: Record<string, string>) => ({ id, name: id, facts, findings: [], added: '2026-12-01', done: {} });
    kv.set('bike-app/v2', JSON.stringify({
      version: 2, tools: [], notes: [], noticeSeen: true, textOnly: false,
      bikes: [
        bike('old', { 'bike.brand': 'Corvana', 'bike.line': 'Strada', 'bike.model': 'SL 3' }),
        bike('line-only', { 'bike.brand': 'Corvana', 'bike.line': 'Strada' }),
        bike('new', { 'bike.brand': 'Corvana', 'bike.model': 'Strada', 'bike.version': 'SL 3' }),
      ],
    }));
    const facts = new Store(kv, demos).garage().map((b) => b.facts);
    expect(facts).toEqual([
      { 'bike.brand': 'Corvana', 'bike.model': 'Strada', 'bike.version': 'SL 3' },
      { 'bike.brand': 'Corvana', 'bike.model': 'Strada' },
      { 'bike.brand': 'Corvana', 'bike.model': 'Strada', 'bike.version': 'SL 3' },
    ]);
  });
});

describe('today', () => {
  afterEach(() => vi.useRealTimers());
  it("is the user's own day, also late at night and early in the morning", () => {
    vi.useFakeTimers();
    for (const hour of [0, 12, 23]) {
      vi.setSystemTime(new Date(2026, 4, 9, hour, 30));
      expect(today(), `at ${hour}:30`).toBe('2026-05-09');
    }
  });
});

describe('a bike\'s name', () => {
  it('names a bike brand, model, version', () => {
    expect(bikeTitle({ 'bike.brand': 'Corvana', 'bike.model': 'Strada', 'bike.version': 'SL 3', 'bike.year': 2020 })).toBe('Corvana Strada SL 3');
    expect(bikeTitle({ 'bike.brand': 'Brightwater', 'bike.model': 'City' })).toBe('Brightwater City');
  });
});

describe('number facts', () => {
  it('refuses values outside the fact range, with the reason', () => {
    expect(numberProblem(c.fact('geometry.stack_mm'), 400)).toBe('Must be between 450 and 720 mm.');
    expect(numberProblem(c.fact('geometry.head_angle_deg'), 80)).toBe('Must be between 62 and 76°.');
    expect(numberProblem(c.fact('geometry.stack_mm'), 560)).toBeNull();
    expect(numberProblem(c.fact('geometry.wheel_bsd_mm'), 600)).toMatch(/^Choose one of 559, 584, 622/);
  });
});

describe('geometry fit', () => {
  const road = demos.find((d) => d.id === 'road-bike-stand')!.facts;
  const lab = (k: string) => k;
  it('accepts the test bike as it is', () => {
    for (const [k, v] of Object.entries(road)) if (k.startsWith('geometry.')) expect(fitProblem(road, k, Number(v), lab)).toBeNull();
  });
  it('refuses a reach about as long as the top tube, and a wheelbase barely longer than the chainstay', () => {
    expect(fitProblem(road, 'geometry.reach_mm', 520, lab)).toMatch(/top_tube_mm must be clearly longer than geometry.reach_mm/);
    expect(fitProblem({ 'geometry.chainstay_mm': 520 }, 'geometry.wheelbase_mm', 900, lab)).toMatch(/wheelbase_mm must be clearly longer/);
    expect(fitProblem({}, 'geometry.reach_mm', 520, lab)).toBeNull();
  });
  it('a slider stops at the last number that fits the others, and goes anywhere while they are not known', () => {
    const near = { 'geometry.top_tube_mm': 500, 'geometry.reach_mm': 380 };
    expect(fittingValue(near, 'geometry.reach_mm', 440)).toBe(440);
    expect(fittingValue(near, 'geometry.reach_mm', 480)).toBe(450);
    expect(fittingValue({ 'geometry.reach_mm': 470 }, 'geometry.top_tube_mm', 480)).toBe(520);
    expect(fittingValue({}, 'geometry.reach_mm', 520)).toBe(520);
    expect(fittingValue(near, 'geometry.head_angle_deg', 70.5)).toBe(70.5);
  });
});

/** Every service job done on the last day of December: at the end of January its clock shows one month's km. */
const DONE = { 'chain-care': ['2025-12-31'], 'adjust-rear-shifting': ['2025-12-31'] };
const pace = (km: number) => ({ pace: [{ from: '2026-01-01', km }] });

describe('service lights', () => {
  const jobs = [...c.ix.jobs.values()];
  const bike = (extra: object = {}) => ({ id: 'x', name: 'X', facts: {}, findings: [], added: '2026-01-01', done: DONE, ...extra }) as any;
  const item = (b: any, job = 'chain-care', day = '2026-01-31') => serviceItems(b, jobs, day).find((i) => i.job === job)!;
  const light = (b: any) => item(b).light;
  it('is not known until the distance per month is given and the job was done once', () => {
    expect(light(bike())).toBe('unknown');
    expect(light(bike({ ...pace(300), done: {} }))).toBe('unknown');
  });
  it('is green below 75 %, yellow from 75 %, red from 100 % of the interval (chain-care: 300 km)', () => {
    expect(light(bike(pace(224)))).toBe('green');
    expect(light(bike(pace(225)))).toBe('yellow');
    expect(light(bike(pace(299)))).toBe('yellow');
    expect(light(bike(pace(300)))).toBe('red');
  });
  it('an item says when the job was last done, its km since and the weeks left', () => {
    expect(item(bike(pace(150)))).toMatchObject({ last: '2025-12-31', km: 150, interval: 300 });
    expect(item(bike(pace(150))).weeks).toBeCloseTo(4.35, 1);
    const never = item(bike({ ...pace(150), done: {} }));
    expect([never.last, never.km, never.weeks]).toEqual([undefined, undefined, undefined]);
  });
  it('findings raise the light: soon is yellow, do_not_ride is red', () => {
    const f = (urgency: string) => ({ inspection: 'i', state: 's', job: 'chain-care', urgency, source: 't', date: '2026-01-02' });
    expect(light(bike({ ...pace(5), findings: [f('soon')] }))).toBe('yellow');
    expect(light(bike({ ...pace(5), findings: [f('do_not_ride')] }))).toBe('red');
    expect(light(bike({ ...pace(5), findings: [{ ...f('soon'), cleared: '2026-01-03' }] }))).toBe('green');
  });
});

describe('the service light of a bike in the garage list', () => {
  const jobs = [...c.ix.jobs.values()];
  // chain-care is due every 300 km, adjust-rear-shifting every 1500 km
  const status = (extra: object = {}, js: any[] = jobs) =>
    bikeStatus({ id: 'x', name: 'X', facts: {}, findings: [], added: '2026-01-01', done: DONE, ...extra } as any, js, '2026-01-31');
  const f = (urgency?: string, job: string | undefined = 'chain-care') => ({ inspection: 'i', state: 's', job, urgency, source: 't', date: '2026-01-02' });

  it('is the worst of its jobs', () => {
    expect(status(pace(200))).toBe('none');
    expect(status(pace(225))).toBe('soon');
    expect(status(pace(300))).toBe('due');
  });
  it('is never green without the km per month, also when one job is green by its to-do item', () => {
    expect(status()).toBe('unknown');
    expect(status({ findings: [f(undefined, 'derailleur-check-at-shop')] })).toBe('unknown');
  });
  it('is never green while one job was never done, but one that is due shows', () => {
    const done = { 'chain-care': DONE['chain-care'] };
    expect(status({ ...pace(200), done })).toBe('unknown');
    expect(status({ ...pace(200), done, findings: [f(undefined, 'adjust-rear-shifting')] })).toBe('unknown');
    expect(status({ ...pace(225), done })).toBe('soon');
    expect(status({ ...pace(300), done })).toBe('due');
  });
  it('shows a finding also without the km per month', () => {
    expect(status({ findings: [f('soon')] })).toBe('soon');
  });
  it('do not ride stands above everything, until the finding is cleared', () => {
    expect(status({ findings: [f('do_not_ride')] })).toBe('stop');
    expect(status({ ...pace(300), findings: [f('soon'), f('do_not_ride')] })).toBe('stop');
    // a finding that leads to a diagnosis has no job
    expect(status({ ...pace(5), findings: [{ ...f('do_not_ride'), job: undefined }] })).toBe('stop');
    expect(status({ ...pace(5), findings: [{ ...f('do_not_ride'), cleared: '2026-01-03' }] })).toBe('none');
  });
  it('without any service job: nothing due only when the km per month are known', () => {
    expect(status(pace(0), [])).toBe('none');
    expect(status({}, [])).toBe('unknown');
  });
});

describe('keeping what a flow learned', () => {
  /** The app writes the journey's garage result into the store after each move. */
  const write = (store: Store, j: Journey, b: { id: string } | null) => store.apply(j.garage(), b?.id ?? null);

  it('a garage bike gets the answers only when the user saves them', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Blue');
    const j = journey(c, worldWith(b), shifting);
    answerShifting(j);
    write(store, j, b);
    expect(b.facts).toEqual({});
    const s = j.screen();
    expect(s.kind).toBe('keep');
    if (s.kind !== 'keep') return;
    expect(s.bike).toBe('Blue');
    expect(s.learned.map(([k]) => k)).toEqual(Object.keys(LEARNED));
    j.keepSave();
    write(store, j, b);
    expect(b.facts).toEqual(LEARNED);
    expect(j.screen().kind).toBe('tools');
  });

  it('skipping keeps the garage bike as it was, and the offer comes once', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Blue');
    const j = journey(c, worldWith(b), shifting);
    answerShifting(j);
    j.keepSkip();
    expect(j.screen().kind).toBe('tools');
    j.startTutorial();
    expect(j.screen().kind).not.toBe('keep');
    write(store, j, b);
    expect(b.facts).toEqual({});
  });

  it('an unknown bike becomes a garage bike with a name, keeping facts and findings', () => {
    const store = new Store(memoryKV());
    const j = journey(c, worldWith(null), shifting);
    answerShifting(j);
    const s = j.screen();
    expect(s.kind === 'keep' && s.bike).toBeNull();
    j.keepSave('   ');
    write(store, j, null);
    expect(store.garage()).toHaveLength(0);
    j.keepSave('Red one');
    const made = write(store, j, null);
    expect(store.garage().map((b) => [b.name, b.facts])).toEqual([['Red one', LEARNED]]);
    expect(made?.name).toBe('Red one');
    // later calls pass the bike's id: the bike is created once
    write(store, j, made);
    expect(store.garage()).toHaveLength(1);
  });

  it('"I\'ll check later" is never stored', () => {
    const store = new Store(memoryKV());
    const b = store.addBike('Blue');
    const j = journey(c, worldWith(b), shifting);
    j.answerFact('drive.gear_type', 'derailleur');
    j.answerFact('drive.shifting', UNKNOWN);
    const s = j.screen();
    if (s.kind === 'keep') {
      expect(s.learned.map(([k]) => k)).toEqual(['drive.gear_type']);
      j.keepSave();
    }
    write(store, j, b);
    expect('drive.shifting' in b.facts).toBe(false);
  });

  it('facts from the complete-bike form count as learned', () => {
    const road = demos.find((d) => d.id === 'road-bike-stand')!;
    const j = journey(c, worldWith(null, { preset: road.facts }), shifting);
    // the road bike's data does not say where its barrel adjuster is: that is asked first
    expect(j.screen().kind === 'question').toBe(true);
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    const s = j.screen();
    expect(s.kind).toBe('keep');
    if (s.kind === 'keep') expect(s.learned.length).toBe(Object.keys(road.facts).length + 1);
  });

  it('findings of a garage bike reach it without the offer', () => {
    const p = { facts: { 'bike.category': 'trekking_city', 'bike.ebike': false, 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical' } };
    const store = new Store(memoryKV());
    const b = store.addBike('Blue', p.facts);
    const j = journey(c, worldWith(b), { check: c.routineCheck().id });
    for (let i = 0; i < 30; i++) {
      const s = j.screen();
      if (s.kind !== 'card') break;
      // the last button is the "something is off" state on these checks often enough; any finding will do
      j.tap(s.card.buttons[s.card.buttons.length - 1].id);
      if (j.screen().kind === 'card') j.next();
    }
    write(store, j, b);
    expect(b.findings.length).toBeGreaterThan(0);
  });
});
