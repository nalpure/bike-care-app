// One smooth solid from several pieces, for the places where tubes run into a forged end: the rear dropouts with the brake
// mount, the tips of a rigid fork (dropout.ts) and its crown (fork.ts). `sculptGeo` meshes any solid given as a distance function; `Slab` is the
// solid used here: an outline in the side plane, drawn out sideways, whose thickness changes from place to place.
// Pure; no bike knowledge.

import * as T from 'three';
import type { V2, V3 } from './spec.js';

/** Below 0 inside the solid, above 0 outside, and near the surface about the distance to it. */
export type Field = (x: number, y: number, z: number) => number;

/** The nearer of two distances, with the corner between the two pieces filled by a round of about `k`. */
export function blend(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

/** 0 up to `a`, 1 from `b` on, smooth between (also when b < a: from 1 down to 0). */
export function ease(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Distance from a point to a closed outline in the side plane, negative inside. */
export function outlineDist(p: V2[], x: number, y: number): number {
  let d = Infinity;
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    // plain variables: this runs a million times per bike, and pairs ([a, b] = ...) make it twice as slow
    const a = p[i];
    const b = p[j];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const wx = x - a[0];
    const wy = y - a[1];
    const t = Math.min(1, Math.max(0, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    const qx = wx - ex * t;
    const qy = wy - ey * t;
    d = Math.min(d, qx * qx + qy * qy);
    if (a[1] > y !== b[1] > y && x < (ex * wy) / ey + a[0]) inside = !inside;
  }
  return Math.sqrt(d) * (inside ? -1 : 1);
}

/** At a point of the side plane: the distance to the outline, the solid's inner and outer face (z), how round its edges are. */
export interface Slab { d: number; z0: number; z1: number; round: number }

export function slabField(at: (x: number, y: number) => Slab): Field {
  // the grid asks for a whole column of heights at one place
  let [lx, ly] = [NaN, NaN];
  let s!: Slab;
  return (x, y, z) => {
    if (x !== lx || y !== ly) [s, lx, ly] = [at(x, y), x, y];
    const { d, z0, z1, round } = s;
    const a = d + round;
    const b = Math.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 + round;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - round;
  };
}

/**
 * The surface of a solid inside a box, from a grid of cells of size `h` (surface nets): one point per cell the surface
 * passes through, moved onto the surface, with the solid's own direction as its normal, so a coarse grid still looks smooth.
 * The solid must end inside the box. The time goes with the box's volume: keep it small, or h large.
 */
export function sculptGeo(f: Field, min: V3, max: V3, h: number): T.BufferGeometry {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / h) + 1);
  const at = (i: number, j: number, k: number) => (i * n[1] + j) * n[2] + k;
  const val = new Float64Array(n[0] * n[1] * n[2]);
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) val[at(i, j, k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  const cell = new Int32Array(val.length).fill(-1);
  // steps to the next grid point along x, y and z; most cells are all in or all out, and are passed over at once
  const [dx, dy, dz] = [n[1] * n[2], n[2], 1];
  const mixed = (o: number) => {
    const neg = val[o] < 0;
    return val[o + dz] < 0 !== neg || val[o + dy] < 0 !== neg || val[o + dy + dz] < 0 !== neg || val[o + dx] < 0 !== neg || val[o + dx + dz] < 0 !== neg || val[o + dx + dy] < 0 !== neg || val[o + dx + dy + dz] < 0 !== neg;
  };
  const pos: number[] = [];
  const nor: number[] = [];
  const e = h * 0.02;
  // the value and the slope at a point; z first, while the field still knows the place in the plane
  const slope = ([x, y, z]: V3): [number, V3] => {
    const v = f(x, y, z);
    const gz = f(x, y, z + e) - v;
    return [v, [(f(x + e, y, z) - v) / e, (f(x, y + e, z) - v) / e, gz / e]];
  };
  for (let i = 0; i + 1 < n[0]; i++) for (let j = 0; j + 1 < n[1]; j++) for (let k = 0; k + 1 < n[2]; k++) {
    if (!mixed(at(i, j, k))) continue;
    let count = 0;
    const sum = [0, 0, 0];
    // the twelve edges of the cell: where the surface crosses them
    for (let a = 0; a < 3; a++) for (let q = 0; q < 4; q++) {
      const c = [0, 0, 0];
      c[(a + 1) % 3] = q & 1;
      c[(a + 2) % 3] = q >> 1;
      const v0 = val[at(i + c[0], j + c[1], k + c[2])];
      c[a] = 1;
      const v1 = val[at(i + c[0], j + c[1], k + c[2])];
      if (v0 < 0 === v1 < 0) continue;
      c[a] = v0 / (v0 - v1);
      for (let b = 0; b < 3; b++) sum[b] += c[b];
      count++;
    }
    if (!count) continue;
    const p: V3 = [min[0] + (i + sum[0] / count) * h, min[1] + (j + sum[1] / count) * h, min[2] + (k + sum[2] / count) * h];
    for (let s = 0; s < 2; s++) {
      const [v, g] = slope(p);
      const by = Math.max(-h, Math.min(h, v / (g[0] ** 2 + g[1] ** 2 + g[2] ** 2 || 1)));
      for (let b = 0; b < 3; b++) p[b] -= g[b] * by;
    }
    const [, g] = slope(p);
    const l = Math.hypot(...g) || 1;
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(...p);
    nor.push(g[0] / l, g[1] / l, g[2] / l);
  }
  const index: number[] = [];
  // a quad across every grid edge the surface crosses, from the four cells around it
  for (let i = 1; i + 1 < n[0]; i++) for (let j = 1; j + 1 < n[1]; j++) for (let k = 1; k + 1 < n[2]; k++) {
    const o = at(i, j, k);
    const v0 = val[o];
    if (v0 < 0 === val[o + dx] < 0 && v0 < 0 === val[o + dy] < 0 && v0 < 0 === val[o + dz] < 0) continue;
    const around = [
      [at(i + 1, j, k), at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k)],
      [at(i, j + 1, k), at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1)],
      [at(i, j, k + 1), at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k)],
    ];
    for (const [end, ...c] of around) {
      if (v0 < 0 === val[end] < 0) continue;
      const [p, q, r, s] = c.map((x) => cell[x]);
      index.push(...(v0 < 0 ? [p, q, r, p, r, s] : [p, r, q, p, s, r]));
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setIndex(index);
  return g;
}

/**
 * The same closed surface with fewer points: one is merged into a neighbour where the surface is flat, or straight in that
 * direction, so large triangles lie there and the small ones stay in the curves. The surface moves by at most about `tol`;
 * the points that stay keep their normals, so it looks as smooth as before.
 */
export function thinGeo(g: T.BufferGeometry, tol: number): T.BufferGeometry {
  const P = g.getAttribute('position').array;
  const N = g.getAttribute('normal').array;
  const tri = Array.from(g.index!.array);
  const n = P.length / 3;
  /** the triangles at each point (by their first place in `tri`), and how far the surface there has moved already */
  const at: number[][] = Array.from({ length: n }, () => []);
  tri.forEach((v, i) => at[v].push(i - (i % 3)));
  const moved = new Float64Array(n);
  const turn = (a: number, b: number) => N[a * 3] * N[b * 3] + N[a * 3 + 1] * N[b * 3 + 1] + N[a * 3 + 2] * N[b * 3 + 2];
  const ring = (v: number) => new Set(at[v].flatMap((t) => [tri[t], tri[t + 1], tri[t + 2]]).filter((w) => w !== v));
  /** how far the surface moves when v goes to u, Infinity when it may not */
  const cost = (v: number, u: number, near: Set<number>): number => {
    // both must look the same way (10 deg), and share just the two triangles between them, or the surface folds
    if (turn(v, u) < 0.985) return Infinity;
    let common = 0;
    for (const w of ring(u)) if (near.has(w)) common++;
    if (common !== 2) return Infinity;
    let far = 0;
    for (const t of at[v]) {
      const c = [tri[t], tri[t + 1], tri[t + 2]];
      if (c.includes(u)) continue;
      const [a, b, d] = c.map((w) => (w === v ? u : w) * 3);
      const [ex, ey, ez] = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const [fx, fy, fz] = [P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]];
      const [x, y, z] = [ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx];
      const l = Math.sqrt(x * x + y * y + z * z);
      // no sliver without a face, and each new triangle faces as its corners do
      if (l < 1e-9) return Infinity;
      for (const w of [a, b, d]) if (x * N[w] + y * N[w + 1] + z * N[w + 2] < 0.94 * l) return Infinity;
      far = Math.max(far, Math.abs((P[v * 3] - P[a]) * x + (P[v * 3 + 1] - P[a + 1]) * y + (P[v * 3 + 2] - P[a + 2]) * z) / l);
    }
    return far + moved[v];
  };
  // in rounds, in each at most one point of a neighbourhood: the triangles grow evenly
  for (let round = 0, gone = n; round < 12 && gone > n * 0.01; round++) {
    gone = 0;
    const still = new Uint8Array(n);
    for (let v = 0; v < n; v++) {
      if (still[v] || !at[v].length) continue;
      const near = ring(v);
      let to = -1;
      let best = tol;
      for (const u of near) {
        const c = cost(v, u, near);
        if (c < best) [to, best] = [u, c];
      }
      if (to < 0) continue;
      for (const t of at[v]) {
        const c = [tri[t], tri[t + 1], tri[t + 2]];
        if (c.includes(to)) {
          for (const w of c) if (w !== v) at[w] = at[w].filter((x) => x !== t);
        } else {
          tri[t + c.indexOf(v)] = to;
          at[to].push(t);
        }
      }
      at[v] = [];
      moved[to] = Math.max(moved[to], best);
      for (const u of near) still[u] = 1;
      gone++;
    }
  }
  const index = new Int32Array(n).fill(-1);
  const [pos, nor, idx]: number[][] = [[], [], []];
  tri.forEach((v, i) => {
    if (!at[v].includes(i - (i % 3))) return;
    if (index[v] < 0) {
      index[v] = pos.length / 3;
      for (let k = 0; k < 3; k++) { pos.push(P[v * 3 + k]); nor.push(N[v * 3 + k]); }
    }
    idx.push(index[v]);
  });
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

/**
 * The closed line where a field in the side plane is 0, as points `step` apart, counterclockwise, starting near `from`
 * (outside, near the line). For outlines of blended pieces; the line may have no corners sharper than `step`.
 */
export function traceOutline(d: (x: number, y: number) => number, from: V2, step: number): V2[] {
  const E = 1e-5;
  const slope = (x: number, y: number): V2 => [(d(x + E, y) - d(x - E, y)) / (2 * E), (d(x, y + E) - d(x, y - E)) / (2 * E)];
  const onto = ([x, y]: V2): V2 => {
    for (let i = 0; i < 4; i++) {
      const g = slope(x, y);
      const by = d(x, y) / (g[0] ** 2 + g[1] ** 2 || 1);
      x -= g[0] * by;
      y -= g[1] * by;
    }
    return [x, y];
  };
  const out: V2[] = [onto(from)];
  for (let i = 0; i < 2000; i++) {
    const [x, y] = out[out.length - 1];
    const g = slope(x, y);
    const l = Math.hypot(...g) || 1;
    const p = onto([x - (g[1] / l) * step, y + (g[0] / l) * step]);
    if (i > 2 && Math.hypot(p[0] - out[0][0], p[1] - out[0][1]) < step * 0.8) break;
    out.push(p);
  }
  return out;
}
