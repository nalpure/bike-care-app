// The frame, drawn by calculation from BikeSpec's points: tubes, the rear triangle's stays with their bridges, and the
// dropouts. Modelled on the FEHE hardtail (assets-src/overview.md), straight tubes only. Where the tubes meet:
// `topTubeLine` and `stayPts` (spec.ts). Sizes are drawing values, not facts about a frame.

import * as T from 'three';
import type { BikeModel } from './bike.js';
import { fitFor } from './derailleur.js';
import { dropoutGeo, dropoutSleeves, stayLine } from './dropout.js';
import { curveGeo, mergeGeo, tubeGeo } from './geo.js';
import { MOUNTS as M } from './mounts.js';
import { STAY_R, stayPts, topTubeLine, TUBE, type BikeSpec, type V2, type V3 } from './spec.js';

/** How far from the rear axle the frame belongs to the part `frame_dropout`: 13 cm (1 unit = 0.5 m). */
const STAY_END = 0.26;
/** How far outside the tyre the bridges between the stays run. */
const BRIDGE_GAP = 0.026;
const flat = (p: V2): V3 => [p[0], p[1], 0];

/** Unit directions in the side plane from the rear axle along the chainstay and the seat stay. */
export function stayDirs(B: BikeSpec): { chain: V2; seat: V2 } {
  const dir = (which: 'chain' | 'seat'): V2 => {
    const p = stayPts(B, which, 1);
    const e = p[p.length - 1];
    const l = Math.hypot(e[0] - B.rx, e[1] - B.huby);
    return [(e[0] - B.rx) / l, (e[1] - B.huby) / l];
  };
  return { chain: dir('chain'), seat: dir('seat') };
}

/** The point of a stay (its polyline) `d` from the rear axle, in the side plane's distance. */
export function stayAt(B: BikeSpec, which: 'chain' | 'seat', sd: 1 | -1, d: number): V3 {
  const p = stayPts(B, which, sd);
  const far = (q: V3) => Math.hypot(q[0] - B.rx, q[1] - B.huby);
  for (let i = 1; i < p.length; i++) {
    const [a, b] = [far(p[i - 1]), far(p[i])];
    if (d <= a && d >= b) return [0, 1, 2].map((k) => p[i - 1][k] + (p[i][k] - p[i - 1][k]) * ((a - d) / (a - b || 1))) as V3;
  }
  return d > far(p[0]) ? p[0] : p[p.length - 1];
}

/** Builds the parts `frame` and `frame_dropout` (the stays' last stretch and the dropouts, dropout.ts; node rear_end). */
export function buildFrame(m: BikeModel): void {
  const B = m.spec;
  const { ST, HT, HB, DT, bby, seatD } = B;
  m.part('frame');
  m.part('frame_dropout');
  const tubes: T.BufferGeometry[] = [];

  // the seat tube is as wide as the library collar's bore at its top (a fixed size), and thicker from the top tube down
  const down = (d: number): V3 => [ST[0] - seatD[0] * d, ST[1] - seatD[1] * d, 0];
  tubes.push(tubeGeo([0, bby, 0], down(0.09), TUBE.seat, 20));
  tubes.push(tubeGeo(down(0.09), down(0.065), TUBE.seat, 20, M.seat.boreR));
  tubes.push(tubeGeo(down(0.065), flat(ST), M.seat.boreR, 20));
  const [t0, t1] = topTubeLine(B);
  tubes.push(tubeGeo(flat(t0), flat(t1), TUBE.top, 18));
  tubes.push(tubeGeo(flat(HT), flat(HB), TUBE.head, 24));
  tubes.push(tubeGeo([0, bby, 0], flat(DT), TUBE.down, 24));
  tubes.push(tubeGeo([0, bby, -0.075], [0, bby, 0.075], TUBE.shell, 24));

  for (const sd of [1, -1] as const) {
    for (const which of ['chain', 'seat'] as const) {
      // the tube starts well inside the dropout's end
      const line = stayLine(B, which, sd).filter((p) => Math.hypot(p[0] - B.rx, p[1] - B.huby) > STAY_END - 0.03);
      tubes.push(curveGeo(line, STAY_R[which], 28, 14));
    }
    m.add('frame_dropout', dropoutGeo(B, sd, STAY_END, B.gears === 'derailleur' ? fitFor(B).bolt : null), null, null, { tint: 'frame' });
  }
  m.add('frame_dropout', mergeGeo(dropoutSleeves(B, B.gears === 'derailleur')), null, null, { tint: 'rims' });
  // a bridge between each pair of stays, just outside the tyre
  for (const which of ['chain', 'seat'] as const) {
    const [a, b] = ([1, -1] as const).map((sd) => stayAt(B, which, sd, B.rt + BRIDGE_GAP));
    tubes.push(tubeGeo(a, b, 0.009, 10));
  }
  m.add('frame', mergeGeo(tubes), null, null, { tint: 'frame' });
  m.anchor('frame', m.bike, [DT[0] / 2, (bby + DT[1]) / 2, 0.03]);
}
