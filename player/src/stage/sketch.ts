// The bike as a few lines, for the bike page (bike-page.ts) while a geometry slider moves: building the 3D bike at every
// step stutters, the more so the more parts it has. Every line comes from the points the 3D bike is built from (BikeSpec),
// so the two fit; a new part needs no line here. Pure (no three.js), like measures.ts.

import { dropBar, gripAxis, topTubeLine, type BikeSpec, type V2 } from './spec.js';

export interface Sketch {
  /** `part`: the 3D part the line stands for */
  lines: Array<{ part: string; points: V2[] }>;
  circles: Array<{ part: string; at: V2; r: number }>;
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
      { part: 'handlebar', points: B.bar === 'drop' ? dropBar(B.xf) : [B.C, [grip.b[0], grip.b[1]]] },
    ],
    circles: [
      // the middle of the tyre: its outer edge is too dark to see on the 3D bike, a line there looks too large
      { part: 'rear_wheel', at: rear, r: B.rt - B.tt },
      { part: 'front_wheel', at: front, r: B.rt - B.tt },
      { part: 'chainring', at: bb, r: B.rc },
    ],
  };
}
