// What a clip's Frame can do to any part, applied by a ViewScene (view.ts, the stage without WebGL): colour it good
// or bad, turn it about its own axis, put a turning arrow on it, move several parts at once.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import type { Frame } from '../../src/stage/anim.js';
import { bikeSpec } from '../../src/stage/bike.js';
import { GLOW, ViewScene } from '../../src/stage/view.js';

describe('a frame on any part', () => {
  const vs = new ViewScene();
  vs.rebuild(bikeSpec({ 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 }));
  const m = vs.model!;
  // a long step, so every eased value reaches its target
  const apply = (fr: Frame) => {
    vs.step(fr, 10, { held: true, exploring: false });
    vs.colourParts(fr, 10, false);
  };
  const glow = (part: string) => (m.parts.get(part)!.mats.find((mt) => !mt.userData.dark) as T.MeshStandardMaterial).emissive.clone();

  it('colours any node good, bad or focus (good and focus in the flow\'s colour), and only while the frame says so', () => {
    apply({ colour: { chain: 'bad', chainring: 'good', cassette: 'focus' } });
    expect(glow('chain').equals(vs.COL.bad.clone().multiplyScalar(GLOW)), 'chain in the bad colour').toBe(true);
    expect(glow('chainring').equals(vs.COL.kind.clone().multiplyScalar(GLOW)), 'chainring in the flow\'s colour').toBe(true);
    expect(glow('largest_sprocket').equals(vs.COL.kind.clone().multiplyScalar(GLOW)), 'cassette in the flow\'s colour').toBe(true);
    expect(glow('frame').equals(new T.Color(0, 0, 0)), 'other parts plain').toBe(true);
    apply({});
    expect(glow('chain').getHex(), 'plain again').toBe(0);
  });

  it('turns any part that turns about its own axis, the barrel adjuster as the picked barrel', () => {
    apply({ turns: { h_screw: 0.5, barrel_adjuster: -0.3 } });
    expect(m.turns.get('h_screw')!.spin.rotation.y).toBeCloseTo(0.5);
    expect(m.turns.get(vs.barrels.main)!.spin.rotation.y).toBeCloseTo(-0.3);
    expect(m.turns.get('l_screw')!.spin.rotation.y).toBe(0);
  });

  it('puts the turning arrow on a part without its own axis, at the part', () => {
    apply({ arrow: { node: 'crank', dir: 1 } });
    expect(vs.arrow.visible, 'arrow on the crank').toBe(true);
    const c = m.parts.get('crank')!;
    const at = c.group.parent!.localToWorld(c.center.clone());
    vs.root.worldToLocal(at);
    expect(vs.arrow.position.distanceTo(at), 'near the crank').toBeLessThan(0.15);
    apply({});
    expect(vs.arrow.visible).toBe(false);
  });

  it('moves several parts at once and puts them back when the frame stops', () => {
    const saddle = m.parts.get('saddle')!;
    const ring = m.parts.get('chainring')!;
    apply({
      moves: [
        { parts: ['saddle'], rot: [0, 0, 0], move: [0, 0.1, 0], scale: 1, fade: 1 },
        { parts: ['chainring'], rot: [0, 0, 0], move: [0, 0, 0.05], scale: 1, fade: 0.5 },
      ],
    });
    expect(saddle.group.position.y - saddle.basePos.y).toBeCloseTo(0.1);
    expect(ring.group.position.z - ring.basePos.z).toBeCloseTo(0.05);
    expect(ring.fade).toBe(0.5);
    apply({});
    expect(saddle.group.position.equals(saddle.basePos)).toBe(true);
    expect(ring.group.position.equals(ring.basePos)).toBe(true);
    expect(ring.fade).toBe(1);
  });
});
