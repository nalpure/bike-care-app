// The derailleur hanger: set into the outside of the drive-side dropout and screwed to its two arms, with a leg down to the
// derailleur's bolt and the tab the B screw's tip rests on. One version, for a derailleur bolted to a hanger of the
// frame's own; another kind of hanger (UDH) would be a second builder here, with the same bolt and tab.
// Sizes are drawing values, not facts about a hanger.

import * as T from 'three';
import type { BikeModel } from './bike.js';
import { AXLE_HOLE, DRIVE } from './dropout.js';
import { stayDirs } from './frame.js';
import { mergeGeo, once, slabGeo } from './geo.js';
import { blend, traceOutline } from './sculpt.js';
import { DEG, TAU, type V2 } from './spec.js';

/** z of the leg's two faces from the dropout's z (`BikeSpec.zDrop`): the inner is inside the dropout, the outer under the derailleur. */
const Z0 = -0.0055;
const Z1 = 0.0035;
/** z of the outer face round the axle and on the arms: a little out of the dropout */
const Z2 = DRIVE.outer + 0.002;
/** the hole for the derailleur's bolt; the axle's is the dropout's */
const BOLT_HOLE = 0.0095;
/** radii: the plate round the axle and the thick ring on it, half the leg's width, the leg's end round the bolt, the tab */
const HUB_R = 0.0235;
const RING_R = 0.0205;
const LEG_R = 0.0125;
const END_R = 0.0175;
const TAB_R = 0.0065;
/** the ears on the dropout's arms: how far from the axle their screws sit, and their radius */
const EAR = 0.052;
const EAR_R = 0.0115;

/** Distance to a bar between two points in the side plane, with its radius at each end. */
function bar(x: number, y: number, a: V2, b: V2, ra: number, rb = ra): number {
  const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)));
  return Math.hypot(x - a[0] - ex * t, y - a[1] - ey * t) - ra - (rb - ra) * t;
}
/** A plate's outline, traced round its pieces joined with rounded corners. */
const outline = (d: (x: number, y: number) => number): T.Shape => new T.Shape(traceOutline(d, [-HUB_R * 0.71, HUB_R * 0.71], 0.0045).map(([x, y]) => new T.Vector2(x, y)));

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
    const axle: V2 = [0, 0];
    const disc = (x: number, y: number) => Math.hypot(x, y) - HUB_R;
    const head = outline((x, y) => at.reduce((d, e) => blend(d, bar(x, y, axle, e, 0.013, EAR_R), 0.02), disc(x, y)));
    head.holes.push(hole(0, 0, AXLE_HOLE));
    const leg = outline((x, y) => blend(blend(blend(disc(x, y), bar(x, y, axle, b, LEG_R), 0.02), bar(x, y, b, b, END_R), 0.02), bar(x, y, b, t, TAB_R), 0.012));
    leg.holes.push(hole(0, 0, AXLE_HOLE), hole(b[0], b[1], BOLT_HOLE));
    // the thick ring round the axle, and the two screws' heads
    const ring = new T.Shape().absarc(0, 0, RING_R, 0, TAU, false) as T.Shape;
    ring.holes.push(hole(0, 0, AXLE_HOLE));
    return mergeGeo([
      slabGeo(leg, Z0, Z1, 0.0015),
      slabGeo(head, Z0, Z2, 0.0015),
      slabGeo(ring, Z2 - 0.001, Z2 + 0.0055, 0.0015),
      ...at.map((e) => screwHead(e, Z2)),
    ]);
  });
  m.part('derailleur_hanger');
  m.add('derailleur_hanger', geo, [B.rx, B.huby, B.zDrop], null, { k: 0.8 });
  m.anchor('derailleur_hanger', m.bike, [B.rx + b[0] / 2, B.huby + b[1] / 2, B.zDrop + Z2 + 0.003]);
}

/** A screw's head at a point of the plate, rounded, with a hexagonal socket. */
function screwHead([x, y]: V2, z: number): T.BufferGeometry {
  const s = new T.Shape().absarc(x, y, 0.0072, 0, TAU, false) as T.Shape;
  s.holes.push(new T.Path(Array.from({ length: 6 }, (_, i) => new T.Vector2(x + 0.0034 * Math.cos((-i / 6) * TAU), y + 0.0034 * Math.sin((-i / 6) * TAU)))));
  return slabGeo(s, z - 0.001, z + 0.0032, 0.0014);
}
