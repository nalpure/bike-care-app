// What the fingers did to the bike page's camera, on top of the look it frames (bike-page.ts). Pure, so it can be tested.

import { Vector3 } from 'three';

type P2 = [number, number];

export class Hand {
  zoom = 1;

  /** One finger moved by (dx, dy) px within dt seconds; `dir` is the direction of the look, from its target to the camera. */
  turn(_dx: number, _dy: number, _dt: number, _dir: Vector3): void {}

  /** The picture grows by `by`, and what was at `from` goes to `to`: points in halves of the picture's height from its middle, y up. */
  pinch(_by: number, _from: P2, _to: P2, _dir: Vector3, _aspect: number): void {}

  /** Another look comes: everything eases back to it. */
  goHome(): void {}

  step(_dt: number, _o: { held: boolean; still: boolean; flat: boolean }): void {}

  /** The direction from the target to the camera. `sway`: a little more turn (radians). */
  dir(look: Vector3, _sway = 0): Vector3 {
    return look.clone();
  }

  /** How far the target moves, in halves of the height the look shows. */
  shift(): Vector3 {
    return new Vector3();
  }
}
