// The derailleur hanger: set into the outside of the drive-side dropout and screwed to its two arms, with a leg down to the
// derailleur's bolt and the tab the B screw's tip rests on. One version, for a derailleur bolted to a hanger of the
// frame's own; another kind of hanger (UDH) would be a second builder here, with the same bolt and tab.
// Sizes are drawing values, not facts about a hanger.

import * as T from 'three';
import type { BikeModel } from './bike.js';
import { DRIVE } from './dropout.js';
import { stayDirs } from './frame.js';
import { hullShape, mergeGeo, once, slabGeo, tubeGeo } from './geo.js';
import { DEG, TAU, type V2 } from './spec.js';

/** z of the leg's two faces from the dropout's z (`BikeSpec.zDrop`): the inner is inside the dropout, the outer under the derailleur. */
const Z0 = -0.0055;
const Z1 = 0.0035;
/** z of the outer face round the axle and on the arms: a little out of the dropout */
const Z2 = DRIVE.outer + 0.002;
/** the holes: for the wheel's axle and for the derailleur's bolt */
const AXLE_HOLE = 0.0125;
const BOLT_HOLE = 0.0095;
/** the ears on the dropout's arms: how far from the axle their screws sit, and their radius */
const EAR = 0.052;
const EAR_R = 0.0115;

/** How far it is from the origin to the edge of a convex shape around it, in the direction `a`. */
function reach(pts: T.Vector2[], a: number): number {
  const [x, y] = [Math.cos(a), Math.sin(a)];
  let far = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const [ex, ey] = [q.x - p.x, q.y - p.y];
    const det = ex * y - ey * x;
    if (Math.abs(det) < 1e-12) return;
    const t = (p.y * x - p.x * y) / det;
    if (t >= -1e-9 && t <= 1 + 1e-9) far = Math.max(far, (p.x + ex * t) * x + (p.y + ey * t) * y);
  });
  return far;
}

/** One outline round several arms from the origin, the corners between them rounded. */
function armsShape(arms: Array<Array<[number, number, number]>>): T.Shape {
  const hulls = arms.map((circles) => hullShape(circles).getPoints());
  const angles = [...hulls.flat().map((p) => Math.atan2(p.y, p.x)), ...Array.from({ length: 36 }, (_, i) => (i / 36) * TAU - Math.PI)].sort((a, b) => a - b);
  const out: T.Vector2[] = [];
  let last = -Infinity;
  for (const a of angles) {
    if (a - last < 1.5 * DEG) continue;
    last = a;
    const r = hulls.reduce((sum, h) => sum + reach(h, a) ** 14, 0) ** (1 / 14);
    out.push(new T.Vector2(r * Math.cos(a), r * Math.sin(a)));
  }
  return new T.Shape(out);
}

const hole = (x: number, y: number, r: number) => new T.Path().absarc(x, y, r, 0, TAU, true) as T.Path;

/** Builds the part `derailleur_hanger` for a derailleur's bolt and the point its B screw's tip rests on (bike space). */
export function buildHanger(m: BikeModel, bolt: T.Vector3, tab: T.Vector3): void {
  const B = m.spec;
  const b: V2 = [bolt.x - B.rx, bolt.y - B.huby];
  const t: V2 = [tab.x - B.rx, tab.y - B.huby];
  // to whole degrees: bikes of nearly the same geometry then share the shape
  const dirs = stayDirs(B);
  const ears = [dirs.chain, dirs.seat].map(([x, y]) => Math.round(Math.atan2(y, x) / DEG));
  const geo = once(`hanger ${[...b, ...t].map((v) => v.toFixed(4))} ${ears}`, () => {
    const at = ears.map((e): V2 => [EAR * Math.cos(e * DEG), EAR * Math.sin(e * DEG)]);
    const head = armsShape(at.map(([x, y]) => [[0, 0, 0.021], [x, y, EAR_R]]));
    head.holes.push(hole(0, 0, AXLE_HOLE));
    const leg = armsShape([[[0, 0, 0.0205], [b[0], b[1], 0.018], [t[0], t[1], 0.006]]]);
    leg.holes.push(hole(0, 0, AXLE_HOLE), hole(b[0], b[1], BOLT_HOLE));
    // a raised ring round the axle, and the two screws' heads
    const ring = new T.Shape().absarc(0, 0, 0.0185, 0, TAU, false) as T.Shape;
    ring.holes.push(hole(0, 0, AXLE_HOLE));
    return mergeGeo([
      slabGeo(leg, Z0, Z1, 0.0015),
      slabGeo(head, Z0, Z2, 0.0015),
      slabGeo(ring, Z2 - 0.001, Z2 + 0.003, 0.001),
      ...at.map(([x, y]) => tubeGeo([x, y, Z2 - 0.001], [x, y, Z2 + 0.003], 0.0068, 16)),
    ]);
  });
  m.part('derailleur_hanger');
  m.add('derailleur_hanger', geo, [B.rx, B.huby, B.zDrop], null, { k: 0.8 });
  m.anchor('derailleur_hanger', m.bike, [B.rx + b[0] / 2, B.huby + b[1] / 2, B.zDrop + Z2 + 0.003]);
}
