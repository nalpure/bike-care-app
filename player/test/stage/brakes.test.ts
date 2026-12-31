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
import { libMeshes, mat, meshPoints } from './helpers.js';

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
      expect(Math.min(...holder.map((p) => p.distanceTo(foot))) * MM, 'nothing behind a foot').toBeLessThan(6);
    }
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
        expect(systemOf(p), p).toBe('brakes');
      }
    }
  });
});

describe('the derailleur hanger', () => {
  it.each(BIKES.filter(({ m }) => m.spec.gears === 'derailleur'))('lies on the dropout, held on both of its arms, with a hole for the axle and one for the derailleur ($name)', ({ m }) => {
    const B = m.spec;
    const ps = points(m, 'derailleur_hanger');
    const plate = points(m, 'frame_dropout').filter((p) => p.z > 0 && Math.hypot(p.x - B.rx, p.y - B.huby) < 0.035);
    expect(Math.abs(Math.min(...ps.map((p) => p.z)) - Math.max(...plate.map((p) => p.z))) * MM, 'not on the plate').toBeLessThan(0.3);
    const dirs = stayDirs(B);
    for (const [x, y] of [dirs.chain, dirs.seat]) {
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
