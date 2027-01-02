// What content/controls.yaml says a turn does, the 3D view shows: the drawn screw turns that way, and the upper wheel
// moves from the fault the turn cures to where it belongs. Where the fault is, is written here again on purpose: a
// swapped row in the table, or a swapped sign in a clip, fails.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { CLIPS } from '../../../catalog/3d.js';
import { makeAnim, named, type Anim, type Frame } from '../../src/stage/anim.js';
import { BikeModel, bikeSpec, GAP_OK } from '../../src/stage/bike.js';
import { ctxFor, DER_BIKES, mat } from './helpers.js';

const controls: any[] = YAML.parse(readFileSync(resolve(import.meta.dirname, '../../../content/controls.yaml'), 'utf8')).controls;
const DIRECTIONS = ['clockwise', 'counterclockwise'] as const;

/** Where the upper wheel starts: z grows away from the spokes. Each returns how far it is from where it belongs, and the sign it must have. */
const START: Record<string, { off: (f: Frame, m: BikeModel) => number; sign: 1 | -1 }> = {
  'too-far-out-at-smallest': { off: (f, m) => f.derZ! - m.zOf(0), sign: 1 },
  'too-far-in-at-smallest': { off: (f, m) => f.derZ! - m.zOf(0), sign: -1 },
  'too-far-in-at-largest': { off: (f, m) => f.derZ! - m.zOf(m.spec.n - 1), sign: -1 },
  'too-far-out-at-largest': { off: (f, m) => f.derZ! - m.zOf(m.spec.n - 1), sign: 1 },
  'gap-too-small': { off: (f) => f.gap! - GAP_OK, sign: -1 },
  'gap-too-big': { off: (f) => f.gap! - GAP_OK, sign: 1 },
};
/** The adjuster's clip only colours the derailleur: the wheel does not move (docs/requests.md, R-17). */
const NOT_SHOWN = ['slow-to-smaller', 'two-at-once', 'slow-to-larger'];

const ends = (a: Anim): [Frame, Frame] => [a.frame(0), a.frame(a.duration - 0.01)];

describe('the controls of a derailleur, as the table says', () => {
  const bikes = DER_BIKES.map((f) => new BikeModel(bikeSpec(f), mat));
  const play = (node: string, direction: string, m: BikeModel) => makeAnim({ target: node, motion: 'rotate', direction, caption: 'x' }, ctxFor(m))!;

  for (const c of controls) for (const direction of DIRECTIONS) {
    it(`${c.node} ${direction}: the drawn part and the arrow turn that way`, () => {
      for (const m of bikes) {
        const a = play(c.node, direction, m);
        const sign = direction === 'clockwise' ? 1 : -1;
        expect(Math.sign(ends(a)[1].turns![c.node])).toBe(sign);
        const arrows = Array.from({ length: 50 }, (_, i) => a.frame((i * a.duration) / 50).arrow).filter((x) => !!x);
        expect(arrows.length).toBeGreaterThan(0);
        for (const x of arrows) expect(x).toMatchObject({ node: c.node, dir: sign });
      }
    });

    for (const fault of Object.keys(c[direction]).filter((f) => !NOT_SHOWN.includes(f))) {
      it(`${c.node} ${direction} cures ${fault}: the upper wheel moves from there to where it belongs`, () => {
        expect(START[fault], `"${fault}" is new in content/controls.yaml: add where the wheel starts, or to NOT_SHOWN`).toBeDefined();
        const { off, sign } = START[fault];
        for (const m of bikes) {
          const [from, to] = ends(play(c.node, direction, m)).map((f) => off(f, m));
          expect(Math.sign(from), `${m.spec.n} sprockets: starts ${from}`).toBe(sign);
          expect(Math.abs(from)).toBeGreaterThan(1e-4);
          expect(to, `${m.spec.n} sprockets: ends`).toBeCloseTo(0, 6);
        }
      });
    }
  }

  it('the table names every clip that turns a control, so the check can refuse it without a direction', () => {
    const m = bikes[0];
    const nodes = controls.map((c) => c.node);
    const turning = CLIPS.filter((clip) => {
      const a = named(clip, { clip }, ctxFor(m))!;
      return Array.from({ length: 50 }, (_, i) => a.frame((i * a.duration) / 50)).some((f) => Object.entries(f.turns ?? {}).some(([n, v]) => nodes.includes(n) && v));
    });
    expect([...turning].sort()).toEqual([...new Set(controls.map((c) => c.clip))].sort());
  });
});
