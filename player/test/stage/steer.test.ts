// The steering hinge (BikeModel.steer, setSteer): which parts it holds, and that it turns them, and
// only them, rigidly about the steering axis.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { STEER_PARTS } from '../../src/stage/bike.js';
import { A, build, closeM, closeV, hinge, inSteer, meshes, name, pos, worlds } from './helpers.js';

describe('steering hinge (BikeModel.steer, setSteer)', () => {

  it('covers every kind of bike: three bars, a kickstand, a motor, every gear type', () => {
    const ms = build();
    expect(new Set(ms.map((m) => m.spec.bar))).toEqual(new Set(['drop', 'flat', 'riser']));
    expect(new Set(ms.map((m) => m.spec.gears))).toEqual(new Set(['derailleur', 'hub', 'single', 'gearbox']));
    expect(ms.some((m) => m.spec.kickstand) && ms.some((m) => m.spec.motor)).toBe(true);
    for (const m of ms) m.dispose();
  });

  it('builds exactly the parts of STEER_PARTS in the hinge, with their meshes, anchors and turns', () => {
    for (const m of build()) {
      const label = name(m);
      expect(m.steer.parent, label).toBe(m.bike);
      expect(inSteer(m, m.frontHub), label).toBe(true);
      for (const p of m.parts.values()) expect(inSteer(m, p.group), `${label}: ${p.id}`).toBe(STEER_PARTS.includes(p.id));
      for (const o of meshes(m)) expect(inSteer(m, o), `${label}: mesh of ${o.userData.partId}`).toBe(STEER_PARTS.includes(o.userData.partId));
      for (const [id, a] of m.anchors) expect(inSteer(m, a), `${label}: anchor ${id}`).toBe(STEER_PARTS.includes(id));
      for (const [id, t] of m.turns) expect(inSteer(m, t.spin), `${label}: turn ${id}`).toBe(STEER_PARTS.includes(id));
      for (const id of ['fork', 'front_wheel', 'handlebar', 'brake_lever']) expect(m.has(id), `${label}: ${id}`).toBe(true);
      m.dispose();
    }
  });

  it('is the identity at 0, and turning there and back gives every mesh and the cable back exactly', () => {
    for (const m of build()) {
      const label = name(m);
      expect(m.steerAngle).toBe(0);
      expect(m.steer.matrix.equals(new T.Matrix4()), label).toBe(true);
      const w0 = worlds(m);
      const route0 = m.cableRoute.map((p) => [...p]);
      const cable0 = m.cable ? [...(m.cable.mesh.geometry.attributes.position.array as Float32Array)] : null;
      m.setSteer(A);
      m.setSteer(0);
      expect(m.steer.matrix.equals(new T.Matrix4()), label).toBe(true);
      const w = worlds(m);
      expect(w.size, label).toBe(w0.size);
      for (const [o, mw] of w) expect(mw.equals(w0.get(o)!), `${label}: ${o.userData.partId}`).toBe(true);
      expect(m.cableRoute, label).toEqual(route0);
      if (cable0) expect([...(m.cable!.mesh.geometry.attributes.position.array as Float32Array)], label).toEqual(cable0);
      m.dispose();
    }
  });

  it('turns the steering parts rigidly about the steering axis, to the left for a positive angle, and nothing else', () => {
    for (const m of build()) {
      const B = m.spec;
      const label = name(m);
      const w0 = worlds(m);
      const geo0 = new Map(meshes(m).map((o) => [o, o.geometry]));
      const anchors0 = new Map([...m.anchors].map(([id, a]) => [id, pos(a)]));
      const turns0 = new Map([...m.turns].map(([id, t]) => [id, t.spin.matrixWorld.clone()]));
      // the bar's ends (its vertices furthest left and right) and the front of the tyre, found at 0
      type Vx = { o: T.Mesh; i: number };
      const extremes = (id: string) => {
        const best: Record<'lo' | 'hi' | 'front', { v: number; at: Vx | null }> = { lo: { v: Infinity, at: null }, hi: { v: -Infinity, at: null }, front: { v: -Infinity, at: null } };
        m.parts.get(id)!.group.traverse((o: any) => {
          if (!o.isMesh || o.userData.partId !== id) return;
          const ps = o.geometry.attributes.position;
          const v = new T.Vector3();
          for (let i = 0; i < ps.count; i++) {
            v.fromBufferAttribute(ps, i).applyMatrix4(o.matrixWorld);
            if (v.z < best.lo.v) best.lo = { v: v.z, at: { o, i } };
            if (v.z > best.hi.v) best.hi = { v: v.z, at: { o, i } };
            if (v.x > best.front.v) best.front = { v: v.x, at: { o, i } };
          }
        });
        return { lo: best.lo.at!, hi: best.hi.at!, front: best.front.at! };
      };
      const at = (x: Vx) => new T.Vector3().fromBufferAttribute(x.o.geometry.attributes.position as T.BufferAttribute, x.i).applyMatrix4(x.o.matrixWorld);
      const bar = extremes('handlebar');
      const tyre = extremes('front_wheel').front;
      const [left0, right0, tyre0] = [at(bar.lo), at(bar.hi), at(tyre)];
      const H = hinge(B, A);

      m.setSteer(A);
      expect(m.steerAngle).toBe(A);
      m.bike.updateMatrixWorld(true);
      closeM(m.steer.matrix, H, `${label}: hinge`);
      // points on the steering axis stay: the head tube's ends and a point below it
      for (const t of [0, 1, -0.5]) {
        const p = new T.Vector3(B.HB[0] + (B.HT[0] - B.HB[0]) * t, B.HB[1] + (B.HT[1] - B.HB[1]) * t, 0);
        expect(p.clone().applyMatrix4(m.steer.matrixWorld).distanceTo(p), `${label}: axis point ${t}`).toBeLessThan(1e-12);
      }
      for (const [o, mw] of worlds(m)) {
        if (STEER_PARTS.includes(o.userData.partId)) closeM(mw, w0.get(o)!.clone().premultiply(H), `${label}: ${o.userData.partId} turns with the hinge`);
        else expect(mw.equals(w0.get(o)!), `${label}: ${o.userData.partId} stays`).toBe(true);
        // only the cable's main run is laid again
        expect(o.geometry === geo0.get(o), `${label}: geometry of ${o.userData.partId}`).toBe(o !== m.cable?.mesh);
      }
      // the bar's ends move: the left end (-z) back towards the rider, the right end forward; the front of the tyre goes left (-z)
      const [left, right, tyreA] = [at(bar.lo), at(bar.hi), at(tyre)];
      expect(left.x - left0.x, `${label}: left bar end back`).toBeLessThan(-0.03);
      expect(right.x - right0.x, `${label}: right bar end forward`).toBeGreaterThan(0.03);
      expect(tyreA.z - tyre0.z, `${label}: front of the tyre to the left`).toBeLessThan(-0.05);
      // tag anchors and turns of steering parts follow the hinge, the others stay
      for (const [id, a] of m.anchors) {
        if (STEER_PARTS.includes(id)) closeV(pos(a).toArray(), anchors0.get(id)!.clone().applyMatrix4(H).toArray(), `${label}: anchor ${id}`);
        else expect(pos(a).equals(anchors0.get(id)!), `${label}: anchor ${id} stays`).toBe(true);
      }
      for (const [id, t] of m.turns) {
        if (STEER_PARTS.includes(id)) closeM(t.spin.matrixWorld, turns0.get(id)!.clone().premultiply(H), `${label}: turn ${id}`);
        else expect(t.spin.matrixWorld.equals(turns0.get(id)!), `${label}: turn ${id} stays`).toBe(true);
      }
      m.dispose();
    }
  });

});
