// The measures drawn on the bike page (measures.ts): a line or an angle is as long or as wide as the number typed.

import { describe, expect, it } from 'vitest';
import { bikeSpec } from '../../src/stage/spec.js';
import { drawnAsTyped, drawnSize, measureOn } from '../../src/stage/measures.js';

/** Complete tables shaped like published ones (made up, not of real models). */
const TABLES: Array<[string, string, Record<string, number>]> = [
  ['road', 'road_gravel', { stack_mm: 560, reach_mm: 385, head_tube_mm: 150, seat_tube_mm: 520, chainstay_mm: 410, wheelbase_mm: 990, bb_drop_mm: 72, head_angle_deg: 73, seat_angle_deg: 73.5 }],
  ['trekking', 'trekking_city', { stack_mm: 630, reach_mm: 395, head_tube_mm: 170, seat_tube_mm: 520, chainstay_mm: 455, wheelbase_mm: 1095, bb_drop_mm: 65, head_angle_deg: 70.5, seat_angle_deg: 73 }],
  ['mountain', 'mtb', { stack_mm: 640, reach_mm: 480, head_tube_mm: 110, seat_tube_mm: 430, chainstay_mm: 435, wheelbase_mm: 1238, bb_drop_mm: 60, head_angle_deg: 65, seat_angle_deg: 77 }],
];
const facts = (category: string, t: Record<string, number>): Record<string, unknown> => ({
  'bike.category': category, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [`geometry.${k}`, v])),
});

describe('the measures drawn on the bike', () => {
  for (const [name, category, t] of TABLES) {
    it(`${name}: every drawn measure is the number typed`, () => {
      const B = bikeSpec(facts(category, t));
      // the top tube follows from the other numbers
      const all = { ...t, top_tube_mm: t.reach_mm + t.stack_mm / Math.tan((t.seat_angle_deg * Math.PI) / 180) };
      for (const [k, v] of Object.entries(all)) {
        const m = measureOn(B, `geometry.${k}`);
        expect(m, `${k} is not drawn`).toBeDefined();
        expect(Math.abs(drawnSize(m!) - v), `${k}: drawn ${drawnSize(m!)}, typed ${v}`).toBeLessThan(0.5);
      }
    });
  }

  it('the chainstay runs from the middle of the bottom bracket to the middle of the rear axle', () => {
    const B = bikeSpec(facts(TABLES[0][1], TABLES[0][2]));
    expect(measureOn(B, 'geometry.chainstay_mm')).toMatchObject({ a: [0, B.bby], b: [B.rx, B.huby] });
  });

  it('the head angle stands on the ground on the steering axis, its arc behind it', () => {
    const B = bikeSpec(facts(TABLES[2][1], TABLES[2][2]));
    const m = measureOn(B, 'geometry.head_angle_deg');
    expect(m, 'the head angle is not drawn').toBeDefined();
    expect(m!.a[1]).toBeCloseTo(B.huby - B.rt);
    const cross = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    for (const p of [B.HT, B.HB]) expect(cross(m!.a, m!.b, p)).toBeCloseTo(0);
    expect(m!.arc!.from).toBeCloseTo(Math.PI);
    expect(m!.arc!.to).toBeCloseTo(Math.atan2(m!.b[1] - m!.a[1], m!.b[0] - m!.a[0]));
  });

  it('a fact that is no measure has no line', () => {
    expect(measureOn(bikeSpec({}), 'geometry.wheel_bsd_mm')).toBeUndefined();
    expect(measureOn(bikeSpec({}), 'bike.colour')).toBeUndefined();
  });

  it('says whether the numbers are drawn as typed', () => {
    const [, category, t] = TABLES[0];
    expect(drawnAsTyped(facts(category, t)), 'a complete table').toBe(true);
    expect(drawnAsTyped(facts(category, { ...t, top_tube_mm: 550 })), 'with its top tube').toBe(true);
    expect(drawnAsTyped(facts(category, { ...t, top_tube_mm: 640 })), 'the top tube of another bike').toBe(false);
    expect(drawnAsTyped(facts(category, { ...t, wheelbase_mm: 1150 })), 'numbers that do not fit').toBe(false);
    const { stack_mm: _, ...part } = t;
    expect(drawnAsTyped(facts(category, part)), 'incomplete').toBe(false);
    expect(drawnAsTyped({}), 'nothing known').toBe(false);
  });
});
