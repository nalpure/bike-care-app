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

/** An angle to the ground: the line from `corner` towards `to` and a little past it, its arc on the rear wheel's side. */
function angle(corner: V2, to: V2, past: number, level: V2, r: number): Measure {
  const dir = Math.atan2(to[1] - corner[1], to[0] - corner[0]);
  return {
    a: corner,
    b: [to[0] + past * Math.cos(dir), to[1] + past * Math.sin(dir)],
    helpers: [[corner, level]],
    arc: { from: Math.PI, to: dir, r },
  };
}

const MEASURES: Record<string, (B: BikeSpec) => Measure> = {
  reach_mm: (B) => ({ a: [0, B.HT[1]], b: B.HT, helpers: [[[0, B.bby], [0, B.HT[1] + 0.08]]] }),
  stack_mm: (B) => ({ a: [0, B.bby], b: [0, B.HT[1]], helpers: [[[-0.08, B.HT[1]], B.HT]] }),
  // level, from the seat tube's line to the head tube's top, whatever the drawn tube does
  top_tube_mm: (B) => {
    const back: V2 = [((B.HT[1] - B.bby) * B.seatD[0]) / B.seatD[1], B.HT[1]];
    return { a: back, b: B.HT, helpers: [[B.ST, back]] };
  },
  seat_tube_mm: (B) => ({ a: [0, B.bby], b: B.ST, helpers: [] }),
  wheelbase_mm: (B) => ({ a: [B.rx, B.huby], b: [B.FX, B.huby], helpers: [] }),
  chainstay_mm: (B) => ({ a: [0, B.bby], b: [B.rx, B.huby], helpers: [] }),
  head_tube_mm: (B) => ({ a: B.HB, b: B.HT, helpers: [] }),
  bb_drop_mm: (B) => ({ a: [0, B.huby], b: [0, B.bby], helpers: [[[B.rx, B.huby], [B.FX, B.huby]]] }),
  // The steering axis down to the ground. Ending it at the axle's height looks like a missed axle: the fork is bent forward.
  head_angle_deg: (B) => {
    const ground = B.huby - B.rt;
    const slope = (B.HT[0] - B.HB[0]) / (B.HT[1] - B.HB[1]);
    return angle([B.HB[0] - (B.HB[1] - ground) * slope, ground], B.HT, 0.12, [B.rx, ground], 0.42);
  },
  seat_angle_deg: (B) => angle([0, B.bby], B.ST, 0.1, [-0.75, B.bby], 0.36),
};

/** The measure a fact (`geometry.reach_mm`) stands for on this bike; undefined for a fact that is none. */
export function measureOn(B: BikeSpec, fact: string): Measure | undefined {
  const key = fact.replace(/^geometry\./, '');
  return Object.hasOwn(MEASURES, key) ? MEASURES[key](B) : undefined;
}

/** What the drawn measure says: mm, or degrees for an angle. */
export function drawnSize(m: Measure): number {
  if (m.arc) return (Math.abs(m.arc.from - m.arc.to) * 180) / Math.PI;
  return Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) * 500;
}

/** Whether the bike drawn from these facts has the geometry they say (spec.ts draws a table as a whole or not at all). */
export function drawnAsTyped(facts: Record<string, unknown>): boolean {
  const B = bikeSpec(facts);
  return Object.keys(GEOMETRY_RANGES).every((k) => {
    const v = facts[`geometry.${k}`];
    const typed = v === undefined || v === null || v === '' ? NaN : Number(v);
    return Math.abs(drawnSize(MEASURES[k](B)) - typed) < 0.5;
  });
}
