// The disc brakes at the wheels: disc, caliper and what the caliper is bolted to. The parts are the library's front brake
// (hardtail_brake), drawn at both wheels: turned about the axle until the fork leg it came with lies along this bike's leg,
// at the back along the left seat stay. Which bikes have them: bikeSpec. A mount for rim brakes would be a sibling of `mountGeo`.
// Sizes are drawing values, not facts about a brake.

import * as T from 'three';
import type { BikeModel } from './bike.js';
import { stayAt, stayDirs } from './frame.js';
import { slabGeo, tubeGeo } from './geo.js';
import { libGeo } from './library.js';
import { MOUNTS as M } from './mounts.js';
import { HP, steerAxis, type V2, type V3 } from './spec.js';

/** How far inside the left dropout the rear disc runs: the caliper's feet then lie in line with the dropout and the stays. */
const REAR_IN = 0.026;
/** The mount: half its thickness, and half the length of the post under each foot. */
const FIN_T = 0.008;
const POST = 0.011;
/** How far from the rear axle the strut runs that braces the left stays against the brake: outside the disc. */
const STRUT = 0.236;

/** One brake: the wheel's axle, the direction from it up the leg or stay that holds the caliper, and the disc's z. */
interface Place { axle: V2; up: V2; z: number }

/** A point `up` along the leg from the axle and `back` square to it, in the side plane. */
const at = ({ axle, up }: Place, u: number, back: number): V2 => [axle[0] + up[0] * u - up[1] * back, axle[1] + up[1] * u + up[0] * back];

/** What a caliper is bolted to: a flat fin behind the leg or stay, ending in a post under each foot. */
function mountGeo(p: Place): T.BufferGeometry {
  const { feet, discZ } = M.brake;
  const [hi, lo] = feet.up;
  const q = (u: number, back: number) => new T.Vector2(...at(p, u, back));
  const s = new T.Shape();
  const line = (u: number, back: number) => s.lineTo(...at(p, u, back));
  const curve = (cu: number, cb: number, u: number, back: number) => s.quadraticCurveTo(...at(p, cu, cb), ...at(p, u, back));
  s.moveTo(q(hi + 0.034, 0).x, q(hi + 0.034, 0).y);
  curve(hi + 0.016, 0.03, hi + POST, feet.back);
  line(hi - POST, feet.back);
  curve(hi - 0.02, 0.04, (hi + lo) / 2, 0.036);
  curve(lo + 0.02, 0.04, lo + POST, feet.back);
  line(lo - POST, feet.back);
  // round the axle, like the dropout's own end
  curve(lo - 0.026, 0.05, -0.027, 0.013);
  curve(-0.034, -0.014, 0, -0.016);
  s.closePath();
  const z = p.z + feet.z - discZ;
  return slabGeo(s, z - FIN_T, z + FIN_T, 0.003, false);
}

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

/** Builds the parts `front_` and `rear_brake_disc` and `_caliper`, and the mounts as pieces of frame and fork. */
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
    const p: Place = { axle: front, up: [(B.HB[0] - B.FX) / l, (B.HB[1] - B.huby) / l], z: M.brake.discZ };
    buildBrake(m, 'front', p);
    m.add('fork', mountGeo(p));
  }
  const rear: Place = { axle: [B.rx, B.huby], up: stayDirs(B).seat, z: REAR_IN - B.zDrop };
  buildBrake(m, 'rear', rear);
  m.add('frame_dropout', mountGeo(rear), null, null, { tint: 'frame' });
  m.add('frame_dropout', tubeGeo(stayAt(B, 'chain', -1, STRUT), stayAt(B, 'seat', -1, STRUT), 0.008), null, null, { tint: 'frame' });
}
