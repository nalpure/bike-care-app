// One 3D view's scene and what moves in it: the lights, the bike (BikeModel), the stand, the wall, the ghost marker,
// the turn arrow, the contours, the camera, and the motion state (derailleur, crank, wheels, pose). `step` applies one
// Frame (anim.ts) to it. No WebGL and no DOM here: a renderer draws the scene (ThreeStage), and Node can build and step
// a view to fingerprint what a clip does (tools/stage-digest.ts --clips).

import * as T from 'three';
import { colouredParts, ease, placeMoved, wheelStep, type AnimCtx, type Frame } from './anim.js';
import { Contours } from './contour.js';
import { BikeModel, bikeSpec, GAP_OK, GROUND, HP, RP, seg, type BikeSpec } from './bike.js';
import { barrelPick, turnKey, turnPart, type BarrelPick } from './barrel.js';
import { partsOf, type Pose } from './registry.js';
import { mixPose, poseVals, type PoseVals } from './pose.js';
import { PARK_HIDES } from './park.js';
import { buildWall, wallFor } from './wall.js';
import { fitPose, flightLift, type ViewPose } from './views.js';

export const reduceMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** vertical field of view for a wide view; narrower views widen it so the bike fits */
const BASE_TAN = Math.tan((17.5 * Math.PI) / 180);
/** The vertical field of view (deg) for a view of this aspect (width / height). */
export const fovFor = (aspect: number) => (2 * Math.atan(BASE_TAN * Math.max(1, 1.3 / aspect)) * 180) / Math.PI;

/**
 * Adds the stage's lights to a scene. The prototype ran on three r128 without colour management and with legacy
 * light units; light intensities are scaled by pi to keep that look (the renderer turns colour management off).
 * Lit like a product shot from every angle: a fixed sky light (tops lighter than undersides) and a little even light,
 * and three lights that move with the camera, so every view keeps its shading: a warm main light from above left, a
 * weak side light from the right and a cool light from behind the bike that draws the outline (it lifts the black
 * saddle off the dark background). Main and side light sit about 50 degrees off the line of sight: closer, shiny faces
 * turned to the camera shine the light straight back (the sprockets glared white at 40). Adds the camera to the scene.
 */
export function addLights(sc: T.Scene, cam: T.Camera): void {
  sc.add(new T.AmbientLight(0xffffff, 0.18 * Math.PI));
  sc.add(new T.HemisphereLight(0xffffff, 0x1a1d22, 0.25 * Math.PI));
  // in the camera's frame: x right, y up, the camera looks along -z at about the bike's distance
  const aim = new T.Object3D();
  aim.position.set(0, 0, -4);
  cam.add(aim);
  const put = (colour: number, k: number, x: number, y: number, z: number) => {
    const l = new T.DirectionalLight(colour, k * Math.PI);
    l.position.set(x, y, z);
    l.target = aim;
    cam.add(l);
  };
  put(0xfff6ee, 0.95, -3.3, 3.4, -0.1);
  put(0xe6ecff, 0.35, 4, 0, -0.8);
  put(0xa9c4ff, 0.75, 1.5, 3, -9);
  sc.add(cam);
}

/**
 * The colours a view draws with, read from player/src/palette.css by the stage: the highlight is the open
 * flow's colour (`focus` and `good` alike), a problem is red, and the rest is material, not colour.
 */
export interface Colours {
  /** the flow's colour: a part to look at, and a part that is fine */
  kind: T.Color;
  bad: T.Color;
  contour: T.Color;
  paint: T.Color;
  metal: T.Color;
  rim: T.Color;
  alloy: T.Color;
  rubber: T.Color;
}

/** Parts drawn as black alloy, as on most bikes: stem and bar, levers, shifters, seat post, cranks with their pedals. */
const ALLOY = new Set(['handlebar', 'brake_lever', 'shifter_rear', 'seat_post', 'crank']);
/** Parts drawn as metal (silver), by part id; ALLOY is looked at first. */
const METAL = /chain|ring|cassette|cog|sprocket|pulley|cage|hub|rotor|crank|spoke|bolt|hanger|post|stem|bar|derailleur|knuckle|axle|caliper|pad|quick|screw|barrel|cable/;
/** How much a part the card is not about steps back while another one is highlighted. */
export const DIM = 0.25;
/** How much a highlighted part glows in its colour. */
export const GLOW = 0.22;

/**
 * A material's colour at rest: rubber, black alloy, metal, the frame's own paint (or grey paint), grey paint for the rest.
 * Sets roughness and metalness once per material. The shade `userData.k` keeps pieces of one part apart; on alloy and
 * metal it only darkens, so no piece is lighter than its finish (the highlight stays the lightest thing in view).
 */
export function restColour(partId: string, mat: T.MeshStandardMaterial, C: Colours, frameCol: T.Color | null, out: T.Color): T.Color {
  const u = mat.userData;
  if (!u.look) {
    u.look = u.dark || (/wheel|tyre|tire/.test(partId) && u.k < 0.6) ? 'rubber'
      : u.tint === 'frame' ? 'frame'
        : u.tint === 'rims' ? 'rim'
          : ALLOY.has(partId) ? 'alloy'
            : METAL.test(partId) ? 'metal' : 'paint';
    const [rough, metal] = u.look === 'rubber' ? [0.88, 0] : u.look === 'metal' || u.look === 'rim' ? [0.5, 0.15] : u.look === 'alloy' ? [0.42, 0.15] : u.look === 'frame' ? [0.3, 0.1] : [0.5, 0.1];
    mat.roughness = rough;
    mat.metalness = metal;
  }
  switch (u.look) {
    case 'rubber': return out.copy(C.rubber);
    case 'frame': return out.copy(frameCol ?? C.paint);
    case 'metal': return out.copy(C.metal).multiplyScalar(Math.min(1.15, 0.75 + 0.25 * u.k));
    case 'rim': return out.copy(C.rim).multiplyScalar(Math.min(1, 0.75 + 0.25 * u.k));
    case 'alloy': return out.copy(C.alloy).multiplyScalar(Math.min(1, 0.75 + 0.25 * u.k));
    default: return out.copy(C.paint).multiplyScalar(0.8 + 0.3 * u.k);
  }
}

export class ViewScene {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(35, 1, 0.05, 60);
  readonly holder = new T.Group();
  readonly root = new T.Group();
  readonly grid = new T.GridHelper(9, 36, 0x888888, 0x888888);
  readonly standMat = new T.MeshStandardMaterial({ color: 0x888888, roughness: 0.6, metalness: 0.2 });
  /** the wall a parked bike leans on (wall.ts): built for the model the first time it parks; null when none fits */
  private wall: T.Mesh | null | undefined;
  private wallMat = new T.MeshStandardMaterial({ color: 0x888888, roughness: 0.95, metalness: 0, transparent: true });
  model: BikeModel | null = null;
  /** the bike before `model`, no longer in the scene (see `rebuild`) */
  private before: BikeModel | null = null;
  specKey = '';

  /** grey until the stage reads the palette (`setColours`) */
  readonly COL: Colours = {
    kind: new T.Color(0xaaaaaa), bad: new T.Color(0xcc4444), contour: new T.Color(0xcccccc), paint: new T.Color(0x666666), metal: new T.Color(0xdddddd), rim: new T.Color(0x999999), alloy: new T.Color(0x3a3a3a), rubber: new T.Color(0x181818),
  };
  private tmpCol = new T.Color();
  private hotTmp = new T.Color();
  private frameCol = new T.Color();

  // ghost marker (where the pulley should be) and the turn arrow
  private ghostMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false });
  private ghost = new T.Group();
  private ghostRing = new T.Mesh(new T.TorusGeometry(RP + 0.012, 0.005, 8, 36), this.ghostMat);
  private plumb = new T.Mesh(new T.BoxGeometry(0.004, 1, 0.004), this.ghostMat);
  private gapBar = new T.Mesh(new T.BoxGeometry(0.012, 1, 0.012), this.ghostMat);
  private arrowMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false });
  readonly arrow = new T.Group();
  private arrowKey = '';

  /**
   * The barrel adjuster the card's facts pick (barrel.ts), set by the stage on every card. Not in BikeSpec, so an
   * answer to drive.barrel_adjuster does not rebuild the bike.
   */
  barrels: BarrelPick = barrelPick('flat', undefined);
  /** where the derailleur rests on this card (a card on the smallest or largest sprocket), else undefined */
  restZ: number | undefined;
  /** the frame is not drawn: stand, stand clamp and hook go with it (set by the stage's focus) */
  frameGone = false;
  /** opacity of the stand, its rope and the hook: eases to 0 while frameGone */
  standVis = 1;
  /** the bike's name, written on the down tube */
  bikeName = '';

  // motion state
  private derTarget = 0;
  private gapNow = GAP_OK;
  private crankAngle = 0;
  private wheelAngle = { rear_wheel: 0, front_wheel: 0 };
  /** how the bike is held on the card, and before and after its step (set by the stage) */
  poseTo: Pose = 'ground';
  posePrev: Pose = 'ground';
  poseBefore: Pose = 'ground';
  poseAfter: Pose = 'ground';
  poseFrom: PoseVals = poseVals('ground', bikeSpec({}));
  poseNow: PoseVals = poseVals('ground', bikeSpec({}));
  poseK = 1;
  /** the last frame's pose came from the clip (Frame.pose): when it stops, the bike eases back */
  private clipPosed = false;
  private moved = new Set<string>();
  /** rest outlines a clip asks for (Frame.contour), one per model */
  private contours: Contours | null = null;

  // camera
  readonly look = new T.Vector3(0, 0.9, 0.1);
  tw: { p0: T.Vector3; t0: T.Vector3; vp: ViewPose; k: number; dur: number } | null = null;
  camVp: ViewPose | null = null;
  /** the camera follows a clip's Frame.cam */
  private clipCam = false;

  constructor() {
    const s = this.scene;
    addLights(s, this.camera);
    s.add(this.holder);
    this.holder.add(this.root);
    const gm = this.grid.material as T.LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.22;
    this.grid.position.y = GROUND;
    s.add(this.grid);

    this.ghostRing.renderOrder = this.plumb.renderOrder = this.gapBar.renderOrder = 9;
    this.ghost.add(this.ghostRing, this.plumb, this.gapBar);
    this.ghost.visible = false;
    this.root.add(this.ghost);
    this.arrow.visible = false;
    this.root.add(this.arrow);
    this.camera.position.set(-1.6, 1.3, 5.2);
  }

  /** Sets the colours from the page's CSS (palette.css; '' keeps a colour as it is); the grid, stand and wall follow. */
  setColours(get: (name: string) => string): void {
    const C = this.COL;
    const set = (c: T.Color, name: string) => {
      const v = get(name);
      if (v) c.set(v);
    };
    set(C.kind, '--kind');
    set(C.bad, '--bad');
    set(C.contour, '--contour');
    set(C.paint, '--m-paint');
    set(C.metal, '--m-metal');
    set(C.rim, '--m-rim');
    set(C.alloy, '--m-alloy');
    set(C.rubber, '--m-rubber');
    (this.grid.material as T.LineBasicMaterial).color.copy(C.paint);
    this.standMat.color.copy(C.paint).multiplyScalar(0.7);
    // a lighter shade of the paint reads as a plain wall
    this.wallMat.color.copy(C.paint).multiplyScalar(0.9);
  }

  /**
   * Builds the bike for these dimensions, in place of the one before. That one is freed only at the next rebuild: freed
   * before the new one is drawn, it takes the graphics card's programs with it, and every slider step compiles them again.
   */
  rebuild(spec: BikeSpec): void {
    this.before?.dispose();
    this.before = this.model;
    if (this.model) {
      this.root.remove(this.model.bike);
      this.scene.remove(this.model.standG, this.model.hookG);
    }
    if (this.wall) {
      this.scene.remove(this.wall);
      this.wall.geometry.dispose();
    }
    this.wall = undefined;
    const m = new BikeModel(spec, this.standMat);
    this.model = m;
    this.specKey = JSON.stringify(spec);
    this.root.add(m.bike);
    this.scene.add(m.standG, m.hookG);
    this.derTarget = m.derZ;
    this.moved.clear();
    this.contours = new Contours(m);
  }

  /** Frees the bike and the view's own geometry and materials. */
  dispose(): void {
    this.before?.dispose();
    this.before = null;
    if (this.model) {
      this.root.remove(this.model.bike);
      this.model.dispose();
      this.model = null;
    }
    this.wall?.geometry.dispose();
    for (const o of [this.ghostRing, this.plumb, this.gapBar]) o.geometry.dispose();
    for (const c of this.arrow.children) (c as T.Mesh).geometry.dispose();
    for (const mt of [this.standMat, this.wallMat, this.ghostMat, this.arrowMat, this.grid.material as T.Material]) mt.dispose();
    this.grid.geometry.dispose();
  }

  /** What a clip needs to know about this view's bike, for a card with these focus nodes. */
  animCtx(focus: string[]): AnimCtx {
    const m = this.model!;
    return {
      spec: m.spec,
      focus,
      poseBefore: this.poseBefore,
      pose: this.poseAfter,
      zOf: (i) => m.zOf(i),
      centerOf: (p) => {
        const part = m.parts.get(p);
        return part ? [part.center.x, part.center.y, part.center.z] : undefined;
      },
      barrel: this.barrels,
      route: m.cableRoute,
    };
  }

  /** The camera's shape for a view of this size. */
  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.fov = fovFor(aspect);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Applies one frame of the playing clip (or {} without one) to everything that moves, dt seconds after the last.
   * `held`: a clip held for pictures (holdClip): the derailleur jumps to its place and crank, wheels, sprockets and
   * pulleys stand at their start angle. `exploring`: the user explores, so no clip marks, colours, arrows or outlines.
   * Call `camStep` and `colourParts` after it.
   */
  step(fr: Frame, dt: number, o: { held: boolean; exploring: boolean }): void {
    const m = this.model!;
    // pose, then everything that moves on the bike
    this.applyPose(fr, dt);
    // A held clip (holdClip) is the same picture on every run: the derailleur sits where the frame
    // puts it, and the crank, the wheels, the sprockets and the pulleys stand at their start angle
    // instead of keeping what the cards before turned them to.
    const follow = o.held ? 1 : 1 - Math.exp(-dt * 7);
    if (fr.derZ !== undefined) this.derTarget = fr.derZ;
    else if (this.restZ !== undefined) this.derTarget = this.restZ;
    const derZ = m.derZ + (this.derTarget - m.derZ) * follow;
    this.gapNow += ((fr.gap ?? GAP_OK) - this.gapNow) * follow;
    const crank = fr.crankSpeed ?? 0;
    if (o.held) {
      this.crankAngle = 0;
      this.wheelAngle.rear_wheel = this.wheelAngle.front_wheel = 0;
      m.restSpin();
    } else {
      this.crankAngle += crank * dt;
      // a freewheel: the rear wheel only turns with the pedals going forward
      this.wheelAngle.rear_wheel += wheelStep(Math.max(0, crank) * m.spec.rc / m.rAtZ(derZ) + (fr.wheelSpeed?.rear_wheel ?? 0), dt);
      this.wheelAngle.front_wheel += wheelStep(fr.wheelSpeed?.front_wheel ?? 0, dt);
    }
    m.chainShift = -this.crankAngle * m.spec.rc;
    m.setDer(derZ, this.gapNow);
    m.setCrank(-this.crankAngle);
    m.rearHub.rotation.z = -this.wheelAngle.rear_wheel;
    m.frontHub.rotation.z = -this.wheelAngle.front_wheel;
    for (const [id, t] of m.turns) t.spin.rotation.y = fr.turns?.[turnKey(id, this.barrels)] ?? fr.turns?.[id] ?? 0;
    const lever = m.parts.get('stand_clamp')?.group.userData.lever as T.Object3D | undefined;
    if (lever) lever.rotation.z = fr.lever ?? 0;
    this.applyMoves(fr);
    this.contours?.update(o.exploring ? undefined : fr.contour, dt, this.COL.contour);

    this.placeGhost(o.exploring ? undefined : fr.ghost);
    this.placeArrow(o.exploring ? undefined : fr.arrow);
  }

  /** The turn arrow's pulse at time `now` (s). */
  pulseArrow(now: number): void {
    if (!this.arrow.visible) return;
    this.arrowMat.color.copy(this.COL.kind);
    this.arrowMat.opacity = 0.7 + 0.3 * Math.sin(now * 4);
  }

  // ------------------------------------------------------------------ camera

  /** Flies the camera to a view pose (instantly with `instant` or reduced motion). */
  goCam(vp: ViewPose | undefined, instant: boolean): void {
    if (!vp) return;
    this.camVp = vp;
    if (instant || reduceMotion()) {
      this.tw = { p0: this.camera.position.clone(), t0: this.look.clone(), vp, k: 1, dur: 1 };
      return;
    }
    this.tw = { p0: this.camera.position.clone(), t0: this.look.clone(), vp, k: 0, dur: 1.5 };
  }

  /** Where a view pose puts the camera and what it looks at, in world space (a pose with `fit` frames its points). */
  camDest(vp0: ViewPose): { p: T.Vector3; t: T.Vector3 } {
    const vp = vp0.fit ? fitPose(vp0, vp0.fit, Math.tan((this.camera.fov * Math.PI) / 360), this.camera.aspect) : vp0;
    const p = new T.Vector3(...vp.p);
    const t = new T.Vector3(...vp.t);
    if (vp.space === 'bike') {
      this.root.localToWorld(p);
      this.root.localToWorld(t);
    }
    return { p, t };
  }

  /**
   * Moves the camera one frame: a clip's Frame.cam if it has one, else the flight to the card's view. `user`: the
   * user turns the camera (explore, or a drag on a card); the caller has updated the controls and `look` follows their target.
   */
  camStep(fr: Frame, dt: number, o: { held: boolean; user: T.Vector3 | null }): void {
    const cam = this.camera;
    if (o.user) {
      this.look.copy(o.user);
    } else if (fr.cam) {
      // a clip moves the camera (bike space): followed smoothly, so its start and the jump of a replay ease in
      const p = this.root.localToWorld(new T.Vector3(...fr.cam.p));
      const tt = this.root.localToWorld(new T.Vector3(...fr.cam.t));
      const k = reduceMotion() || o.held ? 1 : 1 - Math.exp(-dt * 5);
      cam.position.lerp(p, k);
      this.look.lerp(tt, k);
      cam.lookAt(this.look);
      this.clipCam = true;
    } else if (this.tw) {
      if (this.clipCam) {
        // the clip that moved the camera has ended: back to the card's view from where the camera is
        this.clipCam = false;
        this.tw = { p0: cam.position.clone(), t0: this.look.clone(), vp: this.tw.vp, k: 0, dur: 1.2 };
      }
      const d = this.camDest(this.tw.vp);
      if (this.tw.k < 1) {
        this.tw.k = Math.min(1, this.tw.k + dt / this.tw.dur);
        const e = ease(this.tw.k);
        cam.position.lerpVectors(this.tw.p0, d.p, e);
        cam.position.y += flightLift(this.tw.p0.distanceTo(d.p), e);
        this.look.lerpVectors(this.tw.t0, d.t, e);
      } else {
        cam.position.copy(d.p);
        this.look.copy(d.t);
      }
      cam.lookAt(this.look);
    } else cam.lookAt(this.look);
  }

  // ------------------------------------------------------------------ pose, wall, moved parts

  /**
   * How the bike is held now: a clip's Frame.pose while it plays; when it stops, the bike eases back to
   * the card's pose from where it is. A part the pose fades out (PARK_HIDES) loses its tag too.
   */
  private applyPose(fr: Frame, dt: number): void {
    const m = this.model!;
    let vals: PoseVals;
    let shown: Pose;
    if (fr.pose) {
      vals = mixPose(poseVals(fr.pose.from, m.spec), poseVals(fr.pose.to, m.spec), fr.pose.k);
      shown = fr.pose.k < 0.5 ? fr.pose.from : fr.pose.to;
    } else {
      if (this.clipPosed) {
        // the clip that held the bike has stopped: ease back to the card's pose from where the bike is
        this.poseFrom = { ...this.poseNow };
        this.poseK = reduceMotion() ? 1 : 0;
      }
      this.poseK = Math.min(1, this.poseK + dt / 1.4);
      vals = mixPose(this.poseFrom, poseVals(this.poseTo, m.spec), ease(this.poseK));
      shown = this.poseK < 0.5 ? this.posePrev : this.poseTo;
    }
    this.clipPosed = !!fr.pose;
    this.poseNow = vals;
    this.placeWall(vals.wall);
    m.setSteer(vals.steer);
    for (const id of PARK_HIDES) {
      const p = m.parts.get(id);
      if (p) p.fade = 1 - vals.wall;
    }
    this.holder.position.set(vals.hx, vals.hy, 0);
    this.holder.rotation.set(0, 0, vals.hrz);
    this.root.position.set(vals.rx, vals.ry, vals.rz);
    this.root.rotation.set(vals.rrx, 0, 0);
    this.scene.updateMatrixWorld(true);
    this.standVis += ((this.frameGone ? 0 : 1) - this.standVis) * (1 - Math.exp(-dt * 6));
    const standOn = this.standVis > 0.01;
    this.standMat.opacity = this.standVis;
    this.standMat.transparent = this.standVis < 0.999;
    this.standMat.depthWrite = this.standVis > 0.98;
    m.standG.visible = shown === 'stand' && standOn;
    m.hookG.visible = shown === 'hung' && standOn;
    if (m.hookG.visible) {
      const at = this.root.localToWorld(m.hookPoint);
      const hook = m.hookG.getObjectByName('hook')!;
      hook.position.set(at.x, at.y + 0.05, at.z);
      seg(m.rope, new T.Vector3(at.x, at.y + 0.1, at.z), new T.Vector3(at.x, at.y + 3, at.z));
    }
  }

  /** The parked bike's wall, drawn as much as the pose says (0..1); built for this model the first time it is needed. */
  private placeWall(k: number): void {
    if (k > 0.001 && this.wall === undefined) {
      const line = wallFor(this.model!);
      this.wall = line ? buildWall(this.model!, line, this.wallMat) : null;
      if (this.wall) this.scene.add(this.wall);
    }
    if (!this.wall) return;
    this.wall.visible = k > 0.01;
    this.wallMat.opacity = k;
    this.wallMat.depthWrite = k > 0.98;
  }

  /** Frame.moves: the listed part groups moved, turned, scaled, faded; parts no longer listed go back where they rest. */
  private applyMoves(fr: Frame): void {
    const m = this.model!;
    const now = new Set((fr.moves ?? []).flatMap((nm) => nm.parts));
    for (const id of this.moved) {
      if (now.has(id)) continue;
      const p = m.parts.get(id);
      if (p) {
        p.group.position.copy(p.basePos);
        p.group.rotation.set(0, 0, 0);
        p.group.scale.set(1, 1, 1);
        p.fade = 1;
      }
    }
    this.moved = now;
    for (const nm of fr.moves ?? []) {
      for (const id of nm.parts) {
        const p = m.parts.get(id);
        if (!p) continue;
        // rotate and scale about the centre of the part (or the motion's pivot), then move
        placeMoved(nm, p.basePos, p.center, p.group.position, p.group.quaternion);
        p.group.scale.setScalar(nm.scale);
        p.fade = nm.fade;
      }
    }
  }

  // ------------------------------------------------------------------ colours

  /**
   * Eases every part's opacity and highlight towards its targets (visT, hotT, set by the stage's focus) and colours
   * it: the highlight colour, or a clip's good or bad colour (not while exploring).
   */
  colourParts(fr: Frame, dt: number, exploring: boolean): void {
    const m = this.model!;
    const f = 1 - Math.exp(-dt * 6);
    const COL = this.COL;
    const frameCol = m.spec.colour ? this.frameCol.set(m.spec.colour) : null;
    const coloured = exploring ? undefined : colouredParts(fr, this.barrels);
    // while a part is highlighted, the others step back a little
    let anyHot = 0;
    for (const p of m.parts.values()) anyHot = Math.max(anyHot, p.hot);
    for (const p of m.parts.values()) {
      let hotT = p.hotT;
      let hotCol = COL.kind;
      const c = coloured?.get(p.id);
      if (c) {
        hotT = 1;
        hotCol = c === 'bad' ? COL.bad : COL.kind;
      }
      p.vis += (p.visT - p.vis) * f;
      p.hot += (hotT - p.hot) * f;
      const op = p.vis * p.fade;
      p.group.visible = op > 0.01;
      for (const mat of p.mats) {
        mat.opacity = op;
        mat.depthWrite = op > 0.98;
        restColour(p.id, mat, COL, frameCol, this.tmpCol);
        if (mat.userData.dark) {
          // tyres and housings never light up
          mat.color.copy(this.tmpCol);
          continue;
        }
        this.tmpCol.multiplyScalar(1 - DIM * anyHot * (1 - p.hot));
        // highlighted: the highlight colour, but each piece keeps its own lighter or darker shade
        const hk = 0.62 + 0.38 * Math.min(1, mat.userData.k / 1.2);
        mat.color.copy(this.tmpCol).lerp(this.hotTmp.copy(hotCol).multiplyScalar(hk), p.hot);
        mat.emissive.copy(hotCol).multiplyScalar(p.hot * GLOW);
      }
      for (const lm of p.lines) {
        lm.opacity = op * 0.85;
        lm.visible = op > 0.05;
        lm.color.copy(COL.paint).multiplyScalar(0.45).lerp(this.hotTmp.copy(hotCol).multiplyScalar(0.38), p.hot);
      }
    }
    const frame = m.parts.get('frame');
    m.drawDecal(this.bikeName, frameCol ?? COL.paint, frame ? frame.vis : 1);
  }

  // ------------------------------------------------------------------ arrow and ghost

  /** The part an arrow on `node` sits on: the barrel the facts pick, the node's own part, or its first part on this bike. */
  private arrowPart(node: string): string | undefined {
    const m = this.model!;
    const part = turnPart(node, this.barrels);
    if (m.has(part)) return part;
    return node === 'barrel_adjuster' ? undefined : partsOf(node).find((p) => m.has(p));
  }

  private placeArrow(a: Frame['arrow']): void {
    const part = a ? this.arrowPart(a.node) : undefined;
    const key = a ? `${part}|${a.dir}|${a.axis ?? ''}` : '';
    if (key === this.arrowKey) {
      if (a && this.arrow.visible) this.poseArrow(a);
      return;
    }
    this.arrowKey = key;
    if (!a || !part) {
      this.arrow.visible = false;
      return;
    }
    // a screw's arrow is small; on a part without its own axis it rings the part
    const r = !this.model!.turns.get(part) ? 0.05 : a.node === 'barrel_adjuster' ? 0.04 : 0.03;
    this.arrow.children.slice().forEach((c) => {
      this.arrow.remove(c);
      (c as T.Mesh).geometry.dispose();
    });
    const arc = new T.Mesh(new T.TorusGeometry(r, r * 0.16, 8, 32, Math.PI * 1.5), this.arrowMat);
    const cone = new T.Mesh(new T.ConeGeometry(r * 0.4, r * 0.8, 12), this.arrowMat);
    cone.position.set(0, -r, 0);
    cone.rotation.z = -HP;
    arc.renderOrder = cone.renderOrder = 10;
    this.arrow.add(arc, cone);
    this.arrow.visible = true;
    this.poseArrow(a);
  }

  /**
   * Puts the turn arrow on its screw, which may move with the derailleur's body. The ring sits
   * just off the head and turns counterclockwise about its normal; the normal points into the
   * thread when screwing in, so seen from the head it turns clockwise. On a part without its own axis the ring sits
   * at the part's centre, a little out along the arrow's axis, and turns about that axis the same way.
   */
  private poseArrow(a: NonNullable<Frame['arrow']>): void {
    const id = this.arrowPart(a.node);
    const m = this.model;
    if (!id || !m) return;
    const turn = m.turns.get(id);
    const orient = turn?.spin.parent;
    this.root.updateMatrixWorld(true);
    if (!turn || !orient) {
      const p = m.parts.get(id);
      if (!p) return;
      const at = this.root.worldToLocal(p.group.parent ? p.group.parent.localToWorld(p.center.clone()) : p.center.clone());
      const ax = new T.Vector3(...(a.axis ?? [0, 0, 1])).normalize();
      this.arrow.position.copy(at).addScaledVector(ax, 0.03);
      this.arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), a.dir > 0 ? ax : ax.negate());
      return;
    }
    const head = orient.localToWorld(new T.Vector3(0, -(turn.len / 2 + 0.014), 0));
    const tip = orient.localToWorld(new T.Vector3(0, 1, 0));
    const base = orient.localToWorld(new T.Vector3(0, 0, 0));
    this.root.worldToLocal(head);
    this.root.worldToLocal(tip);
    this.root.worldToLocal(base);
    const ax = tip.sub(base).normalize();
    this.arrow.position.copy(head);
    this.arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), a.dir > 0 ? ax : ax.negate());
  }

  private placeGhost(g: Frame['ghost']): void {
    const m = this.model!;
    this.ghost.visible = !!g && !!m.cage;
    if (!this.ghost.visible || !g) return;
    this.ghostMat.color.copy(this.COL.kind);
    if (g.kind === 'align') {
      const L = m.layout(g.z, GAP_OK);
      this.ghostRing.visible = this.plumb.visible = true;
      this.gapBar.visible = false;
      this.ghostRing.position.set(L.gx, L.gy, g.z);
      // a line in the sprocket's plane from the axle to where the pulley belongs
      seg(this.plumb, new T.Vector3(m.spec.rx, m.spec.huby, g.z), new T.Vector3(L.gx, L.gy, g.z));
    } else {
      // the gap itself, between the largest sprocket and the upper pulley, beside them
      const B = m.spec;
      const n = B.n;
      const L = m.layout(B.zs[n - 1], this.gapNow);
      const d = Math.hypot(L.gx - B.rx, L.gy - B.huby) || 1;
      const ux = (L.gx - B.rx) / d;
      const uy = (L.gy - B.huby) / d;
      const r0 = B.rs[n - 1] + 0.0025;
      const r1 = Math.max(r0 + 0.002, d - RP - 0.003);
      const z = B.zs[n - 1] + 0.02;
      this.ghostRing.visible = this.plumb.visible = false;
      this.gapBar.visible = true;
      seg(this.gapBar, new T.Vector3(B.rx + ux * r0, B.huby + uy * r0, z), new T.Vector3(B.rx + ux * r1, B.huby + uy * r1, z));
    }
  }
}
