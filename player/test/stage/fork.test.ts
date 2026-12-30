// The library's suspension fork: its three parts lie on the steering axis as mounts.ts says, and the source's lettering is gone.

import { describe, expect, it } from 'vitest';
import { libGeo, type LibName } from '../../src/stage/library.js';
import { MOUNTS as M } from '../../src/stage/mounts.js';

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
