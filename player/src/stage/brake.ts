// The disc brakes at the wheels: disc and caliper. The parts are the library's front brake
// (hardtail_brake), drawn at both wheels: turned about the axle until the fork leg it came with lies along this bike's leg,
// at the back along the left seat stay. Which bikes have them: bikeSpec. What the calipers
// are bolted to is part of the frame and the fork (dropout.ts).
// Sizes are drawing values, not facts about a brake.

import * as T from 'three';
import type { BikeModel } from './bike.js';
import { stayDirs } from './frame.js';
import { tubeGeo } from './geo.js';
import { libGeo } from './library.js';
import { MOUNTS as M } from './mounts.js';
import { HP, steerAxis, type V2, type V3 } from './spec.js';

/** How far inside the left dropout the rear disc runs: the caliper's feet then lie in line with the dropout and the stays. */
const REAR_IN = 0.026;
/** One brake: the wheel's axle, the direction from it up the leg or stay that holds the caliper, and the disc's z. */
interface Place { axle: V2; up: V2; z: number }

/** A point `up` along the leg from the axle and `back` square to it, in the side plane. */
const at = ({ axle, up }: Place, u: number, back: number): V2 => [axle[0] + up[0] * u - up[1] * back, axle[1] + up[1] * u + up[0] * back];

function buildBrake(m: BikeModel, end: 'front' | 'rear', p: Place): void {
  const [hub, hubPart, parent] = end === 'front' ? [m.frontHub, 'front_wheel', m.steer] as const : [m.rearHub, 'rear_hub', m.bike] as const;
  const { pivot, discZ } = M.brake;
  const [ax, ay] = M.fork.axle;
  const dz = p.z - discZ;
  const disc = `${end}_brake_disc`;
  m.part(disc, hub);
  m.add(disc, libGeo('brake_disc'), [-ax, -ay, dz]);
  // the hub's neck out to the disc
  m.add(hubPart, tubeGeo([0, 0, -0.045], [0, 0, p.z], 0.028, 16), null, null, { k: 0.9 });

  const caliper = `${end}_brake_caliper`;
  m.part(caliper, parent);
  const turn = Math.atan2(p.up[1], p.up[0]) - Math.atan2(M.stem.axisD[1], M.stem.axisD[0]);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const pos: V3 = [p.axle[0] - (c * ax - s * ay), p.axle[1] - (s * ax + c * ay), dz];
  m.add(caliper, libGeo('brake_caliper'), pos, [0, 0, turn]);
  if (!m.spec.hydraulic) m.add(caliper, libGeo('brake_caliper_arm'), pos, [0, 0, turn], { k: 0.7 });
  else {
    // no arm: a round cap closes the body where it turned
    const [x, y] = at(p, pivot.up, pivot.back);
    m.add(caliper, new T.CylinderGeometry(0.02, 0.022, 0.03, 20), [x, y, pivot.z + dz + 0.03], [-HP, 0, 0], { k: 0.8 });
  }
}

/** Builds the parts `front_` and `rear_brake_disc` and `_caliper`. */
export function buildBrakes(m: BikeModel): void {
  const B = m.spec;
  if (!B.disc) return;
  const front: V2 = [B.FX, B.huby];
  if (B.forkKind === 'susp') {
    // the fork's own tabs hold it
    const { d } = steerAxis(B);
    buildBrake(m, 'front', { axle: front, up: [d[0], d[1]], z: M.brake.discZ });
  } else {
    const l = Math.hypot(B.HB[0] - B.FX, B.HB[1] - B.huby);
    buildBrake(m, 'front', { axle: front, up: [(B.HB[0] - B.FX) / l, (B.HB[1] - B.huby) / l], z: M.brake.discZ });
  }
  buildBrake(m, 'rear', { axle: [B.rx, B.huby], up: stayDirs(B).seat, z: REAR_IN - B.zDrop });
}
