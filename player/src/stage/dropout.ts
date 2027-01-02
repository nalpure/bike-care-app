// The ends that hold a wheel's axle: the rear dropouts, and the tips of a rigid fork (fork.ts). Each is one
// smooth solid (sculpt.ts): the round tubes flatten into a thick body round the axle, and a disc brake's mount is part of
// that body, so nothing stands out of its faces. Sizes are drawing values, not facts about a frame.

import * as T from 'three';
import { MOUNTS as M } from './mounts.js';
import { slabGeo } from './geo.js';
import { blend, ease, outlineDist, sculptGeo, slabField, type Field, type Slab } from './sculpt.js';
import { STAY_R, stayPts, TAU, type BikeSpec, type V2, type V3 } from './spec.js';

/** The body's radius round the axle, how round its edges are, and how far the corners between its pieces are filled. */
const BOSS = 0.034;
const EDGE = 0.0085;
const FILL = 0.03;
/** The hole the axle goes through, and the metal sleeve in it. The body's own hole is hidden under the sleeve's rim. */
export const AXLE_HOLE = 0.0125;
const SLEEVE = 0.0185;
const CUT_HOLE = 0.0155;
/** Between these distances from the axle a tube goes from the body's flat faces to its own round. */
const FLAT_TO = 0.1;
const ROUND_FROM = 0.21;
/** Half the body's thickness (12.5 mm in all) on the left and on a fork, in line with the tubes. */
const HALF = 0.0125;
/**
 * The drive side's inner and outer face, from the dropout's z (`BikeSpec.zDrop`): inside it stays clear of the chain on the
 * smallest sprocket; the hanger is set into the outside (hanger.ts). Towards the derailleur's bolt the outside drops to
 * `BY_BOLT`, below the hanger's own face, so the derailleur has room.
 */
export const DRIVE = { inner: -0.0142, outer: 0.0075, byBolt: 0.002 };
/** The cells of the mesh: 3 mm, smaller than the round of an edge (EDGE), or the outline gets wavy. */
const CELL = 0.006;

/** Points of a stay's centre line, evenly, from its front end to the dropout. */
export const stayLine = (B: BikeSpec, which: 'chain' | 'seat', sd: 1 | -1): V3[] =>
  new T.CatmullRomCurve3(stayPts(B, which, sd).map((p) => new T.Vector3(...p))).getSpacedPoints(40).map((p) => p.toArray() as V3);

/** The mount for a disc brake's caliper behind a leg or stay: a point `up` along it from the axle and `back` square to it. */
const onLeg = (axle: V2, up: V2, u: number, back: number): V2 => [axle[0] + up[0] * u - up[1] * back, axle[1] + up[1] * u + up[0] * back];
/** Its outline: it reaches back from the leg to a post under each of the caliper's feet, hollow between them. */
function mountOutline(axle: V2, up: V2): V2[] {
  const POST = 0.011;
  const { feet } = M.brake;
  const [hi, lo] = feet.up;
  const s = new T.Shape();
  const line = (u: number, back: number) => s.lineTo(...onLeg(axle, up, u, back));
  const curve = (cu: number, cb: number, u: number, back: number) => s.quadraticCurveTo(...onLeg(axle, up, cu, cb), ...onLeg(axle, up, u, back));
  s.moveTo(...onLeg(axle, up, hi + 0.022, 0));
  curve(hi + 0.012, 0.03, hi + POST, feet.back);
  line(hi - POST, feet.back);
  curve(hi - 0.02, 0.04, (hi + lo) / 2, 0.036);
  curve(lo + 0.02, 0.04, lo + POST, feet.back);
  line(lo - POST, feet.back);
  curve(lo - 0.026, 0.05, -0.027, 0.013);
  line(0, 0);
  return s.getPoints(6).map((p): V2 => [p.x, p.y]);
}

interface End {
  axle: V2;
  /** the tubes that end here: centre lines up to the axle, and radii; `oval`: half the width and half the thickness of a flat tube instead, by the distance from the axle */
  tubes: Array<{ line: V3[]; r: number; oval?: (far: number) => [number, number] }>;
  /** the body's faces (z) at a point of the side plane */
  faces: (x: number, y: number) => [number, number];
  mount?: V2[];
  /** a thin tube welded between two of them */
  strut?: { a: V3; b: V3; r: number };
  /** how far from the axle the solid ends; the tubes go on from there */
  cut: number;
}

function endGeo({ axle, tubes, faces, mount, strut, cut }: End): T.BufferGeometry {
  const far = (x: number, y: number) => Math.sqrt((x - axle[0]) ** 2 + (y - axle[1]) ** 2);
  const near = tubes.map((t) => ({ ...t, line: t.line.filter((p) => far(p[0], p[1]) < cut + 0.04) }));
  const at = (x: number, y: number): Slab => {
    let d = far(x, y) - BOSS;
    let best = Infinity;
    let zc = 0;
    let r = 0;
    for (const tube of near) {
      let off = Infinity;
      let z = 0;
      for (let i = 1; i < tube.line.length; i++) {
        const a = tube.line[i - 1];
        const b = tube.line[i];
        const ex = b[0] - a[0];
        const ey = b[1] - a[1];
        const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)));
        const qx = x - a[0] - ex * t;
        const qy = y - a[1] - ey * t;
        const l = qx * qx + qy * qy;
        if (l < off) {
          off = l;
          z = a[2] + (b[2] - a[2]) * t;
        }
      }
      off = Math.sqrt(off);
      const [wide, thick] = tube.oval?.(far(x, y)) ?? [tube.r, tube.r];
      d = blend(d, off - wide, FILL);
      if (off < best) [best, zc, r] = [off, z, thick];
    }
    let round = ease(FLAT_TO, ROUND_FROM, far(x, y));
    if (mount) {
      const m = outlineDist(mount, x, y);
      d = blend(d, m, FILL * 0.6);
      round *= ease(0, 0.05, m);
    }
    const [f0, f1] = faces(x, y);
    const mix = (flat: number, tube: number) => flat + (tube - flat) * round;
    return { d, z0: mix(f0, zc - r), z1: mix(f1, zc + r), round: mix(EDGE, r) };
  };
  const slab = slabField(at);
  const f: Field = (x, y, z) => {
    let d = slab(x, y, z);
    if (strut) {
      const { a, b, r } = strut;
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const w = [x - a[0], y - a[1], z - a[2]];
      const t = Math.min(1, Math.max(0, (w[0] * e[0] + w[1] * e[1] + w[2] * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2)));
      d = blend(d, Math.hypot(w[0] - e[0] * t, w[1] - e[1] * t, w[2] - e[2] * t) - r, 0.012);
    }
    return Math.max(d, far(x, y) - cut, CUT_HOLE - far(x, y));
  };
  const box = new T.Box3();
  const add = (x: number, y: number, z0: number, z1: number, r: number) => box.expandByPoint(new T.Vector3(x - r, y - r, z0)).expandByPoint(new T.Vector3(x + r, y + r, z1));
  add(...axle, ...faces(...axle), BOSS);
  for (const { line, r } of near) for (const p of line) if (far(p[0], p[1]) < cut + 0.01) add(p[0], p[1], p[2] - r, p[2] + r, r);
  for (const p of mount ?? []) add(...p, ...faces(...p), 0);
  box.expandByScalar(CELL * 1.5);
  return sculptGeo(f, box.min.toArray() as V3, box.max.toArray() as V3, CELL);
}

/** The sleeve in an axle's hole, from z0 to z1. */
function sleeveGeo([x, y]: V2, z0: number, z1: number): T.BufferGeometry {
  const s = new T.Shape().absarc(x, y, SLEEVE, 0, TAU, false) as T.Shape;
  s.holes.push(new T.Path().absarc(x, y, AXLE_HOLE, 0, TAU, true) as T.Path);
  return slabGeo(s, z0, z1, 0.0012);
}

/** The sleeves of both rear dropouts; with a hanger the drive side's ends behind it, the hanger has its own ring. */
export const dropoutSleeves = (B: BikeSpec, hanger: boolean): T.BufferGeometry[] => [
  sleeveGeo([B.rx, B.huby], B.zDrop + DRIVE.inner - 0.0002, B.zDrop + (hanger ? -0.0045 : DRIVE.outer + 0.0012)),
  sleeveGeo([B.rx, B.huby], -B.zDrop - HALF - 0.0012, -B.zDrop + HALF + 0.0012),
];
/** The sleeve of a fork's tip at z (`forkTipGeo`). */
export const forkSleeve = (axle: V2, z: number): T.BufferGeometry => sleeveGeo(axle, z - HALF - 0.0012, z + HALF + 0.0012);

/** One rear dropout with the last stretch of its two stays, up to `cut` from the axle. `bolt`: where a derailleur's bolt is. */
export function dropoutGeo(B: BikeSpec, sd: 1 | -1, cut: number, bolt: { x: number; y: number } | null): T.BufferGeometry {
  const axle: V2 = [B.rx, B.huby];
  const line = (which: 'chain' | 'seat'): V3[] => [...stayLine(B, which, sd), [...axle, sd * B.zDrop]];
  const [chain, seat] = [line('chain'), line('seat')];
  const tubes = [{ line: chain, r: STAY_R.chain }, { line: seat, r: STAY_R.seat }];
  if (sd > 0) {
    const faces = (x: number, y: number): [number, number] => {
      const low = bolt ? ease(0.064, 0.038, Math.hypot(x - bolt.x, y - bolt.y)) : 0;
      return [B.zDrop + DRIVE.inner, B.zDrop + DRIVE.outer + (DRIVE.byBolt - DRIVE.outer) * low];
    };
    return endGeo({ axle, tubes, faces, cut });
  }
  const faces = (): [number, number] => [-B.zDrop - HALF, -B.zDrop + HALF];
  if (!B.disc) return endGeo({ axle, tubes, faces, cut });
  // with a disc brake: its mount behind the seat stay, and a strut between the stays, outside the disc
  const e = stayPts(B, 'seat', sd).at(-1)!;
  const l = Math.hypot(e[0] - axle[0], e[1] - axle[1]);
  const nearest = (p: V3[]) => p.reduce((a, b) => (Math.abs(Math.hypot(b[0] - axle[0], b[1] - axle[1]) - 0.232) < Math.abs(Math.hypot(a[0] - axle[0], a[1] - axle[1]) - 0.232) ? b : a));
  return endGeo({ axle, tubes, faces, cut, mount: mountOutline(axle, [(e[0] - axle[0]) / l, (e[1] - axle[1]) / l]), strut: { a: nearest(chain), b: nearest(seat), r: 0.008 } });
}

/**
 * The tip of a rigid fork's leg: the leg's centre line down to the axle, half its width and half its thickness by the distance from the
 * axle; `mount`: this leg holds a disc brake's caliper.
 */
export function forkTipGeo(line: V3[], oval: (far: number) => [number, number], mount: boolean, cut: number): T.BufferGeometry {
  const [top, end] = [line[0], line[line.length - 1]];
  const axle: V2 = [end[0], end[1]];
  const l = Math.hypot(top[0] - axle[0], top[1] - axle[1]);
  return endGeo({
    axle, tubes: [{ line, r: oval(cut)[0], oval }], cut, faces: () => [end[2] - HALF, end[2] + HALF],
    mount: mount ? mountOutline(axle, [(top[0] - axle[0]) / l, (top[1] - axle[1]) / l]) : undefined,
  });
}
