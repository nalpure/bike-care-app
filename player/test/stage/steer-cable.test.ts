// The shift cable with the bar turned: it follows the bar at its cockpit end, stays on the frame and
// keeps clear of the head tube.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { A, build, closeV, hinge, name, turned } from './helpers.js';

describe('steering hinge: the shift cable', () => {

  it('the cable follows the bar at its cockpit end and stays on the frame, laid again only when the angle changes', () => {
    const ms = build();
    expect(ms.filter((m) => m.cable).length).toBeGreaterThan(10);
    for (const m of ms.filter((x) => x.cable)) {
      const B = m.spec;
      const label = name(m);
      const c = m.cable!;
      const route0 = m.cableRoute.map((p) => [...p]);
      const shifter = m.parts.get('shifter_rear')!.group;
      const inShifter = (p: ArrayLike<number>) => shifter.worldToLocal(new T.Vector3(p[0], p[1], p[2])).toArray();
      const first0 = inShifter(route0[0]);
      const rear0 = m.der ? [m.der.housing, ...m.der.wire].map((o) => o!.matrixWorld.clone()) : [];
      let disposed = 0;
      c.mesh.geometry.addEventListener('dispose', () => disposed++);

      m.setSteer(A);
      m.bike.updateMatrixWorld(true);
      const H = hinge(B, A);
      const geoA = c.mesh.geometry;
      expect(disposed, `${label}: the old cable is disposed`).toBe(1);
      expect(m.cableRoute.length).toBe(c.pts.length);
      // the first point stays where the cable starts: on the shifter (the hood of a drop bar; on flat and riser bars inside
      // the front barrel, the cable then leaving at its head)
      closeV(m.cableRoute[0], turned(route0[0], H), `${label}: first point`);
      closeV(inShifter(m.cableRoute[0]), first0, `${label}: first point on the shifter`);
      if (B.bar !== 'drop' && m.turns.has('front_barrel')) {
        const t = m.turns.get('front_barrel')!;
        // within 0.05 mm: the cable's head uses the barrel's axis as written (not quite unit), the barrel its normalised one
        const head = t.spin.parent!.localToWorld(new T.Vector3(0, -t.len / 2, 0));
        expect(head.distanceTo(new T.Vector3(...m.cableRoute[1])), `${label}: out of the front barrel's head`).toBeLessThan(1e-4);
      }
      // cockpit points turn with the hinge, frame points stay exactly
      c.pts.forEach((q, i) => {
        if (q.steer === 1) closeV(m.cableRoute[i], turned(q.p, H), `${label}: cockpit point ${i}`);
        if (q.steer === 0) expect(m.cableRoute[i], `${label}: frame point ${i}`).toEqual(route0[i]);
      });
      expect(c.pts.filter((q) => q.steer === 0).length, label).toBeGreaterThan(1);
      // cableRoute is the path as drawn: the tube's first ring sits around its first point
      const ring = new T.Vector3();
      for (let i = 0; i < 8; i++) ring.add(new T.Vector3().fromBufferAttribute(geoA.attributes.position as T.BufferAttribute, i));
      expect(ring.divideScalar(8).distanceTo(new T.Vector3(...m.cableRoute[0])), label).toBeLessThan(1e-4);
      // the derailleur's end of the cable (placed by setDer) does not change
      if (m.der) [m.der.housing, ...m.der.wire].forEach((o, i) => expect(o!.matrixWorld.equals(rear0[i]), `${label}: rear housing and wire`).toBe(true));
      // the same angle again: nothing is laid again
      m.setSteer(A);
      expect(c.mesh.geometry).toBe(geoA);
      m.dispose();
    }
  });

  it('keeps the cable clear of the head tube with the bar turned 15 deg either way', () => {
    for (const m of build().filter((x) => x.cable)) {
      const B = m.spec;
      const axis = new T.Line3(new T.Vector3(B.HB[0], B.HB[1], 0), new T.Vector3(B.HT[0], B.HT[1], 0));
      const q = new T.Vector3();
      for (const a of [-0.26, 0.26]) {
        m.setSteer(a);
        const curve = new T.CatmullRomCurve3(m.cableRoute.map((p) => new T.Vector3(...p)));
        for (let i = 0; i <= 600; i++) {
          const p = curve.getPointAt(i / 600);
          const t = axis.closestPointToPointParameter(p, false);
          if (t < 0 || t > 1) continue;
          // head tube radius 0.04, cable radius 0.006
          expect(p.distanceTo(axis.at(t, q)), `${name(m)} at ${a}`).toBeGreaterThan(0.046);
        }
      }
      m.dispose();
    }
  });
});
