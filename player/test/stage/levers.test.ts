// The flat bar's real brake levers (library parts from the hardtail): which bikes draw them, and that each sits on its
// grip's axis, square to it, keeping its angle to the ground, the same distance inboard of the grip on both sides.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { libGeo, type LibName } from '../../src/stage/library.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';
import { gripAxis, type V3 } from '../../src/stage/spec.js';
import { mat } from './helpers.js';

const MM = 500;
const LEVERS: Array<[LibName, 1 | -1]> = [['brake_lever_drive', 1], ['brake_lever_nondrive', -1]];

/** the meshes of `part` drawn with the library geometry `lib`, each with its matrix into bike space */
function libMeshes(m: BikeModel, part: string, lib: LibName): T.Matrix4[] {
  m.bike.updateMatrixWorld(true);
  const toBike = m.bike.matrixWorld.clone().invert();
  const out: T.Matrix4[] = [];
  m.parts.get(part)?.group.traverse((o: any) => {
    if (o.isMesh && o.geometry === libGeo(lib)) out.push(toBike.clone().multiply(o.matrixWorld));
  });
  return out;
}
/** the matrix of the one real lever `lib` on this bike */
function lever(m: BikeModel, lib: LibName): T.Matrix4 {
  const fs = libMeshes(m, 'brake_lever', lib);
  expect(fs.length, `${m.spec.bar} bar: the real lever ${lib} is drawn once`).toBe(1);
  return fs[0];
}

/** a grip's axis: its inner end and the unit direction outwards; `up` is y made square to it */
function frame(o: V3, b: V3) {
  const a = new T.Vector3(...b).sub(new T.Vector3(...o)).normalize();
  const up = new T.Vector3(0, 1, 0).addScaledVector(a, -a.y).normalize();
  return { o: new T.Vector3(...o), a, up };
}
const libGrip = (sd: number) => frame([M.grip.axisIn[0], M.grip.axisIn[1], sd * M.grip.gripIn], [M.grip.axisOut[0], M.grip.axisOut[1], sd * M.grip.gripOut]);
const drawnGrip = (m: BikeModel, sd: number) => {
  const { a, b } = gripAxis(m.spec.barXf);
  return frame([a[0], a[1], sd * a[2]], [b[0], b[1], sd * b[2]]);
};

/** the lever's clamp on the drawn grip's axis: its bore, the vertices within 13 mm of the axis (the hardtail's bar is
 *  22.2 mm there) inboard of 10 mm into the grip. Its middle along the axis (mm from the grip's inner end, negative
 *  inboard: the middle of the band, as the vertices are not spread evenly) and how far their centre is off the axis (mm). */
function clamp(m: BikeModel, lib: LibName, sd: number): { t: number; off: number } {
  const f = lever(m, lib);
  const g = drawnGrip(m, sd);
  const pos = libGeo(lib).getAttribute('position');
  const c = new T.Vector3();
  const ts: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(f).sub(g.o);
    const t = p.dot(g.a);
    const q = p.clone().addScaledVector(g.a, -t);
    if (q.length() * MM < 13 && t * MM < 10) { c.add(q); ts.push(t * MM); }
  }
  expect(ts.length, `${lib}: vertices of its bore`).toBeGreaterThan(50);
  return { t: (Math.min(...ts) + Math.max(...ts)) / 2, off: (c.length() / ts.length) * MM };
}

const real = (facts: Record<string, unknown>) => new BikeModel(bikeSpec(facts), mat);

describe('the flat bar\'s real brake levers', () => {
  const FLAT = (['flat', 'riser'] as const).flatMap((bar) => ['derailleur', 'hub_gear', 'gearbox', 'single_speed'].flatMap((gt) =>
    [undefined, 'cable'].map((act) => ({ 'bike.handlebar': bar, 'drive.gear_type': gt, ...(act ? { 'brakes.actuation': act } : {}) }))));

  it('are drawn on flat and riser bars unless the brakes are hydraulic, one each side', () => {
    for (const f of FLAT) {
      const m = real(f);
      for (const [lib] of LEVERS) expect(libMeshes(m, 'brake_lever', lib).length, `${JSON.stringify(f)}: ${lib}`).toBe(1);
      m.dispose();
    }
  });

  it('sit square on the grip\'s axis, keeping their angle to the ground, as fitted beside the library grip', () => {
    for (const bar of ['flat', 'riser']) {
      const m = real({ 'bike.handlebar': bar });
      for (const [lib, sd] of LEVERS) {
        const f = lever(m, lib);
        const L = libGrip(sd);
        const D = drawnGrip(m, sd);
        const dir = (v: T.Vector3) => v.clone().transformDirection(f);
        expect(dir(L.a).angleTo(D.a) * T.MathUtils.RAD2DEG, `${bar} ${lib}: along the grip`).toBeLessThan(0.2);
        expect(dir(L.up).angleTo(D.up) * T.MathUtils.RAD2DEG, `${bar} ${lib}: angle to the ground`).toBeLessThan(0.2);
        expect(clamp(m, lib, sd).off, `${bar} ${lib}: clamp centred on the axis (mm)`).toBeLessThan(2);
      }
      m.dispose();
    }
  });

  it('clamp just inboard of the grip, the same distance in on both sides', () => {
    for (const bar of ['flat', 'riser']) {
      const m = real({ 'bike.handlebar': bar });
      const [d, n] = LEVERS.map(([lib, sd]) => clamp(m, lib, sd).t);
      expect(Math.abs(d - n), `${bar}: drive ${d.toFixed(1)} mm, non-drive ${n.toFixed(1)} mm`).toBeLessThan(1);
      for (const t of [d, n]) {
        expect(t, bar).toBeLessThan(-5);
        expect(t, bar).toBeGreaterThan(-50);
      }
      m.dispose();
    }
  });

  it('are not drawn on hydraulic brakes (the stand-in lever stays) or on drop bars', () => {
    for (const f of [{ 'bike.handlebar': 'flat', 'brakes.actuation': 'hydraulic' }, { 'bike.handlebar': 'riser', 'brakes.actuation': 'hydraulic' }, { 'bike.handlebar': 'drop' }]) {
      const m = real(f);
      for (const [lib] of LEVERS) expect(libMeshes(m, 'brake_lever', lib), JSON.stringify(f)).toEqual([]);
      expect(m.has('brake_lever'), JSON.stringify(f)).toBe(true);
      m.dispose();
    }
  });
});
