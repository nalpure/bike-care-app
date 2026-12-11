// Parts of a further model fitted beside the library grips (the hardtail's brake levers and trigger shifter, library.md):
// where they go on the drawn bar, and the real shifter's cable exit in bike space. Used by the cockpit (cockpit.ts) and by
// the front barrel adjuster and the gear cable (derailleur.ts barrelTurn, cockpit.ts buildShiftCable).

import * as T from 'three';
import { MOUNTS as M } from './mounts.js';
import { gripAxis, type V3, type Xf } from './spec.js';

/**
 * Library space -> bike space for a part fitted beside a library grip (side 1 drive, -1 non-drive): the library grip's
 * frame (its inner end, its axis outwards, up made square to the axis) onto the drawn grip's, on the bar turned by barXf.
 * So the part keeps its place along and around the grip and its angle to the ground, whatever the bar's turn and the
 * head angle. Neither the stem's xf (clamp askew to the turned grip) nor barXf (the part turned with the bar, pointing
 * up) does that. `slide` moves the part along the grip's axis first (scene units, outwards positive).
 */
export function gripFit(bx: Xf, side: 1 | -1, slide = 0): T.Matrix4 {
  const frame = (o: V3, b: V3) => {
    const O = new T.Vector3(...o);
    const a = new T.Vector3(...b).sub(O).normalize();
    const up = new T.Vector3(0, 1, 0).addScaledVector(a, -a.y).normalize();
    return new T.Matrix4().makeBasis(a, up, a.clone().cross(up)).setPosition(O);
  };
  const g = gripAxis(bx);
  const { axisIn, axisOut, gripIn, gripOut } = M.grip;
  const lib = frame([axisIn[0], axisIn[1], side * gripIn], [axisOut[0], axisOut[1], side * gripOut]);
  const drawn = frame([g.a[0], g.a[1], side * g.a[2]], [g.b[0], g.b[1], side * g.b[2]]);
  return drawn.multiply(new T.Matrix4().makeTranslation(slide, 0, 0)).multiply(lib.invert());
}

/**
 * The knob on the real shifter's cable exit (its own barrel adjuster; mounts.ts shifterPort) where the shifter is drawn
 * on this bar: `a` its inner end, where the housing leaves, `b` its end at the shifter's body, `r` its largest radius.
 */
export function shifterPort(bx: Xf): { a: V3; b: V3; r: number } {
  const f = gripFit(bx, 1);
  const { a, b, r } = M.shifterPort;
  return { a: new T.Vector3(...a).applyMatrix4(f).toArray() as V3, b: new T.Vector3(...b).applyMatrix4(f).toArray() as V3, r };
}
