// What the bike page shows of each system: which parts stay, from where the camera looks, which system a tapped part
// belongs to, and where the numbered dots of a question sit. Drawing data; pure but for the points read off the model.

import { BARREL_FACT } from './barrel.js';
import type { BikeModel } from './bike.js';
import type { BikeSpec, V3 } from './spec.js';

export interface Look {
  /** the parts the camera frames; null: the whole bike */
  lead: string[] | null;
  /** how much of a part is drawn (0 to 1) */
  opacity(part: string): number;
  /** where the camera stands, in degrees: to the front of the drive side, and up */
  yaw: number;
  pitch: number;
  margin: number;
  /** vertical field of view in degrees; a small one draws almost without perspective */
  fov: number;
  /** the bike sways a little */
  sways: boolean;
}

/** `look`: a system's id, 'geometry' or null (the whole bike); `asking`: numbered dots are shown. */
export function lookOf(_look: string | null, _asking: boolean, _B: BikeSpec): Look {
  return { lead: null, opacity: () => 1, yaw: 0, pitch: 0, margin: 1, fov: 26, sways: false };
}

/** The system a part belongs to: what a tap on it opens. */
export function systemOf(_part: string): string | undefined {
  return undefined;
}

/** The answers of a fact that have a place on this bike. */
export function spotsFor(_B: BikeSpec, fact: string, answers: string[]): string[] {
  return fact === BARREL_FACT ? [] : answers;
}

/** Where an answer's place is on the bike (bike space). */
export function spotPoint(_m: BikeModel, _answer: string): V3 {
  return [0, 0, 0];
}

/** Points of the picture (px) moved apart, each pair along the line between them, until none is closer than `gap`. */
export function apart(points: Array<[number, number]>, _gap: number): Array<[number, number]> {
  return points;
}
