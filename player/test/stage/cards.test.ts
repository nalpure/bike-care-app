// What a card draws and how it is framed (visibility.ts, fitPose in views.ts), and the 3D registry
// (the catalog names in catalog/3d.ts and the drawing tables in registry.ts).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as T from 'three';
import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { BikeModel, bikeSpec } from '../../src/stage/bike.js';
import { barrelPick } from '../../src/stage/barrel.js';
import { animProblems, cardScene } from '../../src/stage/card-scene.js';
import { partsOf, stageContent } from '../../src/stage/registry.js';
import { FADED, visTargets } from '../../src/stage/visibility.js';
import { fitPose, FIT_VIEWS, viewPose } from '../../src/stage/views.js';
import { card, mat, REPO, stageScenes } from './helpers.js';

describe('framing what a card draws (fitPose)', () => {
  const B = bikeSpec({ 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 });
  const vp = viewPose('drive_side', B)!;
  const tanV = Math.tan((17.5 * Math.PI) / 180);

  /** where points land on the picture: x / tanH and y / tanV, -1 to 1 inside */
  function onScreen(pose: { p: number[]; t: number[] }, pts: Array<[number, number, number]>, aspect: number) {
    const cam = new T.PerspectiveCamera(2 * 17.5, aspect, 0.1, 100);
    cam.position.set(...(pose.p as [number, number, number]));
    cam.lookAt(...(pose.t as [number, number, number]));
    cam.updateMatrixWorld(true);
    const xs = pts.map((p) => new T.Vector3(...p).project(cam));
    return { minX: Math.min(...xs.map((v) => v.x)), maxX: Math.max(...xs.map((v) => v.x)), minY: Math.min(...xs.map((v) => v.y)), maxY: Math.max(...xs.map((v) => v.y)) };
  }

  it('centres the points, fills the picture on one side and keeps them all inside', () => {
    const pts: Array<[number, number, number]> = [[-0.9, 0.3, 0.1], [-0.9, 0.0, -0.1], [0.4, 0.5, 0.1], [0.4, -0.2, -0.1], [-0.2, 0.9, 0], [-0.2, -0.4, 0]];
    for (const aspect of [0.9, 1.78]) {
      const s = onScreen(fitPose(vp, pts, tanV, aspect), pts, aspect);
      expect(s.minX, `aspect ${aspect}`).toBeGreaterThan(-1);
      expect(s.maxX).toBeLessThan(1);
      expect(s.minY).toBeGreaterThan(-1);
      expect(s.maxY).toBeLessThan(1);
      // centred
      expect(Math.abs(s.minX + s.maxX)).toBeLessThan(0.03);
      expect(Math.abs(s.minY + s.maxY)).toBeLessThan(0.03);
      // filling: the larger side takes at least 80 % of the picture
      expect(Math.max(s.maxX - s.minX, s.maxY - s.minY)).toBeGreaterThan(1.6);
    }
  });

  it('keeps the view direction and does nothing without points', () => {
    expect(fitPose(vp, [], tanV, 1)).toBe(vp);
    const f = fitPose(vp, [[0, 0, 0], [0.3, 0.2, 0]], tanV, 1);
    const dir = (a: number[], b: number[]) => { const d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; const l = Math.hypot(...d); return d.map((x) => x / l); };
    const d0 = dir(vp.p, vp.t);
    const d1 = dir(f.p, f.t);
    for (let i = 0; i < 3; i++) expect(d1[i]).toBeCloseTo(d0[i], 6);
  });

  it('only wide views are framed', () => {
    expect(FIT_VIEWS).toEqual(['drive_side']);
  });
});

describe('which parts a card draws (visibility.ts)', () => {
  const m = new BikeModel(bikeSpec({ 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 }), mat);

  it('with show: focus and show parts are drawn, every other part has target 0 (not drawn), only focus is marked', () => {
    const { targets, frameGone } = visTargets(card(m, ['chain'], ['drivetrain']));
    const drawn = [...targets].filter(([, t]) => t.vis === 1).map(([id]) => id).sort();
    expect(drawn).toEqual(partsOf('drivetrain').filter((p) => m.has(p)).sort());
    for (const id of ['frame', 'frame_dropout', 'rear_wheel', 'rear_hub', 'front_wheel', 'fork', 'saddle', 'seat_post', 'handlebar', 'brake_lever', 'shift_cable', 'shifter_rear', 'stand_clamp']) {
      expect(targets.get(id)!.vis, id).toBe(0);
    }
    for (const [id, t] of targets) expect(t.hot, id).toBe(id === 'chain' ? 1 : 0);
    expect(frameGone).toBe(true);
    // nothing is faded on such a card: a part is in or out
    for (const t of targets.values()) expect([0, 1]).toContain(t.vis);
  });

  it('with show: the rear end shows stay ends and hub, and a focus part outside show is drawn too', () => {
    const { targets } = visTargets(card(m, ['smallest_sprocket'], ['rear_end']));
    expect([...targets].filter(([, t]) => t.vis === 1).map(([id]) => id).sort()).toEqual(['frame_dropout', 'rear_hub', 'smallest_sprocket']);
  });

  it('the stand clamp is hidden with the frame, shown with it', () => {
    expect(visTargets(card(m, ['chain'], ['stand_clamp'])).targets.get('stand_clamp')!.vis).toBe(0);
    const withFrame = visTargets(card(m, ['chain'], ['frame', 'stand_clamp']));
    expect(withFrame.frameGone).toBe(false);
    expect(withFrame.targets.get('stand_clamp')!.vis).toBe(1);
    expect(withFrame.targets.get('frame_dropout')!.vis).toBe(1);
  });

  it('without show: the context stays and the rest is faded, as before', () => {
    const { targets, frameGone } = visTargets(card(m, ['chain'], null, { context: (id) => id === 'frame' || id === 'cassette' }));
    expect(targets.get('chain')!.vis).toBe(1);
    expect(targets.get('frame')!.vis).toBe(1);
    expect(targets.get('cassette')!.vis).toBe(1);
    expect(targets.get('saddle')!.vis).toBe(FADED);
    expect(frameGone).toBe(false);
  });

  it('explore mode: show all draws everything; the step focus keeps the card rule', () => {
    const all = visTargets(card(m, ['chain'], ['drivetrain'], { exploring: true, showAll: true }));
    for (const t of all.targets.values()) expect(t.vis).toBe(1);
    expect(all.frameGone).toBe(false);
    const step = visTargets(card(m, ['chain'], ['drivetrain'], { exploring: true, showAll: false }));
    expect(step.targets.get('saddle')!.vis).toBe(0);
    expect(step.targets.get('chain')!.vis).toBe(1);
  });

  it('a part a clip colours (good, bad or focus) is always drawn, with show and without', () => {
    const coloured = new Set(['saddle', 'front_wheel']);
    const withShow = visTargets(card(m, ['chain'], ['drivetrain'], { coloured })).targets;
    const without = visTargets(card(m, ['chain'], null, { coloured, context: () => false })).targets;
    for (const id of coloured) {
      expect(withShow.get(id)!.vis, `${id} with show`).toBe(1);
      expect(without.get(id)!.vis, `${id} without show`).toBe(1);
    }
    expect(withShow.get('fork')!.vis, 'not coloured: as before').toBe(0);
    // the colour itself comes from the frame, not from the card's marking
    expect(withShow.get('saddle')!.hot).toBe(0);
  });

  it('a part that a state label hides stays hidden', () => {
    const { targets } = visTargets(card(m, ['chain'], ['drivetrain'], { hidden: new Set(['chain']), exploring: true, showAll: true }));
    expect(targets.get('chain')!.vis).toBe(0);
  });
});

describe('3D registry', () => {
  it('stageContent takes the scene of each state label from the bundle, and only the labels that have one', () => {
    const states = YAML.parse(readFileSync(join(REPO, 'content/states.yaml'), 'utf8')).states;
    expect(stageScenes()).toEqual({ bike_in_stand: { pose: 'stand' }, bike_hung: { pose: 'hung' }, bike_upside_down: { pose: 'upside_down' } });
    expect(Object.keys(stageScenes()).every((l) => states.some((s: any) => s.id === l))).toBe(true);
    expect(stageContent({ states: [{ id: 'x' }, { id: 'y', scene: { hides: ['front_wheel'] } }] }).scenes).toEqual({ y: { hides: ['front_wheel'] } });
    expect(stageContent({}).scenes).toEqual({});
  });

  it('stageContent stores the scene of a positional label once per position, with the position filled in', () => {
    const states = [{ id: 'wheel_out.<pos>', scene: { pose: 'stand', hides: ['<pos>_wheel'] } }];
    expect(stageContent({ states }).scenes).toEqual({
      'wheel_out.front': { pose: 'stand', hides: ['front_wheel'] },
      'wheel_out.rear': { pose: 'stand', hides: ['rear_wheel'] },
    });
  });

  it('a card is held and emptied by the scenes it is given; an unknown label changes nothing', () => {
    const m = new BikeModel(bikeSpec({ 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 }), mat);
    const pick = barrelPick(m.spec.bar, undefined);
    const view = (labels: string[], labelsBefore?: string[]) => ({ focus: [], labels, labelsBefore, facts: {} });
    const hung = cardScene(view(['bike_hung']), m, pick, stageScenes());
    expect(hung.pose).toBe('hung');
    expect(hung.unknownLabels).toEqual([]);
    expect(cardScene(view(['bike_in_stand']), m, pick, stageScenes()).pose).toBe('stand');
    const none = cardScene(view(['bike_hung']), m, pick, {});
    expect(none.pose).toBe('ground');
    expect(new Set(none.unknownLabels)).toEqual(new Set(['bike_hung']));
    // a hidden node is off only when it is off before and after the step
    const scenes = { gone: { hides: ['front_wheel'] } };
    expect([...cardScene(view(['gone']), m, pick, scenes).hidden]).toEqual(['front_wheel']);
    expect(cardScene(view(['gone'], []), m, pick, scenes).hidden.size).toBe(0);
  });

  describe('a name planned ahead of the 3D view (PLANNED in catalog/3d.ts)', () => {
    const m = new BikeModel(bikeSpec({ 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 }), mat);
    const pick = barrelPick(m.spec.bar, undefined);
    const planned = { nodes: ['brake_pad'], views: ['brake_close'], clips: ['brake-squeeze'] };
    const view = (more: object) => ({ focus: ['chain'], show: ['drivetrain'], labels: [], facts: {}, ...more });

    it.each([
      ['focus', { focus: ['brake_pad'] }, 'node "brake_pad"'],
      ['show', { show: ['brake_pad'] }, 'node "brake_pad"'],
      ['view', { view: 'brake_close' }, 'view "brake_close"'],
      ['clip', { animation: { clip: 'brake-squeeze', caption: 'x' } }, 'clip "brake-squeeze"'],
      ['animation target', { animation: { target: 'brake_pad', motion: 'push', caption: 'x' } }, 'node "brake_pad"'],
    ])('a card whose %s is planned falls back to the whole bike and reports it, not as unknown', (_what, more, reported) => {
      const cs = cardScene(view(more), m, pick, {}, planned);
      expect(cs.planned).toEqual([reported]);
      expect(cs.problems).toEqual([]);
      expect(cs.focus).toEqual([]);
      expect(cs.hot.size).toBe(0);
      expect(cs.shown).toBeNull();
      expect(cs.viewName).toBe('whole_bike');
    });

    it('a card with only built names reports nothing planned, and a name neither built nor planned is still unknown', () => {
      const ok = cardScene(view({ view: 'drive_side', animation: { clip: 'shift-through-gears', caption: 'x' } }), m, pick, {}, planned);
      expect(ok.planned).toEqual([]);
      expect(ok.problems).toEqual([]);
      expect(ok.focus).toEqual(['chain']);
      const bad = cardScene(view({ focus: ['no_such_part', 'brake_pad'] }), m, pick, {}, planned);
      expect(bad.problems).toEqual(['node "no_such_part"']);
      expect(bad.planned).toEqual(['node "brake_pad"']);
    });

    it('a solution on a planned node, view or clip is not played, and is not reported as unknown', () => {
      for (const a of [{ target: 'brake_pad', motion: 'push' }, { clip: 'brake-squeeze' }, { clip: 'shift-through-gears', view: 'brake_close' }])
        expect(animProblems(a, planned), JSON.stringify(a)).toEqual({ unknown: [], planned: [expect.any(String)] });
      expect(animProblems({ target: 'barrel_adjuster', motion: 'rotate', view: 'barrel_adjuster_close' }, planned)).toEqual({ unknown: [], planned: [] });
      expect(animProblems({ clip: 'no-such-clip' }, planned)).toEqual({ unknown: ['clip "no-such-clip"'], planned: [] });
    });
  });

  it('stageContent takes the English texts of the bundle, by node id', () => {
    const nodes = YAML.parse(readFileSync(join(REPO, 'content/nodes.yaml'), 'utf8')).nodes;
    const got = stageContent({ nodes }).nodes;
    expect(Object.keys(got)).toEqual(nodes.map((n: any) => n.id));
    expect(got.rear_derailleur).toEqual({ label: 'Derailleur', name: 'Rear derailleur', aliases: 'Also called the rear mech', about: 'Moves the chain from sprocket to sprocket.' });
    expect(stageContent({}).nodes).toEqual({});
  });
});
