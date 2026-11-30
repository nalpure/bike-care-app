// The derailleur and the chain against the sprockets, in every gear of every cassette: nothing cuts
// into a sprocket, the upper pulley lines up, the gap and the chain length hold.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, GAP_BIG, GAP_OK, GAP_SMALL, PITCH, RP } from '../../src/stage/bike.js';
import { chordLength } from '../../src/stage/pins.js';
import { RIG } from '../../src/stage/rd-kin.js';
import { partsOf } from '../../src/stage/registry.js';
import { DER_BIKES, hitsSprocket, mat, meshPoints } from './helpers.js';

describe('bike builder: derailleur and chain against the sprockets', () => {

  it('keeps the derailleur, chain and frame off the sprockets in every gear', () => {
    // every derailleur piece but the pulleys (the chain runs on them) at least 1 mm from every sprocket's
    // tip circle (hitsSprocket's margin), in every gear of every cassette
    const DER = ['rear_derailleur', 'derailleur_hanger', 'h_screw', 'l_screw', 'b_screw', 'rear_barrel', 'shift_cable'];
    for (const facts of DER_BIKES) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const B = m.spec;
      const label = `${facts['bike.category']} ${facts['drive.rear_speeds']}-speed`;
      for (let i = 0; i < B.n; i++) {
        m.setDer(m.zOf(i), GAP_OK);
        const der = meshPoints(m, DER, 3, { stride: 2, noPulleys: true });
        expect(der.length, label).toBeGreaterThan(5000);
        const bad = der.find(({ p }) => hitsSprocket(B, p, 0, 0) !== undefined);
        expect(bad && `${bad.part} at ${bad.p.toArray().map((v) => v.toFixed(3))}`, `${label}, gear ${i + 1}: derailleur`).toBeUndefined();
        // the chain runs on sprocket i; its plates are chainW wide and 0.016 high
        const pts = m.chainPoints();
        for (let k = 1; k < pts.length; k++) {
          const a = new T.Vector3(...pts[k - 1]);
          const b = new T.Vector3(...pts[k]);
          const steps = Math.ceil(a.distanceTo(b) / 0.005);
          for (let s = 0; s <= steps; s++) {
            const p = a.clone().lerp(b, s / steps);
            const j = hitsSprocket(B, p, B.chainW / 2, 0.008, i);
            if (j !== undefined) expect.fail(`${label}, gear ${i + 1}: the chain touches sprocket ${j + 1} at ${p.toArray().map((v) => v.toFixed(3))}`);
          }
        }
      }
      const frame = meshPoints(m, partsOf('frame'), 3).filter(({ p }) => Math.hypot(p.x - B.rx, p.y - B.huby) < 0.32);
      expect(frame.find(({ p }) => hitsSprocket(B, p, 0, 0) !== undefined), `${label}: frame`).toBeUndefined();
      m.dispose();
    }
  }, 30000);

  it('lines the upper pulley up with every sprocket, sets the gap and keeps the chain length, for every cassette', () => {
    const mm = (v: number) => v * 500;
    for (const facts of DER_BIKES) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const B = m.spec;
      const d = m.der!;
      const label = `${facts['bike.category']} ${facts['drive.rear_speeds']}-speed ${B.cassette[0]}-${B.cassette[B.n - 1]}`;
      // where the upper pulley is drawn: its centre through the cage frame and its spin
      const drawn = () => RIG.Up.clone().applyMatrix4(d.cage.matrix);
      const gapNow = (i: number) => {
        const u = drawn();
        return Math.hypot(u.x - B.rx, u.y - B.huby) - B.rs[i] - RP;
      };
      // Plausible gaps on the other sprockets, measured on this derailleur: 3 to 20 mm up to a
      // 36-tooth sprocket; on wider cassettes (a long hanger, see rd-fit.ts) up to 45 mm on the
      // smallest ones, as a road derailleur sits far below small sprockets on a wide cassette.
      const maxGap = B.cassette[B.n - 1] > 36 ? 45 : 20;
      const zs = B.zs.flatMap((z, i) => (i ? [(B.zs[i - 1] + z) / 2, z] : [z]));
      for (const z of zs) {
        m.setDer(z, GAP_OK);
        const i = B.zs.indexOf(z);
        const where = i >= 0 ? `gear ${i + 1}` : `between gears at ${mm(z).toFixed(1)}`;
        // the chain has its one length everywhere, taut around every wheel
        expect(m.links, `${label}, ${where}: links`).toBe(d.fit.links);
        expect(mm(Math.abs(chordLength(m.path, PITCH) - d.fit.links * PITCH)), `${label}, ${where}: chain length`).toBeLessThan(0.1);
        if (i < 0) continue;
        expect(mm(Math.abs(drawn().z - z)), `${label}, ${where}: upper pulley in line`).toBeLessThan(0.2);
        const gap = mm(gapNow(i));
        if (i === B.n - 1) expect(Math.abs(gap - mm(GAP_OK)), `${label}: gap on the largest sprocket`).toBeLessThan(0.5);
        else expect(gap, `${label}, ${where}: gap`).toBeGreaterThan(2);
        expect(gap, `${label}, ${where}: gap`).toBeLessThan(maxGap);
      }
      // turning the B screw in opens the gap, steadily: the screw goes further in as the gap grows
      let prev = { gap: -1, s: -Infinity };
      for (let k = 0; k <= 8; k++) {
        const target = GAP_SMALL + ((GAP_BIG - GAP_SMALL) * k) / 8;
        m.setDer(m.zOf(B.n - 1), target);
        const gap = gapNow(B.n - 1);
        const s = d.bScrew.group.position.clone().sub(d.bScrew.base).dot(d.bScrew.d);
        expect(mm(Math.abs(gap - target)), `${label}: gap ${mm(target).toFixed(1)} mm`).toBeLessThan(0.5);
        expect(gap, `${label}: the gap opens`).toBeGreaterThan(prev.gap);
        expect(s, `${label}: the B screw goes in`).toBeGreaterThan(prev.s);
        prev = { gap, s };
      }
      m.dispose();
    }
  }, 30000);
});
