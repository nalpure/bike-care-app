// The frame geometry: fitted to geometry facts, bottom bracket height, and tyres, derailleur and chain
// clear of the frame on every kind of bike and with extreme geometry.

import { describe, expect, it } from 'vitest';
import { batteryLine, BikeModel, bikeSpec, distSeg, GAP_OK, GEOMETRY_RANGES, GROUND, TUBE, type BikeSpec } from '../../src/stage/bike.js';
import { partsOf } from '../../src/stage/registry.js';
import { content } from '../bundle.js';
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

  it('draws a complete geometry table exactly as it says', () => {
    for (const [name, category, t] of TABLES) {
      const B = bikeSpec({ 'bike.category': category, ...facts(t) });
      expect(B.fit, `${name}: says it draws the numbers`).toBe('typed');
      const drawn = tableDrawn(B);
      // a suspension fork keeps its own offset, so the front wheel may stand a little off the table's wheelbase
      const off = category === 'mtb' ? { wheelbase_mm: 15 } : ({} as Record<string, number>);
      for (const k of Object.keys(t)) expect(Math.abs(drawn[k] - t[k]), `${name}: ${k}`).toBeLessThan((off as Record<string, number>)[k] ?? 1e-6);
      expectTyresClear(B, name);
    }
  });

  it('draws every number of an incomplete table as it is', () => {
    for (const [name, category, t] of TABLES) {
      const keys = Object.keys(t);
      // every table without one, without two and without four of its numbers
      for (let i = 0; i < keys.length; i++) for (const gone of [[0], [0, 3], [0, 2, 4, 5]]) {
        const part = Object.fromEntries(keys.filter((_, j) => !gone.some((g) => (i + g) % keys.length === j)).map((k) => [k, t[k]]));
        const what = `${name} without ${keys.filter((k) => !(k in part))}`;
        const B = bikeSpec({ 'bike.category': category, ...facts(part) });
        expectDrawn(B, category, part, what);
        expectTyresClear(B, what);
      }
    }
  });

  it('a head angle alone moves the front wheel and the front of the frame, and nothing else', () => {
    const standard = tableDrawn(bikeSpec({ 'bike.category': 'road_gravel' }));
    const drawn = tableDrawn(bikeSpec({ 'bike.category': 'road_gravel', 'geometry.head_angle_deg': 66 }));
    expect(drawn.head_angle_deg, 'the one known number is not drawn').toBeCloseTo(66, 6);
    for (const k of ['reach_mm', 'head_tube_mm', 'seat_angle_deg', 'seat_tube_mm', 'chainstay_mm', 'bb_drop_mm']) expect(drawn[k], k).toBeCloseTo(standard[k], 6);
    expect(drawn.wheelbase_mm, 'wheelbase').toBeGreaterThan(standard.wheelbase_mm + 30);
  });

  it('a top tube alone is drawn', () => {
    for (const v of [500, 560, 640]) {
      const t = tableDrawn(bikeSpec({ 'bike.category': 'trekking_city', 'geometry.top_tube_mm': v }));
      expect(t.reach_mm + t.stack_mm / Math.tan((t.seat_angle_deg * Math.PI) / 180), `top tube ${v}`).toBeCloseTo(v, 2);
    }
  });

  it('draws any one number a slider can reach, and the bike never jumps on the way', () => {
    for (const category of ['mtb', 'road_gravel', 'trekking_city']) for (const [k, [lo, hi]] of Object.entries(GEOMETRY_RANGES)) {
      let last: Record<string, number> | null = null;
      // the slider's own steps
      const steps = (hi - lo) * (k.endsWith('_deg') ? 10 : 1);
      for (let i = 0; i <= steps; i++) {
        const v = lo + ((hi - lo) * i) / steps;
        // no room for a mountain bike's wide tyre
        if (category === 'mtb' && k === 'chainstay_mm' && v < 400) continue;
        const what = `${category}: ${k} ${v}`;
        const B = bikeSpec({ 'bike.category': category, [`geometry.${k}`]: v });
        expectDrawn(B, category, { [k]: v }, what);
        expectTyresClear(B, what);
        const t = tableDrawn(B);
        for (const q of Object.keys(t)) if (last) expect(Math.abs(t[q] - last[q]) / (GEOMETRY_RANGES[q][1] - GEOMETRY_RANGES[q][0]), `${what}: ${q} jumps from ${last[q]} to ${t[q]}`).toBeLessThan(0.05);
        last = t;
      }
    }
  });

  it('draws the closest bike it can when a number is out of range or they do not fit together', () => {
    const [, category, t] = TABLES[0];
    const standard = bikeSpec({ 'bike.category': category });
    expect(standard.fit, 'a bike without numbers has none that are not drawn').toBe('typed');
    const odd: Array<[string, Record<string, unknown>]> = [
      ['a chainstay too short for the wheel, and nothing else', { 'geometry.chainstay_mm': 390, 'geometry.seat_angle_deg': 68, 'geometry.bb_drop_mm': 80 }],
      ['stack out of range', facts({ ...t, stack_mm: 2000 })],
      ['reach not a number', { ...facts(t), 'geometry.reach_mm': 'long' }],
      ['wheelbase leaves no room for the front wheel', facts({ ...t, wheelbase_mm: 900 })],
      ['wheelbase needs an impossible fork', facts({ ...t, wheelbase_mm: 1150 })],
      ['chainstay too short for the wheel', facts({ ...t, chainstay_mm: 390, seat_angle_deg: 68 })],
      ['top tube of another bike', { ...facts(t), 'geometry.top_tube_mm': 640 }],
    ];
    for (const [why, f] of odd) {
      expect(bikeSpec({ 'bike.category': category, ...f }), why).not.toMatchObject({ fit: 'typed' });
      expect(tableDrawn(bikeSpec({ 'bike.category': category, ...f })), `${why}: the standard bike`).not.toEqual(tableDrawn(standard));
    }
  });

  it('draws a sound bike, the closest one, for any number at all', () => {
    for (const [, category, t] of TABLES) for (const k of [...Object.keys(t), 'top_tube_mm']) for (const v of [-50, 0, 5, 5000, 1e9]) for (const others of [{}, t]) {
      const what = `${category}: ${k} ${v}${others === t ? ' in a complete table' : ' alone'}`;
      const B = bikeSpec({ 'bike.category': category, ...facts({ ...others, [k]: v }) });
      const [min, max] = GEOMETRY_RANGES[k] ?? [480, 700];
      if (v < min || v > max) expect(B.fit, what).toBe('contradiction');
      expectTyresClear(B, what);
      for (const [q, [lo, hi]] of Object.entries(GEOMETRY_RANGES)) {
        const at = tableDrawn(B)[q];
        // the drawn suspension fork keeps its own offset: the wheelbase may be a little off
        const off = q === 'wheelbase_mm' ? 16 : 0.5;
        expect(at > lo - off && at < hi + off, `${what}: ${q} drawn ${at}`).toBe(true);
      }
    }
  });

  it('the content and the drawing have the same ranges', () => {
    for (const m of content.measures()) {
      const range = GEOMETRY_RANGES[m.key.replace('geometry.', '')];
      if (range) expect([m.min, m.max], m.key).toEqual(range);
    }
  });

  it('takes published tables as they are printed, with their rounding and forks the app does not have', () => {
    for (const [name, category, t] of PUBLISHED) {
      const B = bikeSpec({ 'bike.category': category, ...facts(t) });
      expect(B.fit, `${name}: says no bike can be drawn with these numbers`).toBe('typed');
      const { top_tube_mm, ...table } = t;
      const drawn = tableDrawn(B);
      for (const [k, v] of Object.entries(table)) expect(Math.abs(drawn[k] - v), `${name}: ${k} is ${v}, drawn ${drawn[k]}`).toBeLessThan(k.endsWith('_deg') ? 1 : 10);
    }
  });

  it('never calls a published table a contradiction, also with every number a little off, some left out or another wheel', () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const [name, category, t] of PUBLISHED) for (let i = 0; i < 40; i++) {
      // (within the ranges: the longest reach is the end of its own)
      const most = (k: string) => GEOMETRY_RANGES[k]?.[1] ?? Infinity;
      const off = Object.fromEntries(Object.entries(t).filter(() => i % 2 || rnd() < 0.7).map(([k, v]) => [k, Math.min(most(k), v + (rnd() - 0.5) * (k.endsWith('_deg') ? 1 : 6))]));
      const f = { 'bike.category': category, 'bike.ebike': i % 3 === 0, ...(i % 4 ? { 'geometry.wheel_bsd_mm': i % 4 === 1 ? 584 : 622 } : {}), ...facts(off) };
      expect(bikeSpec(f).fit, `${name}: ${JSON.stringify(f)}`).not.toBe('contradiction');
    }
  });

  it('tells numbers that contradict each other from a bike it only cannot draw', () => {
    // short chainstay and reach, a steep head angle, and a long wheelbase: no fork reaches that far forward
    const short = { stack_mm: 565, head_tube_mm: 150, seat_angle_deg: 73.5, seat_tube_mm: 520, bb_drop_mm: 70, chainstay_mm: 410, reach_mm: 380, head_angle_deg: 74 };
    const fit = (category: string, t: Record<string, number>) => bikeSpec({ 'bike.category': category, ...facts(t) }).fit;
    expect(fit('road_gravel', { ...short, wheelbase_mm: 990 })).toBe('typed');
    expect(fit('road_gravel', { ...short, wheelbase_mm: 1100 })).toBe('contradiction');
    expect(fit('road_gravel', { chainstay_mm: 410, reach_mm: 380, head_angle_deg: 74, wheelbase_mm: 1150 }), 'four numbers are enough').toBe('contradiction');
    const [, category, t] = TABLES[0];
    expect(fit(category, { ...t, top_tube_mm: 640 }), 'the top tube of another bike').toBe('contradiction');
    // a real bike could have a narrower tyre
    expect(fit('mtb', { chainstay_mm: 400, seat_angle_deg: 70, bb_drop_mm: 40 }), 'only the drawn tyre is too wide').toBe('closest');
  });

  it('a chainstay too short for the wheel is drawn as short as the wheel allows', () => {
    const at = (mm: number) => tableDrawn(bikeSpec({ 'bike.category': 'mtb', 'geometry.chainstay_mm': mm }));
    const shortest = at(399).chainstay_mm;
    expect(at(390).chainstay_mm, 'not the shortest chainstay that can be drawn').toBeLessThan(shortest + 1);
    expect(at(390).chainstay_mm).toBeGreaterThan(390);
  });

  it('one wrong number in a complete table leaves the others nearly as they are', () => {
    const [, category, t] = TABLES[0];
    const drawn = tableDrawn(bikeSpec({ 'bike.category': category, ...facts({ ...t, wheelbase_mm: 900 }) }));
    for (const k of Object.keys(t)) {
      const [lo, hi] = GEOMETRY_RANGES[k];
      expect(Math.abs(drawn[k] - (k === 'wheelbase_mm' ? 900 : t[k])) / (hi - lo), `${k}: drawn ${drawn[k]}`).toBeLessThan(0.2);
    }
  });

  it('draws a sound bike for any numbers in their ranges, however odd together', () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 600; i++) {
      const category = ['mtb', 'road_gravel', 'trekking_city'][i % 3];
      const odd: Record<string, unknown> = { 'geometry.wheel_bsd_mm': [559, 584, 622][i % 7 % 3] };
      for (const [k, [lo, hi]] of Object.entries({ ...GEOMETRY_RANGES, top_tube_mm: [480, 700] })) if (rnd() < 0.7) odd[`geometry.${k}`] = lo + rnd() * (hi - lo);
      const B = bikeSpec({ 'bike.category': category, ...odd });
      expectTyresClear(B, JSON.stringify(odd));
      const standard = bikeSpec({ 'bike.category': category, 'geometry.wheel_bsd_mm': odd['geometry.wheel_bsd_mm'] });
      expect(tableDrawn(B), `the standard bike for ${category} ${JSON.stringify(odd)}`).not.toEqual(tableDrawn(standard));
    }
  });

  it('keeps the standard frame with every wheel size: only the wheels and the ground change', () => {
    for (const category of ['mtb', 'road_gravel', 'trekking_city']) {
      const tables = [559, 584, 622].map((bsd) => {
        const B = bikeSpec({ 'bike.category': category, 'geometry.wheel_bsd_mm': bsd });
        expectTyresClear(B, `${category} ${bsd}`);
        return tableDrawn(B);
      });
      for (const t of tables) for (const k of Object.keys(t)) expect(t[k], `${category}: ${k}`).toBeCloseTo(tables[0][k], 6);
    }
  });

  // in three parts: each builds about 15 bikes
  it.each([0, 1, 2])('keeps tyres, derailleur and chain clear on every table it draws, also random ones (part %i of 0 to 2)', (part) => {
    const keys = Object.keys(GEOMETRY_RANGES);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const cases = TABLES.map(([, c, t]) => ({ 'bike.category': c, ...facts(t) }) as Record<string, unknown>);
    for (let i = 0; i < 40; i++) {
      // a real table with every value moved by up to 4 % of its range
      const [, c, t] = TABLES[i % TABLES.length];
      cases.push({ 'bike.category': c, ...facts(Object.fromEntries(keys.map((k) => [k, t[k] + (rnd() - 0.5) * 0.08 * (GEOMETRY_RANGES[k][1] - GEOMETRY_RANGES[k][0])]))) });
    }
    let own = 0;
    let tried = 0;
    for (const [i, g] of cases.entries()) {
      if (i % 3 !== part) continue;
      tried++;
      const f = { 'bike.ebike': i % 2 === 0, 'drive.rear_speeds': 12, ...g };
      const B = bikeSpec(f);
      if (B.fit === 'typed') own++;
      expectTyresClear(B, JSON.stringify(f));
      const m = new BikeModel(B, mat);
      for (const gear of [0, B.n - 1]) {
        m.setDer(m.zOf(gear), GAP_OK);
        const bad = meshPoints(m, ['rear_derailleur', ...partsOf('frame')], 2, { stride: 3, noPulleys: true }).find(({ p }) => Math.hypot(p.x - B.rx, p.y - B.huby) < 0.4 && hitsSprocket(B, p, 0, 0) !== undefined);
        expect(bad?.part, JSON.stringify(f)).toBeUndefined();
      }
      m.dispose();
    }
    expect(own, 'tables drawn as they are').toBeGreaterThan(tried / 2);
  });
});

/** Complete tables shaped like published ones, small road bike to long mountain bike (made up, not of real models). */
const TABLES: Array<[string, string, Record<string, number>]> = [
  ['road 56', 'road_gravel', { stack_mm: 560, reach_mm: 385, head_tube_mm: 150, seat_tube_mm: 520, chainstay_mm: 410, wheelbase_mm: 990, bb_drop_mm: 72, head_angle_deg: 73, seat_angle_deg: 73.5 }],
  ['road small', 'road_gravel', { stack_mm: 520, reach_mm: 372, head_tube_mm: 115, seat_tube_mm: 460, chainstay_mm: 410, wheelbase_mm: 980, bb_drop_mm: 74, head_angle_deg: 71.5, seat_angle_deg: 74.5 }],
  ['trekking', 'trekking_city', { stack_mm: 630, reach_mm: 395, head_tube_mm: 170, seat_tube_mm: 520, chainstay_mm: 455, wheelbase_mm: 1095, bb_drop_mm: 65, head_angle_deg: 70.5, seat_angle_deg: 73 }],
  ['mountain', 'mtb', { stack_mm: 610, reach_mm: 440, head_tube_mm: 110, seat_tube_mm: 450, chainstay_mm: 438, wheelbase_mm: 1157, bb_drop_mm: 60, head_angle_deg: 68, seat_angle_deg: 74 }],
  ['mountain, long and slack', 'mtb', { stack_mm: 640, reach_mm: 480, head_tube_mm: 110, seat_tube_mm: 430, chainstay_mm: 435, wheelbase_mm: 1238, bb_drop_mm: 60, head_angle_deg: 65, seat_angle_deg: 77 }],
];
const facts = (t: Record<string, unknown>) => Object.fromEntries(Object.entries(t).map(([k, v]) => [`geometry.${k}`, v]));

/** Tables as published for real bikes, one or more sizes of each kind. */
const PUBLISHED: Array<[string, string, Record<string, number>]> = [
  ['race bike 56', 'road_gravel', { stack_mm: 565, reach_mm: 395, head_tube_mm: 157, head_angle_deg: 73.5, seat_angle_deg: 73.5, seat_tube_mm: 494, top_tube_mm: 563, chainstay_mm: 410, wheelbase_mm: 991, bb_drop_mm: 72 }],
  ['city bike XXS', 'trekking_city', { stack_mm: 536, reach_mm: 373, head_tube_mm: 121, head_angle_deg: 69.5, seat_angle_deg: 73.5, seat_tube_mm: 360, top_tube_mm: 532, chainstay_mm: 440, wheelbase_mm: 1036, bb_drop_mm: 70 }],
  ['city bike XL', 'trekking_city', { stack_mm: 633, reach_mm: 414, head_tube_mm: 217, head_angle_deg: 71, seat_angle_deg: 73.5, seat_tube_mm: 530, top_tube_mm: 602, chainstay_mm: 440, wheelbase_mm: 1096, bb_drop_mm: 70 }],
  ['cross country M', 'mtb', { stack_mm: 598, reach_mm: 450, head_tube_mm: 95, head_angle_deg: 65.9, seat_angle_deg: 75.5, seat_tube_mm: 410, top_tube_mm: 605, chainstay_mm: 435, wheelbase_mm: 1179, bb_drop_mm: 44 }],
  ['cross country XL', 'mtb', { stack_mm: 628, reach_mm: 500, head_tube_mm: 130, head_angle_deg: 65.9, seat_angle_deg: 75.5, seat_tube_mm: 500, top_tube_mm: 662, chainstay_mm: 435, wheelbase_mm: 1243, bb_drop_mm: 42 }],
  ['downhill S2', 'mtb', { stack_mm: 632, reach_mm: 426, head_tube_mm: 105, head_angle_deg: 62.8, seat_angle_deg: 78.2, seat_tube_mm: 394, chainstay_mm: 448, wheelbase_mm: 1249, bb_drop_mm: 25 }],
  ['downhill S3', 'mtb', { stack_mm: 632, reach_mm: 446, head_tube_mm: 105, head_angle_deg: 62.8, seat_angle_deg: 76.8, seat_tube_mm: 420, chainstay_mm: 448, wheelbase_mm: 1269, bb_drop_mm: 25 }],
  ['trail S6', 'mtb', { stack_mm: 667, reach_mm: 530, head_tube_mm: 155, head_angle_deg: 64.5, seat_angle_deg: 76.5, seat_tube_mm: 465, top_tube_mm: 677, chainstay_mm: 445, wheelbase_mm: 1322, bb_drop_mm: 38 }],
  ['electric trail S6', 'mtb', { stack_mm: 667, reach_mm: 535, head_tube_mm: 149, head_angle_deg: 64.5, seat_angle_deg: 77, seat_tube_mm: 465, top_tube_mm: 689, chainstay_mm: 435, wheelbase_mm: 1323, bb_drop_mm: 29.5 }],
];

/** The numbers of `t` are the ones drawn. A suspension fork keeps its own offset: the wheelbase may be a little off. */
function expectDrawn(B: BikeSpec, category: string, t: Record<string, number>, label: string): void {
  const drawn = tableDrawn(B);
  for (const [k, v] of Object.entries(t)) expect(Math.abs(drawn[k] - v), `${label}: ${k} is ${v}, drawn ${drawn[k]}`).toBeLessThan(category === 'mtb' && k === 'wheelbase_mm' ? 20 : 0.01);
}

/** The geometry table read back from the drawing, in mm and degrees. */
function tableDrawn(B: BikeSpec): Record<string, number> {
  const mm = (x: number, y: number) => Math.hypot(x, y) * 500;
  const deg = (x: number, y: number) => (Math.atan2(y, x) * 180) / Math.PI;
  return {
    stack_mm: (B.HT[1] - B.bby) * 500,
    reach_mm: B.HT[0] * 500,
    head_tube_mm: mm(B.HT[0] - B.HB[0], B.HT[1] - B.HB[1]),
    head_angle_deg: deg(B.HB[0] - B.HT[0], B.HT[1] - B.HB[1]),
    seat_angle_deg: deg(-B.ST[0], B.ST[1] - B.bby),
    seat_tube_mm: mm(B.ST[0], B.ST[1] - B.bby),
    chainstay_mm: mm(B.rx, B.huby - B.bby),
    bb_drop_mm: (B.huby - B.bby) * 500,
    wheelbase_mm: (B.FX - B.rx) * 500,
  };
}

/** Tyres clear of the frame, fork and battery, with the tubes' radii and a visible gap. */
function expectTyresClear(B: BikeSpec, label: string): void {
  const front: [number, number] = [B.FX, B.huby];
  const rear: [number, number] = [B.rx, B.huby];
  const dl = Math.hypot(B.HT[0] - B.HB[0], B.HT[1] - B.HB[1]);
  const crown: [number, number] = [B.HB[0] - ((B.HT[0] - B.HB[0]) / dl) * 0.04, B.HB[1] - ((B.HT[1] - B.HB[1]) / dl) * 0.04];
  const [b0, b1] = batteryLine(B);
  expect(distSeg(front, [0, B.bby], B.DT) - TUBE.down, `${label}: down tube`).toBeGreaterThan(B.rt + 0.01);
  expect(distSeg(front, b0, b1) - 0.05, `${label}: battery`).toBeGreaterThan(B.rt + 0.005);
  expect(Math.hypot(front[0] - crown[0], front[1] - crown[1]) - 0.022, `${label}: fork crown`).toBeGreaterThan(B.rt + 0.01);
  expect(distSeg(rear, [0, B.bby], B.ST) - 0.034, `${label}: seat tube`).toBeGreaterThan(B.rt + 0.01);
  // the front wheel ahead of the cranks and the down tube, the rear wheel behind the seat tube
  expect(B.FX - B.rt, `${label}: front wheel`).toBeGreaterThan(0.2);
}
