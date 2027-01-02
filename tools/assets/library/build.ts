// Builds the parts library from the touring bike's glTF and further models' GLBs: `npm run parts`.
// Reads tools/assets/library/library.yaml; writes player/public/parts/library.glb, library.json and CREDITS.txt.
// Library space: scene units (1 unit = 0.5 m), x forward, y up, z to the drive side, origin at the touring source's bottom bracket.
//   lib = 2 * (src.z, src.y, -src.x), src in metres. Front parts (stem, bar, grips) are turned straight about the steering axis.
//   A further model's part is then moved beside a touring grip (gripFrame, fitMatrix), a fork onto the touring steering
//   axis (steerFrame). library.json stores each part's matrix.
// These are drawing data only; nothing here says anything about compatibility (CLAUDE.md, safety values).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { Document, NodeIO, type Node } from '@gltf-transform/core';
import { KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const outDir = path.join(root, 'player/public/parts');
const cfg = YAML.parse(fs.readFileSync(path.join(root, 'tools/assets/library/library.yaml'), 'utf8'));
const MM = 500; // one scene unit in mm

type V3 = [number, number, number];
/** clip: removes what lies outside a circle (about the library's z axis, radius in mm) from the triangles inside a z slab (mm). Cuts the triangles that straddle the circle. */
/** cut: removes what lies behind a plane (kept: normal . (p - point) >= 0; point and normal in mm / unit, library axes). */
interface PartCfg { nodes: string[]; drop?: string[]; clip?: { r: number; z: [number, number] }; cut?: { point: V3; normal: V3 }; front?: boolean; ratio: number; error?: number }
/** a part of a further model: `side` is the touring grip it is fitted beside; `round` (a fork's): see library.yaml */
interface ModelPartCfg extends PartCfg { side: 'drive' | 'nondrive'; round?: { f: number; z: number; r: number; tol: number } }
interface GripFit { grip: string[] }
/** on the steering axis: node names of its steerer tube, of the part whose top is the seat, and of its axle; `angle`: see library.yaml */
interface SteerFit { steerer: string; seat: string; axle: string; angle?: number }
interface ModelCfg { source: string; credit: string; fit: GripFit | SteerFit; parts: Record<string, ModelPartCfg> }
const parts: Record<string, PartCfg> = cfg.parts;
const models: Record<string, ModelCfg> = cfg.models ?? {};

// ---- read the sources ----
const io = new NodeIO();
interface Src { file: string; doc: Document; byName: Map<string, Node[]> }
async function readSource(file: string): Promise<Src> {
  const doc = await io.read(path.join(root, file));
  const byName = new Map<string, Node[]>();
  for (const n of doc.getRoot().listNodes()) (byName.get(n.getName()) ?? byName.set(n.getName(), []).get(n.getName())!).push(n);
  return { file, doc, byName };
}
const touring = await readSource(cfg.source);
/** the one node of that name (a name the yaml uses must be unique in its source, or name one top node: step-extract
 *  names the top node of a matched part like its instances below it) */
const node = (s: Src, name: string) => {
  let n = s.byName.get(name) ?? [];
  if (n.length > 1) n = n.filter((x) => !x.getParentNode());
  if (n.length !== 1) throw new Error(n.length ? `source node name not unique in ${s.file}: "${name}"` : `source node not found in ${s.file}: "${name}"`);
  return n[0];
};

/** src (metres) -> library space */
const toLib = (x: number, y: number, z: number): V3 => [2 * z, 2 * y, -2 * x];

interface Raw { pos: Float32Array; idx: Uint32Array; trisBefore: number }

/** The node and the nodes below it that hold a mesh. */
const withMeshes = (n: Node): Node[] => [...(n.getMesh() ? [n] : []), ...n.listChildren().flatMap(withMeshes)];

/** Merges the mesh primitives of the given nodes and everything below them (world transform baked), in library space, before un-steering or fitting. */
function bake(names: string[], drop: string[] = [], s: Src = touring): Raw {
  return bakeNodes(names.flatMap((name) => {
    const found = withMeshes(node(s, name));
    if (!found.length) throw new Error(`node has no mesh: "${name}"`);
    return found;
  }), drop);
}
function bakeNodes(nodes: Node[], drop: string[] = []): Raw {
  const P: number[] = [];
  const I: number[] = [];
  for (const n of nodes) {
    const mesh = n.getMesh()!;
    const m = n.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      if (drop.includes(prim.getMaterial()?.getName() ?? '')) continue;
      const a = prim.getAttribute('POSITION')!;
      const base = P.length / 3;
      const v = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, v);
        const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
        const y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
        const z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
        P.push(...toLib(x, y, z));
      }
      const ia = prim.getIndices();
      const cnt = ia ? ia.getCount() : a.getCount();
      for (let i = 0; i < cnt; i++) I.push(base + (ia ? ia.getScalar(i) : i));
    }
  }
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), trisBefore: I.length / 3 };
}

/** Keeps the part of each triangle inside the circle of radius r (mm) for triangles wholly inside the slab z0..z1 (mm); other triangles stay. The circle is a 96-gon. */
function clipCircle(raw: Raw, r: number, z0: number, z1: number): Raw {
  const SIDES = 96;
  const ap = (r / MM) * Math.cos(Math.PI / SIDES);
  const planes = Array.from({ length: SIDES }, (_, k) => [Math.cos(((k + 0.5) * 2 * Math.PI) / SIDES), Math.sin(((k + 0.5) * 2 * Math.PI) / SIDES)]);
  const P: number[] = [];
  const I: number[] = [];
  const push = (poly: V3[]) => {
    for (let i = 1; i + 1 < poly.length; i++) {
      const base = P.length / 3;
      for (const v of [poly[0], poly[i], poly[i + 1]]) P.push(...v);
      I.push(base, base + 1, base + 2);
    }
  };
  for (let t = 0; t < raw.idx.length; t += 3) {
    let poly: V3[] = [0, 1, 2].map((k) => { const j = raw.idx[t + k] * 3; return [raw.pos[j], raw.pos[j + 1], raw.pos[j + 2]] as V3; });
    const zs = poly.map((p) => p[2] * MM);
    if (Math.min(...zs) < z0 || Math.max(...zs) > z1) { push(poly); continue; }
    for (const [nx, ny] of planes) {
      const d = (p: V3) => p[0] * nx + p[1] * ny - ap;
      const next: V3[] = [];
      for (let i = 0; i < poly.length && poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = d(a), db = d(b);
        if (da <= 0) next.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const u = da / (da - db); next.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]); }
      }
      poly = next;
      if (poly.length < 3) break;
    }
    if (poly.length >= 3) push(poly);
  }
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), trisBefore: raw.trisBefore };
}

/** Keeps the part of each triangle on the normal's side of the plane through point (mm); triangles across the plane are cut. */
function cutPlane(raw: Raw, point: V3, normal: V3): Raw {
  const nl = Math.hypot(...normal);
  const n = normal.map((v) => v / nl);
  const d0 = (point[0] * n[0] + point[1] * n[1] + point[2] * n[2]) / MM;
  const P: number[] = [];
  const I: number[] = [];
  for (let t = 0; t < raw.idx.length; t += 3) {
    const poly: V3[] = [0, 1, 2].map((k) => { const j = raw.idx[t + k] * 3; return [raw.pos[j], raw.pos[j + 1], raw.pos[j + 2]] as V3; });
    const d = (p: V3) => p[0] * n[0] + p[1] * n[1] + p[2] * n[2] - d0;
    const out: V3[] = [];
    for (let i = 0; i < 3; i++) {
      const a = poly[i], b = poly[(i + 1) % 3];
      const da = d(a), db = d(b);
      if (da >= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const u = da / (da - db); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]); }
    }
    for (let i = 1; i + 1 < out.length; i++) {
      const base = P.length / 3;
      for (const v of [out[0], out[i], out[i + 1]]) P.push(...v);
      I.push(base, base + 1, base + 2);
    }
  }
  return { pos: Float32Array.from(P), idx: Uint32Array.from(I), trisBefore: raw.trisBefore };
}

const mean = (pos: Float32Array): V3 => {
  const s = [0, 0, 0];
  const n = pos.length / 3;
  for (let i = 0; i < pos.length; i++) s[i % 3] += pos[i];
  return [s[0] / n, s[1] / n, s[2] / n];
};
const boxOf = (pos: Float32Array) => {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { mn[i % 3] = Math.min(mn[i % 3], pos[i]); mx[i % 3] = Math.max(mx[i % 3], pos[i]); }
  return { min: mn as V3, max: mx as V3 };
};

const names = new Map<string, string[]>(Object.entries(parts).map(([k, v]) => [k, v.nodes]));

// ---- steering axis and angle ----
const centre = (n: string): V3 => mean(bake([n]).pos);
const [ca, cb] = (cfg.steering.cups as string[]).map(centre);
const axis = new Array(3) as V3;
{ const d = [cb[0] - ca[0], cb[1] - ca[1], cb[2] - ca[2]]; const l = Math.hypot(...d); for (let i = 0; i < 3; i++) axis[i] = d[i] / l; }

/** Rodrigues rotation of point p about the line through ca with direction axis by angle t (radians). */
function rot(p: V3, t: number): V3 {
  const c = Math.cos(t), s = Math.sin(t);
  const q = [p[0] - ca[0], p[1] - ca[1], p[2] - ca[2]];
  const k = axis;
  const dot = k[0] * q[0] + k[1] * q[1] + k[2] * q[2];
  const cr = [k[1] * q[2] - k[2] * q[1], k[2] * q[0] - k[0] * q[2], k[0] * q[1] - k[1] * q[0]];
  return [0, 1, 2].map((i) => q[i] * c + cr[i] * s + k[i] * dot * (1 - c) + ca[i]) as V3;
}
const [mA, mB] = (cfg.steering.mirror as string[]).map((n) => mean(bake(names.get(n)!, parts[n].drop).pos));
const cost = (t: number) => {
  const a = rot(mA, t), b = rot(mB, t);
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] + b[2]) ** 2;
};
let best = 0, bc = Infinity;
for (let d = -90; d < 90; d += 0.05) { const c = cost((d * Math.PI) / 180); if (c < bc) { bc = c; best = d; } }
let lo = best - 0.05, hi = best + 0.05; // refine
for (let i = 0; i < 60; i++) {
  const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
  if (cost((m1 * Math.PI) / 180) < cost((m2 * Math.PI) / 180)) hi = m2; else lo = m1;
}
const angleDeg = (lo + hi) / 2;
console.log(`steering axis ${ca.map((v) => (v * MM).toFixed(1))} -> ${cb.map((v) => (v * MM).toFixed(1))} mm, un-steer ${angleDeg.toFixed(3)} deg, mirror residual ${(Math.sqrt(cost((angleDeg * Math.PI) / 180)) * MM).toFixed(2)} mm`);

// ---- pairs: the drive part is the one on +z (after turning front parts straight) ----
const decided: Record<string, string> = {};
const zOf = (n: string) => {
  const r = bake(names.get(n)!, parts[n].drop).pos;
  if (parts[n].front) for (let i = 0; i < r.length; i += 3) r[i + 2] = rot([r[i], r[i + 1], r[i + 2]], (angleDeg * Math.PI) / 180)[2];
  return mean(r)[2];
};
for (const [d, nd] of cfg.pairs as [string, string][]) {
  const zd = zOf(d), zn = zOf(nd);
  if (Math.abs(zd - zn) < 0.02) throw new Error(`pair ${d}/${nd}: both on the same side (z ${zd}, ${zn})`);
  if (zd < zn) { const t = names.get(d)!; names.set(d, names.get(nd)!); names.set(nd, t); decided[d] = 'swapped'; } else decided[d] = 'as listed';
  console.log(`pair ${d}: source ${names.get(d)!.join(' + ').slice(0, 40)} (${decided[d]})`);
}

// ---- placements as matrices (column-major 4x4, as glTF and three.js): source metres -> library space ----
// library.json stores each part's matrix, so the shape check shows its source where the part is.
type M4 = number[];
const C_LIB: M4 = [0, 0, -2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 1]; // toLib
const mul = (a: M4, b: M4): M4 => Array.from({ length: 16 }, (_, k) => { const i = k % 4, j = (k - i) / 4; return [0, 1, 2, 3].reduce((s, n) => s + a[n * 4 + i] * b[j * 4 + n], 0); });
const apply = (m: M4, p: V3): V3 => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]) as V3;
/** rotation R (rows) then translation t */
const fromRT = (R: V3[], t: V3): M4 => [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1];
/** the un-steering turn (the same as rot) */
const UNSTEER: M4 = (() => {
  const t = (angleDeg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), k = axis;
  const K = [[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]];
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (i === j ? c : 0) + s * K[i][j] + (1 - c) * k[i] * k[j])) as V3[];
  const rc = R.map((r) => r[0] * ca[0] + r[1] * ca[1] + r[2] * ca[2]);
  return fromRT(R, [ca[0] - rc[0], ca[1] - rc[1], ca[2] - rc[2]]);
})();

// ---- fitting a further model's part beside a touring grip ----
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/**
 * A grip's frame, from its vertices in library space (one side): o = the point of its axis at its inner end,
 * F = [a, u, w]: a along the axis outwards, u up (library y) made square to a, w = a x u. The axis runs through the
 * centres of two slices across the grip, at 30 and 70 % of its length (the slice's box centre: the grip is round).
 */
function gripFrame(pos: Float32Array): { o: V3; F: V3[] } {
  const P: V3[] = [];
  for (let i = 0; i < pos.length; i += 3) P.push([pos[i], pos[i + 1], pos[i + 2]]);
  const s = Math.sign(mean(pos)[2]);
  const q = P.map((p) => s * p[2]);
  const zIn = Math.min(...q), zOut = Math.max(...q), L = zOut - zIn;
  const centreAt = (t: number): V3 => {
    for (let w = 0.02 * L; w < L; w *= 1.5) {
      const S = P.filter((_, i) => Math.abs(q[i] - t) < w);
      if (S.length >= 30) {
        const mid = (k: 0 | 1) => (Math.min(...S.map((p) => p[k])) + Math.max(...S.map((p) => p[k]))) / 2;
        return [mid(0), mid(1), s * t];
      }
    }
    throw new Error('grip too sparse to find its axis');
  };
  const c1 = centreAt(zIn + 0.3 * L), c2 = centreAt(zIn + 0.7 * L);
  const a = unit(sub(c2, c1));
  const o: V3 = [0, 1, 2].map((i) => c1[i] + a[i] * ((s * zIn - c1[2]) / a[2])) as V3;
  const y: V3 = [0, 1, 0];
  const u = unit(sub(y, a.map((v) => v * dot(y, a)) as V3));
  return { o, F: [a, u, cross(a, u)] };
}
/** The matrix (library space -> library space) that moves frame h onto frame t: o_h to o_t, a to a, u to u. */
function fitMatrix(h: { o: V3; F: V3[] }, t: { o: V3; F: V3[] }): M4 {
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => t.F.reduce((sum, f, k) => sum + f[i] * h.F[k][j], 0))) as V3[];
  const ro = R.map((r) => dot(r, h.o));
  return fromRT(R, [t.o[0] - ro[0], t.o[1] - ro[1], t.o[2] - ro[2]]);
}
/** the touring grips, straight (the steered source turned back), as the targets */
const unsteered = (n: string) => { const r = bake(names.get(n)!, parts[n].drop); for (let i = 0; i < r.pos.length; i += 3) r.pos.set(rot([r.pos[i], r.pos[i + 1], r.pos[i + 2]], (angleDeg * Math.PI) / 180), i); return r.pos; };
const touringGrip = { drive: gripFrame(unsteered('grip_drive')), nondrive: gripFrame(unsteered('grip_nondrive')) };

/**
 * A fork's frame, in library space before fitting: o = the seat (the top of `seat` along the steering axis, on the axis),
 * F = [d, f, d x f]: d up the steerer's axis, f square to it towards the axle. The axis runs through the box centres of a
 * slice near each end of the round steerer; the fork's middle plane is z = 0.
 */
function steerFrame(s: Src, fit: SteerFit): { o: V3; F: V3[] } {
  const of = (n: string): V3[] => { const { pos } = bake([n], [], s); return Array.from({ length: pos.length / 3 }, (_, i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]] as V3); };
  const centre = (Q: V3[], e: V3) => { const v = Q.map((p) => dot(p, e)); return (Math.min(...v) + Math.max(...v)) / 2; };
  const tube = of(fit.steerer);
  let d: V3 = [0, 1, 0], c: V3 = [0, 0, 0];
  if (fit.angle) {
    d = [-Math.cos((fit.angle * Math.PI) / 180), Math.sin((fit.angle * Math.PI) / 180), 0];
    const e: V3 = [d[1], -d[0], 0], m = centre(tube, e);
    c = [e[0] * m, e[1] * m, 0];
  } else for (let k = 0; k < 10; k++) {
    const e: V3 = [d[1], -d[0], 0];
    const h = tube.map((p) => dot(p, d));
    const lo = Math.min(...h), hi = Math.max(...h), w = 0.03 * (hi - lo);
    const at = (t: number): V3 => { const m = centre(tube.filter((_, i) => Math.abs(h[i] - t) <= w), e); return [e[0] * m + d[0] * t, e[1] * m + d[1] * t, 0]; };
    c = at(lo + w);
    d = unit(sub(at(hi - w), c));
  }
  const top = Math.max(...of(fit.seat).map((p) => dot(sub(p, c), d)));
  const o = [0, 1, 2].map((i) => c[i] + d[i] * top) as V3;
  const a = sub(mean(Float32Array.from(of(fit.axle).flat())), o);
  a[2] = 0;
  const f = unit(sub(a, d.map((v) => v * dot(a, d)) as V3));
  return { o, F: [d, f, cross(d, f)] };
}
/** where a fork's frame goes: the touring steering axis in the side plane, the seat on the first cup's centre, f forward */
const touringSteer = (() => {
  const d = unit([axis[0], axis[1], 0]);
  const f: V3 = [d[1], -d[0], 0];
  return { o: [ca[0], ca[1], 0] as V3, F: [d, f, cross(d, f)] };
})();

/** Moves every point within tol of the two legs' round surface exactly onto it (mm; the axes run along the steering axis, f in front of it, at z and -z). */
function roundLegs(pos: Float32Array, { f, z, r, tol }: { f: number; z: number; r: number; tol: number }): void {
  const { o, F } = touringSteer;
  for (let i = 0; i < pos.length; i += 3) {
    const y = ((pos[i] - o[0]) * F[1][0] + (pos[i + 1] - o[1]) * F[1][1]) * MM - f;
    const w = pos[i + 2] * MM - Math.sign(pos[i + 2]) * z;
    const q = Math.hypot(y, w);
    if (Math.abs(q - r) > tol) continue;
    const k = (r / q - 1) / MM;
    pos[i] += F[1][0] * y * k; pos[i + 1] += F[1][1] * y * k; pos[i + 2] += w * k;
  }
}

// ---- per part: bake, un-steer or fit, weld, simplify ----
await MeshoptSimplifier.ready;
const out = new Document();
const buf = out.createBuffer();
const scene = out.createScene('library');
const info: Record<string, unknown> = {};
let totalTris = 0;

for (const [name, p] of Object.entries(parts)) {
  let raw = bake(names.get(name)!, p.drop);
  if (p.clip) raw = clipCircle(raw, p.clip.r, p.clip.z[0], p.clip.z[1]);
  if (p.cut) raw = cutPlane(raw, p.cut.point, p.cut.normal);
  if (p.front) {
    const t = (angleDeg * Math.PI) / 180;
    for (let i = 0; i < raw.pos.length; i += 3) {
      const r = rot([raw.pos[i], raw.pos[i + 1], raw.pos[i + 2]], t);
      raw.pos[i] = r[0]; raw.pos[i + 1] = r[1]; raw.pos[i + 2] = r[2];
    }
  }
  emit(name, p, raw, { model: 'touring', file: cfg.source, source: names.get(name)!, matrix: p.front ? mul(UNSTEER, C_LIB) : C_LIB });
}

for (const [model, mc] of Object.entries(models)) {
  const s = await readSource(mc.source);
  // a fork moves as one piece; else each grip node holds one mesh node per instance (left and right): the part is fitted with the instances nearest it
  const steer = 'steerer' in mc.fit ? fitMatrix(steerFrame(s, mc.fit), touringSteer) : null;
  const gripNodes = 'steerer' in mc.fit ? [] : mc.fit.grip.map((g) => withMeshes(node(s, g)).map((n) => ({ n, c: mean(bakeNodes([n]).pos) })));
  for (const [name, p] of Object.entries(mc.parts)) {
    if (name in parts || name in info) throw new Error(`part name used twice: ${name}`);
    if (p.clip || p.cut || p.front) throw new Error(`${model}.${name}: clip, cut and front are for the touring bike's parts only`);
    const raw = bake(p.nodes, p.drop, s);
    const c = mean(raw.pos);
    const near = gripNodes.map((inst) => inst.reduce((a, b) => (Math.hypot(...sub(a.c, c)) <= Math.hypot(...sub(b.c, c)) ? a : b)).n);
    const A = steer ?? fitMatrix(gripFrame(bakeNodes(near).pos), touringGrip[p.side]);
    for (let i = 0; i < raw.pos.length; i += 3) raw.pos.set(apply(A, [raw.pos[i], raw.pos[i + 1], raw.pos[i + 2]]), i);
    if (p.round) roundLegs(raw.pos, p.round);
    emit(name, p, raw, { model, file: mc.source, source: p.nodes, matrix: mul(A, C_LIB) });
  }
}

/** Welds, simplifies and writes one part (raw: in library space, placed). */
function emit(name: string, p: PartCfg, raw: Raw, where: { model: string; file: string; source: string[]; matrix: M4 }): void {
  const srcNames = where.source;
  // weld by position (CAD exports split vertices for normals)
  const key = new Map<string, number>();
  const wp: number[] = [];
  const remap = new Uint32Array(raw.pos.length / 3);
  for (let i = 0; i < remap.length; i++) {
    const k = `${Math.round(raw.pos[i * 3] * 1e6)},${Math.round(raw.pos[i * 3 + 1] * 1e6)},${Math.round(raw.pos[i * 3 + 2] * 1e6)}`;
    let j = key.get(k);
    if (j === undefined) { j = wp.length / 3; key.set(k, j); wp.push(raw.pos[i * 3], raw.pos[i * 3 + 1], raw.pos[i * 3 + 2]); }
    remap[i] = j;
  }
  const welded: number[] = [];
  for (let t = 0; t < raw.idx.length; t += 3) {
    const a = remap[raw.idx[t]], b = remap[raw.idx[t + 1]], c = remap[raw.idx[t + 2]];
    if (a !== b && b !== c && a !== c) welded.push(a, b, c);
  }
  let idx: Uint32Array<ArrayBufferLike> = Uint32Array.from(welded);
  const vpos = Float32Array.from(wp);
  if (p.ratio < 1) {
    const target = Math.max(12, Math.floor((idx.length * p.ratio) / 3) * 3);
    [idx] = MeshoptSimplifier.simplify(idx, vpos, 3, target, p.error ?? cfg.error);
  }
  // compact: drop unused vertices, number in order of first use
  const used = new Map<number, number>();
  const cidx = new Uint32Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    let n = used.get(idx[i]);
    if (n === undefined) { n = used.size; used.set(idx[i], n); }
    cidx[i] = n;
  }
  const nv = used.size;
  const finalPos = new Float32Array(nv * 3);
  for (const [o, n] of used) finalPos.set(vpos.subarray(o * 3, o * 3 + 3), n * 3);
  const tris = cidx.length / 3;
  totalTris += tris;
  const box = boxOf(finalPos);
  const size = box.max.map((v, i) => (v - box.min[i]) * MM) as V3;
  info[name] = {
    model: where.model,
    file: where.file,
    /** source metres -> library space, column-major */
    matrix: where.matrix,
    source: srcNames,
    drop: p.drop ?? [],
    clip: p.clip ?? null,
    cut: p.cut ?? null,
    front: !!p.front,
    ratio: p.ratio,
    trisBefore: raw.trisBefore,
    trisAfter: tris,
    box,
    sizeMm: size.map((v) => Math.round(v * 10) / 10),
  };
  const pos = out.createAccessor().setType('VEC3').setArray(finalPos).setBuffer(buf);
  const ind = out.createAccessor().setType('SCALAR').setArray(nv < 65535 ? Uint16Array.from(cidx) : cidx).setBuffer(buf);
  const prim = out.createPrimitive().setAttribute('POSITION', pos).setIndices(ind);
  const mesh = out.createMesh(name).addPrimitive(prim);
  scene.addChild(out.createNode(name).setMesh(mesh));
  console.log(`${name.padEnd(16)} ${String(raw.trisBefore).padStart(6)} -> ${String(tris).padStart(5)} tris  ${size.map((v) => v.toFixed(0)).join('x')} mm`);
}

out.createExtension(KHRMeshQuantization).setRequired(true);
await out.transform(quantize({ quantizePosition: 16 }));
fs.mkdirSync(outDir, { recursive: true });
const glb = await new NodeIO().registerExtensions([KHRMeshQuantization]).writeBinary(out);
fs.writeFileSync(path.join(outDir, 'library.glb'), glb);
fs.writeFileSync(
  path.join(outDir, 'library.json'),
  JSON.stringify(
    {
      note: 'Library space: scene units (1 unit = 0.5 m), x forward, y up, z to the drive side, origin at the touring source bottom bracket. Drawing data only.',
      models: { touring: cfg.source, ...Object.fromEntries(Object.entries(models).map(([k, m]) => [k, m.source])) },
      units: { mmPerUnit: MM },
      steering: { a: ca, b: cb, angleDeg, axisDir: axis, about: 'right-handed rotation about a->b by angleDeg turns the steered source parts straight' },
      pairs: decided,
      totalTriangles: totalTris,
      bytes: glb.byteLength,
      parts: info,
    },
    null,
    1,
  ) + '\n',
);
fs.writeFileSync(
  path.join(outDir, 'CREDITS.txt'),
  [...new Set([cfg.credit, ...Object.values(models).map((m) => m.credit)])].map((c) => fs.readFileSync(path.join(root, c), 'utf8').trim() + ' Changed: split into parts, simplified, re-oriented.\n').join(''),
);
console.log(`library.glb ${(glb.byteLength / 1024).toFixed(0)} KB, ${totalTris} triangles`);
