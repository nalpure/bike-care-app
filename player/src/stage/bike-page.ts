// The bike page's 3D view (Stage.bikePage): the whole bike or one of its systems, with camera flights between them, the
// geometry measures drawn over the picture, the numbered dots of a question, the service mark on the chain, and the
// fingers (what they do to the camera: hand.ts). ThreeStage owns it and hands it the frames while the page is open; the scene is the same ViewScene the cards
// use, and `leave` puts back everything a card needs. What each look shows is data in looks.ts, the measures in measures.ts.

import * as T from 'three';
import { h } from '../dom.js';
import type { BikeSpec, V3 } from './bike.js';
import { shownPoints } from './framing.js';
import { Hand } from './hand.js';
import { apart, chainMark, lookOf, spotPoint, systemOf, type Look } from './looks.js';
import { measureOn, type Measure } from './measures.js';
import { poseVals } from './pose.js';
import { sketchOf } from './sketch.js';
import type { BikeScene } from './types.js';
import { fovFor, reduceMotion, type ViewScene } from './view.js';
import { fitPose } from './views.js';

const FLIGHT = 0.9; // s
const GLIDE = 0.55; // s, from one measure to the next
/** the touch area of a dot (px); two dots are never closer */
const FINGER = 44;
/** a finger that moved further (px) turns the bike, it does not tap */
const TAP = 8;
/** a sideways swipe over the geometry (px) */
const SWIPE = 36;
/** a finger that rested this long before it lifts (ms) does not leave the bike turning */
const RESTED = 60;
/** seconds: a step so long that everything has arrived */
const LONG = 10;

const rad = T.MathUtils.degToRad;
const tanOf = (fov: number) => Math.tan(rad(fov / 2));
/** slow, fast, slow */
const ease = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** how much of the way to a goal is made in dt seconds; all of it with reduced motion */
const approach = (rate: number, dt: number) => (reduceMotion() ? 1 : 1 - Math.exp(-rate * dt));

/**
 * Where the camera is: the direction from the target to it, half the height the picture shows at the target, the target
 * and the lens. Eased apart, so a flight that also changes the lens does not swoop: the distance follows from the others.
 */
interface Shot { dir: T.Vector3; half: number; target: T.Vector3; fov: number }

type P2 = [number, number];

/** What the page needs of the stage. */
export interface PageStage {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  view: ViewScene;
  /** makes the drawing as large as the element now is */
  resize(): void;
  draw(): void;
}

function svg(tag: string, cls: string): SVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  e.setAttribute('class', cls);
  return e;
}

export class BikePage {
  /** the page is open */
  on = false;
  private scene: BikeScene = { look: null };
  private look!: Look;

  // camera
  private from: Shot | null = null;
  private to!: Shot;
  private now!: Shot;
  /** how far the flight is (0 to 1) */
  private k = 1;
  /** what the next frame does with a new goal: jump there (the page just opened) or fly */
  private move: 'jump' | 'fly' | null = null;
  private size: P2 = [0, 0];
  /** the framed points of the bike as built, by look */
  private points = new Map<string, V3[]>();
  /** the sway fades in and out, so a new look never starts with a jerk */
  private swayK = 0;
  private time = 0;

  // the fingers: where each one on the bike is now (px on the screen), by pointer id
  private fingers = new Map<number, P2>();
  /** the touch since its first finger came down: where that was, when a finger last moved, and whether it can still be a tap or a swipe */
  private touch = { x: 0, y: 0, lastT: 0, moved: false, pinched: false };
  private hand = new Hand();

  // drawn over the picture
  private overlay = h('div.pageover');
  /** the bike as lines while a slider moves (sketch.ts): its svg, the bike it shows, and how much of it is in sight */
  private sketch = svg('svg', 'sketch');
  private sketchPath = svg('path', 'bike');
  /** real circles: an arc path whose rounded radius is a hair too large shifts by several px */
  private sketchCircles: SVGElement[] = [];
  private sketched: BikeSpec | null = null;
  private sketchK = 0;
  private lines = svg('svg', 'measure');
  private help = svg('path', 'help');
  private arc = svg('path', 'arc');
  private under = svg('path', 'under');
  private line = svg('path', 'mline');
  private label = svg('text', 'mlabel');
  private measure: string | undefined;
  private alpha = 0;
  /** the line as last drawn, and the one it glides from (bike space); the label the same (px) */
  private drawn: { a: P2; b: P2; label: P2 } | null = null;
  private old: { a: P2; b: P2; label: P2 } | null = null;
  private glide = 1;
  private dots: HTMLElement[] = [];
  private dotsKey = '';
  private mark = h('button.chainmark', { type: 'button', hidden: true, 'data-test': 'chain-mark', onclick: () => this.scene.onMark?.() }, h('i'));
  private markAt: V3 | null = null;

  constructor(private st: PageStage) {
    this.lines.setAttribute('aria-hidden', 'true');
    this.lines.append(this.help, this.arc, this.under, this.line, this.label);
    this.sketch.setAttribute('aria-hidden', 'true');
    this.sketch.append(this.sketchPath);
    this.overlay.append(this.sketch, this.lines, this.mark);
    const c = st.canvas;
    c.addEventListener('pointerdown', this.down);
    c.addEventListener('pointermove', this.dragged);
    c.addEventListener('pointerup', this.up);
    c.addEventListener('pointercancel', this.up);
    c.addEventListener('lostpointercapture', this.up);
    c.addEventListener('wheel', this.wheel, { passive: false });
  }

  // ------------------------------------------------------------------ what to show

  /**
   * Shows a scene. Called again on every redraw of the page: only what differs from the scene before moves.
   * `rebuild`: makes the bike anew when its facts changed; parts keep how much of them is drawn. While a slider moves the
   * bike is not built: the sketch of `spec` stands in for it, and the bike comes back in its new shape when the finger lifts.
   */
  show(scene: BikeScene, spec: BikeSpec, rebuild: (() => void) | null): void {
    const v = this.st.view;
    const opening = !this.on;
    if (opening) this.enter();
    if (scene.sliding) {
      this.sketched = spec;
      rebuild = null;
    }
    if (rebuild) {
      const vis = new Map([...v.model!.parts.values()].map((p) => [p.id, p.vis]));
      rebuild();
      for (const p of v.model!.parts.values()) p.vis = vis.get(p.id) ?? 0;
      this.points.clear();
      this.markAt = null;
    }
    const goal = (s: BikeScene) => JSON.stringify([s.look, s.spots ?? null]);
    const moved = goal(scene) !== goal(this.scene);
    const letGo = !!this.scene.sliding && !scene.sliding;
    const typed = !!rebuild && scene.look === 'geometry';
    if (scene.look === 'geometry' && scene.measure && (scene.measure !== this.measure || typed)) {
      // the line glides on from where it is; a line that is not in sight starts in its place
      this.old = this.alpha > 0.05 && !reduceMotion() && !scene.sliding ? this.drawn : null;
      this.glide = this.old ? 0 : 1;
      this.measure = scene.measure;
    }
    this.scene = scene;
    v.bikeName = scene.name ?? '';
    this.look = lookOf(scene.look, !!scene.spots?.answers.length, v.model!.spec);
    for (const p of v.model!.parts.values()) {
      p.visT = scene.sliding ? 0 : this.look.opacity(p.id);
      p.hotT = 0;
      if (opening) p.vis = p.visT;
    }
    if (opening) this.move = 'jump';
    else if (moved || letGo || rebuild) {
      if (this.move !== 'jump') this.move = 'fly';
      if (moved) this.hand.goHome();
    }
    this.placeDots();
    this.mark.setAttribute('aria-label', scene.mark === 'due' ? 'Service due' : 'Service soon');
    this.mark.classList.toggle('due', scene.mark === 'due');
  }

  private enter(): void {
    const { el, canvas, view: v } = this.st;
    this.on = true;
    el.classList.add('onpage');
    el.append(this.overlay);
    // every finger on the bike is ours: the list under it scrolls by itself
    canvas.style.touchAction = 'none';
    v.grid.visible = false;
    v.restZ = undefined;
    v.standVis = 1;
    v.frameGone = false;
    v.poseTo = v.posePrev = v.poseBefore = v.poseAfter = 'ground';
    v.poseFrom = poseVals('ground', v.model!.spec);
    v.poseK = 1;
    v.tw = null;
    v.camVp = null;
    this.size = [0, 0];
    this.points.clear();
    this.markAt = null;
    this.from = null;
    this.k = 1;
    this.fingers.clear();
    this.hand = new Hand();
    this.swayK = this.time = this.alpha = 0;
    this.measure = undefined;
    this.drawn = this.old = null;
    this.sketchK = 0;
    this.hideLines();
    this.drawSketch(0);
  }

  /** Closes the page: the camera gets the cards' lens back, at the distance that shows the bike as large as now. */
  leave(): void {
    if (!this.on) return;
    const { el, view: v } = this.st;
    this.on = false;
    this.fingers.clear();
    this.scene = { look: null };
    el.classList.remove('onpage');
    this.overlay.remove();
    this.clearDots();
    v.grid.visible = true;
    const cam = v.camera;
    cam.near = 0.05;
    cam.far = 60;
    cam.zoom = 1;
    v.setAspect(cam.aspect);
    if (!this.now) return;
    v.look.copy(this.target());
    const dir = cam.position.clone().sub(v.look).normalize();
    cam.position.copy(v.look).addScaledVector(dir, this.now.half / this.hand.zoom / tanOf(fovFor(cam.aspect)));
    cam.lookAt(v.look);
  }

  // ------------------------------------------------------------------ per frame

  tick(dt: number): void {
    const { el, view: v } = this.st;
    // the page changes its height while the bike is drawn: a stale size would squash the picture
    const [w, hgt] = [el.clientWidth, el.clientHeight];
    const sized = w !== this.size[0] || hgt !== this.size[1];
    if (sized) {
      this.size = [w, hgt];
      this.st.resize();
    }
    this.time += dt;
    v.step({}, dt, { held: false, exploring: false });
    v.colourParts({}, reduceMotion() ? LONG : dt, false);
    if (sized || this.move) this.aim();
    this.fly(dt);
    this.placeCamera(dt);
    this.st.draw();
    this.drawSketch(dt);
    this.drawMeasure(dt);
    this.showDots();
    this.showMark();
  }

  /** A new goal for the camera; a mere change of size goes on with the flight there is. */
  private aim(): void {
    this.to = this.shot();
    if (this.move === 'jump' || (this.move && reduceMotion())) {
      this.from = null;
      this.k = 1;
    } else if (this.move === 'fly') {
      this.from = this.now;
      this.k = 0;
    }
    this.move = null;
  }

  /** The camera that frames the look in the picture's size now. */
  private shot(): Shot {
    const l = this.look;
    const [w, hgt] = this.size;
    const yaw = rad(l.yaw);
    const pitch = rad(l.pitch);
    const dir = new T.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // The whole bike stays below what the page lays over the top of the picture (--stage-top, px): it is fitted into
    // the rest, and the picture is moved down by half of the strip.
    const top = l.lead ? 0 : Math.min(hgt / 2, parseFloat(getComputedStyle(this.st.el).getPropertyValue('--stage-top')) || 0);
    const rest = (hgt - top) / hgt;
    const tan = tanOf(l.fov);
    const f = fitPose({ p: dir.toArray(), t: [0, 0, 0], space: 'bike' }, this.framed(l), tan * rest, w / hgt / rest, l.margin);
    const target = new T.Vector3(...f.t);
    const half = new T.Vector3(...f.p).distanceTo(target) * tan;
    target.y += half * (top / hgt);
    return { dir, half, target, fov: l.fov };
  }

  private framed(l: Look): V3[] {
    const m = this.st.view.model!;
    const ids = l.lead ?? [...m.parts.keys()].filter((id) => id !== 'stand_clamp');
    const key = ids.join();
    let pts = this.points.get(key);
    if (!pts) this.points.set(key, (pts = shownPoints(m, new Set(ids))));
    return pts;
  }

  private fly(dt: number): void {
    if (!this.from) {
      this.now = this.to;
      return;
    }
    this.k = Math.min(1, this.k + dt / FLIGHT);
    const e = ease(this.k);
    const { from, to } = this;
    this.now = {
      dir: from.dir.clone().lerp(to.dir, e).normalize(),
      half: mix(from.half, to.half, e),
      target: from.target.clone().lerp(to.target, e),
      fov: mix(from.fov, to.fov, e),
    };
    if (this.k === 1) this.from = null;
  }

  /** What the camera looks at now: the look's target, moved by the fingers. */
  private target(): T.Vector3 {
    return this.now.target.clone().addScaledVector(this.hand.shift(), this.now.half);
  }

  private placeCamera(dt: number): void {
    const { hand } = this;
    const still = reduceMotion();
    hand.step(dt, { held: this.fingers.size > 0, still, flat: this.scene.look === 'geometry' });
    // a bike the user has turned or zoomed holds still
    this.swayK += ((this.look.sways && !still && !hand.used ? 1 : 0) - this.swayK) * approach(3, dt);
    const sway = Math.sin(this.time / 3.2) * 0.16 * this.swayK;

    const { dir, half, fov } = this.now;
    const target = this.target();
    const cam = this.st.view.camera;
    const dist = half / tanOf(fov);
    cam.aspect = this.size[0] / this.size[1];
    cam.fov = fov;
    cam.zoom = hand.zoom;
    cam.near = Math.max(0.05, dist - 5);
    cam.far = dist + 8;
    cam.updateProjectionMatrix();
    cam.position.copy(target).addScaledVector(hand.dir(dir, sway), dist);
    cam.lookAt(target);
    cam.updateMatrixWorld();
  }

  /** Where a point of the bike is in the picture (px). */
  private px(x: number, y: number, z = 0): P2 {
    const v = this.st.view;
    const p = v.root.localToWorld(new T.Vector3(x, y, z)).project(v.camera);
    return [((p.x + 1) / 2) * this.size[0], ((1 - p.y) / 2) * this.size[1]];
  }

  // ------------------------------------------------------------------ the sketch

  /** The bike as lines: there while a slider moves, then it fades as the bike comes back. */
  private drawSketch(dt: number): void {
    this.sketchK += ((this.scene.sliding ? 1 : 0) - this.sketchK) * approach(9, dt);
    const B = this.sketched;
    const on = !!B && this.sketchK > 0.01;
    this.sketch.style.visibility = on ? 'visible' : 'hidden';
    if (!on) return;
    this.sketch.style.opacity = this.sketchK.toFixed(3);
    const { lines, circles } = sketchOf(B);
    const at = ([x, y]: P2) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    this.sketchPath.setAttribute('d', lines.map((l) => `M${l.points.map((p) => at(this.px(...p))).join('L')}`).join(''));
    while (this.sketchCircles.length < circles.length) {
      const c = svg('circle', 'round');
      this.sketchCircles.push(c);
      this.sketch.append(c);
    }
    circles.forEach(({ at: [x, y], r }, i) => {
      const [mid, edge] = [this.px(x, y), this.px(x + r, y)];
      const c = this.sketchCircles[i];
      c.setAttribute('cx', mid[0].toFixed(2));
      c.setAttribute('cy', mid[1].toFixed(2));
      c.setAttribute('r', Math.hypot(edge[0] - mid[0], edge[1] - mid[1]).toFixed(2));
    });
  }

  // ------------------------------------------------------------------ measures

  private hideLines(): void {
    this.lines.style.opacity = '0';
    this.lines.style.visibility = 'hidden';
  }

  /** The measure over the picture, once the camera is nearly there; it fades out when the page turns to something else. */
  private drawMeasure(dt: number): void {
    // nearly there: the lens is flat; so the line stays while a new number only moves the camera a little
    const wanted = this.scene.look === 'geometry' && !!this.scene.measure && this.now.fov < this.look.fov + 0.3;
    this.alpha += ((wanted ? 1 : 0) - this.alpha) * approach(9, dt);
    const m = this.measure ? measureOn(this.scene.sliding ? this.sketched! : this.st.view.model!.spec, this.measure) : undefined;
    if (!m || this.alpha < 0.01) {
      this.hideLines();
      return;
    }
    this.lines.style.visibility = 'visible';
    this.lines.style.opacity = this.alpha.toFixed(3);
    this.glide = Math.min(1, this.glide + dt / GLIDE);
    const e = this.old ? ease(this.glide) : 1;
    const from = this.old;
    const between = (p: P2, q: P2): P2 => [mix(p[0], q[0], e), mix(p[1], q[1], e)];
    const a = from ? between(from.a, m.a) : m.a;
    const b = from ? between(from.b, m.b) : m.b;

    const at = ([x, y]: P2) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    const to = (p: P2, q: P2) => `M${at(p)}L${at(q)}`;
    const A = this.px(...a);
    const B = this.px(...b);
    const long = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    // across the line, 7 px to each side: its end caps
    const [cx, cy] = [(-(B[1] - A[1]) / long) * 7, ((B[0] - A[0]) / long) * 7];
    const cap = ([x, y]: P2) => to([x - cx, y - cy], [x + cx, y + cy]);
    this.under.setAttribute('d', to(A, B));
    this.line.setAttribute('d', to(A, B) + (m.arc ? '' : cap(A) + cap(B)));
    this.help.setAttribute('d', m.helpers.map(([p, q]) => to(this.px(...p), this.px(...q))).join(''));
    this.help.style.opacity = String(e);
    this.arc.setAttribute('d', m.arc ? `M${this.arcPoints(m, e).map(at).join('L')}` : '');

    const say = this.scene.measureText ?? '';
    if (this.label.textContent !== say) this.label.textContent = say;
    const place = this.labelPlace(m);
    const label = from ? between(from.label, place) : place;
    this.label.setAttribute('x', label[0].toFixed(1));
    this.label.setAttribute('y', label[1].toFixed(1));
    this.drawn = { a, b, label };
  }

  /** The arc of an angle, as far as `e` (0 to 1) of it. */
  private arcPoints(m: Measure, e: number): P2[] {
    const { from, to, r } = m.arc!;
    return Array.from({ length: 25 }, (_, i) => {
      const t = mix(from, to, (i / 24) * e);
      return this.px(m.a[0] + r * Math.cos(t), m.a[1] + r * Math.sin(t));
    });
  }

  /** The middle of the label: outside an angle's arc, else beside the line (above it, or to its right), never on it. */
  private labelPlace(m: Measure): P2 {
    const wide = (this.label as SVGTextElement).getComputedTextLength() / 2;
    let x: number;
    let y: number;
    if (m.arc) {
      const t = (m.arc.from + m.arc.to) / 2;
      const r = m.arc.r + 0.24;
      [x, y] = this.px(m.a[0] + r * Math.cos(t), m.a[1] + r * Math.sin(t));
    } else {
      const [A, B] = [this.px(...m.a), this.px(...m.b)];
      const l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      // across the line, on its upper right side
      let [nx, ny] = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l];
      if (nx - ny < 0) [nx, ny] = [-nx, -ny];
      const off = Math.abs(nx) * wide + Math.abs(ny) * 9 + 12;
      [x, y] = [(A[0] + B[0]) / 2 + nx * off, (A[1] + B[1]) / 2 + ny * off];
    }
    const [w, hgt] = this.size;
    return [Math.max(wide + 8, Math.min(w - wide - 8, x)), Math.max(16, Math.min(hgt - 16, y))];
  }

  // ------------------------------------------------------------------ dots and mark

  /** One numbered button per answer, in the order of the answers; made anew only when these change. */
  private placeDots(): void {
    const s = this.scene.spots;
    const key = s ? JSON.stringify([s.fact, s.answers]) : '';
    if (key === this.dotsKey) return;
    this.clearDots();
    this.dotsKey = key;
    this.dots = (s?.answers ?? []).map((answer, i) =>
      h('button.spot', { type: 'button', hidden: true, 'data-spot': answer, onclick: () => this.scene.onSpot?.(answer) }, h('i', String(i + 1))));
    this.overlay.append(...this.dots);
  }

  private clearDots(): void {
    for (const d of this.dots) d.remove();
    this.dots = [];
    this.dotsKey = '';
  }

  private showDots(): void {
    if (!this.dots.length) return;
    const shown = this.k > 0.8;
    const m = this.st.view.model!;
    const at = shown ? apart(this.scene.spots!.answers.map((a) => this.px(...spotPoint(m, a))), FINGER) : [];
    this.dots.forEach((d, i) => {
      d.hidden = !shown;
      if (shown) this.put(d, at[i]);
    });
  }

  private put(e: HTMLElement, [x, y]: P2): void {
    e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  private showMark(): void {
    const m = this.st.view.model!;
    const shown = !!this.scene.mark && this.scene.look === null && !this.dots.length && m.has('chain');
    this.mark.hidden = !shown;
    if (!shown) return;
    this.markAt ??= chainMark(m);
    this.put(this.mark, this.px(...this.markAt));
  }

  // ------------------------------------------------------------------ the fingers: one turns the bike, two zoom and move it

  private down = (e: PointerEvent): void => {
    if (!this.on || e.button !== 0 || this.fingers.size === 2) return;
    if (!this.fingers.size) this.touch = { x: e.clientX, y: e.clientY, lastT: e.timeStamp, moved: false, pinched: false };
    else this.touch.pinched = true;
    this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    this.hand.hold();
    this.st.canvas.setPointerCapture(e.pointerId);
  };

  private dragged = (e: PointerEvent): void => {
    const was = this.fingers.get(e.pointerId);
    if (!was) return;
    const f = this.touch;
    const now: P2 = [e.clientX, e.clientY];
    if (this.fingers.size === 2) {
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)![1];
      const apart = (p: P2) => Math.max(FINGER / 2, Math.hypot(p[0] - other[0], p[1] - other[1]));
      const middle = (p: P2): P2 => [(p[0] + other[0]) / 2, (p[1] + other[1]) / 2];
      this.pinch(apart(now) / apart(was), middle(was), middle(now));
    } else {
      if (Math.hypot(now[0] - f.x, now[1] - f.y) > TAP) f.moved = true;
      const flat = this.scene.look === 'geometry';
      this.hand.turn(now[0] - was[0], now[1] - was[1], (e.timeStamp - f.lastT) / 1000, this.now.dir, flat);
      if (f.moved && !flat) this.scene.onTurn?.();
    }
    this.fingers.set(e.pointerId, now);
    f.lastT = e.timeStamp;
  };

  /** Zooms by `by`; what was at `from` on the screen (px) goes to `to`. */
  private pinch(by: number, from: P2, to: P2): void {
    const r = this.st.canvas.getBoundingClientRect();
    const at = ([x, y]: P2): P2 => [((x - r.left) * 2 - r.width) / r.height, 1 - ((y - r.top) * 2) / r.height];
    this.hand.pinch(by, at(from), at(to), this.now.dir, r.width / r.height);
    this.scene.onTurn?.();
  }

  /** The mouse wheel, or two fingers on a touchpad (a pinch there comes as a wheel with Ctrl, in smaller steps). */
  private wheel = (e: WheelEvent): void => {
    if (!this.on || !this.now) return;
    e.preventDefault();
    const px = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 33;
    this.hand.hold();
    this.pinch(Math.exp(-px * (e.ctrlKey ? 0.01 : 0.002)), [e.clientX, e.clientY], [e.clientX, e.clientY]);
  };

  private up = (e: PointerEvent): void => {
    if (!this.fingers.delete(e.pointerId) || this.fingers.size) return;
    const f = this.touch;
    if (f.pinched || e.timeStamp - f.lastT > RESTED) this.hand.hold();
    // the browser took the finger, or the canvas moved to a new place on the page; two fingers never tap or swipe
    if (e.type !== 'pointerup' || f.pinched) return;
    const dx = e.clientX - f.x;
    if (this.scene.look === 'geometry') {
      if (Math.abs(dx) > SWIPE) this.scene.onSwipe?.(dx < 0 ? 1 : -1);
      return;
    }
    // a miss beside a numbered dot must not leave the question
    if (f.moved || this.dots.length) return;
    const id = this.systemAt(e.clientX, e.clientY);
    if (id) this.scene.onSystem?.(id);
  };

  /** The system of the part under this point of the screen; between the spokes counts as the wheel. */
  private systemAt(x: number, y: number): string | undefined {
    const m = this.st.view.model!;
    const r = this.st.canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.st.view.camera);
    // the gear cable runs along the frame and is too thin to mean: a tap goes through it
    const hit = ray.intersectObject(m.bike, true).find(({ object: o }) => o.userData.partId !== 'shift_cable' && (m.parts.get(o.userData.partId)?.vis ?? 0) > 0.01);
    if (hit) return systemOf(hit.object.userData.partId);
    const at = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 0, 1), 0), new T.Vector3());
    const B = m.spec;
    const inWheel = at && [B.rx, B.FX].some((hub) => Math.hypot(at.x - hub, at.y - B.huby) < B.rt + 0.05);
    return inWheel ? systemOf('rear_wheel') : undefined;
  }

  /** For checks without pictures (scratch scripts): what is drawn now, in numbers. */
  state(): { look: string | null; flying: boolean; turned: number; zoom: number; fov: number; size: P2; canvas: P2; ends: { a: P2; b: P2 } | null } {
    const c = this.st.canvas;
    return {
      look: this.scene.look, flying: this.k < 1, turned: this.hand.yaw, zoom: this.hand.zoom, fov: this.st.view.camera.fov, size: this.size, canvas: [c.width, c.height],
      ends: this.drawn && this.alpha > 0.5 ? { a: this.px(...this.drawn.a), b: this.px(...this.drawn.b) } : null,
    };
  }
}
