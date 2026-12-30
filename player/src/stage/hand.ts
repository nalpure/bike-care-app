// What the fingers did to the bike page's camera, on top of the look it frames (bike-page.ts). Pure, so it can be tested.
// The zoom narrows the lens and leaves the camera where it is: close up it never ends up inside the bike.

import { MathUtils, Vector3 } from 'three';

type P2 = [number, number];

const RAD_PER_PX = 0.008;
/** straight above or below, "up" has no direction: the camera stops just short of it (radians) */
const STEEP = MathUtils.degToRad(85);
const MAX_ZOOM = 6;
/** in 'geometry' the bike only gives a little under the finger: the measure is read from the side */
const GIVE = 0.12;

const UP = new Vector3(0, 1, 0);
const pitchOf = (dir: Vector3) => Math.asin(MathUtils.clamp(dir.y, -1, 1));

export class Hand {
  /** radians, on top of the look's direction */
  yaw = 0;
  tilt = 0;
  zoom = 1;
  /** how fast it turns on by itself (radians per second) */
  private spin = 0;
  private off = new Vector3();
  private homing = false;

  /** A finger comes down: whatever the bike does by itself ends. */
  hold(): void {
    this.spin = 0;
    this.homing = false;
  }

  /** One finger moved by (dx, dy) px within dt seconds; `dir` is the direction of the look, from its target to the camera. */
  turn(dx: number, dy: number, dt: number, dir: Vector3, flat = false): void {
    const k = RAD_PER_PX * (flat ? GIVE : 1);
    this.yaw -= dx * k;
    const pitch = pitchOf(dir);
    this.tilt = MathUtils.clamp(pitch + this.tilt + dy * k, -STEEP, STEEP) - pitch;
    this.spin = flat ? 0 : (-dx * k) / Math.max(0.008, dt);
  }

  /** The picture grows by `by`, and what was at `from` goes to `to`: points in halves of the picture's height from its middle, y up. */
  pinch(by: number, from: P2, to: P2, dir: Vector3, aspect: number): void {
    const was = this.zoom;
    this.homing = false;
    this.zoom = MathUtils.clamp(was * by, 1, MAX_ZOOM);
    const right = new Vector3().crossVectors(UP, this.dir(dir)).normalize();
    const up = new Vector3().crossVectors(this.dir(dir), right);
    this.off
      .addScaledVector(right, from[0] / was - to[0] / this.zoom)
      .addScaledVector(up, from[1] / was - to[1] / this.zoom)
      // never further than the edge of the look, so the bike cannot get lost, and zoomed out it is back in the middle
      .clampLength(0, (1 - 1 / this.zoom) * Math.hypot(1, aspect));
  }

  /** Another look comes: everything eases back to it. */
  goHome(): void {
    this.spin = 0;
    this.homing = true;
    // the short way back, also after several rounds
    this.yaw = MathUtils.euclideanModulo(this.yaw + Math.PI, 2 * Math.PI) - Math.PI;
  }

  /** `still`: reduced motion. */
  step(dt: number, o: { held: boolean; still: boolean; flat: boolean }): void {
    if (o.held) return;
    if (this.homing || o.flat) {
      const left = o.still ? 0 : Math.exp(-dt * (o.flat ? 8 : 5));
      this.yaw *= left;
      this.tilt *= left;
      if (this.homing) {
        this.zoom = 1 + (this.zoom - 1) * left;
        this.off.multiplyScalar(left);
      }
    } else if (!o.still) {
      this.yaw += this.spin * dt;
      this.spin *= Math.exp(-dt * 5);
    }
  }

  /** The user has turned or zoomed the bike. */
  get used(): boolean {
    return Math.abs(this.yaw) + Math.abs(this.tilt) + this.zoom - 1 > 0.02;
  }

  /** The direction from the target to the camera. `sway`: a little more turn (radians). */
  dir(look: Vector3, sway = 0): Vector3 {
    const pitch = MathUtils.clamp(pitchOf(look) + this.tilt, -STEEP, STEEP);
    const yaw = Math.atan2(look.x, look.z) + this.yaw + sway;
    return new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  }

  /** How far the target moves, in halves of the height the look shows. */
  shift(): Vector3 {
    return this.off.clone();
  }
}
