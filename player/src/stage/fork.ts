// The rigid fork, of road and city bikes alike: a crown that starts as wide as the head tube and runs into two oval legs,
// which get slimmer down to a flat tip round the axle. It is made for each bike, because its length, its offset and the room
// for the tyre follow from the bike's facts; with disc brakes the left tip carries the caliper's mount and the legs run
// straight past the disc before they bend in. The shape is modelled on the fork of "Road Bike" by tanity (sketchfab.com,
// CC BY 4.0), measured, not copied: no mesh of it is shipped. Sizes are drawing values, not facts about a fork.

import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { forkSleeve, forkTipGeo } from './dropout.js';
import { mergeGeo } from './geo.js';
import { MOUNTS as M } from './mounts.js';
import { blend, ease, sculptGeo, type Field } from './sculpt.js';
import { HP, steerAxis, TAU, TUBE, type BikeSpec, type V2, type V3 } from './spec.js';

/** Half a leg's width from front to back, and half its thickness, at the tip and at the crown. */
const WIDE = { tip: 0.022, crown: 0.046 };
const THICK = { tip: 0.0125, crown: 0.021 };
/** How far out the tips sit on a bike without discs (a disc's caliper says it on the others). */
const TIP_Z = 0.106;
/** Room between tyre and leg, and between tyre and crown. */
const BESIDE = 0.016;
const ABOVE = 0.012;
/** How far the underside of the crown is below the head tube, where the tyre leaves that much room. */
const CROWN = 0.085;
/** Above a disc the legs start to bend in. */
const STRAIGHT = 0.19;
/** Where the tip's solid ends and the leg goes on; the pieces overlap by `LAP`. */
const TIP_CUT = 0.228;
const LAP = 0.006;
/** The crown's own edges come out ragged, so they are hidden: its top in the head tube, this far up and this much slimmer, and its lower ends in the legs. */
const HIDE = { up: 0.012, in: 0.0012 };
/** The cells of the crown's mesh. */
const CELL = 0.009;

/** Half the legs' distance at the axle. */
export const forkTipZ = (B: Pick<BikeSpec, 'disc'>): number => (B.disc ? -M.brake.feet.z : TIP_Z);

/**
 * The fork's pieces in bike space: the body, and the metal sleeves in the tips. They are worked out in the fork's own frame:
 * the axle at 0, y up the legs to the head tube's bottom, x square to it, forwards.
 */
export function rigidFork(B: BikeSpec): { body: T.BufferGeometry; sleeves: T.BufferGeometry } {
  const [hx, hy] = [B.HB[0] - B.FX, B.HB[1] - B.huby];
  const L = Math.hypot(hx, hy);
  const tipZ = forkTipZ(B);
  const topZ = Math.max(0.076, B.tt + BESIDE + THICK.crown);
  // the crown's arch: half a circle from leg to leg, its centre at `spring`
  const under = Math.max(B.rt + ABOVE, L - CROWN);
  const top = under + THICK.crown;
  const spring = top - topZ;
  const from = B.disc ? STRAIGHT : 0.04;
  const legZ = (y: number) => tipZ + (topZ - tipZ) * ease(from, spring, y);
  const along = (y: number) => Math.min(1, Math.max(0, y / spring));
  const wide = (y: number) => WIDE.tip + (WIDE.crown - WIDE.tip) * along(y);
  const thick = (y: number) => THICK.tip + (THICK.crown - THICK.tip) * along(y);

  // the crown, one solid: the arch with the tops of the legs, and a collar on the steering axis up to the head tube
  const { d } = steerAxis(B);
  const axis: V2 = [(d[0] * hy - d[1] * hx) / L, (d[0] * hx + d[1] * hy) / L];
  const low = spring - 0.05;
  const field: Field = (x, y, z0) => {
    const z = Math.abs(z0);
    const q = y < spring ? z - legZ(y) : Math.sqrt(z * z + (y - spring) ** 2) - topZ;
    // slimmer than the leg at its lower end, which is inside it
    const r = thick(y) - HIDE.in * ease(low + 0.02, low + 0.01, y);
    const body = Math.sqrt(Math.max(Math.abs(x) - wide(y) + thick(y), 0) ** 2 + q * q) - r;
    // the collar: up and across from the head tube's bottom
    const up = x * axis[0] + (y - L) * axis[1];
    const across = Math.hypot(x * axis[1] - (y - L) * axis[0], z) - TUBE.head + HIDE.in;
    const collar = Math.max(across, top - L - up);
    return Math.max(blend(body, collar, 0.03), up - HIDE.up, low - y);
  };
  const out = topZ + THICK.crown + 2 * CELL;
  const fore = WIDE.crown + 0.02;
  const crown = sculptGeo(field, [-fore, low - 2 * CELL, -out], [fore, L + HIDE.up + 0.02, out], CELL);

  const pieces = [crown];
  const sleeves: T.BufferGeometry[] = [];
  for (const sd of [1, -1] as const) {
    pieces.push(legGeo(TIP_CUT - LAP, low + 0.02, (y) => ({ z: sd * legZ(y), wide: wide(y), thick: thick(y) })));
    const line = Array.from({ length: 8 }, (_, i): V3 => { const y = (TIP_CUT + 0.04) * (1 - i / 7); return [0, y, sd * legZ(y)]; });
    pieces.push(forkTipGeo(line, (far) => [wide(far), thick(far)], B.disc && sd < 0, TIP_CUT));
    sleeves.push(forkSleeve([0, 0], sd * tipZ));
  }
  const toBike = new T.Matrix4().makeRotationZ(Math.atan2(hy, hx) - HP).setPosition(B.FX, B.huby, 0);
  // the body's pieces share no points: joining them again (mergeGeo) would take longer than making them
  return { body: mergeGeometries(pieces).applyMatrix4(toBike), sleeves: mergeGeo(sleeves).applyMatrix4(toBike) };
}

/** A leg between two heights: at each one an oval, flat on its sides and round in front and behind. */
function legGeo(y0: number, y1: number, at: (y: number) => { z: number; wide: number; thick: number }): T.BufferGeometry {
  const [RINGS, ROUND] = [16, 20];
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const y = y0 + ((y1 - y0) * i) / RINGS;
    const { z, wide, thick } = at(y);
    for (let j = 0; j < ROUND; j++) {
      // half the points round the front, half round the back
      const front = j < ROUND / 2;
      const a = (((j % (ROUND / 2)) / (ROUND / 2 - 1)) - 0.5) * (TAU / 2) + (front ? 0 : TAU / 2);
      pos.push((front ? 1 : -1) * (wide - thick) + thick * Math.cos(a), y, z + thick * Math.sin(a));
      if (i === RINGS) continue;
      const [p, q] = [i * ROUND + j, i * ROUND + ((j + 1) % ROUND)];
      index.push(p, p + ROUND, q, q, p + ROUND, q + ROUND);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
