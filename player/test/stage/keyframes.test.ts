// Clips written as keyframe data (keyframes.ts, clip-data.ts): values between keys, moves measured from where a part
// is mounted, and which clips are data and which are code.

import { describe, expect, it } from 'vitest';
import { clip, makeAnim } from '../../src/stage/anim.js';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { CLIP_DATA } from '../../src/stage/clip-data.js';
import { keyAt, playData, type DataClip } from '../../src/stage/keyframes.js';
import { CLIPS, NODES } from '../../src/stage/registry.js';
import { ctxFor, mat } from './helpers.js';

describe('keyframe clips', () => {
  const m = new BikeModel(bikeSpec({ 'bike.category': 'mtb', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 12 }), mat);

  it('holds the first value before the first key, eases between keys, holds the last after', () => {
    const keys: Array<[number, number]> = [[1, 0], [3, 10], [4, 10], [5, -10]];
    expect(keyAt(keys, 0)).toBe(0);
    expect(keyAt(keys, 2)).toBeCloseTo(5);
    expect(keyAt(keys, 1.5)).toBeCloseTo(10 * (0.25 * 0.25 * (3 - 0.5)));
    expect(keyAt(keys, 3.5)).toBe(10);
    expect(keyAt(keys, 4.5)).toBeCloseTo(0);
    expect(keyAt(keys, 9)).toBe(-10);
  });

  it('moves a part out from the bike\'s centre plane on its own side, or up when it sits on it', () => {
    const c: DataClip = { duration: 2, tracks: [] };
    let tried = 0;
    for (const node of Object.keys(NODES)) {
      const ctx = ctxFor(m);
      const at = ctx.centerOf(node);
      if (!at) continue;
      c.tracks = [{ nodes: [node], move: [[0, [0, 0, 0]], [1, [0.05, 0, 0]]] }];
      const nm = playData(c, 1, ctx).frame(1).moves![0];
      if (Math.abs(at[2]) > 0.04) expect(Math.sign(nm.move[2]), node).toBe(Math.sign(at[2]));
      else expect(nm.move[1], node).toBeCloseTo(0.05);
      tried++;
    }
    expect(tried).toBeGreaterThan(10);
  });

  it('b-gap-adjust and hanger-bend are data; every other clip is code; each clip is one of them', () => {
    expect(Object.keys(CLIP_DATA).sort()).toEqual(['b-gap-adjust', 'hanger-bend']);
    for (const name of CLIPS) {
      const code = clip(name, { clip: name }, ctxFor(m)) !== undefined;
      expect(code !== name in CLIP_DATA, name).toBe(true);
      expect(makeAnim({ clip: name, caption: 'x' }, ctxFor(m)), name).toBeDefined();
    }
  });

  it('turning the B screw plays the b-gap-adjust data clip', () => {
    for (const direction of ['clockwise', 'counterclockwise']) {
      const a = makeAnim({ target: 'b_screw', motion: 'rotate', direction, caption: 'x' }, ctxFor(m))!;
      const b = makeAnim({ clip: 'b-gap-adjust', direction, caption: 'x' }, ctxFor(m))!;
      for (let t = 0; t <= b.duration; t += 0.5) expect(a.frame(t), `${direction} t=${t}`).toEqual(b.frame(t));
    }
  });
});
