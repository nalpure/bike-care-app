// The drop bar's real cockpit (library parts from the Canyon road bike): which bikes draw it, that it sits on the head tube
// and in the stem's clamp, and that the parts that move on a real lever are pieces of their own.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import type { LibName } from '../../src/stage/library.js';
import { libGeo } from '../../src/stage/library.js';
import { steerAxis } from '../../src/stage/spec.js';
import { libMeshes, mat } from './helpers.js';

const MM = 500;
/** each piece and the 3D part it belongs to, on a bike with a rear shifter */
const PIECES: Array<[LibName, string]> = [
  ['drop_stem', 'handlebar'], ['drop_bar', 'handlebar'], ['drop_tape', 'handlebar'],
  ['drop_hood_nondrive', 'brake_lever'], ['drop_blade_nondrive', 'brake_lever'], ['drop_blade_drive', 'brake_lever'],
  ['drop_hood_drive', 'shifter_rear'], ['drop_paddle', 'shifter_rear'],
];
const ROAD = { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur' };
const bike = (facts: Record<string, unknown>) => new BikeModel(bikeSpec(facts), mat);
/** the points of a drawn piece in bike space */
function drawn(m: BikeModel, lib: LibName, part: string): T.Vector3[] {
  const fs = libMeshes(m, part, lib);
  expect(fs.length, `${lib} is drawn once, in ${part}`).toBe(1);
  const p = libGeo(lib).getAttribute('position');
  return Array.from({ length: p.count }, (_, i) => new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(fs[0]));
}
const box = (p: T.Vector3[]) => new T.Box3().setFromPoints(p);

describe('the drop bar\'s real cockpit', () => {
  it('a drop bar draws the road stem, bar, tape, hoods, brake blades and shift paddle, and not the flat bar\'s stem', () => {
    const m = bike(ROAD);
    for (const [lib, part] of PIECES) expect(libMeshes(m, part, lib).length, `${lib} in ${part}`).toBe(1);
    expect(libMeshes(m, 'handlebar', 'stem').length, 'the flat bar\'s stem on a drop bar').toBe(0);
  });

  it('a flat or riser bar draws none of it', () => {
    for (const bar of ['flat', 'riser']) {
      const m = bike({ ...ROAD, 'bike.handlebar': bar });
      for (const [lib, part] of PIECES) expect(libMeshes(m, part, lib).length, `${bar}: ${lib}`).toBe(0);
    }
  });

  it('without a rear shifter the right hood is a brake lever, and there is no shift paddle', () => {
    const m = bike({ ...ROAD, 'drive.gear_type': 'single_speed' });
    expect(libMeshes(m, 'brake_lever', 'drop_hood_drive').length, 'right hood').toBe(1);
    expect(libMeshes(m, 'brake_lever', 'drop_paddle').length, 'paddle').toBe(0);
  });

  it('the stem sits on the head tube\'s top, round the steering axis, at every head angle', () => {
    for (const cat of ['road_gravel', 'trekking_city', 'mtb']) {
      const m = bike({ ...ROAD, 'bike.category': cat });
      const { p, d } = steerAxis(m.spec);
      const P = new T.Vector3(...p), D = new T.Vector3(...d), F = new T.Vector3(d[1], -d[0], 0);
      const top = new T.Vector3(m.spec.HT[0], m.spec.HT[1], 0).sub(P).dot(D);
      const q = drawn(m, 'drop_stem', 'handlebar').map((v) => v.sub(P));
      const low = Math.min(...q.map((v) => v.dot(D)));
      expect(Math.abs(low - top) * MM, `${cat}: the stem's foot off the head tube's top, mm`).toBeLessThan(0.5);
      const foot = q.filter((v) => v.dot(D) < low + 4 / MM).map((v) => v.dot(F) * MM);
      expect(Math.abs((Math.min(...foot) + Math.max(...foot)) / 2), `${cat}: the foot beside the steering axis, mm`).toBeLessThan(1);
    }
  });

  it('the bar runs through the clamp, the blades hang in front of it and reach down, the same on both sides', () => {
    const m = bike(ROAD);
    const { C, S } = m.spec;
    const mid = box(drawn(m, 'drop_bar', 'handlebar').filter((v) => Math.abs(v.z) * MM < 60)).getCenter(new T.Vector3());
    expect(Math.hypot(mid.x - C[0], mid.y - C[1]) * MM, 'bar off the clamp, mm').toBeLessThan(1);
    const [l, r] = (['drop_blade_nondrive', 'drop_blade_drive'] as const).map((n) => box(drawn(m, n, 'brake_lever')));
    expect(Math.abs(l.min.z + r.max.z) * MM, 'blades not mirrored, mm').toBeLessThan(1);
    const size = r.getSize(new T.Vector3());
    expect(size.y, 'the blade lies flat').toBeGreaterThan(2 * size.x);
    expect(r.min.x, 'the blade is not in front of the clamp').toBeGreaterThan(C[0]);
    expect(box(drawn(m, 'drop_hood_drive', 'shifter_rear')).containsPoint(new T.Vector3(...S)), 'the shifter\'s spot is not on its hood').toBe(true);
  });

  it('the gear cable starts in the shifter\'s hood and runs under the bar tape towards the stem', () => {
    const m = bike(ROAD);
    const { C } = m.spec;
    const hood = box(drawn(m, 'drop_hood_drive', 'shifter_rear'));
    expect(hood.containsPoint(new T.Vector3(...m.cableRoute[0])), 'the cable does not start in the hood').toBe(true);
    // the bar is straight across here, and its tape ends 62 mm from the middle
    const run = m.cableRoute.slice(0, m.cableRoute.findIndex((p) => p[2] * MM < 70)).filter((p) => p[2] * MM < 165);
    expect(run.length, 'points of the cable along the bar').toBeGreaterThan(1);
    for (const p of run) expect(Math.hypot(p[0] - C[0], p[1] - C[1]) * MM, `cable outside the tape at z ${(p[2] * MM).toFixed(0)}, mm from the bar's middle`).toBeLessThan(17);
  });
});
