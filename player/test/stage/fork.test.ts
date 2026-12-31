// The library's suspension fork: its three parts lie on the steering axis as mounts.ts says, and the source's lettering is gone.
// On the bike: every bike with suspension carries it (a mountain bike unless it is known to have none), slid to the length its geometry or its travel asks for.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, type BikeSpec } from '../../src/stage/bike.js';
import { libGeo, type LibName } from '../../src/stage/library.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';
import { mat } from './helpers.js';

const MM = 500;
/** Points of a part in mm: t up the steering axis from the crown's seat, f in front of the axis, z to the drive side. */
function points(name: LibName): Array<{ t: number; f: number; z: number }> {
  const p = libGeo(name).getAttribute('position');
  const [px, py] = M.stem.axisP;
  const [dx, dy] = M.stem.axisD;
  return Array.from({ length: p.count }, (_, i) => {
    const x = (p.getX(i) - px) * MM;
    const y = (p.getY(i) - py) * MM;
    return { t: x * dx + y * dy, f: x * dy - y * dx, z: p.getZ(i) * MM };
  });
}
const max = (v: number[]) => v.reduce((a, b) => Math.max(a, b), -Infinity);
const min = (v: number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);

describe('library fork', () => {
  it('sits on the steering axis: the crown up to its seat, the axle where the mounts say, in front', () => {
    const upper = points('fork_upper');
    expect(max(upper.filter((p) => Math.hypot(p.f, p.z) < 35).map((p) => p.t))).toBeCloseTo(0, 0);
    expect(max(upper.map((p) => p.z)) + min(upper.map((p) => p.z))).toBeCloseTo(0, 0);
    const axle = points('fork_axle');
    expect((max(axle.map((p) => p.t)) + min(axle.map((p) => p.t))) / 2).toBeCloseTo(-M.fork.length * MM, 0);
    expect((max(axle.map((p) => p.f)) + min(axle.map((p) => p.f))) / 2).toBeCloseTo(M.fork.offset * MM, 0);
    expect(M.fork.offset).toBeGreaterThan(0);
  });

  it('has the brake mount behind the non-drive leg only', () => {
    const low = points('fork_lower').filter((p) => p.t < -400 && p.f < -4);
    expect(low.length).toBeGreaterThan(0);
    expect(max(low.map((p) => p.z))).toBeLessThan(0);
    for (const [, , z] of M.fork.brakeTabs) expect(z).toBeLessThan(0);
  });

  it('keeps the stanchions inside the lower legs at both ends of the slide', () => {
    const inside = max(points('fork_lower').filter((p) => Math.hypot(p.f - 22, Math.abs(p.z) - 72.5) < 24).map((p) => p.t)) - min(points('fork_upper').map((p) => p.t));
    expect(inside - M.fork.slideOut * MM).toBeGreaterThan(4 * M.fork.stanchion.r * MM);
    expect(M.fork.slideIn).toBeLessThan(M.fork.stanchion.visible);
  });

  it('has no lettering left on the legs: one radius between the brake mount and the arch', () => {
    const s = M.fork.stanchion;
    const r = points('fork_lower').filter((p) => p.t > -415 && p.t < -270).map((p) => Math.hypot(p.f - s.f * MM, Math.abs(p.z) - s.z * MM)).filter((q) => Math.abs(q - 20.5) < 0.09);
    expect(r.length).toBeGreaterThan(10);
    expect(max(r) - min(r), 'the source letters stand 0.05 mm proud').toBeLessThan(0.03);
  });
});

const MTB = { 'bike.category': 'mtb' };
/** a long, slack mountain bike (made up) */
const OWN = { ...MTB, 'geometry.stack_mm': 640, 'geometry.reach_mm': 480, 'geometry.head_tube_mm': 110, 'geometry.seat_tube_mm': 430, 'geometry.chainstay_mm': 435, 'geometry.wheelbase_mm': 1238, 'geometry.bb_drop_mm': 60, 'geometry.head_angle_deg': 65, 'geometry.seat_angle_deg': 77 };
/** a city bike with a suspension fork, part of its table known (made up) */
const CITY_OWN = { 'bike.category': 'trekking_city', 'frame.suspension': 'front', 'geometry.stack_mm': 593, 'geometry.reach_mm': 398, 'geometry.head_angle_deg': 71, 'geometry.wheelbase_mm': 1067 };
const headAngle = (B: BikeSpec) => (Math.atan2(B.HT[1] - B.HB[1], B.HB[0] - B.HT[0]) * 180) / Math.PI;
/** Head tube's bottom to front axle, along the steering axis and in front of it, mm. */
function forkSize(B: BikeSpec): { length: number; offset: number } {
  const l = Math.hypot(B.HT[0] - B.HB[0], B.HT[1] - B.HB[1]);
  const [dx, dy] = [(B.HT[0] - B.HB[0]) / l, (B.HT[1] - B.HB[1]) / l];
  const [wx, wy] = [B.FX - B.HB[0], B.huby - B.HB[1]];
  return { length: -(wx * dx + wy * dy) * MM, offset: (wx * dy - wy * dx) * MM };
}
/** The fork's library meshes on a bike, by name, with their points in bike space. */
function drawn(B: BikeSpec): Map<string, T.Vector3[]> {
  const m = new BikeModel(B, mat);
  m.bike.updateMatrixWorld(true);
  const out = new Map<string, T.Vector3[]>();
  m.parts.get('fork')!.group.traverse((o) => {
    if (!(o instanceof T.Mesh) || !o.name) return;
    const a = o.geometry.getAttribute('position');
    out.set(o.name, Array.from({ length: a.count }, (_, i) => new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld)));
  });
  m.dispose();
  return out;
}

describe('suspension fork on the bike', () => {
  it('is drawn on every bike with suspension, and on a mountain bike unless it has none', () => {
    const names = ['fork_axle', 'fork_lower', 'fork_upper'];
    expect([...drawn(bikeSpec(MTB)).keys()].sort()).toEqual(names);
    for (const v of ['front', 'full', 'unknown']) expect([...drawn(bikeSpec({ ...MTB, 'frame.suspension': v })).keys()].sort(), v).toEqual(names);
    for (const cat of ['trekking_city', 'road_gravel', 'cargo', 'unknown']) for (const v of ['front', 'full']) {
      expect([...drawn(bikeSpec({ 'bike.category': cat, 'frame.suspension': v })).keys()].sort(), `${cat}, ${v}`).toEqual(names);
    }
    for (const f of [{ ...MTB, 'frame.suspension': 'rigid' }, { 'bike.category': 'road_gravel' }, { 'bike.category': 'trekking_city' }, { 'bike.category': 'trekking_city', 'frame.suspension': 'rigid' }]) expect([...drawn(bikeSpec(f)).keys()], JSON.stringify(f)).toEqual([]);
  });

  it('has its original length on the standard mountain bike', () => {
    const { length, offset } = forkSize(bikeSpec(MTB));
    expect(length).toBeCloseTo(M.fork.length * MM, 3);
    expect(offset).toBeCloseTo(M.fork.offset * MM, 3);
  });

  it('shows the bike\'s travel: a longer fork and a flatter head angle, the bar only a little higher', () => {
    const [short, long] = [80, 160].map((mm) => bikeSpec({ ...MTB, 'frame.fork_travel_mm': mm }));
    expect(forkSize(long).length - forkSize(short).length).toBeCloseTo(80, 3);
    expect(headAngle(short) - headAngle(long)).toBeGreaterThan(2);
    const up = (long.HT[1] - long.bby - short.HT[1] + short.bby) * MM;
    expect(up, 'stack, mm').toBeGreaterThan(10);
    expect(up, 'stack, mm').toBeLessThan(45);
    expect(forkSize(bikeSpec({ ...MTB, 'frame.fork_travel_mm': 220 })).length, 'as far as the tubes reach').toBeCloseTo((M.fork.length + M.fork.slideOut) * MM, 3);
  });

  it('is shorter on a city bike than on a mountain bike, and follows its travel; the bar stays about as high', () => {
    const [plain, usual, long] = [{}, { 'frame.suspension': 'front' }, { 'frame.suspension': 'front', 'frame.fork_travel_mm': 100 }].map((f) => bikeSpec({ 'bike.category': 'trekking_city', ...f }));
    expect(forkSize(usual).length).toBeLessThan(forkSize(bikeSpec(MTB)).length - 30);
    expect(forkSize(long).length - forkSize(usual).length).toBeCloseTo(40, 3);
    expect(Math.abs(usual.HT[1] - plain.HT[1]) * MM, 'stack, mm').toBeLessThan(5);
  });

  it('fits a city bike of which some geometry is known, without moving a known number', () => {
    const B = bikeSpec(CITY_OWN);
    expect(B.forkKind).toBe('susp');
    expect(B.fit).toBe('typed');
    expect((B.HT[1] - B.bby) * MM).toBeCloseTo(593, 0);
    expect((B.FX - B.rx) * MM).toBeCloseTo(1067, -1);
    expect(headAngle(B)).toBeCloseTo(71, 1);
  });

  it('draws the closest bike when a road bike\'s own table leaves no room for it', () => {
    const B = bikeSpec({ 'bike.category': 'road_gravel', 'frame.suspension': 'front', 'geometry.stack_mm': 596, 'geometry.reach_mm': 385, 'geometry.head_tube_mm': 180, 'geometry.seat_tube_mm': 530, 'geometry.chainstay_mm': 420, 'geometry.wheelbase_mm': 999, 'geometry.bb_drop_mm': 76, 'geometry.head_angle_deg': 73.5, 'geometry.seat_angle_deg': 73.25 });
    expect(B.forkKind).toBe('susp');
    expect(B.fit).toBe('closest');
  });

  it('follows a geometry table of the bike\'s own; the travel then changes nothing', () => {
    const B = bikeSpec(OWN);
    expect((B.HT[1] - B.bby) * MM).toBeCloseTo(640, 6);
    expect(headAngle(B)).toBeCloseTo(65, 6);
    // the fork's offset is the part's own, so the wheelbase may be a little off
    expect(Math.abs((B.FX - B.rx) * MM - 1238)).toBeLessThan(15);
    expect(bikeSpec({ ...OWN, 'frame.fork_travel_mm': 80 })).toEqual(B);
  });

  it('draws the closest bike when the fork cannot reach the table\'s length, with the fork at the end of its reach', () => {
    const tall = { ...OWN, 'geometry.stack_mm': 720, 'geometry.head_tube_mm': 80, 'geometry.wheelbase_mm': 1275 };
    const B = bikeSpec(tall);
    expect(B.fit, 'no fork is 672 mm long').toBe('contradiction');
    expect(M.fork.slideOut - B.forkSlide, 'the fork is not slid out').toBeLessThan(0.01);
    expect((B.HT[1] - B.bby) * MM, 'the front is not nearly as tall').toBeGreaterThan(680);
  });

  it('meets the head tube and the front axle, and clears the tyre, at every length and wheel size', () => {
    const bikes = [559, 584, 622].flatMap((bsd) => [60, 100, 220].map((mm) => ({ ...MTB, 'geometry.wheel_bsd_mm': bsd, 'frame.fork_travel_mm': mm }) as Record<string, unknown>));
    const others = ['trekking_city', 'road_gravel'].flatMap((cat) => [559, 622].flatMap((bsd) => [60, 220].map((mm) => ({ 'bike.category': cat, 'frame.suspension': 'front', 'geometry.wheel_bsd_mm': bsd, 'frame.fork_travel_mm': mm }) as Record<string, unknown>)));
    for (const f of [...bikes, ...others, OWN, CITY_OWN]) {
      const B = bikeSpec(f);
      const parts = drawn(B);
      const label = JSON.stringify(f);
      const axle = new T.Box3().setFromPoints(parts.get('fork_axle')!).getCenter(new T.Vector3());
      expect(Math.hypot(axle.x - B.FX, axle.y - B.huby) * MM, `${label}: axle`).toBeLessThan(0.5);
      const near = Math.min(...parts.get('fork_upper')!.map((p) => Math.hypot(p.x - B.HB[0], p.y - B.HB[1], p.z)));
      expect(near * MM, `${label}: crown at the head tube`).toBeLessThan(M.fork.seatR * MM + 1);
      for (const name of ['fork_upper', 'fork_lower']) {
        const gap = Math.min(...parts.get(name)!.map((p) => Math.hypot(Math.hypot(p.x - B.FX, p.y - B.huby) - (B.rt - B.tt), p.z) - B.tt));
        expect(gap * MM, `${label}: ${name} to the tyre`).toBeGreaterThan(3);
      }
    }
  });
});
