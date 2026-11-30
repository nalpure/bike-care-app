// The frame geometry: fitted to geometry facts, bottom bracket height, and tyres, derailleur and chain
// clear of the frame on every kind of bike and with extreme geometry.

import { describe, expect, it } from 'vitest';
import { batteryLine, BikeModel, bikeSpec, distSeg, GAP_OK, GEOMETRY_RANGES, GROUND, type BikeSpec } from '../../src/stage/bike.js';
import { partsOf } from '../../src/stage/registry.js';
import { hitsSprocket, mat, meshPoints } from './helpers.js';

describe('bike builder: geometry and clearance', () => {

  it('keeps the tyres clear of the frame, fork and battery on every kind of bike', () => {
    for (const cat of ['mtb', 'road_gravel', 'trekking_city', 'cargo', 'unknown']) expectTyresClear(bikeSpec({ 'bike.category': cat, 'bike.ebike': true }), cat);
  });

  it('raises the bottom bracket to a typical height for each kind of bike', () => {
    // bottom bracket height above the ground, in mm: road about 270-300, city 280-310, mountain 300-340
    const mm = (B: BikeSpec) => (B.bby - GROUND) * 500;
    expect(mm(bikeSpec({ 'bike.category': 'road_gravel' }))).toBeGreaterThan(270);
    expect(mm(bikeSpec({ 'bike.category': 'trekking_city' }))).toBeGreaterThan(280);
    expect(mm(bikeSpec({ 'bike.category': 'mtb' }))).toBeGreaterThan(300);
    for (const cat of ['mtb', 'road_gravel', 'trekking_city']) expect(mm(bikeSpec({ 'bike.category': cat }))).toBeLessThan(345);
  });

  it('fits the frame to plausible geometry facts and ignores the rest', () => {
    const base = bikeSpec({ 'bike.category': 'road_gravel' });
    const fit = bikeSpec({ 'bike.category': 'road_gravel', 'geometry.stack_mm': 560, 'geometry.reach_mm': 390, 'geometry.head_angle_deg': 73, 'geometry.chainstay_mm': 415, 'geometry.bb_drop_mm': 70, 'geometry.wheel_bsd_mm': 622 });
    expect((fit.HT[1] - fit.bby) * 500).toBeCloseTo(560);
    expect(fit.HT[0] * 500).toBeCloseTo(390);
    expect(Math.hypot(fit.rx, fit.huby - fit.bby) * 500).toBeCloseTo(415);
    expect((fit.huby - fit.bby) * 500).toBeCloseTo(70);
    // out of range, or not a number: the default drawing
    const odd = bikeSpec({ 'bike.category': 'road_gravel', 'geometry.stack_mm': 2000, 'geometry.reach_mm': 'long', 'geometry.wheel_bsd_mm': 600, 'geometry.chainstay_mm': 100 });
    expect(odd).toEqual(base);
  });

  it('keeps tyres, derailleur and chain clear with extreme geometry', () => {
    const keys = Object.keys(GEOMETRY_RANGES);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cases: Array<Record<string, unknown>> = [];
    for (const end of [0, 1]) cases.push(Object.fromEntries(keys.map((k) => [`geometry.${k}`, GEOMETRY_RANGES[k][end]])));
    for (let i = 0; i < 40; i++) cases.push(Object.fromEntries(keys.filter(() => rnd() < 0.7).map((k) => [`geometry.${k}`, GEOMETRY_RANGES[k][rnd() < 0.5 ? 0 : 1]])));
    for (const [i, g] of cases.entries()) {
      const facts = { 'bike.category': ['mtb', 'road_gravel', 'trekking_city'][i % 3], 'bike.ebike': true, 'drive.rear_speeds': 12, 'geometry.wheel_bsd_mm': [559, 584, 622][i % 3], ...g };
      const B = bikeSpec(facts);
      expectTyresClear(B, JSON.stringify(facts));
      const m = new BikeModel(B, mat);
      for (const gear of [0, B.n - 1]) {
        m.setDer(m.zOf(gear), GAP_OK);
        const bad = meshPoints(m, ['rear_derailleur', ...partsOf('frame')], 2, { stride: 3, noPulleys: true }).find(({ p }) => Math.hypot(p.x - B.rx, p.y - B.huby) < 0.4 && hitsSprocket(B, p, 0, 0) !== undefined);
        expect(bad?.part, JSON.stringify(facts)).toBeUndefined();
      }
      m.dispose();
    }
  }, 20000);
});

/** Tyres clear of the frame, fork and battery, with the tubes' radii and a visible gap. */
function expectTyresClear(B: BikeSpec, label: string): void {
  const front: [number, number] = [B.FX, B.huby];
  const rear: [number, number] = [B.rx, B.huby];
  const dl = Math.hypot(B.HT[0] - B.HB[0], B.HT[1] - B.HB[1]);
  const crown: [number, number] = [B.HB[0] - ((B.HT[0] - B.HB[0]) / dl) * 0.04, B.HB[1] - ((B.HT[1] - B.HB[1]) / dl) * 0.04];
  const [b0, b1] = batteryLine(B);
  expect(distSeg(front, [0, B.bby], B.HB) - 0.034, `${label}: down tube`).toBeGreaterThan(B.rt + 0.01);
  expect(distSeg(front, b0, b1) - 0.05, `${label}: battery`).toBeGreaterThan(B.rt + 0.005);
  expect(Math.hypot(front[0] - crown[0], front[1] - crown[1]) - 0.022, `${label}: fork crown`).toBeGreaterThan(B.rt + 0.01);
  expect(distSeg(rear, [0, B.bby], B.ST) - 0.034, `${label}: seat tube`).toBeGreaterThan(B.rt + 0.01);
  // the front wheel ahead of the cranks and the down tube, the rear wheel behind the seat tube
  expect(B.FX - B.rt, `${label}: front wheel`).toBeGreaterThan(0.2);
}
