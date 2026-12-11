// The stage's lights (view.ts, addLights): a fixed sky light and even light, and three lights that move with the
// camera (main, side, outline), so every view keeps the shading that shows a part's shape and an outline that lifts
// dark parts off the background. The main and side light sit well away from the line of sight: a light close to it
// shines straight back off shiny faces turned to the camera (the sprockets glared white).

import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { addLights, ViewScene } from '../../src/stage/view.js';

/** the camera's lights, strongest first, with their angle (deg) from the line of sight, seen from what they light */
function cameraLights(cam: T.Camera) {
  return cam.children
    .filter((c): c is T.DirectionalLight => c instanceof T.DirectionalLight)
    .map((l) => {
      const from = l.position.clone().sub(l.target.position);
      return { k: l.intensity / Math.PI, x: from.x, y: from.y, deg: (from.angleTo(new T.Vector3(0, 0, 1)) * 180) / Math.PI };
    })
    .sort((a, b) => b.k - a.k);
}

describe('the stage lights', () => {
  it('main, side and outline light move with the camera; the sky and even light stay fixed in the scene', () => {
    const sc = new T.Scene();
    const cam = new T.PerspectiveCamera();
    addLights(sc, cam);
    expect(cam.parent, 'the camera is in the scene, so its lights light it').toBe(sc);
    expect(cameraLights(cam).map((l) => l.k), 'main, outline, side').toEqual([0.95, 0.75, 0.35]);
    const fixed = sc.children.filter((c) => c instanceof T.Light).map((l) => [l.type, (l as T.Light).intensity / Math.PI]);
    expect(fixed).toEqual([['AmbientLight', 0.18], ['HemisphereLight', 0.25]]);
  });

  it('the main light comes from above left and the side light from the right, both well off the line of sight', () => {
    const cam = new T.PerspectiveCamera();
    addLights(new T.Scene(), cam);
    const [main, outline, side] = cameraLights(cam);
    expect(main.x < 0 && main.y > 0, 'main from above left').toBe(true);
    expect(side.x, 'side from the right').toBeGreaterThan(0);
    expect(main.deg, 'main light off the line of sight').toBeGreaterThanOrEqual(50);
    expect(side.deg, 'side light off the line of sight').toBeGreaterThanOrEqual(50);
    expect(outline.deg, 'outline light from behind the bike').toBeGreaterThan(90);
  });

  it('a 3D view lights its bike with them', () => {
    const vs = new ViewScene();
    expect(cameraLights(vs.camera)).toHaveLength(3);
    expect(vs.camera.parent).toBe(vs.scene);
  });
});
