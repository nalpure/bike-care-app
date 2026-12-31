// Shapes made once and shared by every bike (`once`, `outlineOf` in geo.ts): freeing one bike leaves them to the others.

import * as T from 'three';
import { expect, it } from 'vitest';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { mat } from './helpers.js';

it('two bikes share sprockets and outlines, and freeing one frees only its own shapes', () => {
  const [a, b] = [380, 400].map((reach) => new BikeModel(bikeSpec({ 'bike.category': 'mtb', 'geometry.reach_mm': reach }), mat));
  const shapes = (m: BikeModel) => {
    const out: Array<{ name: string; geo: T.BufferGeometry }> = [];
    m.bike.traverse((o: any) => {
      if (o.isMesh) out.push({ name: o.userData.partId, geo: o.geometry });
      if (o.isLineSegments) out.push({ name: `the outline of ${o.parent.userData.partId}`, geo: o.geometry });
    });
    return out;
  };
  const kept = new Set(shapes(b).map((s) => s.geo));
  const freed = new Set<T.BufferGeometry>();
  const all = shapes(a);
  for (const { geo } of all) geo.addEventListener('dispose', () => freed.add(geo));
  a.dispose();
  const shared = new Set(all.filter((s) => kept.has(s.geo)).map((s) => s.name));
  for (const name of ['cassette', 'chainring', 'the outline of cassette', 'the outline of shifter_rear']) expect(shared, 'made again for every bike').toContain(name);
  expect(all.filter((s) => kept.has(s.geo) && freed.has(s.geo)).map((s) => s.name), 'freed under the other bike').toEqual([]);
  expect(all.filter((s) => !kept.has(s.geo) && !s.geo.userData.lib && !freed.has(s.geo)).map((s) => s.name), 'never freed').toEqual([]);
});
