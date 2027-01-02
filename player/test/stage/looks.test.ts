// What the bike page shows of each system (looks.ts): the parts that stay, the system a tap opens, the numbered dots.

import { describe, expect, it } from 'vitest';
import { BikeModel, bikeSpec, type BikeSpec } from '../../src/stage/bike.js';
import { apart, chainMark, lookOf, spotPoint, spotsFor, systemOf } from '../../src/stage/looks.js';
import { STAND_PARTS } from '../../src/stage/registry.js';
import { mat } from './helpers.js';

const ROAD = bikeSpec({ 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur' });
const CITY = bikeSpec({ 'bike.category': 'trekking_city', 'bike.handlebar': 'flat', 'drive.gear_type': 'derailleur', 'bike.ebike': true });
const HUB = bikeSpec({ 'bike.category': 'trekking_city', 'drive.gear_type': 'hub_gear' });
const TREKKING = bikeSpec({ 'bike.category': 'trekking_city', 'frame.suspension': 'front' });
const FACT = 'drive.barrel_adjuster';
const PLACES = ['derailleur', 'shifter', 'inline'];
const SYSTEMS = ['frame', 'cockpit', 'gears', 'brakes', 'wheels'];
const withModel = (B: BikeSpec, f: (m: BikeModel) => void) => {
  const m = new BikeModel(B, mat);
  f(m);
  m.dispose();
};

describe('the looks of the bike page', () => {
  it('every part of the bike belongs to a system, so a tap on it opens one', () => {
    for (const B of [ROAD, CITY, HUB]) withModel(B, (m) => {
      for (const id of m.parts.keys()) if (!STAND_PARTS.includes(id)) expect(systemOf(id, [...SYSTEMS, 'esystem']), id).toBeDefined();
    });
    const at = (part: string) => systemOf(part, [...SYSTEMS, 'esystem']);
    expect(['chain', 'saddle', 'brake_lever', 'front_wheel', 'fork', 'motor'].map(at)).toEqual(['gears', 'cockpit', 'brakes', 'wheels', 'frame', 'esystem']);
  });

  it('a tap on the fork opens the suspension on a bike that has one, else the frame', () => {
    expect(systemOf('fork', [...SYSTEMS, 'suspension'])).toBe('suspension');
    expect(systemOf('fork', SYSTEMS)).toBe('frame');
    expect(systemOf('motor', SYSTEMS), 'a system the bike does not show').toBeUndefined();
  });

  it('the suspension shows the fork alone, turned so that both legs and the arch are seen', () => {
    const l = lookOf('suspension', false, TREKKING);
    expect(l.lead).toEqual(['fork']);
    expect([l.opacity('fork'), l.opacity('front_wheel'), l.opacity('frame')]).toEqual([1, 0, 0]);
    expect(l.yaw).toBeGreaterThan(40);
    expect(l.yaw).toBeLessThan(60);
  });

  it('a system keeps its own parts and dims the rest', () => {
    for (const s of SYSTEMS) {
      const l = lookOf(s, false, ROAD);
      expect(l.lead?.length, `${s} frames nothing`).toBeGreaterThan(0);
      for (const p of l.lead!) expect(l.opacity(p), `${s}: ${p}`).toBe(1);
      expect(l.opacity(s === 'wheels' ? 'chain' : 'rear_wheel'), s).toBeLessThan(0.2);
      expect(l.sways, s).toBe(false);
    }
  });

  it('the brakes dim the handlebar less than the rest', () => {
    const l = lookOf('brakes', false, ROAD);
    expect(l.opacity('handlebar')).toBeGreaterThan(l.opacity('chain'));
    expect(l.opacity('handlebar')).toBeLessThan(1);
  });

  it('the whole bike sways and hides nothing but the work stand, also for a system the view does not know', () => {
    for (const l of [lookOf(null, false, ROAD), lookOf('lights', false, ROAD), lookOf('esystem', false, ROAD), lookOf('suspension', false, ROAD)]) {
      expect(l.lead).toBeNull();
      expect(l.sways).toBe(true);
      expect([l.opacity('chain'), l.opacity('frame'), l.opacity('stand_clamp')]).toEqual([1, 1, 0]);
    }
    expect(lookOf('esystem', false, CITY).lead).toEqual(['motor']);
  });

  it('geometry is seen straight from the side, almost without perspective', () => {
    const l = lookOf('geometry', false, ROAD);
    expect([l.yaw, l.pitch, l.sways, l.lead]).toEqual([0, 0, false, null]);
    expect(l.fov).toBeLessThan(10);
  });
});

describe('the service mark', () => {
  it('sits on the upper run of the chain, between the sprockets and the chainring', () => {
    for (const B of [ROAD, CITY, HUB]) withModel(B, (m) => {
      const [x, y] = chainMark(m);
      expect(x).toBeCloseTo(B.rx / 2);
      expect(y, 'above the chain stays').toBeGreaterThan(Math.max(B.bby, B.huby));
      expect(y, 'not above the chainring').toBeLessThan(B.bby + B.rc + 0.02);
    });
  });
});

describe('the numbered dots of the barrel adjuster', () => {
  it('a bike with a derailleur has all three places, any other bike none', () => {
    for (const B of [ROAD, CITY]) expect(spotsFor(B, FACT, PLACES)).toEqual(PLACES);
    expect(spotsFor(HUB, FACT, PLACES)).toEqual([]);
  });

  it('keeps the order it is given and leaves out what has no place', () => {
    expect(spotsFor(ROAD, FACT, ['inline', 'moon', 'derailleur'])).toEqual(['inline', 'derailleur']);
    expect(spotsFor(ROAD, 'bike.handlebar', ['drop', 'flat'])).toEqual([]);
  });

  it('sits on the drawn barrel where there is one: at the shifter of a flat bar, in the cable of a drop bar', () => {
    const near = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const [B, front, other] of [[ROAD, 'inline', 'shifter'], [CITY, 'shifter', 'inline']] as const) withModel(B, (m) => {
      const at = (id: string) => m.turns.get(id)!.pos;
      expect(near(spotPoint(m, front), at('front_barrel')), `${front}`).toBeLessThan(0.02);
      expect(near(spotPoint(m, 'derailleur'), m.anchors.get('rear_barrel')!.getWorldPosition(m.bike.position.clone()).toArray()), 'derailleur').toBeLessThan(0.02);
      const p = spotPoint(m, other);
      expect(other === 'shifter' ? near(p, B.S) : Math.min(...m.cableRoute.map((q) => near(p, q))), other).toBeLessThan(0.02);
    });
  });

  it('two dots closer than a fingertip are moved apart, about the middle between them', () => {
    const [a, b, c] = apart([[100, 100], [124, 100], [10, 200]], 44);
    expect(b[0] - a[0]).toBeGreaterThanOrEqual(43.9);
    expect((a[0] + b[0]) / 2).toBeCloseTo(112);
    expect(c).toEqual([10, 200]);
  });
});
