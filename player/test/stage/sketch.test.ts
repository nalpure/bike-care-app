// The line sketch that stands in for the bike while a geometry slider moves (sketch.ts): it lies on the bike that is
// built when the finger lifts, whatever the geometry.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { partsOf } from '../../src/stage/registry.js';
import { sketchOf } from '../../src/stage/sketch.js';
import { mat } from './helpers.js';

/** a line may run this far outside the part it stands for (0.02: 10 mm) */
const NEAR = 0.02;
const BIKES: Array<[string, Record<string, unknown>]> = [
  ['mountain bike', { 'bike.category': 'mtb', 'geometry.reach_mm': 480, 'geometry.head_angle_deg': 65 }],
  ['road bike', { 'bike.category': 'road_gravel', 'geometry.stack_mm': 600 }],
  ['city bike', { 'bike.category': 'trekking_city', 'geometry.wheelbase_mm': 1150 }],
];

describe('the sketch of a bike', () => {
  it.each(BIKES)('lies on the 3D bike (%s)', (_, facts) => {
    const B = bikeSpec(facts);
    const m = new BikeModel(B, mat);
    const s = sketchOf(B);
    for (const { part, points } of s.lines) {
      // the whole of it: the frame's dropouts are a part of their own
      const box = partsOf(part).reduce((b, p) => b.expandByObject(m.parts.get(p)!.group), new T.Box3()).expandByScalar(NEAR);
      for (const [x, y] of points) expect(x >= box.min.x && x <= box.max.x && y >= box.min.y && y <= box.max.y, `${part} at ${x.toFixed(2)}, ${y.toFixed(2)}`).toBe(true);
    }
    for (const { part, at, r } of s.circles) {
      const box = new T.Box3().setFromObject(m.parts.get(part)!.group);
      const [mid, size] = [box.getCenter(new T.Vector3()), box.getSize(new T.Vector3())];
      expect(Math.hypot(mid.x - at[0], mid.y - at[1]), `${part}: its middle`).toBeLessThan(NEAR);
      // a wheel's line is in its tyre
      const edge = part.endsWith('wheel') ? 2 * B.tt : NEAR;
      expect(r, `${part}: its radius`).toBeLessThan(size.y / 2 + 0.005);
      expect(r, `${part}: its radius`).toBeGreaterThan(size.y / 2 - edge);
    }
    expect(new Set([...s.lines, ...s.circles].map((x) => x.part))).toEqual(new Set(['frame', 'fork', 'seat_post', 'saddle', 'handlebar', 'rear_wheel', 'front_wheel', 'chainring']));
  });
});
