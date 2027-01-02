// The bike builder: every node is built on every kind of bike, parts picked by facts, split parts,
// and the node a tapped part is shown as.

import { describe, expect, it } from 'vitest';
import { BARREL_HOLDERS, frontPlace } from '../../src/stage/barrel.js';
import { BikeModel, bikeSpec, GAP_OK } from '../../src/stage/bike.js';
import { GROUP_NODES, NODES } from '../../../catalog/3d.js';
import { HELD_PARTS, NODE_PARTS, partsOf, previewNode, showPartsOf, SPLIT_PARTS, STAND_PARTS } from '../../src/stage/registry.js';
import { addHeld, shownParts, visTargets } from '../../src/stage/visibility.js';
import { card, mat, meshPoints } from './helpers.js';

describe('bike builder', () => {
  it('builds every node on a city e-bike with a derailleur and disc brakes', () => {
    const m = new BikeModel(bikeSpec({ 'bike.category': 'trekking_city', 'bike.ebike': true, 'drive.gear_type': 'derailleur', 'brakes.kind': 'disc' }), mat);
    const missing = Object.keys(NODES).filter((n) => n !== 'bike' && !partsOf(n).some((p) => m.has(p)));
    expect(missing).toEqual([]);
    for (const n of Object.keys(NODES)) if (n !== 'bike') expect(m.anchors.has(n) || m.anchors.has(partsOf(n)[0]), n).toBe(true);
  });

  it('show: [bike] draws every part of the bike, not the work stand clamp, and marks nothing', () => {
    for (const facts of [
      { 'bike.category': 'trekking_city', 'bike.ebike': true, 'drive.gear_type': 'derailleur' },
      { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 },
    ]) {
      const m = new BikeModel(bikeSpec(facts), mat);
      const has = (p: string) => m.has(p);
      const shown = addHeld(addHeld(shownParts([], ['bike'], showPartsOf, has), BARREL_HOLDERS, has), HELD_PARTS, has);
      expect([...m.parts.keys()].filter((p) => !shown.has(p))).toEqual([...STAND_PARTS].filter(has));
      const { targets } = visTargets({ ...card(m, [], null), shown });
      for (const [id, t] of targets) {
        expect(t.vis, id).toBe(STAND_PARTS.includes(id) ? 0 : 1);
        expect(t.hot, id).toBe(0);
      }
      m.dispose();
    }
    // only show expands it: an animation on bike moves the whole bike as one (anim.ts)
    expect(partsOf('bike')).toEqual(['bike']);
  });

  it('groups the drivetrain and the rear end, and builds the parts cut out of the frame and the rear wheel', () => {
    const m = new BikeModel(bikeSpec({ 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 }), mat);
    const B = m.spec;
    // drivetrain: the chain's whole path, and not the cable, the shifter or the wheels
    expect(partsOf('drivetrain')).toEqual(expect.arrayContaining(['chainring', 'crank', 'chain', 'cassette', 'rear_derailleur', 'upper_pulley', 'derailleur_hanger', 'h_screw', 'l_screw', 'b_screw', 'rear_barrel']));
    for (const no of ['shift_cable', 'shifter_rear', 'rear_wheel', 'front_wheel', 'frame', 'front_barrel']) expect(partsOf('drivetrain'), no).not.toContain(no);
    for (const p of partsOf('drivetrain')) expect(m.has(p), p).toBe(true);
    // the split parts: frame and rear_wheel still stand for the whole
    for (const [part, whole] of Object.entries(SPLIT_PARTS)) {
      expect(m.has(part), part).toBe(true);
      expect(partsOf(whole), whole).toContain(part);
      expect(NODES[part], `${part} is a part, not a node`).toBeUndefined();
      expect(previewNode(part)).toBe(whole);
    }
    expect(partsOf('frame')).toEqual(['frame', 'frame_dropout']);
    expect(partsOf('rear_wheel')).toEqual(['rear_wheel', 'rear_hub', 'rear_brake_disc']);
    expect(partsOf('rear_end')).toEqual(['frame_dropout', 'rear_hub']);
    expect(previewNode('chain')).toBe('chain');
    for (const g of GROUP_NODES) expect(NODE_PARTS[g], g).toBeDefined();
    // the dropout end: only the last stretch of the stays (13 cm = 0.26) and the plates, round the axle
    const end = meshPoints(m, ['frame_dropout'], 1);
    expect(end.length).toBeGreaterThan(100);
    for (const { p } of end) expect(Math.hypot(p.x - B.rx, p.y - B.huby), 'dropout part reaches too far').toBeLessThan(0.3);
    // ... and the rest of the frame still holds the long part of the stays
    const rest = meshPoints(m, ['frame'], 1).filter(({ p }) => Math.hypot(p.x - B.rx, p.y - B.huby) > 0.35 && p.x < B.bby);
    expect(rest.length).toBeGreaterThan(100);
    // the hub holds the axle and the freehub body, the wheel keeps rim, tyre and spokes
    const hub = meshPoints(m, ['rear_hub'], 1);
    expect(Math.max(...hub.map(({ p }) => Math.hypot(p.x - B.rx, p.y - B.huby)))).toBeLessThan(0.08);
    expect(Math.max(...meshPoints(m, ['rear_wheel'], 1).map(({ p }) => Math.hypot(p.x - B.rx, p.y - B.huby)))).toBeGreaterThan(B.rt - 0.05);
    // a motion on the whole node moves all its pieces about one centre
    expect(m.parts.get('frame_dropout')!.center.toArray()).toEqual(m.parts.get('frame')!.center.toArray());
    expect(m.parts.get('rear_hub')!.center.toArray()).toEqual(m.parts.get('rear_wheel')!.center.toArray());
    m.dispose();
  });

  it('picks parts by facts', () => {
    expect(bikeSpec({ 'bike.category': 'road_gravel' }).bar).toBe('drop');
    expect(bikeSpec({ 'bike.category': 'mtb' }).forkKind).toBe('susp');
    expect(bikeSpec({ 'bike.category': 'unknown' }).bar).toBe('flat');
    expect(bikeSpec({ 'drive.rear_speeds': 11 }).n).toBe(11);
    expect(bikeSpec({ 'drive.rear_speeds': 'unknown' }).n).toBe(8);
    expect(bikeSpec({ 'drive.gear_type': 'hub_gear' }).n).toBe(1);
    const road = new BikeModel(bikeSpec({ 'bike.category': 'road_gravel' }), mat);
    expect(road.has('kickstand')).toBe(false);
    expect(road.has('motor')).toBe(false);
  });

  it('a bike of no known type takes its shape from the handlebar and the suspension; a suspension fork alone is no mountain bike', () => {
    const kind = (facts: Record<string, string | undefined>) => bikeSpec(facts).kind;
    expect(kind({ 'bike.handlebar': 'drop' })).toBe('road');
    expect(kind({ 'bike.handlebar': 'riser' })).toBe('mountain');
    expect(kind({ 'frame.suspension': 'full' })).toBe('mountain');
    expect(kind({ 'bike.category': 'unknown', 'bike.handlebar': 'drop' })).toBe('road');
    for (const facts of [{}, { 'bike.handlebar': 'flat' }, { 'frame.suspension': 'front' }, { 'frame.suspension': 'rigid' }]) expect(kind(facts), JSON.stringify(facts)).toBe('city');
    // a known type always wins
    expect(kind({ 'bike.category': 'trekking_city', 'bike.handlebar': 'riser', 'frame.suspension': 'full' })).toBe('city');
    // the suspension fork itself is not guessed from a guess: it comes when the user adds it
    expect(bikeSpec({ 'bike.handlebar': 'riser' }).forkKind).not.toBe('susp');
    expect(bikeSpec({ 'bike.handlebar': 'riser', 'frame.suspension': 'front' }).forkKind).toBe('susp');
  });

  it('builds every kind of bike and moves the derailleur and chain without errors', () => {
    for (const cat of ['mtb', 'road_gravel', 'trekking_city', 'cargo', 'unknown']) {
      for (const gt of ['derailleur', 'hub_gear', 'single_speed', 'gearbox', 'unknown']) {
        const m = new BikeModel(bikeSpec({ 'bike.category': cat, 'drive.gear_type': gt, 'drive.rear_speeds': 12 }), mat);
        m.chainShift = 1.234;
        m.setDer(m.zOf(0), GAP_OK);
        m.setDer(m.zOf(m.spec.n - 1), 0.03);
        m.dispose();
      }
    }
  });

  it('picks the handlebar from bike.handlebar, else from the kind of bike', () => {
    expect(bikeSpec({ 'bike.category': 'road_gravel' }).bar).toBe('drop');
    expect(bikeSpec({ 'bike.category': 'road_gravel', 'bike.handlebar': 'flat' }).bar).toBe('flat');
    expect(bikeSpec({ 'bike.category': 'road_gravel', 'bike.handlebar': 'unknown' }).bar).toBe('drop');
    expect(bikeSpec({ 'bike.category': 'trekking_city', 'bike.handlebar': 'drop' }).bar).toBe('drop');
    expect(bikeSpec({ 'bike.category': 'mtb' }).bar).toBe('riser');
    // combined brake and shift levers have no barrel adjuster (it sits in the cable); trigger shifters do
    expect(frontPlace(bikeSpec({ 'bike.category': 'trekking_city', 'bike.handlebar': 'drop' }).bar)).toBe('inline');
    expect(frontPlace(bikeSpec({ 'bike.category': 'road_gravel', 'bike.handlebar': 'flat' }).bar)).toBe('shifter');
    for (const bar of ['drop', 'flat', 'riser']) {
      const m = new BikeModel(bikeSpec({ 'bike.handlebar': bar }), mat);
      expect(m.has('brake_lever') && m.has('shifter_rear') && m.has('rear_barrel') && m.has('front_barrel'), bar).toBe(true);
      m.dispose();
    }
  });

  it('reads the frame colour from bike.colour', () => {
    expect(bikeSpec({ 'bike.colour': '#C0392B' }).colour).toBe('#c0392b');
    expect(bikeSpec({ 'bike.colour': 'red' }).colour).toBeNull();
    expect(bikeSpec({}).colour).toBeNull();
  });

  it('names a tapped part by the node it belongs to', () => {
    expect(previewNode('upper_pulley')).toBe('rear_derailleur');
    expect(previewNode('smallest_sprocket')).toBe('cassette');
    expect(previewNode('frame')).toBe('frame');
  });

});
