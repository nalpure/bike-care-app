// The chain and the cassette: sprockets and chain sized by the speeds, pins in the tooth gaps, the
// pulleys and sprockets turning with the chain, the drivetrain's triangle budget.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, GAP_OK, PITCH, RP } from '../../src/stage/bike.js';
import { buildPath, newPath } from '../../src/stage/chain.js';
import { RD_RIG } from '../../src/stage/rd-rig.js';
import { mat } from './helpers.js';

describe('bike builder: chain and cassette', () => {

  it('draws the common cassette for each kind of bike and number of speeds', () => {
    const rows: Array<[string, number, number, number]> = [
      ['road_gravel', 8, 11, 28], ['road_gravel', 9, 11, 28], ['road_gravel', 10, 11, 32], ['road_gravel', 11, 11, 32], ['road_gravel', 12, 11, 34],
      ['trekking_city', 7, 14, 28], ['trekking_city', 8, 11, 32], ['trekking_city', 9, 11, 34], ['trekking_city', 10, 11, 36],
      ['mtb', 8, 11, 32], ['mtb', 9, 11, 34], ['mtb', 10, 11, 36], ['mtb', 11, 11, 42], ['mtb', 12, 10, 51],
    ];
    for (const [cat, n, first, last] of rows) {
      const c = bikeSpec({ 'bike.category': cat, 'drive.rear_speeds': n }).cassette;
      expect([c.length, c[0], c[n - 1]], `${cat} ${n}`).toEqual([n, first, last]);
      for (let i = 1; i < n; i++) expect(c[i], `${cat} ${n}`).toBeGreaterThan(c[i - 1]);
    }
    // other speed counts: the nearest row's first and last tooth, evenly spread
    const five = bikeSpec({ 'bike.category': 'trekking_city', 'drive.rear_speeds': 5 }).cassette;
    expect([five.length, five[0], five[4]]).toEqual([5, 14, 28]);
    const thirteen = bikeSpec({ 'bike.category': 'mtb', 'drive.rear_speeds': 13 }).cassette;
    expect([thirteen.length, thirteen[0], thirteen[12]]).toEqual([13, 10, 51]);
    // a range in the cassette model: the same speeds, stretched to those teeth
    const model = bikeSpec({ 'bike.category': 'road_gravel', 'drive.rear_speeds': 11, 'drive.cassette_model': 'Shimano CS-HG700 11–34' }).cassette;
    expect([model.length, model[0], model[10]]).toEqual([11, 11, 34]);
    expect(bikeSpec({ 'bike.category': 'road_gravel', 'drive.rear_speeds': 11, 'drive.cassette_model': 'Shimano 105 CS-R7000' }).cassette).toEqual(bikeSpec({ 'bike.category': 'road_gravel', 'drive.rear_speeds': 11 }).cassette);
    expect(bikeSpec({ 'bike.category': 'road_gravel', 'drive.rear_speeds': 11, 'drive.cassette_model': 'x 11-12' }).cassette[10]).toBe(32);
  });

  it('spaces the sprockets as on a real cassette and sizes the chain by the speeds', () => {
    const real: Record<number, number> = { 7: 5, 8: 4.8, 9: 4.35, 10: 3.95, 11: 3.74, 12: 3.5 };
    const chain: Record<number, number> = { 7: 7.3, 8: 7.3, 9: 6.6, 10: 5.9, 11: 5.5, 12: 5.3, 13: 5.3 };
    for (const n of [7, 8, 9, 10, 11, 12, 13]) {
      const B = bikeSpec({ 'bike.category': n === 7 ? 'trekking_city' : 'mtb', 'drive.rear_speeds': n });
      expect(B.sp * 500, `${n} speeds`).toBeCloseTo(real[n] ?? 3.3, 6);
      for (let i = 1; i < B.n; i++) expect(B.zs[i - 1] - B.zs[i]).toBeCloseTo(B.sp, 9);
      expect(B.chainW * 500, `${n} speeds`).toBeCloseTo(chain[n], 6);
      // the chain on one sprocket does not touch the next one
      expect(B.chainW / 2 + B.sprT / 2).toBeLessThan(B.sp);
    }
  });

  it('sets every pin on a wheel in a tooth gap, one pitch from the next, in any gear and at any chain position', () => {
    const bikes = [
      { 'bike.category': 'road_gravel', 'drive.rear_speeds': 11 },
      { 'bike.category': 'trekking_city', 'drive.rear_speeds': 8 },
      { 'bike.category': 'mtb', 'drive.rear_speeds': 12 },
    ];
    const mod = (v: number, d: number) => ((v % d) + d) % d;
    for (const facts of bikes) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const B = m.spec;
      for (const gear of [0, Math.floor(B.n / 2), B.n - 1]) {
        for (const shift of [0, 0.0377, 0.31, -1.234, 12.5]) {
          m.chainShift = shift;
          m.setDer(m.zOf(gear), GAP_OK);
          const P = m.pins;
          const label = `${facts['bike.category']} gear ${gear + 1}, shift ${shift}`;
          let onRing = 0;
          let onSprocket = 0;
          for (let k = 0; k < m.links; k++) {
            // tooth gap centres: the wheel's angle plus whole teeth; the sprocket block and the chainring turn with the chain
            const w = P.wheel[k];
            if (w !== 0 && w !== 1) continue;
            const ring = w === 0;
            const a = Math.atan2(P.y[k] - (ring ? B.bby : B.huby), P.x[k] - (ring ? 0 : B.rx));
            const step = (2 * Math.PI) / (ring ? B.chainring : B.cassette[gear]);
            const d = mod(a - (ring ? m.crankset.rotation.z : m.cassetteG.rotation.z), step);
            const off = Math.min(d, step - d) * (ring ? B.rc : B.rs[gear]) * 500;
            expect(off, `${label}: pin ${k} on the ${ring ? 'chainring' : 'sprocket'}`).toBeLessThan(0.3);
            if (ring) onRing++;
            else onSprocket++;
            // the next pin, if it is on the same wheel, is one pitch away
            const j = (k + 1) % m.links;
            if (P.wheel[j] === w) expect(Math.abs(Math.hypot(P.x[j] - P.x[k], P.y[j] - P.y[k], P.z[j] - P.z[k]) - PITCH) * 500, `${label}: pitch`).toBeLessThan(0.05);
          }
          expect(onRing, `${label}: pins on the chainring`).toBeGreaterThan(8);
          expect(onSprocket, `${label}: pins on the sprocket`).toBeGreaterThan(2);
        }
      }
      m.dispose();
    }
  });

  it('spins the derailleur pulleys with the chain, a tooth gap under every pin on them', () => {
    const m = new BikeModel(bikeSpec({ 'bike.category': 'mtb', 'drive.rear_speeds': 12 }), mat);
    const B = m.spec;
    const d = m.der!;
    const mod = (v: number, q: number) => ((v % q) + q) % q;
    const a = (2 * Math.PI) / RD_RIG.pulleys.upper.teeth;
    const spun = { u: [] as number[], l: [] as number[] };
    for (const gear of [0, 6, B.n - 1]) {
      // on the 51-tooth sprocket the chain wraps the upper pulley by only 28 degrees, less than a tooth: count over all steps
      const on = { upper: 0, lower: 0 };
      for (let i = 0; i < 12; i++) {
        m.chainShift = -i * 0.003;
        m.setDer(m.zOf(gear), GAP_OK);
        for (const [which, wheel, frame] of [['upper', 2, d.pulleyU], ['lower', 3, d.pulleyL]] as const) {
          const c = new T.Vector3(...RD_RIG.pulleys[which].c);
          const ax = new T.Vector3(...RD_RIG.pulleys[which].d).normalize();
          const e1 = new T.Vector3(1, 0, 0).addScaledVector(ax, -ax.x).normalize();
          const e2 = new T.Vector3().crossVectors(ax, e1);
          // from bike space back to the pulley's own (library) frame: the ring's gap k is at k * a from e1
          const inv = d.cage.matrix.clone().multiply(frame.matrix).invert();

          for (let k = 0; k < m.links; k++) {
            if (m.pins.wheel[k] !== wheel) continue;
            const v = new T.Vector3(m.pins.x[k], m.pins.y[k], m.pins.z[k]).applyMatrix4(inv).sub(c);
            const off = mod(Math.atan2(v.dot(e2), v.dot(e1)), a);
            expect(Math.min(off, a - off) * RP * 500, `gear ${gear + 1}, step ${i}: pin ${k} on the ${which} pulley`).toBeLessThan(0.3);
            on[which]++;
          }
        }
        if (gear === 6) {
          spun.u.push(d.spin.u);
          spun.l.push(d.spin.l);
        }
      }
      expect(on.upper, `gear ${gear + 1}: pins on the upper pulley`).toBeGreaterThan(0);
      expect(on.lower, `gear ${gear + 1}: pins on the lower pulley`).toBeGreaterThan(11);
    }
    // pedalling forward (chainShift falling) turns the upper pulley one way and the lower the other, steadily
    for (let i = 1; i < spun.u.length; i++) {
      expect(spun.u[i]).toBeGreaterThan(spun.u[i - 1]);
      expect(spun.l[i]).toBeLessThan(spun.l[i - 1]);
    }
    m.dispose();
  });

  it('moves the chain smoothly and turns the sprockets the way the chain goes, however fast', () => {
    const m = new BikeModel(bikeSpec({ 'bike.category': 'road_gravel', 'drive.rear_speeds': 11 }), mat);
    const B = m.spec;
    for (const gear of [0, 7]) {
      // pedalling forward at 4.2 rad/s (more than half a tooth of the smallest sprocket per frame at 60 fps) and at 1 mm of chain per step
      for (const step of [4.2 * B.rc / 60, 0.002]) {
        m.chainShift = 0;
        m.cassetteSpin = 0;
        m.cassetteShift = 0;
        m.setDer(m.zOf(gear), GAP_OK);
        let prevSpin = m.cassetteG.rotation.z;
        let prev: number[][] = [];
        const take = () => Array.from({ length: m.links }, (_, k) => [m.pins.x[k], m.pins.y[k], m.pins.z[k]]);
        for (let i = 1; i <= 90; i++) {
          m.chainShift = -i * step;
          m.setDer(m.zOf(gear), GAP_OK);
          expect(m.cassetteG.rotation.z, `gear ${gear + 1} frame ${i}: sprockets turn forward`).toBeLessThan(prevSpin);
          prevSpin = m.cassetteG.rotation.z;
          const cur = take();
          if (prev.length && step < 0.003) {
            // no pin jumps: each one is within about the step of a pin of the frame before
            for (const p of cur) {
              const d = Math.min(...prev.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])));
              expect(d, `gear ${gear + 1} frame ${i}: a pin jumped`).toBeLessThan(step * 1.5);
            }
          }
          prev = cur;
        }
        // the block turned as far as the chain travelled round the sprocket, within a tooth
        expect(Math.abs(-prevSpin - (90 * step) / B.rs[gear]), `gear ${gear + 1}: the block turns with the chain`).toBeLessThan((2 * Math.PI) / B.cassette[gear]);
      }
    }
    m.dispose();
  });

  it('keeps the drivetrain within its triangle budget and draws the chain in at most 4 calls', () => {
    const tris = (o: T.Object3D) => {
      let n = 0;
      o.traverse((c: any) => {
        if (c.isMesh) n += ((c.geometry.index ? c.geometry.index.count : c.geometry.attributes.position.count) / 3) * (c.isInstancedMesh ? c.count : 1);
      });
      return n;
    };
    for (const facts of [{ 'bike.category': 'road_gravel', 'drive.rear_speeds': 11 }, { 'bike.category': 'mtb', 'drive.rear_speeds': 12 }, { 'bike.category': 'trekking_city', 'drive.rear_speeds': 8 }]) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const label = JSON.stringify(facts);
      expect(tris(m.cassetteG), `${label}: cassette`).toBeLessThanOrEqual(15000);
      expect(tris(m.parts.get('chainring')!.group), `${label}: chainring`).toBeLessThanOrEqual(3000);
      // the longest chain: every link its capacity
      m.chainInner.count = Math.ceil(m.N / 2);
      m.chainOuter.count = Math.floor(m.N / 2);
      expect(tris(m.parts.get('chain')!.group), `${label}: chain`).toBeLessThanOrEqual(25000);
      let calls = 0;
      m.parts.get('chain')!.group.traverse((c: any) => { if (c.isMesh) calls++; });
      expect(calls, `${label}: chain meshes`).toBeLessThanOrEqual(4);
      m.dispose();
    }
  });

  it('lays a closed chain path', () => {
    const p = newPath();
    const len = buildPath([{ x: 0, y: 0, z: 0, r: 0.2, s: 1 }, { x: -1, y: 0.3, z: 0, r: 0.1, s: 1 }], p);
    expect(len).toBeGreaterThan(2);
    expect(p.x[p.n - 1]).toBeCloseTo(p.x[0]);
    expect(p.y[p.n - 1]).toBeCloseTo(p.y[0]);
  });
});
