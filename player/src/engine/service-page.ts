// What the bike page says about service: the one line on its main screen, the jobs and their order, the questions it
// asks and where a job leads. Pure; the screens (ui/bike-main.ts, ui/bike-service.ts) draw it.

import type { Bike, Finding } from '../../../core/garage.js';
import type { Start } from '../../../core/journey.js';
import type { Light, ServiceItem } from './service.js';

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

export function serviceRows(_bike: Bike, _jobs: any[], _today: string): ServiceRow[] {
  return [];
}

export function keepOrder(rows: ServiceRow[], _order: string[]): ServiceRow[] {
  return rows;
}

export function serviceScreen(_bike: Bike, _jobs: any[], _today: string, _order: string[] = []): ServiceScreen {
  return { askPace: false, askServiced: false, rows: [], offerCheck: false };
}

export function serviceLine(_bike: Bike, _jobs: any[], _today: string, _found: (f: Finding) => string): ServiceLine {
  return { tone: 'none', title: '', sub: '' };
}

export function leadOf(_row: ServiceRow, _to: { tutorial?: string; diagnosis?: string; check?: string }): { start: Start; say: string } | null {
  return null;
}

export function ridingLine(_pace: number | undefined, _due: boolean): string {
  return '';
}
