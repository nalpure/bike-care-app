// The clips written as data (format: keyframes.ts; how to write one: stage/CLAUDE.md, "A clip as data"). Clips with
// real mechanics (the derailleur following the gears, a reach the links allow, a camera along the cable) stay code
// in anim.ts. Times in s, angles in degrees. Drawing data: how far a part moves or bends is chosen to read on a
// phone, never a fact about a real part.

import type { DataClip } from './keyframes.js';

/** The hanger-bend clip's tilt, in degrees (0.2 rad; exaggerated so it reads on a phone, not how far a real hanger bends). */
const HANGER_TILT = (0.2 * 180) / Math.PI;

export const CLIP_DATA: Record<string, DataClip> = {
  // Screwing in the B screw opens a gap that is too small; unscrewing closes one too big. The gap follows the screw
  // as it turns; the derailleur is red until the gap is within 2.5 mm of right (1.63 s screwing in, 1.86 s out).
  'b-gap-adjust': {
    duration: 4.4,
    der: { gear: 'largest', gap: [[0.2, 'small'], [2.6, 'ok']], ghost: 'gap' },
    tracks: [
      { nodes: ['b_screw'], turn: [[0.2, 0], [2.6, 90]], arrow: [[0, 2.9]] },
      { nodes: ['rear_derailleur'], colour: [[0, 1.63, 'bad'], [1.63, 4.4, 'good']] },
    ],
    unscrew: {
      der: { gear: 'largest', gap: [[0.2, 'big'], [2.6, 'ok']], ghost: 'gap' },
      tracks: [
        { nodes: ['b_screw'], turn: [[0.2, 0], [2.6, 90]], arrow: [[0, 2.9]] },
        { nodes: ['rear_derailleur'], colour: [[0, 1.86, 'bad'], [1.86, 4.4, 'good']] },
      ],
    },
  },

  // The hanger, and with it the whole derailleur (screws, pulleys, cable stop), tilts about the bike's length axis
  // where the hanger leaves the dropout: towards the spokes, back through straight, outwards, back. The hanger is red
  // while it is more than 12 % of the tilt off straight; the straight hanger and derailleur stay drawn as an outline.
  'hanger-bend': {
    duration: 5.6,
    tracks: [
      {
        nodes: ['derailleur_hanger', 'rear_derailleur'],
        about: 'hanger_root',
        lean: [[0.6, 0], [1.4, HANGER_TILT], [2.0, HANGER_TILT], [3.0, -HANGER_TILT], [3.6, -HANGER_TILT], [4.4, 0]],
        outline: true,
      },
      { nodes: ['derailleur_hanger'], colour: [[0.77, 2.46, 'bad'], [2.54, 4.23, 'bad']] },
    ],
  },
};
