// The ten geometry measures as lines on the bike, for the bike page (bike-page.ts draws them over the picture).
// Pure (no three.js): a measure is points in the bike's side plane, so a test can check that the line is as long as
// the number says.

import { bikeSpec, GEOMETRY_RANGES, type BikeSpec, type V2 } from './spec.js';

export interface Measure {
  /** the line; an angle's line starts at the angle's corner */
  a: V2;
  b: V2;
  /** dashed lines that show what the measure is taken from */
  helpers: Array<[V2, V2]>;
  /** an angle: its arc about `a`, from one direction to the other (radians), with this radius */
  arc?: { from: number; to: number; r: number };
}

/** The measure a fact (`geometry.reach_mm`) stands for on this bike; undefined for a fact that is none. */
export function measureOn(_B: BikeSpec, _fact: string): Measure | undefined {
  return undefined;
}

/** What the drawn measure says: mm, or degrees for an angle. */
export function drawnSize(_m: Measure): number {
  return NaN;
}

/** Whether the bike drawn from these facts has the geometry they say (spec.ts draws a table as a whole or not at all). */
export function drawnAsTyped(_facts: Record<string, unknown>): boolean {
  return Object.keys(GEOMETRY_RANGES).length === 0 && !!bikeSpec({});
}
