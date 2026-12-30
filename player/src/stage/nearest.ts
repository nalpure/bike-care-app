// The nearest point to a start that meets conditions: how an incomplete geometry table is filled (spec.ts, `estimate`).
// Pure numbers, no bike knowledge.

/**
 * The point nearest to `from` where every `equal` is 0 and every `atLeast` is 0 or more; null when none is found.
 * `give`: how readily each number moves (0: never); distance is counted in it. Newton steps: each one takes the conditions
 * as straight lines at the current point and solves for the nearest point on those that hold it back.
 */
export function nearest(from: number[], give: number[], conditions: (x: number[]) => { equal: number[]; atLeast: number[] }): number[] | null {
  const EPS = 1e-4;
  const CLOSE = 1e-5;
  const all = (x: number[]) => {
    const { equal, atLeast } = conditions(x);
    return { f: [...equal, ...atLeast], n: equal.length };
  };
  let x = from.slice();
  /** the conditions that hold the point back; the equal ones always do */
  let active: number[] = Array.from({ length: all(x).n }, (_, i) => i);
  for (let step = 0; step < 40; step++) {
    const { f, n } = all(x);
    if (f.some((v) => !Number.isFinite(v))) return null;
    if (f.every((v, i) => (i < n ? Math.abs(v) < CLOSE : v > -CLOSE))) return x;
    f.forEach((v, i) => { if (i >= n && v < -CLOSE && !active.includes(i)) active.push(i); });
    const slopes = new Map(active.map((i) => [i, new Array<number>(x.length).fill(0)]));
    give.forEach((g, j) => {
      if (!g) return;
      const up = all(x.map((v, k) => (k === j ? v + EPS : v))).f;
      const down = all(x.map((v, k) => (k === j ? v - EPS : v))).f;
      for (const [i, s] of slopes) s[j] = (up[i] - down[i]) / (2 * EPS);
    });
    for (;;) {
      const rows = active.map((i) => slopes.get(i)!);
      const left = rows.map((a, i) => rows.map((b, k) => a.reduce((sum, v, j) => sum + v * give[j] ** 2 * b[j], 0) + (i === k ? 1e-9 : 0)));
      const right = active.map((c, i) => rows[i].reduce((sum, v, j) => sum + v * (x[j] - from[j]), 0) - f[c]);
      const pull = solve(left, right);
      if (!pull) return null;
      // a limit that would have to pull instead of push does not hold the point back
      let worst = -1;
      pull.forEach((p, i) => { if (active[i] >= n && p < -1e-9 && (worst < 0 || p < pull[worst])) worst = i; });
      if (worst < 0) {
        x = from.map((v, j) => v + give[j] ** 2 * rows.reduce((sum, r, i) => sum + r[j] * pull[i], 0));
        break;
      }
      active = active.filter((_, i) => i !== worst);
    }
  }
  return null;
}

/** Solves `a` times y = `b` (Gauss, largest pivot); null when it has no single answer. */
function solve(a: number[][], b: number[]): number[] | null {
  const m = a.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < m.length; i++) {
    let top = i;
    for (let k = i + 1; k < m.length; k++) if (Math.abs(m[k][i]) > Math.abs(m[top][i])) top = k;
    [m[i], m[top]] = [m[top], m[i]];
    if (Math.abs(m[i][i]) < 1e-12) return null;
    for (let k = 0; k < m.length; k++) {
      if (k === i) continue;
      const q = m[k][i] / m[i][i];
      for (let c = i; c <= m.length; c++) m[k][c] -= q * m[i][c];
    }
  }
  return m.map((r, i) => r[m.length] / r[i]);
}
