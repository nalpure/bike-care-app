// The flat bar's real trigger shifter (a library part from the hardtail): which bikes draw it, that it sits on the drive
// grip as fitted beside the library grip, and that the front barrel adjuster sits on its cable exit and the gear cable
// leaves there.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { barrelTurn } from '../../src/stage/derailleur.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';
import type { V3 } from '../../src/stage/spec.js';
import { drawnGrip, libGrip, libMeshes, mat, name } from './helpers.js';

const MM = 500;
const real = (facts: Record<string, unknown>) => new BikeModel(bikeSpec(facts), mat);
const GEARED = (['flat', 'riser'] as const).flatMap((bar) => ['derailleur', 'hub_gear', 'gearbox'].flatMap((gt) =>
  [undefined, 'hydraulic'].map((act) => ({ 'bike.handlebar': bar, 'drive.gear_type': gt, ...(act ? { 'brakes.actuation': act } : {}) }))));

/** the knob on the shifter's cable exit (its own barrel adjuster), measured in library space as fitted beside the grip */
function port(): { a: V3; b: V3; r: number } {
  const p = (M as any).shifterPort;
  expect(p, 'the knob on the shifter\'s cable exit is measured (shifterPort in mounts.ts)').toBeDefined();
  return p;
}
/** the matrix of the one real shifter on this bike */
function shifter(m: BikeModel): T.Matrix4 {
  const fs = libMeshes(m, 'shifter_rear', 'shifter_trigger');
  expect(fs.length, `${name(m)}: the real shifter is drawn once`).toBe(1);
  return fs[0];
}
/** the knob's inner end (where the housing leaves) and outer end, in bike space where the shifter is drawn */
function knob(m: BikeModel): { a: T.Vector3; b: T.Vector3; r: number } {
  const p = port();
  const f = shifter(m);
  return { a: new T.Vector3(...p.a).applyMatrix4(f), b: new T.Vector3(...p.b).applyMatrix4(f), r: p.r };
}

describe('the flat bar\'s real trigger shifter', () => {
  it('is drawn on every flat and riser bar with gears (hub and gearbox too), on its own: no stand-in pieces', () => {
    for (const f of GEARED) {
      const m = real(f);
      shifter(m);
      let n = 0;
      m.parts.get('shifter_rear')!.group.traverse((o: any) => o.isMesh && o.userData.partId === 'shifter_rear' && n++);
      expect(n, `${JSON.stringify(f)}: meshes of the shifter`).toBe(1);
      m.dispose();
    }
  });

  it('is not drawn on single speed bikes, nor on drop bars (they keep their hoods)', () => {
    for (const f of [{ 'bike.handlebar': 'flat', 'drive.gear_type': 'single_speed' }, { 'bike.handlebar': 'riser', 'drive.gear_type': 'single_speed' }, { 'bike.handlebar': 'drop' }]) {
      const m = real(f);
      expect(libMeshes(m, 'shifter_rear', 'shifter_trigger'), JSON.stringify(f)).toEqual([]);
      m.dispose();
    }
  });

  it('sits square on the drive grip, keeping its angle to the ground, as fitted beside the library grip', () => {
    for (const bar of ['flat', 'riser']) {
      const m = real({ 'bike.handlebar': bar });
      const f = shifter(m);
      const L = libGrip(1);
      const D = drawnGrip(m, 1);
      const dir = (v: T.Vector3) => v.clone().transformDirection(f);
      expect(dir(L.a).angleTo(D.a) * T.MathUtils.RAD2DEG, `${bar}: along the grip`).toBeLessThan(0.2);
      expect(dir(L.up).angleTo(D.up) * T.MathUtils.RAD2DEG, `${bar}: angle to the ground`).toBeLessThan(0.2);
      expect(L.o.clone().applyMatrix4(f).distanceTo(D.o) * MM, `${bar}: at the grip's inner end (mm)`).toBeLessThan(0.1);
      m.dispose();
    }
  });

  it('carries the front barrel adjuster over its own knob: on the knob\'s axis, from its inner end to the shifter, wider', () => {
    for (const bar of ['flat', 'riser']) {
      const m = real({ 'bike.handlebar': bar, 'drive.gear_type': 'derailleur' });
      const k = knob(m);
      const bt = barrelTurn(m.spec, 'front_barrel');
      const axis = new T.Vector3(...bt.axis);
      const head = new T.Vector3(...bt.pos).addScaledVector(axis, -bt.len / 2);
      expect(head.distanceTo(k.a) * MM, `${bar}: the barrel's head at the knob's inner end (mm)`).toBeLessThan(0.5);
      expect(axis.angleTo(k.b.clone().sub(k.a)) * T.MathUtils.RAD2DEG, `${bar}: along the knob`).toBeLessThan(0.5);
      // buildFrontBarrel: the ribbed body is the first 3/4 of the barrel from its head, the thin stem the rest
      expect(Math.abs(0.75 * bt.len - k.a.distanceTo(k.b)) * MM, `${bar}: the body as long as the knob (mm)`).toBeLessThan(0.5);
      expect(((bt as { r?: number }).r ?? 0) * MM, `${bar}: the body wider than the knob (mm)`).toBeGreaterThan(k.r * MM);
      m.dispose();
    }
  });

  it('runs the gear cable out of the knob\'s inner end, where the housing leaves the shifter', () => {
    for (const f of GEARED.filter((x) => !x['brakes.actuation'])) {
      const m = real(f);
      const k = knob(m);
      // it starts inside, runs through the barrel and leaves at the knob's inner end
      const [p0, p1] = m.cable!.pts.map((q) => new T.Vector3(...q.p));
      expect(p1.distanceTo(k.a) * MM, `${JSON.stringify(f)}: the cable leaves at the knob's inner end (mm)`).toBeLessThan(0.5);
      expect(p0.clone().sub(k.a).angleTo(k.b.clone().sub(k.a)) * T.MathUtils.RAD2DEG, `${JSON.stringify(f)}: from inside, along the knob`).toBeLessThan(0.5);
      m.dispose();
    }
  });

  it('leaves room for a stand-in lever (hydraulic brakes): it clamps where the real drive lever would', () => {
    for (const bar of ['flat', 'riser']) {
      const m = real({ 'bike.handlebar': bar, 'brakes.actuation': 'hydraulic' });
      const g = drawnGrip(m, 1);
      // the stand-in's clamp: its first mesh, a short cylinder on the bar
      let clamp: T.Vector3 | null = null;
      m.parts.get('brake_lever')!.group.traverse((o: any) => { if (!clamp && o.isMesh && o.position.z > 0) clamp = o.position.clone(); });
      const t = clamp!.clone().sub(g.o).dot(g.a) * MM;
      expect(Math.abs(t - M.realLever.drive * MM), `${bar}: stand-in clamp ${t.toFixed(1)} mm from the grip, the real lever's ${(M.realLever.drive * MM).toFixed(1)}`).toBeLessThan(1);
      m.dispose();
    }
  });
});
