// What the bike page says about service: the one line on its main screen, the jobs and their order, the questions it
// asks and where a job leads. Pure; the screens (ui/bike-main.ts, ui/bike-service.ts) draw it.

import type { Bike, Finding } from '../../../core/garage.js';
import type { Start } from '../../../core/journey.js';
import { paceNow, whenText } from './rides.js';
import { bikeStatus, intervalLight, serviceItems, type Light, type ServiceItem } from './service.js';

/** One line of the service list: a job, or an open finding that names no job. */
export interface ServiceRow {
  /** the job's id, or `finding:` with the check and its position */
  key: string;
  item?: ServiceItem;
  /** open findings, do not ride first */
  findings: Finding[];
  /** a finding says not to ride */
  stop: boolean;
  /** the light of the km clock alone, without findings; none: the job has no interval */
  clock?: Light;
}

export interface ServiceScreen {
  /** no distance per month yet */
  askPace: boolean;
  /** the bike was not asked yet when it was last serviced, and some job has no day */
  askServiced: boolean;
  rows: ServiceRow[];
  /** offer the routine check: some clock is not known */
  offerCheck: boolean;
}

export interface ServiceLine {
  tone: 'stop' | 'due' | 'soon' | 'ask' | 'unknown' | 'none';
  title: string;
  sub: string;
}

const stops = (f: Finding) => f.urgency === 'do_not_ride';

/** Where a row stands in the list: do not ride, due, what a check found, then by the weeks left; not known comes last. */
function rank(r: ServiceRow): number {
  if (r.stop) return -2;
  if (r.item?.weeks === 0) return -1;
  if (r.findings.length || !r.item?.interval) return 0;
  return r.item.weeks === undefined ? Infinity : Math.min(r.item.weeks, 1e6);
}

/** Every job with an interval, a finding or a "Done today", and every open finding that names no job; soonest first. */
export function serviceRows(bike: Bike, jobs: any[], today: string): ServiceRow[] {
  const loose = bike.findings.filter((f) => !f.job && f.urgency && !f.cleared);
  const rows: ServiceRow[] = [
    ...loose.map((f) => ({ key: `finding:${[f.inspection, f.pos].filter(Boolean).join(':')}`, findings: [f], stop: stops(f) })),
    ...serviceItems(bike, jobs, today).map((item) => ({
      key: item.job, item, findings: item.todos, stop: item.todos.some(stops),
      ...(item.interval ? { clock: item.km === undefined ? 'unknown' as const : intervalLight(item.km, item.interval) } : {}),
    })),
  ];
  const every = (r: ServiceRow) => r.item?.interval ?? 0;
  return rows.sort((a, b) => (rank(a) === rank(b) ? every(a) - every(b) : rank(a) < rank(b) ? -1 : 1));
}

/** The rows in an order kept from before, so none jumps away under a finger; a new row goes after the one before it. */
export function keepOrder(rows: ServiceRow[], order: string[]): ServiceRow[] {
  const keys = order.filter((k) => rows.some((r) => r.key === k));
  rows.forEach((r, i) => {
    if (!keys.includes(r.key)) keys.splice(i ? keys.indexOf(rows[i - 1].key) + 1 : 0, 0, r.key);
  });
  return keys.map((k) => rows.find((r) => r.key === k)!);
}

/** The jobs with an interval: the ones that have a clock. */
export const clockJobs = (jobs: any[]): string[] => jobs.filter((j) => j.service?.interval_km).map((j) => j.id);

/** While it is asked when the bike was last serviced, only rows that already say something show. */
export function serviceScreen(bike: Bike, jobs: any[], today: string, order: string[] = []): ServiceScreen {
  const clocks = clockJobs(jobs);
  const askServiced = !bike.serviceAsked && clocks.some((id) => !bike.done[id]?.length);
  const rows = keepOrder(serviceRows(bike, jobs, today), order);
  return {
    askPace: clocks.length > 0 && paceNow(bike) === undefined,
    askServiced,
    rows: askServiced ? rows.filter((r) => r.findings.length || r.item?.last) : rows,
    offerCheck: !askServiced && clocks.some((id) => !bike.done[id]?.length),
  };
}

/** The one line that opens Service: do not ride, what is due or soon, else a question the app has, else the next job. */
export function serviceLine(bike: Bike, jobs: any[], today: string, found: (f: Finding) => string): ServiceLine {
  const { askPace, askServiced } = serviceScreen(bike, jobs, today);
  const [first] = serviceRows(bike, jobs, today);
  const status = bikeStatus(bike, jobs, today);
  const title = jobs.find((j) => j.id === first?.key)?.title ?? '';
  if (status === 'stop') return { tone: 'stop', title: 'Do not ride', sub: found(first.findings[0]) };
  if (status === 'due' || status === 'soon') {
    const sub = first.item?.weeks !== 0 && first.findings.length ? `Soon: ${found(first.findings[0])}` : whenText(first.item?.weeks);
    return { tone: status, title, sub };
  }
  if (askPace) return { tone: 'ask', title: 'How much do you ride?', sub: 'Then the app knows when service is due' };
  if (askServiced) return { tone: 'ask', title: 'When was it last serviced?', sub: 'A rough answer is enough' };
  if (status === 'unknown') return { tone: 'unknown', title: 'Service not known yet', sub: 'Say when it was last done, or check the bike' };
  return first?.item ? { tone: 'none', title, sub: whenText(first.item.weeks) } : { tone: 'none', title: 'Nothing due', sub: '' };
}

/**
 * The mark on the bike's chain: a km clock that is soon or due. Not for what a check found (the chain may be fine), and
 * none while the bike must not be ridden: the line says so.
 */
export function chainMark(bike: Bike, jobs: any[], today: string): 'soon' | 'due' | undefined {
  if (bikeStatus(bike, jobs, today) === 'stop') return undefined;
  const clocks = serviceRows(bike, jobs, today).map((r) => r.clock);
  return clocks.includes('red') ? 'due' : clocks.includes('yellow') ? 'soon' : undefined;
}

/**
 * Where "Show me how" leads: a finding opens its job, as the to-do list on Care does; a job without a finding its guide,
 * or the job's screen. A finding that names no job leads to the diagnosis its check names, else to the check again.
 * `to`: what the content has for this row.
 */
export function leadOf(row: ServiceRow, to: { tutorial?: string; diagnosis?: string; check?: string }): { start: Start; say: string } | null {
  const [f] = row.findings;
  const params = f?.pos ? { params: { pos: f.pos } } : {};
  if (row.item) {
    const say = to.tutorial ? 'Show me how' : 'What to do';
    if (f) return { start: { job: row.item.job, urgency: f.urgency, ...params }, say };
    return { start: to.tutorial ? { tutorial: to.tutorial } : { job: row.item.job }, say };
  }
  if (to.diagnosis) return { start: { diagnosis: to.diagnosis, ...params }, say: 'Find the cause' };
  return to.check ? { start: { check: to.check }, say: 'Check the bike' } : null;
}

/** The line under "How much you ride". */
export function ridingLine(pace: number | undefined, due: boolean): string {
  if (pace === undefined) return 'Not set yet';
  if (due) return `${pace} km a month. Rode less? Correct it here`;
  return pace ? `${pace} km a month` : 'The bike rests';
}
