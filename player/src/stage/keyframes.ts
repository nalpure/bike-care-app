// Clips written as data: keyframes per node. The guide (stage/CLAUDE.md, "A clip as data") says how to write one;
// the clips themselves are in clip-data.ts.

import type { Anim, AnimCtx } from './anim.js';

type V3 = [number, number, number];
/** [time in s, value] pairs, in time order */
export type Keys<V> = Array<[number, V]>;

export interface Track {
  nodes: string[];
  move?: Keys<V3>;
}

export interface DataClip {
  duration: number;
  once?: boolean;
  tracks: Track[];
}

export function keyAt(_keys: Keys<number>, _t: number): number {
  throw new Error('keyframe clips are not played yet');
}

export function playData(_c: DataClip, _sign: 1 | -1, _ctx: AnimCtx): Anim {
  throw new Error('keyframe clips are not played yet');
}
