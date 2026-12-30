// How far a bike was ridden (src/engine/rides.ts): the distance per month, months corrected by the user, and the
// km clock of each job.

import { describe, expect, it } from 'vitest';
import type { Bike } from '../../core/garage.js';
import { clockOf, kmBetween, monthsOf, paceNow, setMonth, setPace, weeksLeft, whenText } from '../src/engine/rides.js';

const TODAY = '2026-06-15';
const CHAIN = { id: 'chain-care', service: { interval_km: 300 } };

const bike = (extra: Partial<Bike> = {}): Bike => ({ id: 'x', name: 'X', facts: {}, findings: [], added: '2026-06-01', done: {}, ...extra });
/** A bike ridden `km` a month since it was added. */
const ridden = (km: number, extra: Partial<Bike> = {}) => bike({ pace: [{ from: '2026-06-01', km }], ...extra });
const kmOf = (b: Bike, today = TODAY, n?: number) => monthsOf(b, today, n).map((m) => m.km);

describe('the distance per month', () => {
  it('is not known until the user gives it, and 0 is an answer', () => {
    const b = bike();
    expect(paceNow(b)).toBeUndefined();
    setPace(b, 0, TODAY);
    expect(paceNow(b)).toBe(0);
  });

  it('the first one also counts for the months before it', () => {
    const b = bike();
    setPace(b, 300, TODAY);
    expect(kmOf(b)).toEqual([300, 300, 300, 300, 300, 300, 150]);
  });

  it('a new one counts from today and leaves the months before as they were', () => {
    const b = ridden(300);
    setPace(b, 600, TODAY);
    expect(paceNow(b)).toBe(600);
    expect(kmOf(b).slice(0, 6)).toEqual([300, 300, 300, 300, 300, 300]);
    expect(kmBetween(b, '2026-05-31', '2026-06-14')).toBe(140);
    expect(kmBetween(b, '2026-06-30', '2026-07-31')).toBe(600);
  });

  it('changed twice on one day it is one entry, and changed back it is none', () => {
    const b = ridden(300);
    setPace(b, 600, TODAY);
    setPace(b, 500, TODAY);
    expect(b.pace).toEqual([{ from: '2026-06-01', km: 300 }, { from: TODAY, km: 500 }]);
    setPace(b, 300, TODAY);
    expect(b.pace).toEqual([{ from: '2026-06-01', km: 300 }]);
  });
});

describe('the distance between two days', () => {
  it('counts the days after the first one, each as its share of its month', () => {
    expect(kmBetween(ridden(300), '2026-06-05', TODAY)).toBe(100);
    expect(kmBetween(ridden(300), TODAY, TODAY)).toBe(0);
    expect(kmBetween(ridden(300), '2026-06-20', TODAY)).toBe(0);
  });

  it('over the end of a month and of a year', () => {
    // 868 km a month: 28 a day in January, 31 a day in February
    expect(kmBetween(ridden(868), '2026-01-30', '2026-02-02')).toBe(28 + 2 * 31);
    expect(kmBetween(ridden(868), '2025-12-30', '2026-01-02')).toBe(3 * 28);
    // February 2028 has 29 days
    expect(kmBetween(ridden(290), '2028-01-31', '2028-02-29')).toBe(290);
  });

  it('is not known without a distance per month', () => {
    expect(kmBetween(bike(), '2026-06-05', TODAY)).toBeUndefined();
  });
});

describe('the months', () => {
  it('are the last seven, oldest first, over the turn of the year; the running one so far', () => {
    const list = monthsOf(ridden(310), '2027-03-10');
    expect(list.map((m) => m.ym)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03']);
    expect(list.map((m) => m.soFar)).toEqual([false, false, false, false, false, false, true]);
    expect(list.at(-1)!.km).toBe(100);
    expect(kmOf(ridden(310), '2027-03-31', 2)).toEqual([310, 310]);
  });

  it('none without a distance per month', () => {
    expect(monthsOf(bike(), TODAY)).toEqual([]);
  });

  it('a corrected month keeps its km, whatever the distance per month becomes', () => {
    const b = ridden(300);
    setMonth(b, '2026-04', 40, TODAY);
    setPace(b, 600, TODAY);
    expect(kmOf(b).slice(0, 6)).toEqual([300, 300, 300, 300, 40, 300]);
    // half of April's days are half of its km
    expect(kmBetween(b, '2026-03-31', '2026-04-15')).toBe(20);
  });

  it('the running month corrected: what was typed counts to that day, then the distance per month goes on', () => {
    const b = ridden(300);
    setMonth(b, '2026-06', 60, TODAY);
    expect(kmOf(b).at(-1)).toBe(60);
    expect(kmOf(b, '2026-06-18').at(-1)).toBe(90);
    expect(kmOf(b, '2026-07-31').slice(-2)).toEqual([210, 300]);
    // corrected again later in the month: the new number counts to the new day
    setMonth(b, '2026-06', 100, '2026-06-20');
    expect(kmOf(b, '2026-06-30').at(-1)).toBe(200);
    // corrected once it is over: the whole month
    setMonth(b, '2026-06', 80, '2026-07-02');
    expect(kmOf(b, '2026-07-31').slice(-2)).toEqual([80, 300]);
  });
});

describe('the km clock of a job', () => {
  it('is not known before the job was done once, however long the bike is in the garage, or without a distance', () => {
    expect(clockOf(ridden(300), 'chain-care', TODAY)).toBeUndefined();
    expect(clockOf(bike({ done: { 'chain-care': ['2026-06-05'] } }), 'chain-care', TODAY)).toBeUndefined();
    expect(weeksLeft(ridden(300), CHAIN, TODAY)).toBeUndefined();
  });

  it('counts from the last day the job was done, each job on its own', () => {
    const b = ridden(300, { done: { 'chain-care': ['2026-05-10', '2026-06-05'], 'adjust-rear-shifting': ['2026-05-31'] } });
    expect(clockOf(b, 'chain-care', TODAY)).toBe(100);
    expect(clockOf(b, 'adjust-rear-shifting', TODAY)).toBe(150);
  });

  it('a used bike: done before the bike came into the garage', () => {
    const b = ridden(300, { done: { 'chain-care': ['2026-03-31'] } });
    expect(clockOf(b, 'chain-care', TODAY)).toBe(300 + 300 + 150);
  });

  it('a winter nobody told the app about: five months set to 0 put the clock right', () => {
    const today = '2027-03-15';
    const b = ridden(250, { done: { 'chain-care': ['2026-10-31'] } });
    expect(clockOf(b, 'chain-care', today)).toBe(4 * 250 + 121);
    expect(weeksLeft(b, CHAIN, today)).toBe(0);
    for (const ym of ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03']) setMonth(b, ym, 0, today);
    expect(clockOf(b, 'chain-care', today)).toBe(0);
    expect(whenText(weeksLeft(b, CHAIN, today))).toBe('In about 5 weeks');
    // and it goes on from here
    expect(clockOf(b, 'chain-care', '2027-04-30')).toBe(129 + 250);
  });

  it('stands still while the bike rests, and is never full by itself', () => {
    const b = ridden(300, { done: { 'chain-care': ['2026-05-31'] } });
    setPace(b, 0, '2026-06-11');
    expect(clockOf(b, 'chain-care', '2026-09-01')).toBe(100);
    expect(weeksLeft(b, CHAIN, '2026-09-01')).toBe(Infinity);
    // one that is full already is due all the same
    b.done['chain-care'] = ['2026-04-30'];
    expect(weeksLeft(b, CHAIN, '2026-09-01')).toBe(0);
  });

  it('a job without a service distance has no time left to tell', () => {
    expect(weeksLeft(ridden(300, { done: { x: ['2026-06-05'] } }), { id: 'x' }, TODAY)).toBeUndefined();
  });
});

describe('when a job is due, in words', () => {
  it.each([
    [undefined, 'Not known yet'],
    [0, 'Due now'],
    [0.2, 'In about a week'],
    [1.4, 'In about a week'],
    [1.6, 'In about 2 weeks'],
    [5.2, 'In about 5 weeks'],
    [8.9, 'In about 9 weeks'],
    [9, 'In about 2 months'],
    [17.4, 'In about 4 months'],
    [200, 'In more than 2 years'],
    [Infinity, 'Not while the bike rests'],
  ])('%s weeks: %s', (weeks, text) => {
    expect(whenText(weeks)).toBe(text);
  });
});
