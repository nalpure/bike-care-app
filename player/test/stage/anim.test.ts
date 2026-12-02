// Views and animations (anim.ts): a camera pose for every view, every clip and motion plays, and what
// the clips move, mark and colour.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { dirSign, makeAnim, partColour, placeMoved } from '../../src/stage/anim.js';
import { BikeModel, bikeSpec, GAP_OK } from '../../src/stage/bike.js';
import { CLIPS, MOTIONS, NODES, PLANNED, VIEWS } from '../../../catalog/3d.js';
import { partsOf } from '../../src/stage/registry.js';
import { viewPose } from '../../src/stage/views.js';
import { ctxFor, mat } from './helpers.js';

describe('views and animations', () => {
  const m = new BikeModel(bikeSpec({}), mat);

  it('has a camera pose for every view', () => {
    for (const v of VIEWS) expect(viewPose(v, m.spec), v).toBeDefined();
    expect(viewPose('no_such_view', m.spec)).toBeUndefined();
  });

  it('plays every clip and every motion on every node', () => {
    const anims: any[] = [
      ...CLIPS.flatMap((c) => [{ clip: c, caption: 'x' }, { clip: c, direction: 'unscrew', caption: 'x' }]),
      ...Object.keys(NODES).flatMap((target) => MOTIONS.map((motion) => ({ target, motion, direction: 'in', caption: 'x' }))),
    ];
    for (const a of anims) {
      const an = makeAnim(a, ctxFor(m));
      expect(an, JSON.stringify(a)).toBeDefined();
      for (let t = 0; t <= an!.duration; t += 0.25) {
        const f = an!.frame(t);
        if (f.derZ !== undefined) expect(Number.isFinite(f.derZ)).toBe(true);
      }
    }
  });

  // Every name in NODES, VIEWS and CLIPS is built (the tests above and builder.test.ts); this is the other half: a
  // planned name (PLANNED in catalog/3d.ts) is not built yet. Once it is, it moves to its built list and this fails until it does.
  it('builds no planned name', () => {
    const bikes = [{}, { 'bike.category': 'trekking_city', 'bike.ebike': true, 'drive.gear_type': 'derailleur' }, { 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 }]
      .map((f) => new BikeModel(bikeSpec(f), mat));
    for (const n of PLANNED.nodes) for (const b of bikes) expect(partsOf(n).some((p) => b.has(p)), `node ${n} is built: move it from PLANNED to NODES`).toBe(false);
    for (const v of PLANNED.views) expect(viewPose(v, m.spec), `view ${v} is built: move it from PLANNED to VIEWS`).toBeUndefined();
    for (const c of PLANNED.clips) expect(makeAnim({ clip: c, caption: 'x' }, ctxFor(m)), `clip ${c} is built: move it from PLANNED to CLIPS`).toBeUndefined();
  });

  it('returns nothing for an unknown clip, node or motion', () => {
    expect(makeAnim({ clip: 'no-such-clip', caption: 'x' }, ctxFor(m))).toBeUndefined();
    expect(makeAnim({ target: 'no_such_node', motion: 'rotate', caption: 'x' }, ctxFor(m))).toBeUndefined();
    expect(makeAnim({ target: 'crank', motion: 'wiggle', caption: 'x' }, ctxFor(m))).toBeUndefined();
  });

  it('reads turn directions', () => {
    expect(dirSign('screw in')).toBe(1);
    expect(dirSign('tighten')).toBe(1);
    expect(dirSign('towards the spokes')).toBe(1);
    expect(dirSign('unscrew')).toBe(-1);
    expect(dirSign('loosen')).toBe(-1);
    expect(dirSign('backwards')).toBe(-1);
    expect(dirSign(undefined)).toBe(1);
    expect(dirSign('clockwise')).toBe(1);
    expect(dirSign('counterclockwise')).toBe(-1);
    expect(dirSign('away_from_spokes')).toBe(-1);
  });

  it('limit-screw-align: unscrewing H brings the pulley out from the spokes into line', () => {
    const an = makeAnim({ clip: 'limit-screw-align', target: 'h_screw', direction: 'unscrew', caption: 'x' }, ctxFor(m))!;
    const start = an.frame(0);
    const end = an.frame(an.duration - 0.1);
    // z grows away from the spokes; the smallest sprocket is the outermost
    expect(start.derZ!).toBeLessThan(m.zOf(0));
    expect(end.derZ!).toBeCloseTo(m.zOf(0));
    expect(start.colour?.rear_derailleur).toBe('bad');
    expect(end.colour?.rear_derailleur).toBe('good');
  });

  it('shift-through-gears: the pedals turn all the time, the front wheel never, while the chain goes up through every gear and back down', () => {
    const an = makeAnim({ clip: 'shift-through-gears', caption: 'x' }, ctxFor(m))!;
    const zs = new Set<number>();
    for (let t = 0; t <= an.duration; t += 0.05) {
      const f = an.frame(t);
      expect(f.crankSpeed).toBeGreaterThan(0);
      expect(f.wheelSpeed?.front_wheel ?? 0).toBe(0);
      zs.add(f.derZ!);
    }
    expect(zs.size).toBe(m.spec.n);
    expect(an.frame(0).derZ).toBeCloseTo(m.zOf(0));
    expect(an.frame(an.duration).derZ).toBeCloseTo(m.zOf(0));
  });

  it('shift-test-ride: pedals and both wheels turn all the time while the chain goes up through every gear and back down', () => {
    const an = makeAnim({ clip: 'shift-test-ride', caption: 'x' }, ctxFor(m))!;
    const zs = new Set<number>();
    for (let t = 0; t <= an.duration; t += 0.05) {
      const f = an.frame(t);
      expect(f.crankSpeed).toBeGreaterThan(0);
      expect(f.wheelSpeed?.front_wheel).toBeGreaterThan(0);
      zs.add(f.derZ!);
    }
    expect(zs.size).toBe(m.spec.n);
    expect(an.frame(0).derZ).toBeCloseTo(m.zOf(0));
    expect(an.frame(an.duration).derZ).toBeCloseTo(m.zOf(0));
  });

  it('limit-push-past: from in line with the largest sprocket, in by about one more gear and back; the upper wheel red only while out of line', () => {
    const an = makeAnim({ clip: 'limit-push-past', caption: 'x' }, ctxFor(m))!;
    const large = m.zOf(m.spec.n - 1);
    const step = large - m.zOf(m.spec.n - 2);
    let far = 0;
    for (let t = 0; t <= an.duration; t += 0.05) {
      const f = an.frame(t);
      const off = f.derZ! - large;
      expect(Math.sign(off) * Math.sign(step), 'never out of the largest sprocket\'s line away from the spokes').toBeGreaterThanOrEqual(0);
      expect(Math.abs(off)).toBeLessThanOrEqual(Math.abs(step) + 1e-9);
      far = Math.max(far, Math.abs(off));
      if (f.colour) expect(f.colour).toEqual({ upper_pulley: 'bad' });
      if (Math.abs(off) < 1e-9) expect(f.colour).toBeUndefined();
      if (Math.abs(off) > Math.abs(step) * 0.5) expect(f.colour).toEqual({ upper_pulley: 'bad' });
    }
    expect(far, 'it goes about one more gear in').toBeGreaterThan(Math.abs(step) * 0.8);
    expect(an.frame(0).derZ).toBeCloseTo(large);
    expect(an.frame(an.duration).derZ).toBeCloseTo(large);
  });

  it('generic motions never colour parts or draw contours; only clips do (turning a screw or the barrel plays its clip)', () => {
    const playsClip = (target: string, motion: string) => motion === 'rotate' && ['h_screw', 'l_screw', 'b_screw', 'barrel_adjuster'].includes(target);
    for (const target of Object.keys(NODES)) {
      for (const motion of MOTIONS) {
        if (playsClip(target, motion)) continue;
        const an = makeAnim({ target, motion, caption: 'x' }, ctxFor(m))!;
        for (let t = 0; t <= an.duration; t += 0.5) {
          const f = an.frame(t);
          expect(f.colour, `${target} ${motion}`).toBeUndefined();
          expect(f.contour, `${target} ${motion}`).toBeUndefined();
        }
      }
    }
  });

  it('colours the parts of a coloured node in its colour', () => {
    expect(partColour({ colour: { derailleur_hanger: 'bad' } }, 'derailleur_hanger')).toBe('bad');
    expect(partColour({ colour: { cassette: 'focus' } }, 'largest_sprocket')).toBe('focus');
    expect(partColour({ colour: { derailleur_hanger: 'bad', rear_derailleur: 'good' } }, 'upper_pulley')).toBe('good');
    expect(partColour({ colour: { rear_derailleur: 'good' } }, 'derailleur_hanger')).toBeUndefined();
    expect(partColour({}, 'rear_derailleur')).toBeUndefined();
  });

  it('hanger-bend: on every kind of bike the hanger and derailleur tilt in, out and back to rest as one, hanger red while bent', () => {
    for (const cat of ['mtb', 'road_gravel', 'trekking_city', 'cargo', 'unknown']) {
      for (const gt of ['derailleur', 'hub_gear', 'single_speed', 'gearbox', 'unknown']) {
        const label = `${cat} ${gt}`;
        const mb = new BikeModel(bikeSpec({ 'bike.category': cat, 'drive.gear_type': gt, 'drive.rear_speeds': 11 }), mat);
        const an = makeAnim({ clip: 'hanger-bend', caption: 'x' }, ctxFor(mb))!;
        expect(an, label).toBeDefined();
        const der = mb.parts.get('rear_derailleur');
        const hanger = mb.parts.get('derailleur_hanger');
        // where the lower pulley's centre is, in bike space, after the frame's motion (or at rest); the derailleur's
        // frames are posed in its group, which sits at the bike's origin at rest
        mb.setDer(mb.derZ, GAP_OK);
        const pulley = (f?: ReturnType<typeof an.frame>) => {
          for (const p of [der, hanger]) {
            if (!p) continue;
            const nm = f?.moves?.find((x) => x.parts.includes(p.id));
            if (nm) placeMoved(nm, p.basePos, p.center, p.group.position, p.group.quaternion);
            else {
              p.group.position.copy(p.basePos);
              p.group.quaternion.identity();
            }
          }
          mb.bike.updateMatrixWorld(true);
          return mb.der?.st && der ? mb.der.st.lp.clone().applyMatrix4(der.group.matrix) : null;
        };
        const rest = pulley();
        let minDz = 0, maxDz = 0;
        for (let t = 0; t <= an.duration + 1e-9; t += 0.05) {
          const f = an.frame(t);
          expect(f.contour, label).toEqual(['derailleur_hanger', 'rear_derailleur']);
          const p = pulley(f);
          if (p && rest) {
            minDz = Math.min(minDz, p.z - rest.z);
            maxDz = Math.max(maxDz, p.z - rest.z);
            // one rigid tilt about the hanger's root: both groups have the same transform, the root stays put
            expect(der!.group.matrixWorld.equals(hanger!.group.matrixWorld), `${label} t=${t}`).toBe(true);
            const root = new T.Vector3(...f.moves![0].about!);
            expect(root.clone().applyMatrix4(hanger!.group.matrix).distanceTo(root), label).toBeLessThan(1e-9);
          }
          const tilt = Math.abs(f.moves![0].rot[0]);
          if (tilt > 0.02) expect(partColour(f, 'derailleur_hanger'), `${label} t=${t}`).toBe('bad');
          if (tilt < 0.005) expect(partColour(f, 'derailleur_hanger'), `${label} t=${t}`).toBeUndefined();
          expect(partColour(f, 'rear_derailleur')).toBeUndefined();
        }
        if (rest) {
          // z grows away from the spokes: first in by a few millimetres or more, then out as far
          expect(minDz, label).toBeLessThan(-0.005);
          expect(maxDz, label).toBeGreaterThan(0.005);
          for (const t of [0, an.duration - 1e-6]) {
            const p = pulley(an.frame(t))!;
            expect(p.distanceTo(rest), `${label} back at rest at t=${t}`).toBeLessThan(1e-6);
          }
        }
        mb.dispose();
      }
    }
  });

  it('a motion on the whole bike goes from how it was held to how it is held now', () => {
    const an = makeAnim({ target: 'bike', motion: 'rotate', caption: 'x' }, { ...ctxFor(m), poseBefore: 'upside_down', pose: 'ground' })!;
    expect(an.frame(0).pose).toEqual({ from: 'upside_down', to: 'ground', k: 0 });
    expect(an.frame(an.duration).pose?.k).toBe(1);
  });
});
