// How far a bike was ridden, from the distance per month the user gave (`Bike.pace`) and the months they corrected
// (`Bike.months`), and how far that is since a job was last done. Pure functions; no DOM. Nothing here is stored but
// those two: a clock is always worked out again, so a corrected month corrects every clock.
// Days are YYYY-MM-DD and months YYYY-MM, so both compare as text.

import type { Bike } from '../../../core/garage.js';

const WEEKS_PER_MONTH = 365.25 / 12 / 7;

const two = (n: number) => String(n).padStart(2, '0');

function daysIn(ym: string): number {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** The month `by` months later (earlier when negative). */
function monthPlus(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The distance per month from now on; undefined until the user gave one (0 is an answer: the bike rests). */
export function paceNow(bike: Bike): number | undefined {
  return bike.pace?.at(-1)?.km;
}

/** The distance per month on a day. The first one given also counts for all time before it. */
function paceOn(pace: NonNullable<Bike['pace']>, day: string): number {
  return (pace.findLast((p) => p.from <= day) ?? pace[0]).km;
}

/** A new distance per month, from today on: the days before keep theirs. One set earlier today is replaced. */
export function setPace(bike: Bike, km: number, today: string): void {
  const before = (bike.pace ?? []).filter((p) => p.from < today);
  bike.pace = before.at(-1)?.km === km ? before : [...before, { from: today, km }];
}

/** The user corrects a month. For the running month `km` is what was ridden so far, today included. A month to come is left alone. */
export function setMonth(bike: Bike, ym: string, km: number, today: string): void {
  if (ym > today.slice(0, 7)) return;
  const last = `${ym}-${two(daysIn(ym))}`;
  bike.months = { ...bike.months, [ym]: { km, to: last < today ? last : today } };
}

/** Km ridden in one month, from its day `first` to its day `last` (numbers, both included). */
function kmInMonth(bike: Bike, pace: NonNullable<Bike['pace']>, ym: string, first: number, last: number): number {
  const typed = bike.months?.[ym];
  const typedTo = typed ? Number(typed.to.slice(8)) : 0;
  let km = 0;
  for (let d = first; d <= last; d++) {
    km += typed && d <= typedTo ? typed.km / typedTo : paceOn(pace, `${ym}-${two(d)}`) / daysIn(ym);
  }
  return km;
}

/** Km ridden after the day `from`, up to and including the day `to`. undefined without a distance per month. */
export function kmBetween(bike: Bike, from: string, to: string): number | undefined {
  if (!bike.pace?.length) return undefined;
  let km = 0;
  const end = to.slice(0, 7);
  for (let ym = from.slice(0, 7); ym <= end; ym = monthPlus(ym, 1)) {
    const first = ym === from.slice(0, 7) ? Number(from.slice(8)) + 1 : 1;
    const last = ym === end ? Number(to.slice(8)) : daysIn(ym);
    km += kmInMonth(bike, bike.pace, ym, first, last);
  }
  return Math.round(km);
}

/** The last n months, oldest first; the last one is the running month so far. Empty without a distance per month. */
export function monthsOf(bike: Bike, today: string, n = 7): Array<{ ym: string; km: number; soFar: boolean }> {
  const { pace } = bike;
  if (!pace?.length) return [];
  const now = today.slice(0, 7);
  return Array.from({ length: n }, (_, i) => {
    const ym = monthPlus(now, i - n + 1);
    const soFar = ym === now;
    return { ym, km: Math.round(kmInMonth(bike, pace, ym, 1, soFar ? Number(today.slice(8)) : daysIn(ym))), soFar };
  });
}

/** Km since the job was last done. undefined when it was never done, however long the bike is here, or without a distance. */
export function clockOf(bike: Bike, job: string, today: string): number | undefined {
  const last = bike.done[job]?.at(-1);
  return last === undefined ? undefined : kmBetween(bike, last, today);
}

/** Weeks until the job is due at the distance from now on: 0 when due, Infinity while the bike rests. */
export function weeksLeft(bike: Bike, job: any, today: string): number | undefined {
  const interval: number | undefined = job?.service?.interval_km;
  const km = clockOf(bike, job?.id, today);
  const pace = paceNow(bike);
  if (!interval || km === undefined || pace === undefined) return undefined;
  if (km >= interval) return 0;
  return pace > 0 ? ((interval - km) / pace) * WEEKS_PER_MONTH : Infinity;
}

/** When a job is due (`weeksLeft`), in words. */
export function whenText(weeks: number | undefined): string {
  if (weeks === undefined) return 'Not known yet';
  if (weeks <= 0) return 'Due now';
  if (weeks === Infinity) return 'Not while the bike rests';
  if (weeks < 1.5) return 'In about a week';
  if (weeks < 9) return `In about ${Math.round(weeks)} weeks`;
  const months = Math.round(weeks / WEEKS_PER_MONTH);
  return months < 24 ? `In about ${months} months` : 'In more than 2 years';
}
