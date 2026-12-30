// The bike page's Service as data (src/engine/service-page.ts): the one line on the main screen, the jobs and their
// order, the questions asked, and where a job leads. The jobs are the content's own: the chain every 300 km, the
// gears every 1500 km, and a job for the shop without an interval.

import { describe, expect, it } from 'vitest';
import { answerServiced, clearJob, moveDay, undoJob, type Bike, type Finding } from '../../core/garage.js';
import { chainMark, keepOrder, leadOf, ridingLine, serviceLine, serviceRows, serviceScreen } from '../src/engine/service-page.js';
import { content as c } from './bundle.js';

const jobs = [...c.ix.jobs.values()];
const CHAIN = 'chain-care';
const GEARS = 'adjust-rear-shifting';
const SHOP = 'derailleur-check-at-shop';
const TODAY = '2026-06-15';

const bike = (extra: Partial<Bike> = {}): Bike => ({
  id: 'x', name: 'X', facts: {}, findings: [], added: '2026-01-01', serviceAsked: true,
  pace: [{ from: '2026-01-01', km: 300 }], done: { [CHAIN]: ['2026-06-10'], [GEARS]: ['2026-06-10'] }, ...extra,
});
const finding = (extra: Partial<Finding> = {}): Finding => ({ inspection: 'chain-condition', state: 'dirty', job: CHAIN, urgency: 'soon', source: 'routine-check', date: '2026-06-12', ...extra });
const crooked = finding({ inspection: 'derailleur-alignment', state: 'crooked', job: SHOP, urgency: 'do_not_ride' });
const noJob = finding({ inspection: 'derailleur-alignment', state: 'crooked', job: undefined, urgency: 'do_not_ride' });
const label = (f: Finding) => c.inspection(f.inspection)?.states.find((s: any) => s.id === f.state)?.label ?? f.state;
const line = (b: Bike) => serviceLine(b, jobs, TODAY, label);
const keys = (b: Bike) => serviceRows(b, jobs, TODAY).map((r) => r.key);
const row = (b: Bike, key: string) => serviceRows(b, jobs, TODAY).find((r) => r.key === key)!;

describe('the mark on the chain', () => {
  const mark = (b: Bike) => chainMark(b, jobs, TODAY);

  it('shows a km clock that is soon or due', () => {
    expect(mark(bike())).toBeUndefined();
    expect(mark(bike({ done: { [CHAIN]: ['2026-05-20'], [GEARS]: ['2026-06-10'] } }))).toBe('soon');
    expect(mark(bike({ done: { [CHAIN]: ['2026-06-10'], [GEARS]: ['2026-01-02'] } }))).toBe('due');
  });

  it('is not there for what a check found: the chain may be fine, and do not ride is said in the line', () => {
    expect(mark(bike({ findings: [crooked] }))).toBeUndefined();
    expect(mark(bike({ findings: [{ ...crooked, urgency: 'soon' }] }))).toBeUndefined();
    expect(mark(bike({ done: { [CHAIN]: ['2026-01-10'], [GEARS]: ['2026-06-10'] }, findings: [crooked] }))).toBeUndefined();
  });
});

describe('the service line on the main screen', () => {
  it('names the job that is due soonest and when', () => {
    expect(line(bike())).toEqual({ tone: 'none', title: 'Clean and oil the chain', sub: 'In about 4 weeks' });
    expect(line(bike({ done: { [CHAIN]: ['2026-05-20'], [GEARS]: ['2026-06-10'] } }))).toEqual({ tone: 'soon', title: 'Clean and oil the chain', sub: 'In about a week' });
    expect(line(bike({ done: { [CHAIN]: ['2026-06-10'], [GEARS]: ['2026-01-02'] } }))).toEqual({ tone: 'due', title: 'Adjust the rear gears', sub: 'Due now' });
  });

  it('says do not ride before a service that is due, with or without a job, and what was found', () => {
    const due = { [CHAIN]: ['2026-01-10'], [GEARS]: ['2026-01-10'] };
    for (const f of [crooked, noJob]) {
      expect(line(bike({ done: due, findings: [f] }))).toEqual({ tone: 'stop', title: 'Do not ride', sub: 'It leans towards the spokes, or looks twisted' });
    }
  });

  it('says what a check found when that is to be done soon', () => {
    expect(line(bike({ findings: [finding()] }))).toEqual({ tone: 'soon', title: 'Clean and oil the chain', sub: 'Soon: Black and gritty' });
  });

  it('asks what is not known yet: the distance first, then the last service', () => {
    expect(line(bike({ pace: undefined, done: {}, serviceAsked: undefined }))).toMatchObject({ tone: 'ask', title: 'How much do you ride?' });
    expect(line(bike({ done: {}, serviceAsked: undefined }))).toMatchObject({ tone: 'ask', title: 'When was it last serviced?' });
    expect(line(bike({ done: {} }))).toMatchObject({ tone: 'unknown', title: 'Service not known yet' });
  });

  it('a bike that rests has nothing due', () => {
    expect(line(bike({ pace: [{ from: '2026-01-01', km: 300 }, { from: TODAY, km: 0 }] }))).toMatchObject({ tone: 'none', sub: 'Not while the bike rests' });
  });
});

describe('the service list', () => {
  it('lists the soonest job first, a job never done last', () => {
    expect(keys(bike())).toEqual([CHAIN, GEARS]);
    expect(keys(bike({ done: { [CHAIN]: ['2026-06-10'], [GEARS]: ['2026-01-02'] } }))).toEqual([GEARS, CHAIN]);
    expect(keys(bike({ done: { [GEARS]: ['2026-06-10'] } }))).toEqual([GEARS, CHAIN]);
  });

  it('lists what forbids riding first, also a finding that names no job', () => {
    const due = { [CHAIN]: ['2026-01-10'], [GEARS]: ['2026-06-10'] };
    expect(keys(bike({ done: due, findings: [crooked] }))).toEqual([SHOP, CHAIN, GEARS]);
    const rows = serviceRows(bike({ done: due, findings: [noJob] }), jobs, TODAY);
    expect(rows.map((r) => r.key)).toEqual(['finding:derailleur-alignment', CHAIN, GEARS]);
    expect(rows[0]).toMatchObject({ stop: true, findings: [noJob] });
  });

  it('a finding does not colour the clock, and a job without an interval has none', () => {
    const b = bike({ findings: [finding({ urgency: 'do_not_ride' }), crooked] });
    expect(row(b, CHAIN)).toMatchObject({ stop: true, clock: 'green' });
    expect(row(b, SHOP).clock).toBeUndefined();
    expect(row(bike({ done: {} }), CHAIN).clock).toBe('unknown');
  });

  it('a job with a finding that forbids riding stays in the list on the day it was done, so it can be undone', () => {
    const b = bike({ findings: [{ ...crooked }] });
    clearJob(b, SHOP, TODAY);
    expect(keys(b)).toContain(SHOP);
    expect(row(b, SHOP).stop).toBe(false);
    undoJob(b, SHOP, TODAY);
    expect(row(b, SHOP).stop).toBe(true);
  });

  it('keeps the order it was opened with, and adds what is new at its place', () => {
    const b = bike({ done: { [CHAIN]: ['2026-01-10'], [GEARS]: ['2026-06-10'] } });
    const order = keys(b);
    clearJob(b, CHAIN, TODAY);
    b.pace = [{ from: '2026-01-01', km: 300 }];
    b.done[GEARS] = ['2026-01-02'];
    expect(keys(b)).toEqual([GEARS, CHAIN]);
    const kept = (x: Bike) => keepOrder(serviceRows(x, jobs, TODAY), order).map((r) => r.key);
    expect(kept(b)).toEqual([CHAIN, GEARS]);
    b.findings.push(crooked);
    expect(kept(b)).toEqual([SHOP, CHAIN, GEARS]);
  });
});

describe('what Service asks', () => {
  const asks = (b: Bike) => {
    const s = serviceScreen(b, jobs, TODAY);
    return [s.askPace, s.askServiced, s.offerCheck, s.rows.map((r) => r.key)];
  };
  it('a new bike: how much it is ridden and when it was last serviced, and nothing else yet', () => {
    expect(asks(bike({ pace: undefined, done: {}, serviceAsked: undefined }))).toEqual([true, true, false, []]);
  });
  it('a finding shows also while the question is open', () => {
    expect(asks(bike({ done: {}, serviceAsked: undefined, findings: [crooked] }))).toEqual([false, true, false, [SHOP]]);
  });
  it('"Not sure" is an answer: the clocks are not known and the check is offered', () => {
    expect(asks(bike({ done: {} }))).toEqual([false, false, true, [CHAIN, GEARS]]);
  });
  it('asks nothing once every job has a day', () => {
    expect(asks(bike({ serviceAsked: undefined }))).toEqual([false, false, false, [CHAIN, GEARS]]);
  });
});

describe('the answer to "When was it last serviced?"', () => {
  it('gives every job without a day that day, and is remembered', () => {
    const b = bike({ done: { [CHAIN]: ['2026-06-10'] }, serviceAsked: undefined });
    answerServiced(b, [CHAIN, GEARS], '2026-05-01');
    expect(b.done).toEqual({ [CHAIN]: ['2026-06-10'], [GEARS]: ['2026-05-01'] });
    expect(b.serviceAsked).toBe(true);
  });
  it('"Not sure" is remembered and changes nothing else', () => {
    const b = bike({ done: {}, serviceAsked: undefined });
    answerServiced(b, [CHAIN, GEARS]);
    expect([b.done, b.serviceAsked]).toEqual([{}, true]);
  });
  it('never clears what a check found: that job keeps its to-do item and gets no day', () => {
    const b = bike({ done: {}, serviceAsked: undefined, findings: [finding()] });
    answerServiced(b, [CHAIN, GEARS], TODAY);
    expect(b.done).toEqual({ [GEARS]: [TODAY] });
    expect(b.findings[0].cleared).toBeUndefined();
  });
});

describe('a day moved in the history', () => {
  it('goes to its new place, and a day that is there already is kept once', () => {
    const b = bike({ done: { [CHAIN]: ['2026-04-01', '2026-05-01', '2026-06-01'] } });
    moveDay(b, CHAIN, '2026-04-01', '2026-05-20');
    expect(b.done[CHAIN]).toEqual(['2026-05-01', '2026-05-20', '2026-06-01']);
    moveDay(b, CHAIN, '2026-05-20', '2026-06-01');
    expect(b.done[CHAIN]).toEqual(['2026-05-01', '2026-06-01']);
  });
  it('moved to before the finding, the to-do item it cleared is open again', () => {
    const b = bike({ findings: [finding()] });
    clearJob(b, CHAIN, TODAY);
    moveDay(b, CHAIN, TODAY, '2026-06-11');
    expect(b.findings[0].cleared).toBeUndefined();
  });
});

describe('where a job leads', () => {
  const lead = (b: Bike, key: string, to = {}) => leadOf(row(b, key), to);
  it('a to-do item opens its job with what was found', () => {
    expect(lead(bike({ findings: [{ ...crooked, pos: 'rear' }] }), SHOP)).toEqual({ start: { job: SHOP, urgency: 'do_not_ride', params: { pos: 'rear' } }, say: 'What to do' });
  });
  it('a job with a guide opens the guide, one without says what to do', () => {
    expect(lead(bike(), GEARS, { tutorial: GEARS })).toEqual({ start: { tutorial: GEARS }, say: 'Show me how' });
    expect(lead(bike(), CHAIN)).toEqual({ start: { job: CHAIN }, say: 'What to do' });
  });
  it('a finding without a job leads to the diagnosis its check names, else to the check itself', () => {
    const b = bike({ findings: [noJob] });
    const key = 'finding:derailleur-alignment';
    expect(lead(b, key, { diagnosis: 'gears-shift-badly', check: 'routine-check' })).toEqual({ start: { diagnosis: 'gears-shift-badly' }, say: 'Find the cause' });
    expect(lead(b, key, { check: 'routine-check' })).toEqual({ start: { check: 'routine-check' }, say: 'Check the bike' });
    expect(lead(b, key)).toBeNull();
  });
});

it('the line under "How much you ride" offers a correction when something is due', () => {
  expect(ridingLine(250, false)).toBe('250 km a month');
  expect(ridingLine(250, true)).toBe('250 km a month. Rode less? Correct it here');
  expect(ridingLine(0, false)).toBe('The bike rests');
  expect(ridingLine(undefined, false)).toBe('Not set yet');
});
