// The graph of "How much you ride" as data (src/engine/months.ts): its columns, what a tap or a swipe chooses, and how
// months, days and distances read.

import { describe, expect, it } from 'vitest';
import type { Bike } from '../../core/garage.js';
import { chooseColumns, choiceName, columnName, dayWords, FROM_NOW, monthColumns, pastDay, stepKm } from '../src/engine/months.js';

const TODAY = '2027-03-15';
const bike = (extra: Partial<Bike> = {}): Bike => ({ id: 'x', name: 'X', facts: {}, findings: [], added: '2027-01-01', done: {}, ...extra });
const months = monthColumns(bike({ pace: [{ from: '2027-01-01', km: 310 }] }), TODAY);

describe('the columns', () => {
  it('are the last seven months with their km, the running one so far', () => {
    expect(months.map((m) => m.ym)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03']);
    expect(months.map((m) => m.km)).toEqual([310, 310, 310, 310, 310, 310, 150]);
  });
  it('are there without km while the distance per month is not known', () => {
    const m = monthColumns(bike(), TODAY);
    expect(m.map((x) => x.ym)).toEqual(months.map((x) => x.ym));
    expect(m.every((x) => x.km === undefined)).toBe(true);
  });
});

describe('choosing columns', () => {
  it('a tap chooses one, a swipe all it passes, in either direction', () => {
    expect(chooseColumns(3, 3, true)).toEqual([3]);
    expect(chooseColumns(2, 5, true)).toEqual([2, 3, 4, 5]);
    expect(chooseColumns(5, 2, true)).toEqual([2, 3, 4, 5]);
  });
  it('"From now" is chosen alone: a swipe from the months ends at the running month, one that starts there stays', () => {
    expect(chooseColumns(4, FROM_NOW, true)).toEqual([4, 5, 6]);
    expect(chooseColumns(FROM_NOW, 4, true)).toEqual([FROM_NOW]);
  });
  it('without a distance per month only "From now" can be chosen', () => {
    expect(chooseColumns(2, 4, false)).toEqual([FROM_NOW]);
  });
});

describe('how months read', () => {
  it('a column: its short name, the running one so far', () => {
    expect([0, 6, FROM_NOW].map((i) => columnName(months, i))).toEqual(['Sep', 'Mar so far', 'From now']);
  });
  it('a choice: one month, a run of months, or from now on', () => {
    expect(choiceName(months, [4])).toBe('January');
    expect(choiceName(months, [6])).toBe('March, so far');
    expect(choiceName(months, [2, 3, 4, 5, 6])).toBe('November to March');
    expect(choiceName(months, [FROM_NOW])).toBe('From now on');
  });
});

it('a step goes to the next full 50 km, from 0 to 5000', () => {
  expect([stepKm(250, 1), stepKm(250, -1), stepKm(265, 1), stepKm(265, -1), stepKm(0, -1), stepKm(5000, 1)]).toEqual([300, 200, 300, 250, 0, 5000]);
});

it('a day reads as today, or with its month, and with its year when that is another one', () => {
  expect([TODAY, '2027-02-05', '2026-12-31'].map((d) => dayWords(d, TODAY))).toEqual(['today', '5 February', '31 December 2026']);
});

it('only a full day that is not in the future counts; a year still being typed does not', () => {
  expect(['2027-03-15', '2026-05-01'].map((d) => pastDay(d, TODAY))).toEqual([true, true]);
  expect(['', '2027-03-16', '0202-05-01', '2027-3-1'].map((d) => pastDay(d, TODAY))).toEqual([false, false, false, false]);
});
