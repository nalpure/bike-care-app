// Measures where the library parts mount (crank spider and pedal axles, seat tube and saddle clamp, stem and bar clamp,
// grips, lever and shifter spots, the real levers' clamps, the points a flipped bike rests on) on the LIBRARY geometry, in
// library space, and the real shifter's cable knob and the fork on their source models; writes player/src/stage/mounts.ts.
// Run: npm run parts:mounts   (after npm run parts; it prints every number).
//
// Library space: scene units (1 = 0.5 m), x forward, y up, z to the drive side, origin at the source's bottom bracket.
// Everything is measured in mm (MM) and written in scene units. DRAWING DATA, not facts about any real part (CLAUDE.md, safety values).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import YAML from 'yaml';
import { libGeo, loadLibrary, type LibName } from '../../../player/src/stage/library.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const MM = 500;
const cfg = YAML.parse(fs.readFileSync(path.join(root, 'tools/assets/library/library.yaml'), 'utf8'));
const meta = JSON.parse(fs.readFileSync(path.join(root, 'player/public/parts/library.json'), 'utf8'));
const file = fs.readFileSync(path.join(root, 'player/public/parts/library.glb'));
await loadLibrary(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

type P3 = [number, number, number];
const pts = (n: LibName): P3[] => {
  const a = libGeo(n).getAttribute('position');
  const o: P3[] = [];
  for (let i = 0; i < a.count; i++) o.push([a.getX(i) * MM, a.getY(i) * MM, a.getZ(i) * MM]);
  return o;
};
const extent = (q: P3[], i: 0 | 1 | 2) => [Math.min(...q.map((p) => p[i])), Math.max(...q.map((p) => p[i]))] as [number, number];
const mid = (q: P3[], i: 0 | 1 | 2) => { const [a, b] = extent(q, i); return (a + b) / 2; };
const notes: string[] = [];
const say = (s: string) => { notes.push(s); console.log(s); };

// ---------------------------------------------------------------- crank: spider face, arm angles, pedal axles
const crank = pts('crank_arms');
const clipR: number = cfg.parts.crank_arms.clip.r;
const clipZ1: number = cfg.parts.crank_arms.clip.z[1];
const rOf = (p: P3) => Math.hypot(p[0], p[1]);
const spiderFaceZ = Math.max(...crank.filter((p) => rOf(p) > 30 && rOf(p) < clipR - 0.5 && p[2] < clipZ1).map((p) => p[2]));
// the arms end on the clip circle: their vertices there, grouped by angle
const ends = crank.filter((p) => Math.abs(rOf(p) - clipR) < 0.8 && p[2] > spiderFaceZ - 6 && p[2] < spiderFaceZ + 1).map((p) => Math.atan2(p[1], p[0]));
ends.sort((a, b) => a - b);
const groups: number[][] = [];
for (const a of ends) {
  const g = groups[groups.length - 1];
  if (g && a - g[g.length - 1] < 0.35) g.push(a); else groups.push([a]);
}
if (groups.length > 1 && groups[0][0] + 2 * Math.PI - groups[groups.length - 1][groups[groups.length - 1].length - 1] < 0.35) groups[0].unshift(...groups.pop()!.map((a) => a - 2 * Math.PI));
const found = groups.map((g) => (g[0] + g[g.length - 1]) / 2).sort((a, b) => a - b);
if (found.length !== 5) throw new Error(`expected 5 spider arms, found ${found.length}`);
// the arms are 72 deg apart: take the mean offset of the five measured angles (one arm has a single vertex on the circle)
const STEP = (2 * Math.PI) / 5;
const a0 = Math.atan2(
  found.reduce((s, a, i) => s + Math.sin(a - i * STEP), 0),
  found.reduce((s, a, i) => s + Math.cos(a - i * STEP), 0),
);
const armAngles = Array.from({ length: 5 }, (_, i) => a0 + i * STEP);
say(`crank: spider outer face z ${spiderFaceZ.toFixed(2)} mm, clip radius ${clipR} mm, 5 arms measured at ${found.map((a) => ((a * 180) / Math.PI).toFixed(1)).join(', ')} deg, 72 deg apart from ${((a0 * 180) / Math.PI).toFixed(1)}`);
const pedal = (n: LibName): [number, number] => { const q = pts(n); return [mid(q, 0), mid(q, 1)]; };
const pedalDrive = pedal('pedal_drive');
const pedalNon = pedal('pedal_nondrive');
say(`crank: pedal axles (${pedalDrive.map((v) => v.toFixed(1))}) and (${pedalNon.map((v) => v.toFixed(1))}) mm, arm length ${Math.hypot(...pedalDrive).toFixed(1)} mm`);
const pedZ = [extent(pts('pedal_drive'), 2), extent(pts('pedal_nondrive'), 2)];
// how far each pedal is tilted in the side view: the turn about z (in 0.5 deg steps) after which it is flattest
const pedalTilt = (n: LibName): number => {
  const q = pts(n);
  let best = [0, Infinity];
  for (let d = -90; d <= 90; d += 0.5) {
    const r = (d * Math.PI) / 180;
    const ys = q.map((p) => Math.sin(r) * p[0] + Math.cos(r) * p[1]);
    const h = Math.max(...ys) - Math.min(...ys);
    if (h < best[1]) best = [r, h];
  }
  return -best[0];
};
const pedTilt = [pedalTilt('pedal_drive'), pedalTilt('pedal_nondrive')];
say(`crank: pedals tilted ${pedTilt.map((a) => ((a * 180) / Math.PI).toFixed(1)).join(' and ')} deg (nose up), flat after turning them back`);

// ---------------------------------------------------------------- seat tube axis, collar, saddle head
const cut = cfg.parts.saddle.cut as { point: P3; normal: P3 };
const nl = Math.hypot(...cut.normal);
const ax: [number, number] = [cut.normal[0] / nl, cut.normal[1] / nl];
const tOf = (p: P3) => (p[0] - cut.point[0]) * ax[0] + (p[1] - cut.point[1]) * ax[1];
const rAxis = (p: P3) => Math.hypot(p[2], (p[0] - cut.point[0]) * -ax[1] + (p[1] - cut.point[1]) * ax[0]);
const at = (t: number): [number, number] => [cut.point[0] + ax[0] * t, cut.point[1] + ax[1] * t];
const collar = pts('seat_collar');
// the collar's ring (the clamp ear and the screw lie further out); its wall is thin, so the bore is the radius below which a quarter of the ring's vertices lie
const ring = collar.filter((p) => rAxis(p) < 20);
const collarTop = Math.max(...ring.map(tOf));
const collarBot = Math.min(...ring.map(tOf));
const radii = ring.map(rAxis).sort((a, b) => a - b);
const bore = radii[Math.floor(radii.length * 0.25)];
const outer = extent(collar, 2)[1];
say(`seat: axis through (${cut.point[0]}, ${cut.point[1]}) mm up ${((Math.atan2(ax[1], -ax[0]) * 180) / Math.PI).toFixed(2)} deg from horizontal (backwards); collar t ${collarBot.toFixed(1)}..${collarTop.toFixed(1)} mm, bore radius ${bore.toFixed(1)}, outer ${outer.toFixed(1)}`);
const sad = pts('saddle');
const barrel = sad.filter((p) => rAxis(p) > 10 && rAxis(p) < 17.5 && tOf(p) < 17);
const bT = [Math.min(...barrel.map(tOf)), Math.max(...barrel.map(tOf))];
const headT = (bT[0] + bT[1]) / 2;
say(`saddle: clamp barrel t ${bT[0].toFixed(1)}..${bT[1].toFixed(1)} mm from the cut (${barrel.length} vertices), head at ${headT.toFixed(1)}`);
const sTop = sad.reduce((a, p) => (p[1] > a[1] ? p : a));
const head = at(headT);
const saddleTopY = Math.max(...sad.filter((p) => Math.abs(p[0] - head[0]) < 40).map((p) => p[1]));
// where the hook catches: the lowest point under the saddle (the rails) 100 mm in front of the clamp
const hookX = head[0] + 100;
const hookY = Math.min(...sad.filter((p) => Math.abs(p[0] - hookX) < 25).map((p) => p[1]));
say(`saddle: hook at (${hookX.toFixed(1)}, ${hookY.toFixed(1)}), head (${head.map((v) => v.toFixed(1))}), top above the head y ${saddleTopY.toFixed(1)} (${(saddleTopY - head[1]).toFixed(1)} mm above), highest point (${sTop.map((v) => v.toFixed(1))}), x ${extent(sad, 0).map((v) => v.toFixed(0))}`);

// ---------------------------------------------------------------- stem, bar, grips
const sa: P3 = [meta.steering.a[0] * MM, meta.steering.a[1] * MM, 0];
const sb: P3 = [meta.steering.b[0] * MM, meta.steering.b[1] * MM, 0];
const sl = Math.hypot(sb[0] - sa[0], sb[1] - sa[1]);
const sd: [number, number] = [(sb[0] - sa[0]) / sl, (sb[1] - sa[1]) / sl];
const stem = pts('stem');
const sT = (p: P3) => (p[0] - sa[0]) * sd[0] + (p[1] - sa[1]) * sd[1];
const stemT: [number, number] = [Math.min(...stem.map(sT)), Math.max(...stem.map(sT))];
const stemR = Math.max(...stem.filter((p) => sT(p) < stemT[0] + 4).map((p) => Math.hypot(p[2], (p[0] - sa[0]) * -sd[1] + (p[1] - sa[1]) * sd[0])));
const bar = pts('bar_flat');
// the straight clamp section: its two rings at z = -54 and 54
const barMid = bar.filter((p) => Math.abs(Math.abs(p[2]) - 54) < 3);
const barClamp: [number, number] = [mid(barMid, 0), mid(barMid, 1)];
const barR = (extent(barMid, 0)[1] - extent(barMid, 0)[0]) / 2;
say(`stem: steering axis from (${sa[0].toFixed(1)}, ${sa[1].toFixed(1)}) up ${((Math.atan2(sd[1], -sd[0]) * 180) / Math.PI).toFixed(2)} deg (head angle); stem t ${stemT.map((v) => v.toFixed(1))} mm, foot radius ${stemR.toFixed(1)}; bar clamp (${barClamp.map((v) => v.toFixed(1))}), bar radius ${barR.toFixed(2)} (${barMid.length} vertices)`);
const gd = pts('grip_drive');
const gripIn = Math.min(...gd.map((p) => p[2]));
const gripOut = Math.max(...gd.map((p) => p[2]));
/** centre of the ring of vertices nearest z (the ring's own bounding box; the meshes have few rings, so widen the slice until there are some) */
const ringAt = (q: P3[], z: number): [number, number] => {
  for (let w = 6; w < 40; w += 4) { const s = q.filter((p) => Math.abs(p[2] - z) < w); if (s.length > 40) return [mid(s, 0), mid(s, 1)]; }
  throw new Error('no ring near z ' + z);
};
const g0 = ringAt(gd, gripIn + 8);
const g1 = ringAt(gd, gripOut - 8);
const b160 = ringAt(bar, 160);
const b60 = ringAt(bar, 60);
/** the bar's centre line at z: straight in the middle, then along the bar's rings, then the grip's */
const lineAt = (z: number): [number, number] => {
  const pz: Array<[number, [number, number]]> = [[0, barClamp], [54, barClamp], [160, b160], [gripIn + 8, g0], [gripOut - 8, g1]];
  for (let i = 1; i < pz.length; i++) {
    if (z <= pz[i][0]) {
      const u = (z - pz[i - 1][0]) / (pz[i][0] - pz[i - 1][0]);
      return [pz[i - 1][1][0] + (pz[i][1][0] - pz[i - 1][1][0]) * u, pz[i - 1][1][1] + (pz[i][1][1] - pz[i - 1][1][1]) * u];
    }
  }
  return g1;
};
const gtop = gd.reduce((a, p) => (p[1] > a[1] ? p : a));
const barW = extent(bar, 2)[1];
say(`bar: half width ${barW.toFixed(1)} mm; grips z ${gripIn.toFixed(1)}..${gripOut.toFixed(1)}, axis ${g0.map((v) => v.toFixed(1))} -> ${g1.map((v) => v.toFixed(1))}; bar ring at z 60 ${b60.map((v) => v.toFixed(1))}, 160 ${b160.map((v) => v.toFixed(1))}; highest grip point (${gtop.map((v) => v.toFixed(1))})`);
/**
 * A real brake lever's clamp (fitted beside the grip of its side, sd 1 drive, -1 non-drive): its bore, the vertices within
 * BORE mm of the grip's axis (M.grip: axisIn at gripIn to axisOut at gripOut) and inboard of 10 mm into the grip. Returns
 * the middle of the bore's band along the axis, mm from the grip's inner end (negative inboard: the vertices of a
 * simplified mesh are spread unevenly, so not their mean), and how far their centre is off the axis.
 */
const BORE = 13; // the hardtail's bar is 22.2 mm at the grips; the clamp's bolt boss starts further out
const boreOf = (n: LibName, sd: number): { t: number; off: number } => {
  const o: P3 = [g0[0], g0[1], sd * gripIn];
  const d: P3 = [g1[0] - g0[0], g1[1] - g0[1], sd * (gripOut - gripIn)];
  const l = Math.hypot(...d);
  const a = d.map((v) => v / l);
  const ts: number[] = [];
  const c = [0, 0, 0];
  for (const p of pts(n)) {
    const q = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
    const t = q[0] * a[0] + q[1] * a[1] + q[2] * a[2];
    const r = q.map((v, i) => v - t * a[i]);
    if (Math.hypot(...r) < BORE && t < 10) { ts.push(t); r.forEach((v, i) => (c[i] += v)); }
  }
  if (ts.length < 50) throw new Error(`${n}: only ${ts.length} vertices of its bore`);
  return { t: (Math.min(...ts) + Math.max(...ts)) / 2, off: Math.hypot(...c) / ts.length };
};
const boreD = boreOf('brake_lever_drive', 1);
const boreN = boreOf('brake_lever_nondrive', -1);
say(`levers: bore middle ${boreD.t.toFixed(1)} mm (drive), ${boreN.t.toFixed(1)} mm (non-drive) along the grip's axis from its inner end, off the axis ${boreD.off.toFixed(2)}, ${boreN.off.toFixed(2)} mm`);
// the stand-in brake lever (hydraulic brakes) clamps where the real drive lever does, clear of the real shifter's clamp;
// the spot under the bar the shifter's tags point at stays 38 mm inboard of the grip
const leverZ = gripIn + boreD.t * ((gripOut - gripIn) / Math.hypot(g1[0] - g0[0], g1[1] - g0[1], gripOut - gripIn));
const shiftZ = gripIn - 38;

/**
 * The knob on the real shifter's cable exit (its own barrel adjuster, source node PORT): the shifter part is merged, so
 * the knob is measured on the source model, placed by the part's matrix in library.json. Its axis (the main axis of
 * its vertices), its ends along it (a inboard, where the housing leaves; b at the shifter's body) and its largest radius.
 */
const PORT = 'fv1_ts_cableHConP';
const portOf = async (): Promise<{ a: P3; b: P3; r: number }> => {
  const part = meta.parts.shifter_trigger;
  const buf = fs.readFileSync(path.join(root, part.file));
  const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, '');
  gltf.scene.updateMatrixWorld(true);
  const A = new T.Matrix4().fromArray(part.matrix);
  const q: T.Vector3[] = [];
  const node = gltf.scene.getObjectByName(PORT);
  if (!node) throw new Error(`${part.file}: no node ${PORT}`);
  node.traverse((o: any) => {
    if (!o.isMesh) return;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) q.push(new T.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(A).multiplyScalar(MM));
  });
  const c = q.reduce((s, p) => s.add(p), new T.Vector3()).divideScalar(q.length);
  // the main axis: power iteration on the covariance, then pointing outwards (+z, the drive side)
  const cov = [0, 1, 2].map((i) => [0, 1, 2].map((j) => q.reduce((s, p) => s + (p.getComponent(i) - c.getComponent(i)) * (p.getComponent(j) - c.getComponent(j)), 0)));
  let v = new T.Vector3(0, 0, 1);
  for (let k = 0; k < 60; k++) v = new T.Vector3(...[0, 1, 2].map((i) => cov[i][0] * v.x + cov[i][1] * v.y + cov[i][2] * v.z)).normalize();
  if (v.z < 0) v.negate();
  const t = q.map((p) => p.clone().sub(c).dot(v));
  const r = Math.max(...q.map((p) => { const d = p.clone().sub(c); return d.addScaledVector(v, -d.dot(v)).length(); }));
  const at = (s: number) => c.clone().addScaledVector(v, s).toArray() as P3;
  return { a: at(Math.min(...t)), b: at(Math.max(...t)), r };
};
const port = await portOf();
say(`shifter: knob on the cable exit from (${port.a.map((v) => v.toFixed(1))}) to (${port.b.map((v) => v.toFixed(1))}), ${Math.hypot(...port.b.map((v, i) => v - port.a[i])).toFixed(1)} mm long, radius ${port.r.toFixed(2)} mm`);

// ---------------------------------------------------------------- fork
/**
 * The fork is measured on its source model (the library's is simplified), placed by the parts' matrix in library.json, in
 * mm along the steering axis: t up from the crown's seat (the head tube's bottom, on stem.axisP), f in front of the axis,
 * z to the drive side.
 */
/** The source of a library part on the steering axis: the triangles of the named top nodes, three points (t, f, z) each. */
const sourceTris = async (part: string) => {
  const buf = fs.readFileSync(path.join(root, meta.parts[part].file));
  const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, '');
  gltf.scene.updateMatrixWorld(true);
  const A = new T.Matrix4().fromArray(meta.parts[part].matrix);
  return (...names: string[]): P3[] => names.flatMap((name) => {
    const top = gltf.scene.children.find((o) => (o.userData.name ?? o.name) === name);
    if (!top) throw new Error(`${part} source: no node ${name}`);
    const o: P3[] = [];
    top.traverse((m: any) => {
      if (!m.isMesh) return;
      const p = m.geometry.getAttribute('position'), ix = m.geometry.index;
      for (let i = 0; i < ix.count; i++) {
        const v = new T.Vector3().fromBufferAttribute(p, ix.getX(i)).applyMatrix4(m.matrixWorld).applyMatrix4(A).multiplyScalar(MM);
        const x = v.x - sa[0], y = v.y - sa[1];
        o.push([x * sd[0] + y * sd[1], x * sd[1] - y * sd[0], v.z]);
      }
    });
    return o;
  });
};
const forkOf = async () => {
  const tris = await sourceTris('fork_lower');
  const body = tris('fv1_fs_body'), seals = tris('fv1_fs_dust seal'), crown = tris('fv1_fs_crown', 'fv1_fs_crownwasher');
  const tube = tris('fv1_fs_bottomtube').filter((p) => p[2] > 0);
  const axle = tris('fv1_fs_110x15');
  const seat = extent(crown, 0)[1];
  if (Math.abs(seat) > 0.05) throw new Error(`fork: the crown's seat is ${seat.toFixed(2)} mm off stem.axisP`);
  // the stanchion: round, so its box gives the axis and radius; its lower end
  const st = { f: mid(tube, 1), z: mid(tube, 2), r: (extent(tube, 2)[1] - extent(tube, 2)[0]) / 2, bottom: extent(tube, 0)[0] };
  // visible: from the seals' top to the crown's lowest point round the tube
  const sealTop = extent(seals, 0)[1];
  const crownLow = Math.min(...crown.filter((p) => Math.hypot(p[1] - st.f, p[2] - st.z) < st.r + 8).map((p) => p[0]));
  // the gap to the crown above each spot of the lower half, over 2 mm cells of the plane across the axis (points at most 1 mm apart across it)
  const cells = (q: P3[], pick: (a: number, b: number) => number) => {
    const g = new Map<string, number>();
    for (let i = 0; i < q.length; i += 3) {
      const [a, b, c] = [q[i], q[i + 1], q[i + 2]];
      const n = Math.max(1, Math.ceil(Math.max(...[[a, b], [b, c], [c, a]].map(([p, r]) => Math.hypot(p[1] - r[1], p[2] - r[2])))));
      for (let u = 0; u <= n; u++) for (let w = 0; w <= n - u; w++) {
        const p = [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * u + (c[k] - a[k]) * w) / n);
        const key = `${Math.round(p[1] / 2)},${Math.round(p[2] / 2)}`;
        const o = g.get(key);
        g.set(key, o === undefined ? p[0] : pick(o, p[0]));
      }
    }
    return g;
  };
  const upTop = cells([...body, ...seals], Math.max), lowEdge = cells(crown, Math.min);
  let touch = Infinity;
  for (const [k, t] of upTop) { const c = lowEdge.get(k); if (c !== undefined) touch = Math.min(touch, c - t); }
  // the brake tabs: two flat faces across f, the rearmost of the non-drive leg's lower end, split at their middle
  const lowEnd = extent(axle, 0)[1] + 100;
  const low = body.filter((p) => p[2] < 0 && p[0] < lowEnd);
  const back = extent(low, 1)[0];
  const flat = low.filter((p) => p[1] < back + 0.05);
  const split = mid(flat, 0);
  const tabs = [flat.filter((p) => p[0] > split), flat.filter((p) => p[0] < split)].map((q) => ({ c: [mid(q, 0), back, mid(q, 2)] as P3, l: extent(q, 0)[1] - extent(q, 0)[0] }));
  const axleC: [number, number] = [mid(axle, 0), mid(axle, 1)];
  return { st, sealTop, crownLow, touch, tabs, axleC, axleZ: extent(axle, 2), axleR: (extent(axle, 0)[1] - extent(axle, 0)[0]) / 2, crownR: Math.max(...crown.filter((p) => p[0] > -0.5).map((p) => Math.hypot(p[1], p[2]))) };
};
/** (t, f) of the fork in library space (x, y), mm */
const forkXY = (t: number, f: number): [number, number] => [sa[0] + sd[0] * t + sd[1] * f, sa[1] + sd[1] * t - sd[0] * f];
const fork = await forkOf();
const KEEP = 5 * fork.st.r; // mm of tube that stay inside the lower legs when they slide out: 2.5 diameters, a drawing value
const CLEAR = 5; // mm left between the lower legs and the crown when they slide in, a drawing value
const slideOut = fork.sealTop - fork.st.bottom - KEEP;
const slideIn = Math.min(fork.touch, fork.crownLow - fork.sealTop) - CLEAR;
say(`fork: crown seat on the steering axis at (${sa[0].toFixed(1)}, ${sa[1].toFixed(1)}), its top ${fork.crownR.toFixed(1)} mm in radius; axle ${(-fork.axleC[0]).toFixed(1)} mm below along the axis, ${fork.axleC[1].toFixed(1)} mm in front, z ${fork.axleZ.map((v) => v.toFixed(1))}, radius ${fork.axleR.toFixed(1)}`);
say(`fork: stanchions ${fork.st.f.toFixed(1)} mm in front of the axis at z +-${fork.st.z.toFixed(1)}, radius ${fork.st.r.toFixed(2)}, visible ${(fork.crownLow - fork.sealTop).toFixed(1)} mm, ${(fork.sealTop - fork.st.bottom).toFixed(1)} mm inside; lower half meets the crown after ${fork.touch.toFixed(1)} mm; slides out ${slideOut.toFixed(1)}, in ${slideIn.toFixed(1)}`);
say(`fork: brake tabs' faces at t ${fork.tabs.map((b) => b.c[0].toFixed(1))}, ${(-fork.tabs[0].c[1]).toFixed(1)} mm behind the axis, z ${fork.tabs.map((b) => b.c[2].toFixed(1))}, ${(fork.tabs[0].c[0] - fork.tabs[1].c[0]).toFixed(1)} mm apart, ${fork.tabs.map((b) => b.l.toFixed(1))} mm long`);

// ---------------------------------------------------------------- front brake, on the fork's axle and tabs
const brakeOf = async () => {
  const tris = await sourceTris('brake_disc');
  const disc = tris('fv1_bd_disc'), axle = tris('fv1_fs_110x15'), nut = tris('fv1_bc_rotnut');
  const off = Math.hypot(mid(disc, 0) - mid(axle, 0), mid(disc, 1) - mid(axle, 1));
  if (off > 0.2) throw new Error(`brake: the disc's middle is ${off.toFixed(2)} mm off the axle`);
  const c = [mid(axle, 0), mid(axle, 1)];
  return {
    discZ: mid(disc, 2), discR: (extent(disc, 0)[1] - extent(disc, 0)[0]) / 2,
    pivot: { up: mid(nut, 0) - c[0], back: c[1] - mid(nut, 1), z: extent(nut, 2)[0] },
    tabs: fork.tabs.map((b) => ({ up: b.c[0] - c[0], back: c[1] - b.c[1], z: b.c[2] })),
  };
};
const brake = await brakeOf();
say(`brake: disc ${brake.discR.toFixed(1)} mm in radius at z ${brake.discZ.toFixed(2)}; tab faces ${brake.tabs.map((b) => b.up.toFixed(1))} mm up the leg from the axle, ${brake.tabs[0].back.toFixed(1)} mm behind it, z ${brake.tabs[0].z.toFixed(1)}; arm's pivot ${brake.pivot.up.toFixed(1)} up, ${brake.pivot.back.toFixed(1)} behind, outer end z ${brake.pivot.z.toFixed(1)}`);

// ---------------------------------------------------------------- drop bar cockpit, on the steering axis
const dropOf = () => {
  const ring = pts('drop_bar').filter((p) => Math.abs(p[2]) > 40 && Math.abs(p[2]) < 60); // straight here, just beside the clamp
  const hood = pts('drop_hood_drive');
  const clamp: [number, number] = [mid(ring, 0), mid(ring, 1)];
  // the bend seen from the side: the middle of the tape in 9 directions from the middle of the bend, top to lower end
  const bend = pts('drop_tape').filter((p) => p[2] > 190);
  const o = [mid(bend, 0) - 15, mid(bend, 1)];
  const line = [80, 60, 40, 20, 0, -20, -40, -60, -80].map((deg): [number, number] => {
    const a = (deg * Math.PI) / 180, e = [Math.cos(a), Math.sin(a)];
    const r = bend.map((p) => [p[0] - o[0], p[1] - o[1]]).filter((q) => Math.abs(Math.atan2(q[1] * e[0] - q[0] * e[1], q[0] * e[0] + q[1] * e[1])) < 0.2).map((q) => Math.hypot(q[0], q[1]));
    if (r.length < 8) throw new Error(`drop bar: only ${r.length} points of the bend at ${deg} deg`);
    const m = (Math.min(...r) + Math.max(...r)) / 2;
    return [o[0] + e[0] * m, o[1] + e[1] * m];
  });
  return { footT: Math.min(...pts('drop_stem').map(sT)), clamp, line, hood: [mid(hood, 0), mid(hood, 1), mid(hood, 2)] as P3, top: hood.reduce((a, p) => (p[1] > a[1] ? p : a)) };
};
const drop = dropOf();
say(`drop bar: stem's foot t ${drop.footT.toFixed(1)} mm; bar clamp (${drop.clamp.map((v) => v.toFixed(1))}); drive hood's middle (${drop.hood.map((v) => v.toFixed(1))}), highest point (${drop.top.map((v) => v.toFixed(1))}); bend ${drop.line.map((p) => p.map((v) => v.toFixed(0))).join(' ')}`);

// ---------------------------------------------------------------- write
const u = (v: number) => Number((v / MM).toFixed(5));
const u2 = (p: [number, number]) => `[${u(p[0])}, ${u(p[1])}]`;
const u3 = (p: P3) => `[${u(p[0])}, ${u(p[1])}, ${u(p[2])}]`;
const ln = (z: number) => `[${u(z)}, ${u2(lineAt(z)).slice(1, -1)}]`;
const body = `// GENERATED by tools/assets/measure/mounts.ts. Do not edit: run \`npm run parts:mounts\` to measure again.
// Where the library parts mount, measured on the library geometry in library space: scene units (1 = 0.5 m), x forward,
// y up, z to the drive side, origin at the source's bottom bracket. DRAWING DATA, not facts about any real part (CLAUDE.md, safety values).
//
// Measurement (mm):
${notes.map((n) => '//   ' + n).join('\n')}

export type M2 = [number, number];
export type M3 = [number, number, number];

export const MOUNTS = {
  crank: {
    /** the spider's outer face (z): the chainring's back face lies on it */
    ringFaceZ: ${u(spiderFaceZ)},
    /** the spider's 5 arms end on this circle; their angles (rad, from +x, counter-clockwise seen from the drive side) */
    spiderR: ${u(clipR)},
    armAngles: [${armAngles.map((a) => a.toFixed(5)).join(', ')}],
    /** pedal axles (x, y; the axle runs along z) and the z range of each pedal body */
    pedalDrive: ${u2(pedalDrive)} as M2,
    pedalNon: ${u2(pedalNon)} as M2,
    pedalDriveZ: [${pedZ[0].map(u).join(', ')}],
    pedalNonZ: [${pedZ[1].map(u).join(', ')}],
    /** how far each pedal body is tilted about its axle (rad, counter-clockwise seen from the drive side): turned back by it, it lies flat */
    pedalTilt: [${pedTilt.map((a) => a.toFixed(5)).join(', ')}],
  },
  /** the seat tube's axis (a point on it and the direction up the tube, backwards), the collar and the saddle's clamp on the post */
  seat: {
    axisP: ${u2([cut.point[0], cut.point[1]])} as M2,
    axisD: [${ax.map((v) => v.toFixed(5)).join(', ')}] as M2,
    /** along the axis from axisP: the collar's top and bottom, its bore and outer radius */
    collarTop: ${u(collarTop)},
    collarBot: ${u(collarBot)},
    boreR: ${u(bore)},
    collarR: ${u(outer)},
    /** the saddle's clamp barrel: its centre along the axis from axisP, and the post radius that fits it */
    headT: ${u(headT)},
    postR: ${u(12.3)},
  },
  saddle: {
    head: ${u2(head)} as M2,
    /** the highest point of the shell above the clamp (y), and the highest point of all (x, y, z): the saddle's rest when the bike is flipped */
    topY: ${u(saddleTopY)},
    /** the underside of the rails in front of the clamp (x, y): where the hook catches */
    hook: ${u2([hookX, hookY])} as M2,
    rest: ${u3(sTop)} as M3,
  },
  /** the steering axis (a point on it, the direction up and backwards), the stem's foot and top along it, and the bar clamp */
  stem: {
    axisP: ${u2([sa[0], sa[1]])} as M2,
    axisD: [${sd.map((v) => v.toFixed(5)).join(', ')}] as M2,
    footT: ${u(stemT[0])},
    topT: ${u(stemT[1])},
    footR: ${u(stemR)},
    clamp: ${u2(barClamp)} as M2,
  },
  /**
   * The suspension fork (fork_upper, fork_lower, fork_axle), at rest as its source draws it. It sits on the steering axis
   * above (stem.axisP, stem.axisD): the crown's seat, where the head tube's bottom sits, is axisP. fork_lower and
   * fork_axle slide along axisD, the upper part stays.
   */
  fork: {
    seat: ${u2([sa[0], sa[1]])} as M2,
    /** radius of the crown's top, under the head tube */
    seatR: ${u(fork.crownR)},
    /** the axle's middle (x, y; it runs along z), its ends in z, its radius */
    axle: ${u2(forkXY(...fork.axleC))} as M2,
    axleZ: [${fork.axleZ.map(u).join(', ')}] as M2,
    axleR: ${u(fork.axleR)},
    /** seat to axle along the axis, and how far the axle lies in front of the axis */
    length: ${u(-fork.axleC[0])},
    offset: ${u(fork.axleC[1])},
    /** the stanchions: axes parallel to the steering axis, f in front of it at z and -z; the length seen at rest */
    stanchion: { f: ${u(fork.st.f)}, z: ${u(fork.st.z)}, r: ${u(fork.st.r)}, visible: ${u(fork.crownLow - fork.sealTop)} },
    /** how far the lower half may slide from rest: out (longer fork; 2.5 tube diameters stay inside), in (5 mm short of the crown) */
    slideOut: ${u(slideOut)},
    slideIn: ${u(slideIn)},
    /** the two flat faces a caliper is bolted to, upper and lower, on the non-drive leg (move with the lower half): centres, and the way they face (backwards) */
    brakeTabs: [${fork.tabs.map((b) => u3([...forkXY(b.c[0], b.c[1]), b.c[2]])).join(', ')}] as [M3, M3],
    brakeNormal: [${(-sd[1]).toFixed(5)}, ${sd[0].toFixed(5)}, 0] as M3,
  },
  /**
   * The front brake (brake_disc, brake_caliper, brake_caliper_arm), placed with the fork at rest: the disc's middle is
   * fork.axle. The other points are measured from the axle: \`up\` along the steering axis, \`back\` square to it, backwards.
   */
  brake: {
    discZ: ${u(brake.discZ)},
    discR: ${u(brake.discR)},
    /** the faces the caliper's two feet are bolted to (the fork's tabs), upper and lower: both at \`back\` and \`z\` */
    feet: { up: [${brake.tabs.map((b) => u(b.up)).join(', ')}] as M2, back: ${u(brake.tabs[0].back)}, z: ${u(brake.tabs[0].z)} },
    /** the cable arm's pivot, and its outer end in z */
    pivot: { up: ${u(brake.pivot.up)}, back: ${u(brake.pivot.back)}, z: ${u(brake.pivot.z)} },
  },
  bar: {
    halfW: ${u(barW)},
    radius: ${u(barR)},
    /** the bar's centre line: z, x, y */
    line: [${ln(0)}, ${ln(54)}, ${ln(160)}] as Array<[number, number, number]>,
  },
  grip: {
    gripIn: ${u(gripIn)},
    gripOut: ${u(gripOut)},
    /** the grip's axis at its two ends (x, y) */
    axisIn: ${u2(g0)} as M2,
    axisOut: ${u2(g1)} as M2,
    /** the highest point of the grip (x, y, z): its rest when the bike is flipped */
    rest: ${u3(gtop)} as M3,
  },
  /** z and the bar's centre line there: the stand-in brake lever's clamp (where the real drive lever's is), and the
   *  spot the shifter's tags point at, under the bar */
  lever: { z: ${u(leverZ)}, at: ${u2(lineAt(leverZ))} as M2 },
  /** the real brake levers (library, fitted beside the grips): the middle of each clamp's bore along its grip's axis
   *  (grip, axisIn at gripIn to axisOut at gripOut), from the grip's inner end, negative inboard */
  realLever: { drive: ${u(boreD.t)}, nondrive: ${u(boreN.t)} },
  /** the knob on the real shifter's cable exit (its own barrel adjuster), as fitted beside the drive grip: its inner end a
   *  (where the housing leaves), its outer end b at the shifter's body, its largest radius */
  shifterPort: { a: ${u3(port.a)} as M3, b: ${u3(port.b)} as M3, r: ${u(port.r)} },
  shifter: { z: ${u(shiftZ)}, at: ${u2(lineAt(shiftZ))} as M2 },
  /**
   * The road cockpit (drop_*), on the steering axis above (stem.axisP, stem.axisD): the stem's foot along it (the spacer's
   * underside, on the head tube's top), the bar's middle in the clamp, the drive hood's middle and highest point (the rest of a
   * flipped bike), and the bar's bend seen from the side, from its top to its lower end.
   */
  drop: {
    footT: ${u(drop.footT)},
    clamp: ${u2(drop.clamp)} as M2,
    hood: ${u3(drop.hood)} as M3,
    top: ${u2([drop.top[0], drop.top[1]])} as M2,
    bend: [${drop.line.map(u2).join(', ')}] as M2[],
  },
} as const;
`;
fs.writeFileSync(path.join(root, 'player/src/stage/mounts.ts'), body);
console.log('wrote player/src/stage/mounts.ts');
