// The months of "How much you ride": what the graph's columns are, which a finger chooses, and how months, days and
// distances read. Pure; ui/bike-riding.ts draws the graph.

import type { Bike } from '../../../core/garage.js';

/** The months the graph shows, the running one last. */
export const MONTHS_SHOWN = 7;
/** The graph's last column: the distance per month from now on. */
export const FROM_NOW = MONTHS_SHOWN;
export const MAX_KM = 5000;

/** A month of the graph; no km while the distance per month is not known. */
export interface MonthColumn { ym: string; km?: number; soFar: boolean }

export function monthColumns(_bike: Bike, _today: string): MonthColumn[] {
  return [];
}

export function chooseColumns(_from: number, _to: number, _known: boolean): number[] {
  return [];
}

export function columnName(_months: MonthColumn[], _i: number): string {
  return '';
}

export function choiceName(_months: MonthColumn[], _chosen: number[]): string {
  return '';
}

export function stepKm(km: number, _dir: 1 | -1): number {
  return km;
}

export function dayWords(_day: string, _today: string): string {
  return '';
}

export function pastDay(_text: string, _today: string): boolean {
  return false;
}
