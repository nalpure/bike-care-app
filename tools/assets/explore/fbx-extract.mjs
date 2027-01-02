// Cut pieces out of an FBX that is one big mesh (no named parts), and write them as named nodes of a small GLB.
// A piece is a set of triangles joined through shared points (to 1e-4 of the file's unit); they are numbered from the front.
//
//   node tools/assets/explore/fbx-extract.mjs --in <file.fbx> --list [--near x,y,z,r]
//        prints number, triangles, box and material of each piece (--near: only those whose box centre is within r of the point)
//   node tools/assets/explore/fbx-extract.mjs --in <file.fbx> --pieces "<name>=<n>[+<n>...][:<mm>],..." --out <file.glb>
//        (:<mm> keeps only the triangles within that distance of the bike's middle plane)
//
// For an FBX in cm with y up, the front at -z and the drive side at +x, as Blender exports it; the GLB is in metres, turned
// as the library build reads it (front +z, drive side -x). The numbers hold for one file only. Look at the GLB with shot.mjs.
//
// The Canyon (assets-src/roadbike-bicycle-canyon-endurace-cf): 578 pieces. The committed source/cockpit.glb is made by this call.
// The model has one shift paddle, on the drive side; its cables are left out (the player draws its own). Of the bar only the
// bare middle is kept: under the tape, a millimetre or two below its surface, the simplified bar would show through:
//
//   node tools/assets/explore/fbx-extract.mjs --in "assets-src/roadbike-bicycle-canyon-endurace-cf/source/Bicycle_Canyon Endurace CF Export 2.fbx" \
//     --pieces "stem=37+43+53,spacer=50,bar=25:70,tape=23+24+46+47,hood_drive=14,hood_nondrive=13,blade_drive=11,blade_nondrive=10,paddle=15" \
//     --out assets-src/roadbike-bicycle-canyon-endurace-cf/source/cockpit.glb
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { weld } from '@gltf-transform/functions';
import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i < 0 ? undefined : args[i + 1]; };
// FBXLoader makes image elements for the textures; they are not needed here
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };

const file = fs.readFileSync(opt('in'));
const root = new FBXLoader().parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '');
root.updateMatrixWorld(true);

/** pieces of every mesh: triangles as 9 numbers each, in the file's axes and unit */
const pieces = [];
root.traverse((o) => {
  if (!o.isMesh) return;
  const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).applyMatrix4(o.matrixWorld);
  const p = g.getAttribute('position');
  const ids = new Map();
  const id = Array.from({ length: p.count }, (_, i) => {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join();
    return ids.get(k) ?? (ids.set(k, ids.size), ids.size - 1);
  });
  const up = Array.from({ length: ids.size }, (_, i) => i);
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let t = 0; t < p.count; t += 3) { up[top(id[t])] = top(id[t + 1]); up[top(id[t + 1])] = top(id[t + 2]); }
  const mats = [o.material].flat();
  const matOf = (i) => mats[g.groups.find((q) => i >= q.start && i < q.start + q.count)?.materialIndex ?? 0]?.name;
  const byTop = new Map();
  for (let t = 0; t < p.count; t += 3) {
    const k = top(id[t]);
    if (!byTop.has(k)) { byTop.set(k, { pos: [], box: new T.Box3(), mat: matOf(t) }); pieces.push(byTop.get(k)); }
    const e = byTop.get(k);
    for (let i = t; i < t + 3; i++) { const v = new T.Vector3().fromBufferAttribute(p, i); e.pos.push(v.x, v.y, v.z); e.box.expandByPoint(v); }
  }
});
pieces.sort((a, b) => a.box.min.z - b.box.min.z || a.box.min.x - b.box.min.x);

if (args.includes('--list')) {
  const near = opt('near')?.split(',').map(Number);
  const f = (v) => v.toArray().map((x) => x.toFixed(2).padStart(7)).join(' ');
  pieces.forEach((e, i) => {
    if (near && e.box.getCenter(new T.Vector3()).distanceTo(new T.Vector3(...near)) > near[3]) return;
    console.log(`${String(i).padStart(4)} ${String(e.pos.length / 9).padStart(6)} tris  ${f(e.box.min)} .. ${f(e.box.max)}  ${e.mat}`);
  });
} else {
  const doc = new Document();
  const buf = doc.createBuffer(), scene = doc.createScene();
  for (const item of opt('pieces').split(',')) {
    const [name, list] = item.split('=');
    const [ids, within = Infinity] = list.split(':');
    const all = ids.split('+').flatMap((n) => pieces[+n].pos).map((v, i) => (i % 3 === 1 ? v : -v) / 100);
    const inside = (t) => [0, 3, 6].every((k) => Math.abs(all[t + k]) * 1000 <= within);
    const pos = all.filter((_, i) => inside(i - (i % 9)));
    const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)));
    console.log(`${name}: ${pos.length / 9} triangles`);
  }
  await doc.transform(weld());
  await new NodeIO().write(opt('out'), doc);
}
