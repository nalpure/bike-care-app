// The finish every part is drawn in at rest (view.ts, restColour; the colours in palette.css): the drivetrain and
// derailleur bright silver, the rims a darker silver, the cockpit, seat post and cranks with their pedals a finish of their
// own (alloy). Every finish reads on the stage's background, and a highlighted part (a flow's colour, or red) stands out
// from the parts that step back. A frame's own colour, set by the user, is not checked here.

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { DIM, restColour, type Colours } from '../../src/stage/view.js';
import { contrast, kinds, rgb, vars } from '../palette-css.js';
import { build, name } from './helpers.js';

const v = vars();
const FINISHES = ['--m-paint', '--m-metal', '--m-rim', '--m-alloy'];
/** the finishes palette.css has (the first test names one it lacks) */
const HAVE = FINISHES.filter((f) => v.has(f));
/** the colours a highlighted part is drawn in: each flow's (Care outside a flow) and red */
const HIGHLIGHT = new Map<string, string>([['care', v.get('--care')!], ...kinds(), ['bad', v.get('--bad')!]]);

/** CIE L*a*b* of channels 0..1 (sRGB, D65) */
function lab(c: number[]): number[] {
  const l = c.map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4));
  const xyz = [(0.4124 * l[0] + 0.3576 * l[1] + 0.1805 * l[2]) / 0.95047, 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2], (0.0193 * l[0] + 0.1192 * l[1] + 0.9505 * l[2]) / 1.08883];
  const f = xyz.map((t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116));
  return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
}
/** how far apart two colours look (CIE76; about 2 is just visible, 40 is plainly another colour) */
const deltaE = (a: number[], b: number[]) => Math.hypot(...lab(a).map((x, i) => x - lab(b)[i]));

describe('finishes in palette.css', () => {
  it('has the four finishes as #rrggbb: paint, silver metal, rims, alloy', () => {
    for (const f of FINISHES) expect(v.get(f), f).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('every finish reads on the 3D background (1.6 : 1), and alloy beside rubber, a grip on its bar (1.5 : 1)', () => {
    const stage = v.get('--stage')!;
    const low = HAVE.filter((f) => contrast(v.get(f)!, stage) < 1.6).map((f) => `${f} ${v.get(f)} on ${stage}: ${contrast(v.get(f)!, stage).toFixed(2)}`);
    expect(low).toEqual([]);
    if (v.has('--m-alloy')) expect(contrast(v.get('--m-alloy')!, v.get('--m-rubber')!)).toBeGreaterThanOrEqual(1.5);
  });

  // The bright silver of the derailleur is lighter than the flow colours: the highlight stands out by its colour, not
  // by being lighter. deltaE 35 is about what the bright silver against the tutorial's blue gives, which reads well.
  it('a highlighted part, in any flow\'s colour or red, plainly differs from every finish stepped back (deltaE 35)', () => {
    const close: string[] = [];
    for (const f of HAVE) {
      const back = rgb(v.get(f)!).map((x) => x * (1 - DIM));
      for (const [k, c] of HIGHLIGHT) if (deltaE(rgb(c), back) < 35) close.push(`${k} ${c} vs ${f} stepped back: ${deltaE(rgb(c), back).toFixed(0)}`);
    }
    expect(close).toEqual([]);
  });
});

describe('the finish of each part', () => {
  const COL: Colours = {
    kind: new T.Color(), bad: new T.Color(), contour: new T.Color(),
    paint: new T.Color(v.get('--m-paint')!), metal: new T.Color(v.get('--m-metal')!), rim: new T.Color(v.get('--m-rim')),
    alloy: new T.Color(v.get('--m-alloy')), rubber: new T.Color(v.get('--m-rubber')!),
  };
  /** the finish of each lit piece of every part, and its colour at rest, on every kind of bike */
  const looks = build().map((m) => {
    const out: Array<{ part: string; look: string; c: T.Color; rough: number }> = [];
    for (const p of m.parts.values()) {
      for (const mat of p.mats) {
        const c = restColour(p.id, mat, COL, null, new T.Color());
        if (!mat.userData.dark) out.push({ part: p.id, look: mat.userData.look, c, rough: mat.roughness });
      }
    }
    return { bike: name(m), out };
  });

  it('the stem and bar, levers, shifters, seat post and cranks with their pedals are alloy', () => {
    const wrong = looks.flatMap(({ bike, out }) => out.filter((x) => ['handlebar', 'brake_lever', 'shifter_rear', 'seat_post', 'crank'].includes(x.part) && x.look !== 'alloy').map((x) => `${bike}: ${x.part} ${x.look}`));
    expect([...new Set(wrong)]).toEqual([]);
  });

  it('the chain, sprockets, chainrings and derailleur are silver metal; the rims have their own finish', () => {
    const wrong = looks.flatMap(({ bike, out }) => out.filter((x) => ['chain', 'cassette', 'chainring', 'rear_derailleur'].includes(x.part) && x.look !== 'metal').map((x) => `${bike}: ${x.part} ${x.look}`));
    expect([...new Set(wrong)]).toEqual([]);
    for (const { bike, out } of looks) expect(out.some((x) => /wheel/.test(x.part) && x.look === 'rim'), `${bike}: rims`).toBe(true);
  });

  it('silver metal and rims are satin, not glossy: a flat face (a sprocket, a chain plate) does not flash white at one angle', () => {
    const glossy = looks.flatMap(({ bike, out }) => out.filter((x) => (x.look === 'metal' || x.look === 'rim') && x.rough < 0.5).map((x) => `${bike}: ${x.part} ${x.look} ${x.rough}`));
    expect([...new Set(glossy)]).toEqual([]);
  });

  it('no rim or alloy piece is lighter than its finish in palette.css', () => {
    const light = looks.flatMap(({ bike, out }) => out.filter((x) => (x.look === 'rim' || x.look === 'alloy') && x.c.r > (x.look === 'rim' ? COL.rim : COL.alloy).r + 1e-6).map((x) => `${bike}: ${x.part} ${x.look} #${x.c.getHexString()}`));
    expect([...new Set(light)]).toEqual([]);
  });
});
