// The rigid fork, measured on the drawn bike: one crown at the head tube that runs into both legs, legs that are wide at the
// crown and slim at the axle, room for the tyre, and tips that hold the axle on bikes with rim brakes as with discs.
// Where a disc brake's caliper is bolted: brakes.test.ts.

import * as T from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, type BikeSpec } from '../../src/stage/bike.js';
import { steerAxis, TUBE } from '../../src/stage/spec.js';
import { facesAt, mat, meshPoints } from './helpers.js';

const MM = 500;
// not Math.max(...v): too many points for one call
const max = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -Infinity);
const min = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);
const ROAD = { 'bike.category': 'road_gravel' };
const CITY = { 'bike.category': 'trekking_city' };
const FACTS: Array<[string, Record<string, unknown>]> = [
  ['road, rim brakes', { ...ROAD, 'brakes.kind': 'rim' }],
  ['road, discs', { ...ROAD, 'brakes.kind': 'disc' }],
  ['road, small wheels', { ...ROAD, 'geometry.wheel_bsd_mm': 584 }],
  ['road, long head tube, little room over the tyre', { ...ROAD, 'geometry.head_tube_mm': 170 }],
  ['city, rim brakes', { ...CITY, 'brakes.kind': 'rim' }],
  ['city, discs', { ...CITY, 'brakes.kind': 'disc' }],
  ['city, 26 inch', { ...CITY, 'geometry.wheel_bsd_mm': 559 }],
  ['mountain, no suspension', { 'bike.category': 'mtb', 'frame.suspension': 'rigid' }],
];
const BIKES = FACTS.map(([name, f]) => ({ name, m: new BikeModel(bikeSpec(f), mat) }));
afterAll(() => BIKES.forEach(({ m }) => m.dispose()));

/** The leg's line in the side plane, from the axle (0) to the head tube's bottom (1), and its length. */
const leg = (B: BikeSpec) => {
  const l = Math.hypot(B.HB[0] - B.FX, B.HB[1] - B.huby);
  const [ux, uy] = [(B.HB[0] - B.FX) / l, (B.HB[1] - B.huby) / l];
  return { l, at: (k: number, across = 0): [number, number] => [B.FX + ux * l * k + uy * across, B.huby + uy * l * k - ux * across] };
};
/** How wide a leg is from front to back at `k` along it, mm, measured with rays from the side. */
function width(m: BikeModel, sd: 1 | -1, k: number): number {
  const { at } = leg(m.spec);
  let n = 0;
  for (let w = -0.08; w <= 0.08; w += 0.001) if (facesAt(m, 'fork', sd, ...at(k, w))) n++;
  return n * 0.001 * MM;
}

describe.each(BIKES)('the rigid fork ($name)', ({ m }) => {
  const B = m.spec;
  const ps = meshPoints(m, ['fork'], 3).map(({ p }) => p);

  it('has legs that are wide at the crown and get slimmer towards the axle, from the front and from the side', () => {
    const [low, mid, high] = [0.4, 0.55, 0.7].map((k) => width(m, 1, k));
    expect(high, 'the leg is a thin stick below the crown').toBeGreaterThan(32);
    expect(high - mid, 'the leg does not taper').toBeGreaterThan(1.5);
    expect(mid - low, 'the leg does not taper').toBeGreaterThan(1.5);
    const thick = (k: number) => { const f = facesAt(m, 'fork', 1, ...leg(B).at(k))!; return (f.outer - f.inner) * MM; };
    expect(thick(0.7) - thick(0.4), 'the leg is as thick at the bottom as at the top').toBeGreaterThan(1);
    expect(width(m, 1, 0.55) / thick(0.55), 'the leg is round, not oval').toBeGreaterThan(1.5);
  });

  it('meets the head tube with a crown as wide as it, on the steering axis, with no gap between them', () => {
    const { p, d } = steerAxis(B);
    const up = (q: T.Vector3) => (q.x - p[0]) * d[0] + (q.y - p[1]) * d[1];
    const top = ps.filter((q) => up(q) > -0.006);
    const end = max(ps.map(up)) * MM;
    expect(end, 'the crown ends below the head tube').toBeGreaterThanOrEqual(0);
    expect(end, 'the crown reaches far into the head tube').toBeLessThan(8);
    const r = max(top.map((q) => Math.hypot((q.x - p[0]) * d[1] - (q.y - p[1]) * d[0], q.z)));
    expect(Math.abs(r - TUBE.head) * MM, 'not as wide as the head tube').toBeLessThan(2);
    expect(r, 'the crown stands out of the head tube').toBeLessThan(TUBE.head);
  });

  it('spends few triangles: the flat and straight areas are drawn with large ones', () => {
    let tris = 0;
    m.parts.get('fork')!.group.traverse((o) => { if (o instanceof T.Mesh) tris += (o.geometry.index ?? o.geometry.getAttribute('position')).count / 3; });
    expect(tris, 'triangles in the fork').toBeLessThan(7500);
    // the outer and inner sides of the legs: triangles whose corners all face sideways
    let flat = 0;
    m.parts.get('fork')!.group.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.geometry.index) return;
      const [n, i] = [o.geometry.getAttribute('normal'), o.geometry.index];
      for (let t = 0; t < i.count; t += 3) if ([0, 1, 2].every((k) => Math.abs(n.getZ(i.getX(t + k))) > 0.995)) flat++;
    });
    expect(flat, 'triangles on the flat sides').toBeGreaterThan(0);
    expect(flat / tris, 'the flat sides take many of them').toBeLessThan(0.15);
  });

  it('leaves room for the tyre', () => {
    const gap = min(ps.map((p) => Math.hypot(Math.hypot(p.x - B.FX, p.y - B.huby) - (B.rt - B.tt), p.z) - B.tt));
    expect(gap * MM).toBeGreaterThan(3);
  });

  it('holds the axle on both sides: a flat tip with a hole, and the axle reaches through it', () => {
    const { at } = leg(B);
    const axle = max(meshPoints(m, ['front_wheel'], 1).map(({ p }) => p).filter((p) => Math.hypot(p.x - B.FX, p.y - B.huby) < 0.012).map((p) => p.z));
    for (const sd of [1, -1] as const) {
      expect(facesAt(m, 'fork', sd, B.FX, B.huby), 'no hole').toBeNull();
      const f = facesAt(m, 'fork', sd, ...at(0.04, 0.012));
      expect(f, 'nothing round the axle').not.toBeNull();
      expect((f!.outer - f!.inner) * MM, 'the tip is not flat').toBeLessThan(16);
      expect(axle, 'the axle does not reach the tip').toBeGreaterThan(f!.inner);
      expect(f!.inner * MM, 'the tip stands in the hub').toBeGreaterThan(40);
    }
  });

  it('is one body: along a leg from the tip to the crown there is no gap and no step', () => {
    const { at } = leg(B);
    for (const sd of [1, -1] as const) {
      let last: { inner: number; outer: number } | null = null;
      for (let k = 0.12; k < 0.78; k += 0.01) {
        const f = facesAt(m, 'fork', sd, ...at(k));
        expect(f, `a gap at ${k.toFixed(2)}`).not.toBeNull();
        if (last) expect(Math.abs(f!.outer - last.outer) * MM, `a step at ${k.toFixed(2)}`).toBeLessThan(1.5);
        last = f;
      }
    }
  });
});
