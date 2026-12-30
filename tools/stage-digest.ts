// A fingerprint of the generated 3D bike, to prove a refactor of player/src/stage/ changes nothing.
// For many bikes and every derailleur position it records, per mesh in traversal order, the part id,
// the world matrix (every instance matrix for instanced meshes) and a hash of the position array.
//
//   npx tsx tools/stage-digest.ts scratch/digest-before.json
//   (change code)
//   npx tsx tools/stage-digest.ts scratch/digest-after.json
//   and compare the two files: the per-bike, per-step hashes must be identical.
//
// `geo` (per bike: initial and big-gap) is a second hash that survives splitting a part into two: it
// is the sorted set of world-space triangles per part, with split parts counted as their parent
// (PARENT below). Use it to prove that splitting a mesh changed no vertex: the `steps` hashes then
// differ (more meshes), the `geo` hashes must not.
//
//   npx tsx tools/stage-digest.ts scratch/clips-before.json --clips
//
// `--clips` fingerprints what animations do instead: on a few bikes it plays every clip (both directions, both limit
// screws) and every motion on every node through a ViewScene (player/src/stage/view.ts, the stage without WebGL), a
// picture every 0.25 s held (holdClip), and hashes the whole scene each time: every object's visibility and world
// matrix, every material's colour and opacity, the camera. One hash per bike and animation; compare as above. Use it
// to prove that a change to anim.ts, the clips or view.ts leaves every animation as it was.

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import * as T from 'three';
import YAML from 'yaml';
import { BikeModel, bikeSpec, GAP_BIG, GAP_OK, GAP_SMALL } from '../player/src/stage/bike.js';
import { loadLibrary } from '../player/src/stage/library.js';
import { makeAnim } from '../player/src/stage/anim.js';
import { barrelPick } from '../player/src/stage/barrel.js';
import { CLIPS, MOTIONS, NODES } from '../catalog/3d.js';
import { ViewScene } from '../player/src/stage/view.js';

const root = resolve(import.meta.dirname, '..');
// the parts library, as the app loads it at start (player/test/stage/setup-library.ts does the same)
const lib = readFileSync(join(root, 'player/public/parts/library.glb'));
await loadLibrary(lib.buffer.slice(lib.byteOffset, lib.byteOffset + lib.byteLength) as ArrayBuffer);
const out = process.argv[2];
if (!out) {
  console.error('usage: npx tsx tools/stage-digest.ts <out.json> [--clips]');
  process.exit(1);
}

type Facts = Record<string, unknown>;
const bikes: Array<{ name: string; facts: Facts }> = [];

for (const f of readdirSync(join(root, 'profiles')).filter((n) => n.endsWith('.yaml')).sort()) {
  const doc = YAML.parse(readFileSync(join(root, 'profiles', f), 'utf8'));
  bikes.push({ name: `profile:${doc.profile.id}`, facts: doc.profile.facts ?? {} });
}

// a complete geometry table of its own (a long, slack mountain bike, made up)
const ownTable: Facts = {
  'bike.category': 'mtb', 'bike.ebike': true, 'drive.rear_speeds': 12, 'geometry.wheel_bsd_mm': 622,
  'geometry.stack_mm': 640, 'geometry.reach_mm': 480, 'geometry.head_tube_mm': 110, 'geometry.seat_tube_mm': 430, 'geometry.chainstay_mm': 435,
  'geometry.wheelbase_mm': 1238, 'geometry.bb_drop_mm': 60, 'geometry.head_angle_deg': 65, 'geometry.seat_angle_deg': 77,
};

bikes.push(
  { name: 'road-drop-11', facts: { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 } },
  { name: 'city-flat-8', facts: { 'bike.category': 'trekking_city', 'bike.handlebar': 'flat', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 8 } },
  { name: 'mtb-riser-12', facts: { 'bike.category': 'mtb', 'bike.handlebar': 'riser', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 12 } },
  { name: 'mtb-10', facts: { 'bike.category': 'mtb', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 10 } },
  { name: 'hub-gear', facts: { 'bike.category': 'trekking_city', 'drive.gear_type': 'hub_gear' } },
  { name: 'single-speed', facts: { 'bike.category': 'trekking_city', 'drive.gear_type': 'single_speed' } },
  { name: 'city-ebike', facts: { 'bike.category': 'trekking_city', 'bike.ebike': true, 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 9 } },
  { name: 'mtb-own-table', facts: ownTable },
);

/** split parts count as the part they were cut from */
const PARENT: Record<string, string> = { frame_dropout: 'frame', rear_hub: 'rear_wheel' };

const hash = (s: string | Uint8Array) => createHash('sha1').update(s).digest('hex').slice(0, 16);
const mat = new T.MeshStandardMaterial();
if (process.argv.includes('--clips')) {
  clipDigest(out);
  process.exit(0);
}

function snapshot(m: BikeModel): { text: string; meshes: number; tris: number } {
  m.bike.updateMatrixWorld(true);
  m.standG.updateMatrixWorld(true);
  m.hookG.updateMatrixWorld(true);
  const lines: string[] = [];
  let meshes = 0;
  let tris = 0;
  for (const root of [m.bike, m.standG, m.hookG]) {
    root.traverse((o: any) => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry as T.BufferGeometry;
      const pos = g.attributes.position;
      const per = (g.index ? g.index.count : pos.count) / 3;
      let s = `${o.userData.partId ?? '-'}|${o.type}|`;
      if (o.isInstancedMesh) {
        tris += per * o.count;
        const a = new Float32Array(o.instanceMatrix.array.buffer, 0, o.count * 16);
        s += `n${o.count}|${hash(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))}|`;
      } else {
        tris += per;
      }
      s += `${o.matrixWorld.elements.join(',')}|${hash(new Uint8Array((pos.array as Float32Array).buffer, (pos.array as Float32Array).byteOffset, (pos.array as Float32Array).byteLength))}|${pos.count}`;
      lines.push(s);
    });
  }
  return { text: lines.join('\n'), meshes, tris };
}

/** order- and split-independent hash of every triangle in the scene, per part */
function canon(m: BikeModel): string {
  m.bike.updateMatrixWorld(true);
  m.standG.updateMatrixWorld(true);
  m.hookG.updateMatrixWorld(true);
  const by = new Map<string, string[]>();
  const v = new T.Vector3();
  const r = (n: number) => Math.round(n * 1e5);
  for (const root of [m.bike, m.standG, m.hookG]) {
    root.traverse((o: any) => {
      if (!o.isMesh) return;
      const id0: string = o.userData.partId ?? '-';
      const id = PARENT[id0] ?? id0;
      const list = by.get(id) ?? by.set(id, []).get(id)!;
      const g = o.geometry as T.BufferGeometry;
      const pos = g.attributes.position;
      if (o.isInstancedMesh) {
        const a = new Float32Array(o.instanceMatrix.array.buffer, 0, o.count * 16);
        list.push(`inst|${o.count}|${hash(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))}`);
        return;
      }
      const idx = g.index;
      const n = idx ? idx.count : pos.count;
      const w = (i: number) => {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
        return `${r(v.x)},${r(v.y)},${r(v.z)}`;
      };
      for (let i = 0; i + 2 < n; i += 3) list.push(`${w(i)}|${w(i + 1)}|${w(i + 2)}`);
    });
  }
  return [...by.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([id, l]) => `${id}:${hash(l.sort().join('\n'))}`).join(' ');
}

const result: Record<string, { steps: Record<string, string>; geo: Record<string, string>; meshes: number; tris: number }> = {};
let count = 0;
for (const { name, facts } of bikes) {
  const B = bikeSpec(facts);
  const m = new BikeModel(B, mat);
  const steps: Record<string, string> = {};
  const first = snapshot(m);
  steps['initial'] = hash(first.text);
  const geo: Record<string, string> = { initial: canon(m) };
  for (let i = 0; i < B.n; i++) {
    m.setDer(m.zOf(i), GAP_OK);
    steps[`gear${i}`] = hash(snapshot(m).text);
  }
  const last = B.n - 1;
  for (const [label, gap] of [['big', GAP_BIG], ['small', GAP_SMALL]] as const) {
    m.setDer(m.zOf(last), gap);
    steps[`${label}-gap`] = hash(snapshot(m).text);
    if (label === 'big') geo['big-gap'] = canon(m);
  }
  result[name] = { steps, geo, meshes: first.meshes, tris: Math.round(first.tris) };
  count += Object.keys(steps).length;
  m.dispose();
}

mkdirSync(dirname(resolve(out)), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 1));
console.log(`${Object.keys(result).length} bikes, ${count} steps hashed -> ${out}`);
for (const [name, r] of Object.entries(result)) console.log(`${name.padEnd(36)} meshes ${String(r.meshes).padStart(4)}  triangles ${String(r.tris).padStart(7)}`);

/** --clips: every animation played through a ViewScene on a few bikes (see the header). Function declarations are hoisted. */
function clipDigest(file: string): void {
  // as the stage does (ThreeStage.setUp): colours pass through unchanged
  T.ColorManagement.enabled = false;
  const r = (n: number) => Math.round(n * 1e5);
  const sceneText = (vs: ViewScene): string => {
    vs.scene.updateMatrixWorld(true);
    vs.camera.updateMatrixWorld(true);
    const lines: string[] = [`cam|${vs.camera.matrixWorld.elements.map(r).join(',')}`];
    vs.scene.traverse((o: any) => {
      let s = `${o.type}|${o.userData.partId ?? ''}|${o.visible ? 1 : 0}|${o.matrixWorld.elements.map(r).join(',')}`;
      if (o.isInstancedMesh) s += `|n${o.count}|${hash(Array.from(o.instanceMatrix.array as Float32Array, r).join(','))}`;
      for (const m of [o.material ?? []].flat()) s += `|${m.color?.getHexString() ?? ''},${m.emissive?.getHexString() ?? ''},${r(m.opacity)},${m.visible ? 1 : 0}`;
      lines.push(s);
    });
    return lines.join('\n');
  };
  const anims: any[] = [
    ...CLIPS.flatMap((c) => [undefined, 'counterclockwise'].flatMap((direction) =>
      (c === 'limit-screw-align' ? ['h_screw', 'l_screw'] : [undefined]).map((target) => ({ clip: c, direction, target })))),
    ...Object.keys(NODES).flatMap((target) => MOTIONS.flatMap((motion) => ['clockwise', 'counterclockwise'].map((direction) => ({ target, motion, direction })))),
  ];
  const clipBikes: Array<{ name: string; facts: Facts }> = [
    { name: 'road-drop-11', facts: { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 } },
    { name: 'city-flat-8-shifter-barrel', facts: { 'bike.category': 'trekking_city', 'bike.handlebar': 'flat', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 8, 'drive.barrel_adjuster': 'shifter' } },
    { name: 'mtb-riser-12-derailleur-barrel', facts: { 'bike.category': 'mtb', 'bike.handlebar': 'riser', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 12, 'drive.barrel_adjuster': 'derailleur' } },
    { name: 'hub-gear', facts: { 'bike.category': 'trekking_city', 'drive.gear_type': 'hub_gear' } },
  ];
  const result: Record<string, Record<string, string>> = {};
  const dt = 1 / 60;
  for (const { name, facts } of clipBikes) {
    const vs = new ViewScene();
    vs.setColours(() => '');
    vs.rebuild(bikeSpec(facts));
    vs.barrels = barrelPick(vs.model!.spec.bar, facts['drive.barrel_adjuster']);
    const per: Record<string, string> = {};
    for (const a of anims) {
      const an = makeAnim({ ...a, caption: 'x' }, vs.animCtx(a.target ? [a.target] : []));
      if (!an) {
        per[JSON.stringify(a)] = 'none';
        continue;
      }
      // settle what the animation before left behind (colours and poses ease), so each hash shows one animation only
      for (let i = 0; i < 3; i++) {
        vs.step({}, 10, { held: true, exploring: false });
        vs.colourParts({}, 10, false);
      }
      const shots: string[] = [];
      for (let t = 0; t <= an.duration + 1e-9; t += 0.25) {
        const fr = an.frame(t);
        vs.step(fr, dt, { held: true, exploring: false });
        vs.pulseArrow(t);
        vs.camStep(fr, dt, { held: true, user: null });
        vs.colourParts(fr, dt, false);
        shots.push(sceneText(vs));
      }
      per[JSON.stringify(a)] = hash(shots.join('\n#\n'));
    }
    result[name] = per;
    vs.dispose();
    console.log(`${name.padEnd(36)} ${Object.keys(per).length} animations`);
  }
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, JSON.stringify(result, null, 1));
  console.log(`-> ${file}`);
}
