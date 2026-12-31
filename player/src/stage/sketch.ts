import type { BikeSpec, V2 } from './spec.js';
export interface Sketch { lines: Array<{ part: string; points: V2[] }>; circles: Array<{ part: string; at: V2; r: number }> }
export const sketchOf = (_: BikeSpec): Sketch => ({ lines: [], circles: [] });
