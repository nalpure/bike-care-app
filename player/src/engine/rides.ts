// How far a bike was ridden, from the distance per month the user gave and the months they corrected, and
// how far that is since a job was last done. Pure functions; no DOM.

import type { Bike } from '../../../core/garage.js';

export function paceNow(_bike: Bike): number | undefined {
  return undefined;
}

export function setPace(_bike: Bike, _km: number, _today: string): void {}

export function setMonth(_bike: Bike, _ym: string, _km: number, _today: string): void {}

export function kmBetween(_bike: Bike, _from: string, _to: string): number | undefined {
  return undefined;
}

export function monthsOf(_bike: Bike, _today: string, _n = 7): Array<{ ym: string; km: number; soFar: boolean }> {
  return [];
}

export function clockOf(_bike: Bike, _job: string, _today: string): number | undefined {
  return undefined;
}

export function weeksLeft(_bike: Bike, _job: any, _today: string): number | undefined {
  return undefined;
}

export function whenText(_weeks: number | undefined): string {
  return '';
}
