// Framing numbers for checks without pictures (`npm run shots`, ThreeStage.framing): where parts sit in a view, and
// how much of each is in sight. Also the points a card with `show` frames its view on (ThreeStage.poseFor).

import * as T from 'three';
import type { BikeModel } from './bike.js';

/** How far parts sit from each edge of the 3D view, as a fraction of its width or height (negative: cut off). */
export type Box = { left: number; right: number; top: number; bottom: number; behind: number };

/**
 * Corners of the box of every mesh of the given parts, in bike space. A mesh in the crank set is
 * also taken turned about the bottom bracket, so the pedals' circle fits whatever the crank angle.
 */
export function shownPoints(m: BikeModel, shown: Set<string>): Array<[number, number, number]> {
  m.bike.updateMatrixWorld(true);
  const inv = m.bike.matrixWorld.clone().invert();
  const pts: Array<[number, number, number]> = [];
  const mat = new T.Matrix4();
  const v = new T.Vector3();
  const turn = new T.Matrix4();
  const bb = m.crankset.position;
  m.bike.traverse((o: any) => {
    if (!o.isMesh || !shown.has(o.userData.partId)) return;
    const g = o.geometry as T.BufferGeometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox!;
    let inCranks = false;
    for (let a: T.Object3D | null = o; a; a = a.parent) if (a === m.crankset) inCranks = true;
    const turns = inCranks ? 8 : 1;
    const n = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < n; i++) {
      if (o.isInstancedMesh) o.getMatrixAt(i, mat);
      else mat.identity();
      mat.premultiply(o.matrixWorld).premultiply(inv);
      for (let k = 0; k < turns; k++) {
        if (inCranks) turn.makeTranslation(bb.x, bb.y, 0).multiply(new T.Matrix4().makeRotationZ((k / turns) * 2 * Math.PI)).multiply(new T.Matrix4().makeTranslation(-bb.x, -bb.y, 0));
        for (let c = 0; c < 8; c++) {
          v.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).applyMatrix4(mat);
          if (inCranks) v.applyMatrix4(turn);
          pts.push([v.x, v.y, v.z]);
        }
      }
    }
  });
  return pts;
}

/** How far the parts sit from each edge of the view of this camera now. Corners behind the camera count in `behind`. */
export function boxOf(m: BikeModel, camera: T.PerspectiveCamera, ids: string[]): Box {
  const pts = shownPoints(m, new Set(ids));
  if (!pts.length) return { left: 0, right: 0, top: 0, bottom: 0, behind: 0 };
  m.bike.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = 0;
  const v = new T.Vector3();
  const toCam = new T.Vector3();
  for (const p of pts) {
    v.set(...p).applyMatrix4(m.bike.matrixWorld);
    if (toCam.copy(v).applyMatrix4(camera.matrixWorldInverse).z > -camera.near) {
      behind++;
      continue;
    }
    v.project(camera);
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x);
    y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
  }
  return { left: (x0 + 1) / 2, right: (1 - x1) / 2, top: (1 - y1) / 2, bottom: (y0 + 1) / 2, behind };
}

/**
 * How much of each part is in sight: a small picture (W x H) where every drawn mesh has the colour of its part,
 * against one picture per part with only that part drawn. 1: nothing covers it; 0.3: something in front covers
 * 70 % of it. Everything drawn covers (the stand too); faded parts, see-through helpers and lines do not. null: the
 * part has no pixel in view (outside it, or smaller than a pixel); the box numbers tell which.
 */
export function seenShare(gl: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, m: BikeModel, ids: string[], W: number, H: number): Record<string, number | null> {
  // a mesh belongs to the part whose material it has (BikeModel.add gives each mesh its own, and may hang the
  // mesh under another part's frame), else to its nearest part group
  const matPart = new Map<T.Material, string>();
  const groupPart = new Map<T.Object3D, string>();
  for (const p of m.parts.values()) {
    groupPart.set(p.group, p.id);
    for (const mt of p.mats) matPart.set(mt, p.id);
  }
  const partOf = (o: T.Mesh) => {
    const mt = Array.isArray(o.material) ? o.material[0] : o.material;
    if (matPart.has(mt)) return matPart.get(mt)!;
    for (let x: T.Object3D | null = o; x; x = x.parent) if (groupPart.has(x)) return groupPart.get(x)!;
    return null;
  };
  // colour codes: 0 nothing, 1 anything else drawn, 2.. the parts asked about
  const code = new Map(ids.map((id, i) => [id, i + 2]));
  const mats = new Map<string, T.MeshBasicMaterial>();
  const matFor = (c: number, side: T.Side) => {
    const key = `${c}|${side}`;
    let mt = mats.get(key);
    if (!mt) mats.set(key, (mt = new T.MeshBasicMaterial({ color: new T.Color((c & 255) / 255, (c >> 8) / 255, 0), side, toneMapped: false, fog: false })));
    return mt;
  };
  const meshes: Array<{ o: T.Mesh; mat: T.Material | T.Material[]; c: number | null }> = [];
  const hide: T.Object3D[] = [];
  scene.traverseVisible((o) => {
    const mesh = o as T.Mesh;
    if (!mesh.isMesh) {
      if ((o as T.Line).isLine || (o as T.Points).isPoints || (o as T.Sprite).isSprite) hide.push(o);
      return;
    }
    const mat0 = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const inSight = mat0 && mat0.visible && mat0.colorWrite && (!mat0.transparent || mat0.opacity >= 0.5);
    const id = partOf(mesh);
    meshes.push({ o: mesh, mat: mesh.material, c: inSight ? (id && code.get(id)) || 1 : null });
  });
  const target = new T.WebGLRenderTarget(W, H);
  const bg = scene.background;
  const clearCol = gl.getClearColor(new T.Color());
  const clearA = gl.getClearAlpha();
  const px = new Uint8Array(W * H * 4);
  // not drawn in a picture: a material that writes nothing (hiding the mesh would hide meshes inside it too)
  const none = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const count = (only: number | null): number[] => {
    for (const it of meshes) {
      const drawn = it.c !== null && (only === null || it.c === only);
      it.o.material = drawn ? matFor(it.c!, (Array.isArray(it.mat) ? it.mat[0] : it.mat).side) : none;
    }
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, camera);
    gl.readRenderTargetPixels(target, 0, 0, W, H, px);
    const n = new Array(ids.length + 2).fill(0);
    for (let i = 0; i < px.length; i += 4) {
      const c = px[i] + px[i + 1] * 256;
      if (c < n.length) n[c]++;
    }
    return n;
  };
  try {
    for (const o of hide) o.visible = false;
    scene.background = null;
    gl.setClearColor(0x000000, 1);
    const all = count(null);
    return Object.fromEntries(ids.map((id, i) => {
      const alone = count(i + 2)[i + 2];
      return [id, alone ? Math.min(1, all[i + 2] / alone) : null];
    }));
  } finally {
    for (const it of meshes) it.o.material = it.mat;
    for (const o of hide) o.visible = true;
    scene.background = bg;
    gl.setRenderTarget(null);
    gl.setClearColor(clearCol, clearA);
    target.dispose();
    none.dispose();
    for (const mt of mats.values()) mt.dispose();
  }
}
