// Shared by the 3D tests in this folder: points of a part's meshes, the sprocket check, the bikes with a
// derailleur, an animation context, a card, and the steering hinge's helpers. The 3D stage is tested
// without a browser; WebGL itself is covered by the browser walk (npm run test:e2e).

import * as T from 'three';
import { expect } from 'vitest';
import type { AnimCtx } from '../../src/stage/anim.js';
import { barrelPick } from '../../src/stage/barrel.js';
import { BikeModel, bikeSpec, type BikeSpec } from '../../src/stage/bike.js';
import { libGeo, type LibName } from '../../src/stage/library.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';
import { partsOf } from '../../src/stage/registry.js';
import { gripAxis, type V3 } from '../../src/stage/spec.js';
import { shownParts, type VisCard } from '../../src/stage/visibility.js';

export const mat = new T.MeshStandardMaterial();

/**
 * Points along every edge of every mesh of the given parts, in bike space. Library meshes (and the
 * derailleur's shared ones, userData.lib) are dense CAD meshes: their vertices only, every `stride`-th.
 * Pulleys (userData.pulley) are left out with `noPulleys`: the chain runs on them, beside the sprockets.
 */
export function meshPoints(m: BikeModel, ids: string[], steps = 6, opt: { stride?: number; noPulleys?: boolean } = {}): Array<{ part: string; p: T.Vector3 }> {
  m.bike.updateMatrixWorld(true);
  const out: Array<{ part: string; p: T.Vector3 }> = [];
  const a = new T.Vector3();
  const b = new T.Vector3();
  for (const id of ids) {
    m.parts.get(id)?.group.traverse((o: any) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.partId !== id) return;
      if (opt.noPulleys && o.userData.pulley) return;
      const pos = o.geometry.attributes.position;
      if (o.geometry.userData.lib) {
        for (let i = 0; i < pos.count; i += opt.stride ?? 1) out.push({ part: id, p: new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld) });
        return;
      }
      const idx = o.geometry.index;
      const count = idx ? idx.count : pos.count;
      const v = (i: number, t: T.Vector3) => t.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
      for (let i = 0; i + 2 < count; i += 3) {
        for (let e = 0; e < 3; e++) {
          v(i + e, a);
          v(i + ((e + 1) % 3), b);
          for (let k = 0; k <= steps; k++) out.push({ part: id, p: a.clone().lerp(b, k / steps) });
        }
      }
    });
  }
  return out;
}

/** The sprocket a point would cut into, or undefined. Sprocket teeth reach 0.0025 past the pitch circle. */
export function hitsSprocket(B: BikeSpec, p: T.Vector3, halfWidth: number, halfHeight: number, skip = -1): number | undefined {
  const d = Math.hypot(p.x - B.rx, p.y - B.huby);
  for (let j = 0; j < B.n; j++) {
    if (j === skip) continue;
    if (Math.abs(p.z - B.zs[j]) < B.sprT / 2 + halfWidth && d - halfHeight < B.rs[j] + 0.0025 + 0.002) return j;
  }
  return undefined;
}

/** Bikes with a derailleur: every cassette in spec.ts's table, and the spread ones (5 and 13 speeds). */
export const DER_BIKES = ([['road_gravel', [8, 9, 10, 11, 12]], ['trekking_city', [5, 7, 8, 9, 10]], ['mtb', [8, 9, 10, 11, 12, 13]]] as const)
  .flatMap(([cat, ns]) => ns.map((n) => ({ 'bike.category': cat, 'drive.gear_type': 'derailleur', 'drive.rear_speeds': n })));

export function ctxFor(m: BikeModel, focus: string[] = [], fact?: string): AnimCtx {
  return {
    spec: m.spec, focus, poseBefore: 'ground', pose: 'ground',
    barrel: barrelPick(m.spec.bar, fact), route: m.cableRoute,
    zOf: (i) => m.zOf(i),
    centerOf: (p) => {
      const x = m.parts.get(p);
      return x ? [x.center.x, x.center.y, x.center.z] : undefined;
    },
  };
}

export function card(m: BikeModel, focus: string[], show: string[] | null, more: Partial<VisCard> = {}): VisCard {
  const hot = new Set(focus.flatMap((n) => partsOf(n)).filter((p) => m.has(p)));
  return {
    ids: [...m.parts.keys()], hot, shown: show ? shownParts(hot, show, partsOf, (p) => m.has(p)) : null, hidden: new Set(),
    context: () => false, exploring: false, showAll: false, selected: null, ...more,
  };
}

// The steering hinge tests (steer.test.ts, steer-cable.test.ts)

export const A = 0.17;
/** every kind of bike: the three bars, every category with every gear type, an e-bike */
export const BIKES: Array<Record<string, unknown>> = [
  ...(['drop', 'flat', 'riser'] as const).map((bar) => ({ 'bike.handlebar': bar, 'drive.gear_type': 'derailleur' })),
  ...['mtb', 'road_gravel', 'trekking_city', 'cargo', 'unknown'].flatMap((cat) => ['derailleur', 'hub_gear', 'single_speed', 'gearbox'].map((gt) => ({ 'bike.category': cat, 'drive.gear_type': gt }))),
  { 'bike.category': 'trekking_city', 'bike.ebike': true, 'drive.gear_type': 'derailleur' },
  // brakes at the wheels: discs on the fork and in the hubs
  { 'bike.category': 'trekking_city', 'brakes.kind': 'disc' },
];
export const build = () => BIKES.map((f) => new BikeModel(bikeSpec(f), mat));
export const name = (m: BikeModel) => `${m.spec.kind} ${m.spec.bar} ${m.spec.gears}${m.spec.motor ? ' e-bike' : ''}`;
/** the hinge as setSteer's doc says, built here on its own: a turn by a about the line from HB up to HT (z = 0) */
export const hinge = (B: BikeSpec, a: number) => {
  const p = new T.Vector3(B.HB[0], B.HB[1], 0);
  const d = new T.Vector3(B.HT[0] - B.HB[0], B.HT[1] - B.HB[1], 0).normalize();
  return new T.Matrix4().makeTranslation(p.x, p.y, p.z).multiply(new T.Matrix4().makeRotationAxis(d, a)).multiply(new T.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
};
export const inSteer = (m: BikeModel, o: T.Object3D) => {
  for (let a: T.Object3D | null = o; a; a = a.parent) if (a === m.steer) return true;
  return false;
};
export const meshes = (m: BikeModel) => {
  const out: T.Mesh[] = [];
  m.bike.traverse((o: any) => o.isMesh && out.push(o));
  return out;
};
/** every mesh's world matrix (the bike is not posed in tests: world space is bike space) */
export const worlds = (m: BikeModel) => {
  m.bike.updateMatrixWorld(true);
  return new Map(meshes(m).map((o) => [o, o.matrixWorld.clone()]));
};
export const closeM = (a: T.Matrix4, b: T.Matrix4, label: string) => a.elements.forEach((v, i) => expect(v, label).toBeCloseTo(b.elements[i], 9));
export const closeV = (a: ArrayLike<number>, b: ArrayLike<number>, label: string) => [0, 1, 2].forEach((i) => expect(a[i], label).toBeCloseTo(b[i], 9));
export const pos = (o: T.Object3D) => new T.Vector3().setFromMatrixPosition(o.matrixWorld);
export const turned = (p: ArrayLike<number>, H: T.Matrix4) => new T.Vector3(p[0], p[1], p[2]).applyMatrix4(H).toArray();

// The real levers and shifter (levers.test.ts, shifter.test.ts)

/** the meshes of `part` drawn with the library geometry `lib`, each with its matrix into bike space */
export function libMeshes(m: BikeModel, part: string, lib: LibName): T.Matrix4[] {
  m.bike.updateMatrixWorld(true);
  const toBike = m.bike.matrixWorld.clone().invert();
  const out: T.Matrix4[] = [];
  m.parts.get(part)?.group.traverse((o: any) => {
    if (o.isMesh && o.geometry === libGeo(lib)) out.push(toBike.clone().multiply(o.matrixWorld));
  });
  return out;
}
/** a grip's axis: its inner end and the unit direction outwards; `up` is y made square to it */
function gripFrame(o: V3, b: V3) {
  const a = new T.Vector3(...b).sub(new T.Vector3(...o)).normalize();
  const up = new T.Vector3(0, 1, 0).addScaledVector(a, -a.y).normalize();
  return { o: new T.Vector3(...o), a, up };
}
/** the library grip of side sd (1 drive, -1 non-drive), and the grip as drawn on this bike */
export const libGrip = (sd: number) => gripFrame([M.grip.axisIn[0], M.grip.axisIn[1], sd * M.grip.gripIn], [M.grip.axisOut[0], M.grip.axisOut[1], sd * M.grip.gripOut]);
export const drawnGrip = (m: BikeModel, sd: number) => {
  const { a, b } = gripAxis(m.spec.barXf);
  return gripFrame([a[0], a[1], sd * a[2]], [b[0], b[1], sd * b[2]]);
};

/**
 * How far out a part's inner and outer faces are on one side of the bike (sd: 1 drive side, -1 the other) at a point of the
 * side plane: distances from the bike's centre plane, measured with a ray from the centre and one from outside.
 */
export function facesAt(m: BikeModel, part: string, sd: 1 | -1, x: number, y: number): { inner: number; outer: number } | null {
  m.bike.updateMatrixWorld(true);
  const from = (z: number, dir: number) => {
    const hit = new T.Raycaster(new T.Vector3(x, y, z * sd), new T.Vector3(0, 0, dir * sd)).intersectObject(m.parts.get(part)!.group, true).find((h) => h.object.userData.partId === part && (h.object as T.Mesh).isMesh);
    return hit ? hit.point.z * sd : null;
  };
  const [inner, outer] = [from(0, 1), from(1, -1)];
  return inner === null || outer === null ? null : { inner, outer };
}
