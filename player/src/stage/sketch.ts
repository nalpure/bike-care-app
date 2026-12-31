// The bike as a few lines, for the bike page (bike-page.ts) while a geometry slider moves: building the 3D bike at every
// step stutters, the more so the more parts it has. Every line comes from the points the 3D bike is built from (BikeSpec),
// so the two fit; a new part needs no line here. Pure (no three.js), like measures.ts.

import { dropBar, gripAxis, topTubeLine, type BikeSpec, type V2 } from './spec.js';

export interface Sketch {
  /** `part`: the 3D part the line stands for */
  lines: Array<{ part: string; points: V2[] }>;
  circles: Array<{ part: string; at: V2; r: number }>;
}

/** Rounds the corners of a line; its ends stay. */
function soft(p: V2[], times = 2): V2[] {
  if (!times) return p;
  const between = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return soft([p[0], ...p.slice(1).flatMap((q, i) => [between(p[i], q, 0.25), between(p[i], q, 0.75)]), p[p.length - 1]], times - 1);
}

export function sketchOf(B: BikeSpec): Sketch {
  const bb: V2 = [0, B.bby];
  const rear: V2 = [B.rx, B.huby];
  const front: V2 = [B.FX, B.huby];
  const grip = gripAxis(B.barXf);
  const [sx, sy] = B.saddleH;
  const top = topTubeLine(B);
  return {
    lines: [
      // seat tube, head tube, top tube, then the down tube and the stays in one go
      { part: 'frame', points: [bb, B.ST] },
      { part: 'frame', points: [B.HT, B.HB] },
      { part: 'frame', points: top },
      { part: 'frame', points: [B.DT, bb, rear, top[0]] },
      { part: 'fork', points: [B.HB, front] },
      { part: 'seat_post', points: [B.ST, B.saddleH] },
      // about as long as the saddle, from its clamp (a drawing value)
      { part: 'saddle', points: [B.saddleH, [sx, sy + 0.07], [sx - 0.24, sy + 0.07], [sx + 0.26, sy + 0.07]] },
      { part: 'handlebar', points: [B.HT, B.C] },
      { part: 'handlebar', points: B.bar === 'drop' ? soft(dropBar(B.C)) : [B.C, [grip.b[0], grip.b[1]]] },
    ],
    circles: [
      // the middle of the tyre: its outer edge is too dark to see on the 3D bike, a line there looks too large
      { part: 'rear_wheel', at: rear, r: B.rt - B.tt },
      { part: 'front_wheel', at: front, r: B.rt - B.tt },
      { part: 'chainring', at: bb, r: B.rc },
    ],
  };
}
