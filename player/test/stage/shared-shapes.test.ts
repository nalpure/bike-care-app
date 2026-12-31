// A slider step on the Geometry page builds the bike anew: large shapes that stay the same are made once (`once`,
// `outlineOf` in geo.ts) and shared by every bike, and the bike before is freed only when the next one has taken over.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { ViewScene } from '../../src/stage/view.js';
import { mat } from './helpers.js';

/** Points from which making a shape takes long enough to be felt while a slider moves. */
const LARGE = 1000;
const bike = (category: string, reach: number) => bikeSpec({ 'bike.category': category, 'geometry.reach_mm': reach });
/** every shape and outline of a bike, in the order they were built */
function shapes(m: BikeModel): Array<{ name: string; geo: T.BufferGeometry }> {
  const out: Array<{ name: string; geo: T.BufferGeometry }> = [];
  m.bike.traverse((o: any) => {
    if (o.isMesh) out.push({ name: o.userData.partId, geo: o.geometry });
    if (o.isLineSegments) out.push({ name: `the outline of ${o.parent.userData.partId}`, geo: o.geometry });
  });
  return out;
}

describe('shapes shared by every bike', () => {
  it.each(['mtb', 'road_gravel', 'trekking_city'])('makes no large shape again that a new geometry leaves as it was (%s)', (category) => {
    const [a, b] = [380, 400].map((r) => shapes(new BikeModel(bike(category, r), mat)));
    expect(a.length).toBe(b.length);
    const again = a.filter(({ geo }, i) => {
      const p = geo.getAttribute('position');
      const q = b[i].geo.getAttribute('position');
      return geo !== b[i].geo && p.count >= LARGE && p.count === q.count && p.array.every((v, j) => v === q.array[j]);
    });
    expect([...new Set(again.map((s) => s.name))], 'made again for every slider step: wrap the shape in `once` (geo.ts)').toEqual([]);
  });

  it('keeps the shared shapes when one bike is freed, and frees the rest', () => {
    const [a, b] = [380, 400].map((r) => new BikeModel(bike('mtb', r), mat));
    const kept = new Set(shapes(b).map((s) => s.geo));
    const freed = new Set<T.BufferGeometry>();
    const all = shapes(a);
    for (const { geo } of all) geo.addEventListener('dispose', () => freed.add(geo));
    a.dispose();
    expect(all.filter((s) => kept.has(s.geo) && freed.has(s.geo)).map((s) => s.name), 'freed under the other bike').toEqual([]);
    expect(all.filter((s) => !kept.has(s.geo) && !s.geo.userData.lib && !freed.has(s.geo)).map((s) => s.name), 'never freed').toEqual([]);
  });

  it('frees the bike before only at the next rebuild, so the graphics card keeps its programs', () => {
    const v = new ViewScene();
    const freed: number[] = [];
    for (const [i, reach] of [380, 400, 420].entries()) {
      v.rebuild(bike('mtb', reach));
      v.model!.parts.get('frame')!.mats[0].addEventListener('dispose', () => freed.push(i));
      expect(freed, `after building bike ${i}`).toEqual([[], [], [0]][i]);
    }
    v.dispose();
    expect(freed.sort(), 'closing the view frees every bike').toEqual([0, 1, 2]);
  });
});
