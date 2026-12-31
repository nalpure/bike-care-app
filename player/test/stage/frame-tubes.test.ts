// The frame's tubes, measured on the drawn bike: how thick they are, where they meet, and that the rear triangle is
// joined up and clear of the tyre, on every kind of bike and on tables with little room.

import * as T from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, stayPts, topTubeLine, type V2 } from '../../src/stage/bike.js';
import { stayDirs } from '../../src/stage/frame.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';
import { partsOf } from '../../src/stage/registry.js';
import { facesAt, mat, meshPoints } from './helpers.js';

const MM = 500;
const table = (t: Record<string, number>) => Object.fromEntries(Object.entries(t).map(([k, v]) => [`geometry.${k}`, v]));
const FACTS: Array<[string, Record<string, unknown>]> = [
  ['mountain', { 'bike.category': 'mtb', 'drive.rear_speeds': 12 }],
  ['road', { 'bike.category': 'road_gravel', 'drive.rear_speeds': 11 }],
  ['city', { 'bike.category': 'trekking_city' }],
  ['hub gear', { 'bike.category': 'trekking_city', 'drive.gear_type': 'hub_gear' }],
  ['smallest city frame', { 'bike.category': 'trekking_city', ...table({ stack_mm: 536, reach_mm: 373, head_tube_mm: 121, head_angle_deg: 69.5, seat_angle_deg: 73.5, seat_tube_mm: 360, chainstay_mm: 440, wheelbase_mm: 1036, bb_drop_mm: 70 }) }],
  ['short chainstay', { 'bike.category': 'mtb', 'geometry.chainstay_mm': 405 }],
];
const BIKES = FACTS.map(([name, f]) => ({ name, m: new BikeModel(bikeSpec(f), mat) }));
afterAll(() => BIKES.forEach(({ m }) => m.dispose()));

/** A point as seen from the line a-b in the side plane: how far along (0 to 1) and how far off the line, z included. */
function about(p: T.Vector3, a: V2, b: V2): { t: number; r: number } {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(dx, dy);
  const along = ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / l;
  return { t: along / l, r: Math.hypot(((p.x - a[0]) * dy - (p.y - a[1]) * dx) / l, p.z) };
}
/** How thick the frame is around the middle of the line a-b, mm. */
const thick = (m: BikeModel, a: V2, b: V2) => {
  const rs = meshPoints(m, ['frame'], 12).map(({ p }) => about(p, a, b)).filter((q) => q.t > 0.4 && q.t < 0.6 && q.r < 0.09).map((q) => q.r);
  expect(rs.length, 'no tube along this line').toBeGreaterThan(5);
  return 2 * Math.max(...rs) * MM;
};

describe('the frame', () => {
  it.each(BIKES)('has a down tube clearly thicker than its top tube ($name)', ({ m }) => {
    const B = m.spec;
    const down = thick(m, [0, B.bby], B.DT);
    const top = thick(m, ...topTubeLine(B));
    expect(down, `down tube ${down.toFixed(0)} mm, top tube ${top.toFixed(0)} mm`).toBeGreaterThan(top * 1.3);
  });

  it.each(BIKES)('leaves the seat tube free under the seat clamp ($name)', ({ m }) => {
    const B = m.spec;
    const l = Math.hypot(B.ST[0], B.ST[1] - B.bby);
    const collar = M.seat.collarTop - M.seat.collarBot;
    // everything of the frame wider than the seat tube's top, in front of or behind it: how far below the tube's top it ends
    const near = meshPoints(m, ['frame'], 12).map(({ p }) => about(p, [0, B.bby], B.ST)).filter((q) => q.t > 0.5 && q.r > M.seat.boreR + 0.004 && q.r < 0.09);
    const free = (l - Math.max(...near.map((q) => q.t)) * l - collar) * MM;
    expect(free, `free tube under the clamp, mm`).toBeGreaterThan(5);
  });

  it.each(BIKES)('joins both pairs of stays to the seat tube, the bottom bracket and the dropouts ($name)', ({ m }) => {
    const B = m.spec;
    const pts = meshPoints(m, ['frame'], 6).map(({ p }) => p);
    const end = meshPoints(m, ['frame_dropout'], 2).map(({ p }) => p);
    for (const sd of [1, -1] as const) {
      // each stay's first point, the middle of its end, is inside the tube it is joined to, and the drawn stay starts there
      const [seat, chain] = (['seat', 'chain'] as const).map((which) => stayPts(B, which, sd)[0]);
      const at = about(new T.Vector3(...seat), [0, B.bby], B.ST);
      expect(at.r * MM, `side ${sd}: the seat stay's end, mm from the seat tube's axis`).toBeLessThan(M.seat.boreR * MM);
      expect(Math.abs(chain[2]) * MM, `side ${sd}: the chainstay's end, mm from the bottom bracket's middle`).toBeLessThan(60 / 2);
      for (const e of [seat, chain]) expect(Math.min(...pts.map((p) => p.distanceTo(new T.Vector3(...e)))) * MM, 'no tube drawn there').toBeLessThan(12);
      // the dropout is one solid piece round the axle on this side, wider than the stays' ends
      const plate = end.filter((p) => Math.sign(p.z) === sd && Math.hypot(p.x - B.rx, p.y - B.huby) < 0.07);
      const width = Math.max(...plate.map((p) => p.y)) - Math.min(...plate.map((p) => p.y));
      expect(width * MM, `side ${sd}: dropout height round the axle, mm`).toBeGreaterThan(35);
      // no stay runs on to the axle: its end sits in the plate's edge
      const tip = plate.filter((p) => Math.hypot(p.x - B.rx, p.y - B.huby) < 0.05 && Math.abs(Math.abs(p.z) - B.zDrop) > 0.0145);
      expect(tip.length, `side ${sd}: stay ends poke through the dropout at the axle`).toBe(0);
    }
  });

  it.each(BIKES)('has a bridge between the seat stays, and keeps the rear triangle clear of the tyre ($name)', ({ m }) => {
    const B = m.spec;
    const pts = meshPoints(m, partsOf('frame'), 8).map(({ p }) => p).filter((p) => p.x < 0.03);
    const gap = pts.reduce((g, p) => Math.min(g, Math.hypot(Math.hypot(p.x - B.rx, p.y - B.huby) - (B.rt - B.tt), p.z) - B.tt), Infinity);
    expect(gap * MM, 'frame to tyre, mm').toBeGreaterThan(3);
    const bridge = pts.filter((p) => Math.abs(p.z) < 0.01 && p.y > B.huby + 0.3 && Math.hypot(p.x - B.rx, p.y - B.huby) < B.rt + 0.05);
    expect(bridge.length, 'nothing between the stays above the tyre').toBeGreaterThan(0);
  });
});

describe('the dropouts, where the rear axle is held', () => {
  it.each(BIKES)('are solid: at least 10 mm thick round the axle, on both sides ($name)', ({ m }) => {
    const B = m.spec;
    for (const sd of [1, -1] as const) {
      // above and in front of the axle, away from the edge
      const f = facesAt(m, 'frame_dropout', sd, B.rx + 0.016, B.huby + 0.016)!;
      expect((f.outer - f.inner) * MM, `side ${sd}, mm`).toBeGreaterThan(10);
    }
  });

  it.each(BIKES)('have a hole the axle goes through, with a wall all round it ($name)', ({ m }) => {
    const B = m.spec;
    for (const sd of [1, -1] as const) for (const a of [0, 1, 2, 3, 4, 5]) {
      const at = (r: number) => facesAt(m, 'frame_dropout', sd, B.rx + r * Math.cos(a), B.huby + r * Math.sin(a));
      for (const r of [0, 0.011]) expect(at(r), `side ${sd}: closed ${(r * MM).toFixed(1)} mm from the axle's middle`).toBeNull();
      expect(at(0.016), `side ${sd}: no wall round the axle`).not.toBeNull();
    }
  });

  it.each(BIKES)('run into the stays without a step: the outside changes by less than 1 mm on 3 mm of length ($name)', ({ m }) => {
    const B = m.spec;
    for (const sd of [1, -1] as const) for (const which of ['chain', 'seat'] as const) {
      const { [which]: [ux, uy] } = stayDirs(B);
      const outer: number[] = [];
      for (let d = 0.03; d < 0.24; d += 0.006) {
        const f = facesAt(m, 'frame_dropout', sd, B.rx + ux * d, B.huby + uy * d);
        expect(f, `side ${sd}, ${which} stay: a gap ${(d * MM).toFixed(0)} mm from the axle`).not.toBeNull();
        outer.push(f!.outer);
      }
      const step = Math.max(...outer.slice(1).map((z, i) => Math.abs(z - outer[i])));
      expect(step * MM, `side ${sd}, ${which} stay`).toBeLessThan(1);
    }
  });
});
