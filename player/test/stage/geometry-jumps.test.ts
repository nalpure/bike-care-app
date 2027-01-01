// No jumps while a geometry slider moves on a bike with several known numbers, also where they stop fitting together.
// In a file of its own: it works out about 6000 bikes.

import { describe, expect, it } from 'vitest';
import { drawnNumbers } from '../../src/stage/measures.js';
import { bikeSpec, GEOMETRY_RANGES } from '../../src/stage/spec.js';

/** Bikes with four known numbers, the rest estimated (the first is the test bike Sirrus; the others made up). */
const BIKES: Array<[string, string, Record<string, number>]> = [
  ['city', 'trekking_city', { stack_mm: 593, reach_mm: 398, head_angle_deg: 71, wheelbase_mm: 1067 }],
  ['road', 'road_gravel', { stack_mm: 560, reach_mm: 385, head_angle_deg: 73, wheelbase_mm: 990 }],
  ['mountain', 'mtb', { stack_mm: 610, reach_mm: 440, head_angle_deg: 68, wheelbase_mm: 1157 }],
];
/** The most a measure may change in one step of a slider, as a part of its range. */
const MOST = 0.08;

describe('a geometry slider on a bike with known numbers', () => {
  it.each(BIKES)('%s bike: no step of any slider makes the drawing jump', (_, category, known) => {
    const jumps: string[] = [];
    for (const [k, [lo, hi]] of Object.entries(GEOMETRY_RANGES)) {
      let last: Record<string, number> | null = null;
      let worst = { part: MOST, what: '' };
      // the slider's own steps
      const steps = Math.round((hi - lo) * (k.endsWith('_deg') ? 10 : 1));
      for (let i = 0; i <= steps; i++) {
        const v = lo + ((hi - lo) * i) / steps;
        const facts = Object.entries({ ...known, [k]: v }).map(([q, x]) => [`geometry.${q}`, x]);
        const now = drawnNumbers(bikeSpec({ 'bike.category': category, ...Object.fromEntries(facts) }));
        if (last) for (const [q, [min, max]] of Object.entries(GEOMETRY_RANGES)) {
          const [a, b] = [last[`geometry.${q}`], now[`geometry.${q}`]];
          const part = Math.abs(b - a) / (max - min);
          if (part > worst.part) worst = { part, what: `${k} at ${v.toFixed(1)}: ${q} jumps from ${a.toFixed(1)} to ${b.toFixed(1)}` };
        }
        last = now;
      }
      if (worst.what) jumps.push(worst.what);
    }
    expect(jumps).toEqual([]);
  });
});
