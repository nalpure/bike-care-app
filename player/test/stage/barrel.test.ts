// The barrel adjusters (barrel.ts): where they sit on each bar, which one the fact picks, their turn
// axes and close-ups, and the clips that turn and tour them.

import { describe, expect, it } from 'vitest';
import { makeAnim, TOUR } from '../../src/stage/anim.js';
import { BARREL_HOLDERS, barrelPick, frontPlace, pickedParts, turnKey, turnPart } from '../../src/stage/barrel.js';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { barrelTurn, inlineRun } from '../../src/stage/derailleur.js';
import { HELD_PARTS, partsOf, previewNode } from '../../src/stage/registry.js';
import { addHeld, shownParts, visTargets } from '../../src/stage/visibility.js';
import { barrelClose, viewPose } from '../../src/stage/views.js';
import { card, ctxFor, mat, meshPoints } from './helpers.js';

describe('barrel adjusters (barrel.ts)', () => {
  const BARS = [
    { bar: 'drop', facts: { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur' } },
    { bar: 'flat', facts: { 'bike.category': 'trekking_city', 'bike.handlebar': 'flat', 'drive.gear_type': 'derailleur' } },
    { bar: 'riser', facts: { 'bike.category': 'mtb', 'bike.handlebar': 'riser', 'drive.gear_type': 'derailleur' } },
  ] as const;
  const sub = (a: ArrayLike<number>, b: ArrayLike<number>) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** distance from p to a polyline */
  const toLine = (p: ArrayLike<number>, line: ArrayLike<number>[]) => Math.min(...line.slice(1).map((b, i) => {
    const a = line[i];
    const ab = sub(b, a);
    const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (dot(ab, ab) || 1)));
    return Math.hypot(...sub(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]));
  }));

  it('draws two barrels on every bar type: at the derailleur, and on the shifter (flat, riser) or in the cable behind a drop bar', () => {
    for (const { bar, facts } of BARS) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const B = m.spec;
      expect(B.bar).toBe(bar);
      expect(m.has('rear_barrel') && m.has('front_barrel'), bar).toBe(true);
      expect(frontPlace(B.bar)).toBe(bar === 'drop' ? 'inline' : 'shifter');
      const front = barrelTurn(B, 'front_barrel');
      // both sit on the cable as it is drawn
      expect(toLine(front.pos, m.cableRoute), `${bar}: front barrel off the cable`).toBeLessThan(0.025);
      if (bar === 'drop') {
        const { a, b } = inlineRun(B);
        expect(front.pos[0]).toBeCloseTo((a[0] + b[0]) / 2);
        // behind the bar: not at the hood (S) but by the stem's clamp
        expect(Math.hypot(front.pos[0] - B.S[0], front.pos[1] - B.S[1], front.pos[2] - B.S[2])).toBeGreaterThan(0.15);
        expect(Math.hypot(front.pos[0] - B.C[0], front.pos[1] - B.C[1])).toBeLessThan(0.12);
      } else {
        expect(Math.hypot(front.pos[0] - B.S[0], front.pos[1] - B.S[1], front.pos[2] - B.S[2]), `${bar}: on the shifter`).toBeLessThan(0.06);
      }
      // the plain cable stop is gone: the derailleur's barrel is its own part, the turnable one
      expect(m.turns.has('rear_barrel') && m.turns.has('front_barrel')).toBe(true);
      m.dispose();
    }
    const hub = new BikeModel(bikeSpec({ 'drive.gear_type': 'hub_gear' }), mat);
    expect(hub.has('rear_barrel') || hub.has('front_barrel')).toBe(false);
    hub.dispose();
  });

  it('the fact picks the barrel that is marked, turned and framed; unknown marks both and turns the old guess', () => {
    const both = ['rear_barrel', 'front_barrel'];
    for (const bar of ['drop', 'flat', 'riser'] as const) {
      expect(barrelPick(bar, 'derailleur'), bar).toEqual({ main: 'rear_barrel', marked: ['rear_barrel'] });
      expect(barrelPick(bar, 'shifter'), bar).toEqual({ main: 'front_barrel', marked: ['front_barrel'] });
      // on flat and riser bars the adjuster on the cable is shown at the shifter (owner rule); on drop bars behind the bar
      expect(barrelPick(bar, 'inline'), bar).toEqual({ main: 'front_barrel', marked: ['front_barrel'] });
      for (const unknown of [undefined, 'unknown', '']) {
        expect(barrelPick(bar, unknown), bar).toEqual({ main: bar === 'drop' ? 'rear_barrel' : 'front_barrel', marked: both });
      }
    }
    const pk = barrelPick('flat', 'shifter');
    expect(pickedParts('barrel_adjuster', pk, partsOf)).toEqual(['front_barrel']);
    expect(pickedParts('barrel_adjuster', barrelPick('drop', undefined), partsOf)).toEqual(both);
    expect(pickedParts('chain', pk, partsOf)).toEqual(['chain']);
    expect(partsOf('barrel_adjuster')).toEqual(both);
    expect(turnPart('barrel_adjuster', pk)).toBe('front_barrel');
    expect(turnPart('h_screw', pk)).toBe('h_screw');
    expect(turnKey('front_barrel', pk)).toBe('barrel_adjuster');
    expect(turnKey('rear_barrel', pk)).toBe('rear_barrel');
    expect(previewNode('rear_barrel')).toBe('barrel_adjuster');
  });

  it('a barrel is drawn with what holds it: the rear one with the derailleur, the front one with the shifter or the cable', () => {
    const m = new BikeModel(bikeSpec(BARS[1].facts), mat);
    const has = (p: string) => m.has(p);
    const shown = (show: string[]) => addHeld(shownParts([], show, partsOf, has), BARREL_HOLDERS, has);
    expect(shown(['drivetrain']).has('rear_barrel')).toBe(true);
    expect(shown(['drivetrain']).has('front_barrel'), 'the front barrel is not in the drivetrain').toBe(false);
    expect(shown(['rear_derailleur']).has('rear_barrel')).toBe(true);
    expect(shown(['shifter_rear']).has('front_barrel')).toBe(true);
    expect(shown(['shift_cable']).has('front_barrel')).toBe(true);
    expect(shown(['handlebar']).has('front_barrel')).toBe(false);
    m.dispose();
  });

  it('the cable clamp bolt is its own part: drawn with the derailleur, not marked with it, turnable like the limit screws', () => {
    const m = new BikeModel(bikeSpec(BARS[1].facts), mat);
    const has = (p: string) => m.has(p);
    expect(m.has('cable_bolt')).toBe(true);
    expect(partsOf('rear_derailleur')).not.toContain('cable_bolt');
    expect(m.turns.has('cable_bolt')).toBe(true);
    expect(addHeld(shownParts([], ['rear_derailleur'], partsOf, has), HELD_PARTS, has).has('cable_bolt')).toBe(true);
    const { targets } = visTargets(card(m, ['rear_derailleur'], ['rear_derailleur', 'cassette']));
    expect(targets.get('cable_bolt')?.hot, 'marking the derailleur does not mark the bolt').toBe(0);
    expect(targets.get('rear_derailleur')?.hot).toBe(1);
    m.dispose();
  });

  it('every barrel turns about an axis from the side where the cable goes in, and its close-up looks at that side', () => {
    for (const { bar, facts } of BARS) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const B = m.spec;
      // rear: the housing comes in from behind, at the head
      const rear = barrelTurn(B, 'rear_barrel');
      expect(dot(sub(m.der!.housingFrom, rear.pos), rear.axis), `${bar}: housing at the rear barrel's head`).toBeLessThan(0);
      // front: the housing towards the frame leaves the shifter's barrel at its head; the inline one has the
      // cable from the shifter at its head
      const front = barrelTurn(B, 'front_barrel');
      const route = m.cableRoute;
      const near = route.findIndex((p) => Math.hypot(...sub(p, front.pos)) < front.len);
      const side = bar === 'drop' ? route[0] : route[Math.max(0, near) + 2];
      expect(dot(sub(side, front.pos), front.axis), `${bar}: cable at the front barrel's head`).toBeLessThan(0);
      for (const which of ['rear_barrel', 'front_barrel'] as const) {
        const t = barrelTurn(B, which);
        const v = viewPose('barrel_adjuster_close', B, which)!;
        expect(v.t[0]).toBeCloseTo(t.pos[0], 1);
        expect(v, `${bar} ${which}`).toEqual(barrelClose(B, which));
        expect(dot(sub(v.p, t.pos), t.axis), `${bar} ${which}: the close-up looks at the head`).toBeLessThan(0);
      }
      // nothing of the cockpit or the frame stands between the close-up's camera and the barrel (bounding-box
      // framing cannot see that: the first inline place was hidden behind the drop bar's bend)
      const blockers = meshPoints(m, ['handlebar', 'brake_lever', 'shifter_rear', 'frame', 'fork'], 2, { stride: 3 });
      for (const which of ['rear_barrel', 'front_barrel'] as const) {
        const t = barrelTurn(B, which);
        const v = barrelClose(B, which);
        const seg = sub(t.pos, v.p);
        const len2 = dot(seg, seg);
        const hit = blockers.find(({ p }) => {
          const k = dot(sub([p.x, p.y, p.z], v.p), seg) / len2;
          if (k < 0 || k > 0.85) return false;
          return Math.hypot(...sub([p.x, p.y, p.z], [v.p[0] + seg[0] * k, v.p[1] + seg[1] * k, v.p[2] + seg[2] * k])) < 0.004;
        });
        expect(hit && `${hit.part} at ${hit.p.toArray().map((x) => x.toFixed(3))}`, `${bar} ${which}: view blocked`).toBeUndefined();
      }
      // without a pick, the close-up keeps the old guess
      expect(viewPose('barrel_adjuster_close', B)).toEqual(barrelClose(B, bar === 'drop' ? 'rear_barrel' : 'front_barrel'));
      m.dispose();
    }
  });

  it('cable-tension-shift: the picked barrel turns while the pedals and the chain stand still; the scene adds its surroundings', () => {
    for (const { bar, facts } of BARS) {
      const m = new BikeModel(bikeSpec(facts), mat);
      for (const fact of ['derailleur', 'shifter', 'inline', undefined]) {
        const ctx = ctxFor(m, ['chain'], fact);
        const main = ctx.barrel.main;
        for (const direction of ['counterclockwise', 'clockwise']) {
          const an = makeAnim({ target: 'barrel_adjuster', motion: 'rotate', direction, caption: 'x' }, ctx)!;
          const mid = Math.floor(m.spec.n / 2);
          const end = an.frame(an.duration - 0.1);
          const turning = an.frame(2.0);
          const ccw = direction === 'counterclockwise';
          expect(Math.sign(end.turns!.barrel_adjuster!), `${bar} ${fact} ${direction}`).toBe(ccw ? -1 : 1);
          expect(turning.arrow).toEqual({ node: 'barrel_adjuster', dir: ccw ? -1 : 1 });
          // once a problem is tapped the pedals stop (owner, 2026-11-26), so the chain stays where it is
          for (let t = 0; t <= an.duration; t += 0.25) {
            expect(an.frame(t).crankSpeed ?? 0).toBe(0);
            expect(an.frame(t).derZ).toBeCloseTo(m.zOf(mid));
          }
          expect(end.colour?.[main]).toBe('focus');
          expect(end.scene?.show).toEqual(main === 'rear_barrel' ? ['rear_end', 'derailleur_hanger', 'rear_derailleur', 'shift_cable'] : ['handlebar', 'shifter_rear', 'shift_cable', 'frame']);
          expect(Object.values(end.colour ?? {})).not.toContain('bad');
        }
      }
      m.dispose();
    }
  });

  it('barrel-tour: goes from close on the derailleur along the cable to close on the front barrel, both marked, holds there about 2 s and flies back to start again (owner, 2026-12-09)', () => {
    for (const { bar, facts } of BARS) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const an = makeAnim({ clip: 'barrel-tour', caption: 'x' }, ctxFor(m))!;
      // it repeats by itself: the whole loop is the clip's duration, there is no stopping on the last frame
      expect(an.once).toBeUndefined();
      expect(an.duration).toBeGreaterThan(TOUR.end + 2);
      const from = barrelClose(m.spec, 'rear_barrel');
      const to = barrelClose(m.spec, 'front_barrel');
      expect(an.frame(0).cam).toEqual({ p: from.p, t: from.t });
      for (const t of [TOUR.end, TOUR.end + 1, TOUR.end + 1.9]) {
        const last = an.frame(t).cam!;
        for (let i = 0; i < 3; i++) {
          expect(last.p[i], `${bar} held at ${t}`).toBeCloseTo(to.p[i], 6);
          expect(last.t[i], `${bar} held at ${t}`).toBeCloseTo(to.t[i], 6);
        }
      }
      // the end of the loop is the start of the next one
      const wrap = an.frame(an.duration).cam!;
      for (let i = 0; i < 3; i++) {
        expect(wrap.p[i], `${bar} loop end`).toBeCloseTo(from.p[i], 6);
        expect(wrap.t[i], `${bar} loop end`).toBeCloseTo(from.t[i], 6);
      }
      expect(an.frame(1).colour).toEqual({ rear_barrel: 'focus', front_barrel: 'focus' });
      expect(an.frame(an.duration).colour).toEqual({ rear_barrel: 'focus', front_barrel: 'focus' });
      // smooth: the camera never jumps, and half way it looks at the cable from the drive side
      let prev = an.frame(0).cam!;
      for (let t = 0.05; t <= an.duration; t += 0.05) {
        const c = an.frame(t).cam!;
        expect(Math.hypot(...sub(c.p, prev.p)), `${bar} at ${t.toFixed(2)} s`).toBeLessThan(0.06);
        prev = c;
      }
      const half = an.frame((TOUR.leave + TOUR.near) / 2).cam!;
      expect(toLine(half.t, m.cableRoute), `${bar}: half way the camera looks at the cable`).toBeLessThan(0.08);
      expect(half.p[2]).toBeGreaterThan(half.t[2] + 0.5);
      m.dispose();
    }
  });
});
