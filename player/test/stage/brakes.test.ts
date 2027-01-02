// The disc brakes, measured on the drawn bike: which bikes have them, that each disc sits on its axle and turns with the
// wheel, and that each caliper reaches over its disc and is bolted to the frame or fork. And the derailleur hanger's fit
// on the dropout.

import * as T from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, fitFor } from '../../src/stage/bike.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';
import { partsOf, previewNode } from '../../src/stage/registry.js';
import { systemOf } from '../../src/stage/looks.js';
import { stayDirs } from '../../src/stage/frame.js';
import { facesAt, libMeshes, mat, meshPoints } from './helpers.js';

const MM = 500;
const DISC = { 'brakes.kind': 'disc' };
const FACTS: Array<[string, Record<string, unknown>]> = [
  ['mountain, brakes unknown', { 'bike.category': 'mtb', 'drive.rear_speeds': 12 }],
  ['mountain, hydraulic', { 'bike.category': 'mtb', ...DISC, 'brakes.actuation': 'hydraulic' }],
  ['mountain, no suspension', { 'bike.category': 'mtb', 'frame.suspension': 'rigid', ...DISC }],
  ['mountain, short chainstay', { 'bike.category': 'mtb', 'geometry.chainstay_mm': 405 }],
  ['road', { 'bike.category': 'road_gravel', 'drive.rear_speeds': 11, ...DISC }],
  ['city', { 'bike.category': 'trekking_city', ...DISC }],
  ['city, hub gear, suspension', { 'bike.category': 'trekking_city', 'drive.gear_type': 'hub_gear', 'frame.suspension': 'front', ...DISC }],
];
const BIKES = FACTS.map(([name, f]) => ({ name, m: new BikeModel(bikeSpec(f), mat) }));
afterAll(() => BIKES.forEach(({ m }) => m.dispose()));

const ENDS = ['front', 'rear'] as const;
const PARTS = ENDS.flatMap((e) => [`${e}_brake_disc`, `${e}_brake_caliper`]);
const points = (m: BikeModel, ...ids: string[]) => meshPoints(m, ids, 4).map(({ p }) => p);
const axle = (m: BikeModel, end: string): [number, number] => [end === 'front' ? m.spec.FX : m.spec.rx, m.spec.huby];
const off = (p: T.Vector3, [x, y]: [number, number]) => Math.hypot(p.x - x, p.y - y);
const middle = (ps: T.Vector3[]) => new T.Box3().setFromPoints(ps).getCenter(new T.Vector3());

describe('which bikes have disc brakes', () => {
  const has = (f: Record<string, unknown>) => {
    const m = new BikeModel(bikeSpec(f), mat);
    const out = PARTS.filter((p) => m.has(p));
    m.dispose();
    return out;
  };

  it('a bike with disc brakes, and a mountain bike whose brakes are not known', () => {
    for (const { name, m } of BIKES) expect(PARTS.filter((p) => m.has(p)), name).toEqual(PARTS);
  });

  it('no other bike', () => {
    for (const f of [{}, { 'bike.category': 'road_gravel' }, { 'bike.category': 'trekking_city' }, { 'bike.category': 'mtb', 'brakes.kind': 'rim' }, { 'brakes.kind': 'coaster' }]) {
      expect(has(f), JSON.stringify(f)).toEqual([]);
    }
  });
});

describe.each(BIKES)('disc brakes on a bike ($name)', ({ m }) => {
  it.each(ENDS)('the %s disc sits on the axle and turns with the wheel, the caliper does not', (end) => {
    const hub = end === 'front' ? m.frontHub : m.rearHub;
    const disc = points(m, `${end}_brake_disc`);
    expect(disc.length, 'no disc drawn').toBeGreaterThan(0);
    expect(off(middle(disc), axle(m, end)) * MM, 'the disc is off the axle').toBeLessThan(0.5);
    const before = { disc: disc[0], caliper: points(m, `${end}_brake_caliper`)[0] };
    hub.rotation.z = 1;
    const after = { disc: points(m, `${end}_brake_disc`)[0], caliper: points(m, `${end}_brake_caliper`)[0] };
    hub.rotation.z = 0;
    expect(after.disc.distanceTo(before.disc), 'the disc does not turn').toBeGreaterThan(0.005);
    expect(after.caliper.distanceTo(before.caliper), 'the caliper turns with the wheel').toBeLessThan(1e-9);
  });

  it.each(ENDS)('the %s caliper reaches over the disc on both sides, clear of the spokes', (end) => {
    const z = middle(points(m, `${end}_brake_disc`)).z;
    const over = points(m, `${end}_brake_caliper`).filter((p) => off(p, axle(m, end)) < M.brake.discR - 0.01);
    expect(over.some((p) => p.z > z + 0.004) && over.some((p) => p.z < z - 0.004), 'the caliper is not on both sides of the disc').toBe(true);
    expect(Math.max(...points(m, `${end}_brake_caliper`).map((p) => p.z)), 'in the spokes').toBeLessThan(-0.035);
  });

  it.each(ENDS)('the %s caliper is bolted on: both its feet lie on the frame or fork', (end) => {
    const [placed] = libMeshes(m, `${end}_brake_caliper`, 'brake_caliper');
    expect(placed, 'no caliper drawn').toBeDefined();
    const holder = points(m, end === 'front' ? 'fork' : 'frame_dropout');
    for (const tab of M.fork.brakeTabs) {
      const foot = new T.Vector3(...tab).applyMatrix4(placed);
      expect(holder.reduce((d, p) => Math.min(d, p.distanceTo(foot)), Infinity) * MM, 'nothing behind a foot').toBeLessThan(6);
    }
  });

  it('the rear mount and the stay beside it are one flat surface: no tube stands out', () => {
    const B = m.spec;
    const [ux, uy] = stayDirs(B).seat;
    const outer = [[0.05, 0], [0.09, 0], [0.13, 0], [0.05, 0.03], [0.09, 0.02], [0.13, 0.025], [0.02, 0.05]].map(([up, back]) => {
      const [x, y] = [B.rx + ux * up - uy * back, B.huby + uy * up + ux * back];
      const f = facesAt(m, 'frame_dropout', -1, x, y);
      expect(f, `nothing at ${up}, ${back}`).not.toBeNull();
      return f!.outer;
    });
    expect((Math.max(...outer) - Math.min(...outer)) * MM).toBeLessThan(0.3);
  });

  it.each(ENDS)('the %s disc touches neither frame nor fork', (end) => {
    const disc = points(m, `${end}_brake_disc`);
    const z = middle(disc.filter((p) => off(p, axle(m, end)) > M.brake.discR - 0.01)).z;
    const near = points(m, 'frame', 'frame_dropout', 'fork').filter((p) => off(p, axle(m, end)) < M.brake.discR + 0.002 && off(p, axle(m, end)) > 0.04);
    expect(near.length).toBeGreaterThan(0);
    // the disc is 2 mm thick: 1.5 mm of air on each side
    expect(Math.min(...near.map((p) => Math.abs(p.z - z))) * MM, 'the disc would rub').toBeGreaterThan(2.5);
  });
});

describe('the names of the brake parts', () => {
  it('only a cable brake has the arm the cable pulls', () => {
    const arms = Object.fromEntries(BIKES.map(({ name, m }) => [name, ENDS.map((e) => libMeshes(m, `${e}_brake_caliper`, 'brake_caliper_arm').length)]));
    expect(arms['mountain, hydraulic']).toEqual([0, 0]);
    expect(arms.road).toEqual([1, 1]);
  });

  it('a disc comes off with its wheel, but a tap on it names the disc and opens the brakes', () => {
    for (const end of ENDS) {
      expect(partsOf(`${end}_wheel`)).toContain(`${end}_brake_disc`);
      for (const p of [`${end}_brake_disc`, `${end}_brake_caliper`]) {
        expect(previewNode(p)).toBe(p);
        expect(systemOf(p, ['wheels', 'brakes']), p).toBe('brakes');
      }
    }
  });
});

describe('the derailleur hanger', () => {
  it('has a slim leg between a wider ring round the axle and a wider, round end at the bolt', () => {
    const { m } = BIKES[0];
    const B = m.spec;
    const { bolt } = fitFor(B);
    const l = Math.hypot(bolt.x - B.rx, bolt.y - B.huby);
    const [ux, uy] = [(bolt.x - B.rx) / l, (bolt.y - B.huby) / l];
    /** how wide the hanger is across the leg, mm, at a distance from the axle */
    const wide = (d: number) => {
      let n = 0;
      for (let w = -0.04; w <= 0.04; w += 0.0005) if (facesAt(m, 'derailleur_hanger', 1, B.rx + ux * d - uy * w, B.huby + uy * d + ux * w)) n++;
      return n * 0.0005 * MM;
    };
    expect(wide(l * 0.55)).toBeLessThan(15);
    expect(wide(l * 0.55)).toBeGreaterThan(10);
    // the bolt's hole is in the end's width: measured just before it
    expect(wide(l - 0.0105)).toBeGreaterThan(wide(l * 0.55) + 1.5);
  });

  it.each(BIKES.filter(({ m }) => m.spec.gears === 'derailleur'))('is set into the dropout, held on both of its arms, with a hole for the axle and one for the derailleur ($name)', ({ m }) => {
    const B = m.spec;
    const ps = points(m, 'derailleur_hanger');
    const dirs = stayDirs(B);
    for (const [x, y] of [dirs.chain, dirs.seat]) {
      // where the arm's screw sits: the hanger is set into the dropout and stands out of it a little
      const here = (p: T.Vector3) => Math.hypot(p.x - B.rx - x * 0.044, p.y - B.huby - y * 0.044) < 0.01;
      const out = facesAt(m, 'frame_dropout', 1, B.rx + x * 0.044, B.huby + y * 0.044)!.outer;
      const zs = ps.filter(here).map((p) => p.z);
      expect((Math.max(...zs) - out) * MM, 'the hanger is hidden in the dropout, or far off it').toBeGreaterThan(0.2);
      expect((Math.max(...zs) - out) * MM, 'the hanger stands far out of the dropout').toBeLessThan(4);
      expect(facesAt(m, 'derailleur_hanger', 1, B.rx + x * 0.044, B.huby + y * 0.044)!.inner, 'the hanger floats beside the dropout').toBeLessThan(out);
      expect(Math.max(...ps.map((p) => (p.x - B.rx) * x + (p.y - B.huby) * y)) * MM, 'does not reach along an arm').toBeGreaterThan(23);
    }
    const { bolt } = fitFor(B);
    for (const [what, at] of [['axle', [B.rx, B.huby]], ['derailleur bolt', [bolt.x, bolt.y]]] as const) {
      const r = Math.min(...ps.map((p) => off(p, [at[0], at[1]]))) * MM;
      expect(r, `no hole for the ${what}`).toBeGreaterThan(4);
      expect(r, `no hole for the ${what}`).toBeLessThan(7);
    }
  });
});
