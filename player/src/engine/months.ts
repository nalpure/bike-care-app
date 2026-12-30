// The months of "How much you ride": what the graph's columns are, which a finger chooses, and how months, days and
// distances read. Pure; ui/bike-riding.ts draws the graph.

import type { Bike } from '../../../core/garage.js';
import { monthsOf } from './rides.js';

/** The months the graph shows, the running one last. */
export const MONTHS_SHOWN = 7;
/** The graph's last column: the distance per month from now on. */
export const FROM_NOW = MONTHS_SHOWN;
export const MAX_KM = 5000;

/** A month of the graph; no km while the distance per month is not known. */
export interface MonthColumn { ym: string; km?: number; soFar: boolean }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nameOf = (m: MonthColumn) => MONTHS[Number(m.ym.slice(5)) - 1];

export function monthColumns(bike: Bike, today: string): MonthColumn[] {
  if (bike.pace?.length) return monthsOf(bike, today, MONTHS_SHOWN);
  const empty = monthsOf({ ...bike, pace: [{ from: today, km: 0 }] }, today, MONTHS_SHOWN);
  return empty.map(({ ym, soFar }) => ({ ym, soFar }));
}

/**
 * The columns a finger chooses that went down on one and is now on another: all months between them, or "From now"
 * alone. `known`: there is a distance per month; without one no month can be corrected.
 */
export function chooseColumns(from: number, to: number, known: boolean): number[] {
  if (from === FROM_NOW || !known) return [FROM_NOW];
  const [lo, hi] = [Math.min(from, to), Math.min(FROM_NOW - 1, Math.max(from, to))];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

/** Under a column: "Sep", "Mar so far", "From now". */
export function columnName(months: MonthColumn[], i: number): string {
  if (i === FROM_NOW) return 'From now';
  return `${nameOf(months[i]).slice(0, 3)}${months[i].soFar ? ' so far' : ''}`;
}

/** The chosen columns, which are always neighbours: "January", "March, so far", "November to March", "From now on". */
export function choiceName(months: MonthColumn[], chosen: number[]): string {
  if (chosen.includes(FROM_NOW)) return 'From now on';
  const [first, last] = [months[Math.min(...chosen)], months[Math.max(...chosen)]];
  if (first !== last) return `${nameOf(first)} to ${nameOf(last)}`;
  return `${nameOf(first)}${first.soFar ? ', so far' : ''}`;
}

/** One press on plus or minus: to the next full 50 km. */
export function stepKm(km: number, dir: 1 | -1): number {
  const next = dir > 0 ? Math.floor(km / 50) * 50 + 50 : Math.ceil(km / 50) * 50 - 50;
  return Math.max(0, Math.min(MAX_KM, next));
}

/** A day in the service history: "today", "5 February", "31 December 2026". */
export function dayWords(day: string, today: string): string {
  if (day === today) return 'today';
  const [y, m, d] = day.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${y}`}`;
}

/** Whether a date field holds a day a job can have been done: not in the future, and no year still being typed (0202). */
export function pastDay(text: string, today: string): boolean {
  return /^\d{4}-\d\d-\d\d$/.test(text) && text >= '2000-01-01' && text <= today;
}
