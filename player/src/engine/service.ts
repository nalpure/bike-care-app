// The service traffic light of a bike: for each job with a service interval, how far along it is,
// plus open to-do items from findings. Pure functions; no DOM, no repair content (the intervals
// and the jobs come from the bundle).

import type { Bike, Finding } from '../../../core/garage.js';
import { clockOf, paceNow, weeksLeft } from './rides.js';

export type Light = 'green' | 'yellow' | 'red' | 'unknown';

/** Share of the interval from which a job turns yellow: 75 %. */
export const YELLOW_FROM = 0.75;

export interface ServiceItem {
  job: string;
  light: Light;
  /** the day it was last done; undefined when never */
  last?: string;
  /** km ridden since then (`clockOf`); undefined when never done, or the distance per month is not known */
  km?: number;
  interval?: number;
  /** weeks until it is due (`weeksLeft`; `whenText` says it in words) */
  weeks?: number;
  /** open to-do items for this job, worst first */
  todos: Finding[];
  /** why the light is not green, in a few neutral words */
  why: string;
}

const RANK: Record<Light, number> = { unknown: 0, green: 1, yellow: 2, red: 3 };

export function worst(a: Light, b: Light): Light {
  return RANK[b] > RANK[a] ? b : a;
}

export function intervalLight(km: number, interval: number): Light {
  const r = km / interval;
  return r >= 1 ? 'red' : r >= YELLOW_FROM ? 'yellow' : 'green';
}

function urgencyLight(u?: string): Light {
  return u === 'do_not_ride' ? 'red' : u === 'soon' ? 'yellow' : 'green';
}

/**
 * One item per job that has a service interval or an open to-do item, or was done today (so that can be taken back).
 * A to-do item with urgency `soon` makes the job at least yellow, `do_not_ride` red. Items are sorted worst first.
 */
export function serviceItems(bike: Bike, jobs: any[], today: string): ServiceItem[] {
  const todos = bike.findings.filter((f) => f.job && !f.cleared);
  const ids = new Set<string>([...jobs.filter((j) => j.service?.interval_km).map((j) => j.id), ...todos.map((f) => f.job!),
    ...jobs.map((j) => j.id).filter((id) => bike.done[id]?.includes(today))]);
  const items: ServiceItem[] = [];
  for (const id of ids) {
    const def = jobs.find((j) => j.id === id);
    const interval: number | undefined = def?.service?.interval_km;
    const mine = todos.filter((f) => f.job === id).sort((a, b) => Number(b.urgency === 'do_not_ride') - Number(a.urgency === 'do_not_ride'));
    const km = interval ? clockOf(bike, id, today) : undefined;
    let light: Light = interval && km === undefined ? 'unknown' : 'green';
    const why: string[] = [];
    if (interval && km !== undefined) {
      const l = intervalLight(km, interval);
      light = worst(light, l);
      if (l !== 'green') why.push(`about ${km} km since last time (every ${interval} km)`);
    }
    for (const f of mine) {
      const l = urgencyLight(f.urgency);
      light = worst(light, l);
      if (f.urgency === 'do_not_ride') why.push('do not ride until this is fixed');
      else if (f.urgency === 'soon') why.push('found while checking: do it soon');
      else why.push('found while checking');
    }
    items.push({ job: id, light, last: bike.done[id]?.at(-1), km, interval, weeks: weeksLeft(bike, def, today), todos: mine, why: [...new Set(why)].join('; ') });
  }
  return items.sort((a, b) => RANK[b.light] - RANK[a.light]);
}

/** The one service light of a bike (garage list, the bike page's Service). stop: do not ride; unknown: some job's clock is not known. */
export type BikeStatus = 'stop' | 'due' | 'soon' | 'none' | 'unknown';

/**
 * The worst of the bike's service items. An open finding that says not to ride counts even without a job (it may lead
 * to a diagnosis). "Nothing due" needs the distance per month and every clock known, whatever the other items say.
 */
export function bikeStatus(bike: Bike, jobs: any[], today: string): BikeStatus {
  if (bike.findings.some((f) => !f.cleared && f.urgency === 'do_not_ride')) return 'stop';
  const items = serviceItems(bike, jobs, today);
  const light = items[0]?.light;
  if (light === 'red') return 'due';
  if (light === 'yellow') return 'soon';
  return paceNow(bike) === undefined || items.some((i) => i.interval && i.km === undefined) ? 'unknown' : 'none';
}

/** The status in words, with the light of its dot. */
export const STATUS: Record<BikeStatus, { dot: Light; text: string }> = {
  stop: { dot: 'red', text: 'Do not ride' },
  due: { dot: 'red', text: 'Service due' },
  soon: { dot: 'yellow', text: 'Service soon' },
  none: { dot: 'green', text: 'Nothing due' },
  unknown: { dot: 'unknown', text: 'Service not known yet' },
};
