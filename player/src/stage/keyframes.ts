// Clips written as data: keyframes per node, played into Frames (anim.ts). The format is below; how to write a
// clip with it is in the guide (stage/CLAUDE.md, "A clip as data"); the clips themselves are in clip-data.ts.
//
// Positions and directions are measured from where a part is mounted on this bike, so one clip fits every bike.
// What depends on the bike is named, never written as a number: a gear (smallest, largest, middle), a pivot point
// (POINTS), the gap of the derailleur's upper pulley (small, ok, big), the direction the card asks for.

import { ease, type Anim, type AnimCtx, type Frame, type NodeMotion } from './anim.js';
import { fitFor, GAP_BIG, GAP_OK, GAP_SMALL, type BikeSpec } from './bike.js';
import { partsOf } from './registry.js';

type V3 = [number, number, number];
/** [time in s, value] pairs in time order: the value eases from key to key (smoothstep), held before the first and after the last */
export type Keys<V> = Array<[number, V]>;
/** [from, to] in s: from <= t < to; a window that reaches the clip's end includes it */
export type Window = [number, number];

/**
 * Pivots computed per bike, for `about`. `at` is in bike space; `inward` is the sign of a turn about the bike's
 * length axis that moves the parts below the point towards the spokes (for `lean`).
 */
export const POINTS = {
  /** where the hanger leaves the dropout: 40 % along it from the axle to the derailleur's bolt */
  hanger_root(spec: BikeSpec): { at: V3; inward: 1 | -1 } {
    const bolt = fitFor(spec).bolt;
    const at: V3 = [spec.rx + (bolt.x - spec.rx) * 0.4, spec.huby + (bolt.y - spec.huby) * 0.4, spec.zDrop];
    // a positive turn about x moves a point below the root towards -z; the drive side is +z, so that is inwards
    return { at, inward: (Math.sign(spec.zDrop || 1) * Math.sign(at[1] - bolt.y || 1)) as 1 | -1 };
  },
};
export type PointName = keyof typeof POINTS;

/** What a clip does to some nodes (content names). Every field is optional. */
export interface Track {
  nodes: string[];
  /** turn (`lean`, `tilt`) about this point instead of each part's centre; the nodes move as one */
  about?: PointName;
  /**
   * Move, in bike units, from where the parts are mounted: [out, up, forward]. Out is away from the bike's centre
   * plane on the side the (first) part sits on, and up for a part that sits on that plane (as the generic motions).
   */
  move?: Keys<V3>;
  /** turn in degrees about the bike's length axis through `about`; positive moves the parts below it towards the spokes */
  lean?: Keys<number>;
  /** turn in degrees about the bike's axes [forward, up, side] through `about` or each part's centre */
  tilt?: Keys<V3>;
  /** opacity, 1 = as drawn */
  fade?: Keys<number>;
  /** turn in degrees of a part that turns about its own axis (a screw, the barrel adjuster); times the card's direction */
  turn?: Keys<number>;
  /** drawn in the "bad" colour during these windows */
  mark?: Window[];
  /** drawn good or bad during these windows */
  colour?: Array<[number, number, 'good' | 'bad']>;
  /** a turning arrow on the first node during these windows, turning the card's way */
  arrow?: Window[];
  /** the nodes' outline stays drawn where they rest while they move */
  outline?: boolean;
}

/** The derailleur's own values: the sprocket it sits on, the gap of its upper pulley, the gap marker. */
export interface DerKeys {
  gear: 'smallest' | 'largest' | 'middle';
  gap?: Keys<'small' | 'ok' | 'big'>;
  ghost?: 'gap';
}

export interface DataClip {
  /** one loop, in s */
  duration: number;
  /** plays once and stays on its last frame */
  once?: boolean;
  der?: DerKeys;
  tracks: Track[];
  /** what differs when the card turns the other way (unscrews): these fields replace the clip's own */
  unscrew?: { der?: DerKeys; tracks?: Track[] };
}

const GAPS = { small: GAP_SMALL, ok: GAP_OK, big: GAP_BIG };
const RAD = Math.PI / 180;

/** The value of the keys at time t. */
export function keyAt(keys: Keys<number>, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t < t1) {
      const [t0, v0] = keys[i - 1];
      return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0));
    }
  }
  return keys[keys.length - 1][1];
}

const keyAt3 = (keys: Keys<V3>, t: number): V3 => [0, 1, 2].map((i) => keyAt(keys.map(([k, v]) => [k, v[i]]), t)) as V3;

/** A data clip as an animation, for a card turning its way (`sign` 1) or the other (-1). */
export function playData(c0: DataClip, sign: 1 | -1, ctx: AnimCtx): Anim {
  const c = sign < 0 && c0.unscrew ? { ...c0, ...c0.unscrew } : c0;
  const n = ctx.spec.n;
  const inWin = (w: Window, t: number) => t >= w[0] && (t < w[1] || w[1] >= c.duration);
  // per track: its part groups (a node that is a part of its own moves as one group), its side, its pivot
  const tracks = c.tracks.map((tr) => {
    const groups = tr.nodes.flatMap((nd) => (ctx.centerOf(nd) ? [nd] : partsOf(nd)));
    const at = ctx.centerOf(groups[0]) ?? [0, 0, 0];
    const onPlane = Math.abs(at[2]) <= 0.04;
    const side = Math.sign(at[2]) || 1;
    const pivot = tr.about ? POINTS[tr.about](ctx.spec) : undefined;
    return { tr, groups, onPlane, side, pivot };
  });
  const gearZ = (g: DerKeys['gear']) => ctx.zOf(g === 'smallest' ? 0 : g === 'largest' ? n - 1 : Math.floor(n / 2));
  return {
    duration: c.duration,
    once: c.once,
    frame(t) {
      const fr: Frame = {};
      if (c.der) {
        fr.derZ = gearZ(c.der.gear);
        if (c.der.gap) fr.gap = keyAt(c.der.gap.map(([k, v]) => [k, GAPS[v]]), t);
        if (c.der.ghost) fr.ghost = { kind: 'gap' };
      }
      for (const { tr, groups, onPlane, side, pivot } of tracks) {
        if (tr.move || tr.lean || tr.tilt || tr.fade) {
          const [out, up, fwd] = tr.move ? keyAt3(tr.move, t) : [0, 0, 0];
          const rot: V3 = tr.tilt ? (keyAt3(tr.tilt, t).map((d) => d * RAD) as V3) : [0, 0, 0];
          if (tr.lean) rot[0] += (pivot?.inward ?? 1) * keyAt(tr.lean, t) * RAD;
          const nm: NodeMotion = {
            parts: groups, rot, move: [fwd, up + (onPlane ? out : 0), onPlane ? 0 : side * out], scale: 1, fade: tr.fade ? keyAt(tr.fade, t) : 1,
          };
          if (pivot) nm.about = pivot.at;
          (fr.moves ??= []).push(nm);
        }
        if (tr.turn) for (const nd of tr.nodes) (fr.turns ??= {})[nd] = sign * keyAt(tr.turn, t) * RAD;
        if (tr.mark?.some((w) => inWin(w, t))) (fr.marks ??= []).push(...tr.nodes);
        const col = tr.colour?.find(([a, b]) => inWin([a, b], t));
        if (col) for (const nd of tr.nodes) (fr.colour ??= {})[nd] = col[2];
        if (tr.arrow?.some((w) => inWin(w, t))) fr.arrow = { node: tr.nodes[0], dir: sign };
        if (tr.outline) (fr.contour ??= []).push(...tr.nodes);
      }
      return fr;
    },
  };
}
