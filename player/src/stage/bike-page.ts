// The bike page's 3D view (Stage.bikePage): the whole bike or one of its systems, with camera flights between them, the
// geometry measures drawn over the picture, the numbered dots of a question, the service mark on the chain, and the
// finger. ThreeStage owns it and hands it the frames while the page is open; the scene is the same ViewScene the cards
// use, and `leave` puts back everything a card needs. What each look shows is data in looks.ts, the measures in measures.ts.

import * as T from 'three';
import { h } from '../dom.js';
import type { V3 } from './bike.js';
import { shownPoints } from './framing.js';
import { apart, chainMark, lookOf, spotPoint, systemOf, type Look } from './looks.js';
import { measureOn, type Measure } from './measures.js';
import { poseVals } from './pose.js';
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
/** how far a drag turns the bike at most (radians) */
const TURN = 1.1;
/** seconds: a wait that is long over, or a step so long that everything has arrived */
const LONG_AGO = 10;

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

  // the finger
  private held: { x: number; y: number; lastX: number; lastT: number; moved: boolean } | null = null;
  private drag = 0;
  private dragV = 0;
  /** seconds since the finger left */
  private idle = LONG_AGO;

  // drawn over the picture
  private overlay = h('div.pageover');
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
    this.overlay.append(this.lines, this.mark);
    const c = st.canvas;
    c.addEventListener('pointerdown', this.down);
    c.addEventListener('pointermove', this.dragged);
    c.addEventListener('pointerup', this.up);
    c.addEventListener('pointercancel', this.up);
    c.addEventListener('lostpointercapture', this.up);
  }

  // ------------------------------------------------------------------ what to show

  /**
   * Shows a scene. Called again on every redraw of the page: only what differs from the scene before moves.
   * `rebuild`: makes the bike anew when its facts changed; parts keep how much of them is drawn.
   */
  show(scene: BikeScene, rebuild: (() => void) | null): void {
    const v = this.st.view;
    const opening = !this.on;
    if (opening) this.enter();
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
      p.visT = this.look.opacity(p.id);
      p.hotT = 0;
      if (opening) p.vis = p.visT;
    }
    if (opening) this.move = 'jump';
    else if (moved || letGo || (rebuild && !scene.sliding)) {
      if (this.move !== 'jump') this.move = 'fly';
      if (moved) this.idle = LONG_AGO;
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
    // up and down scrolls the page, sideways is ours
    canvas.style.touchAction = 'pan-y';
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
    this.held = null;
    this.drag = this.dragV = this.swayK = this.time = this.alpha = 0;
    this.idle = LONG_AGO;
    this.measure = undefined;
    this.drawn = this.old = null;
    this.hideLines();
  }

  /** Closes the page: the camera gets the cards' lens back, at the distance that shows the bike as large as now. */
  leave(): void {
    if (!this.on) return;
    const { el, canvas, view: v } = this.st;
    this.on = false;
    this.held = null;
    this.scene = { look: null };
    el.classList.remove('onpage');
    this.overlay.remove();
    this.clearDots();
    canvas.style.touchAction = 'none'; // as OrbitControls sets it
    v.grid.visible = true;
    const cam = v.camera;
    cam.near = 0.05;
    cam.far = 60;
    v.setAspect(cam.aspect);
    if (!this.now) return;
    const dir = cam.position.clone().sub(this.now.target).normalize();
    v.look.copy(this.now.target);
    cam.position.copy(v.look).addScaledVector(dir, this.now.half / tanOf(fovFor(cam.aspect)));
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
    v.colourParts({}, reduceMotion() ? LONG_AGO : dt, false);
    if (sized || this.move) this.aim();
    this.fly(dt);
    this.placeCamera(dt);
    this.st.draw();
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

  private placeCamera(dt: number): void {
    const flat = this.scene.look === 'geometry';
    if (!this.held) {
      // let go, the bike turns on a little, waits, and springs back
      this.idle += dt;
      if (flat || this.idle > 1.6) this.drag *= 1 - approach(flat ? 8 : 2.2, dt);
      else if (!reduceMotion()) {
        this.drag += this.dragV * dt;
        this.dragV *= Math.exp(-dt * 5);
      }
    }
    this.drag = T.MathUtils.clamp(this.drag, -TURN, TURN);
    this.swayK += ((this.look.sways && !reduceMotion() ? 1 : 0) - this.swayK) * approach(3, dt);
    const sway = Math.sin(this.time / 3.2) * 0.16 * this.swayK;

    const { dir, half, target, fov } = this.now;
    const cam = this.st.view.camera;
    const dist = half / tanOf(fov);
    cam.aspect = this.size[0] / this.size[1];
    cam.fov = fov;
    cam.near = Math.max(0.05, dist - 5);
    cam.far = dist + 8;
    cam.updateProjectionMatrix();
    cam.position.copy(target).addScaledVector(dir.clone().applyAxisAngle(new T.Vector3(0, 1, 0), this.drag + sway), dist);
    cam.lookAt(target);
    cam.updateMatrixWorld();
  }

  /** Where a point of the bike is in the picture (px). */
  private px(x: number, y: number, z = 0): P2 {
    const v = this.st.view;
    const p = v.root.localToWorld(new T.Vector3(x, y, z)).project(v.camera);
    return [((p.x + 1) / 2) * this.size[0], ((1 - p.y) / 2) * this.size[1]];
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
    const m = this.measure ? measureOn(this.st.view.model!.spec, this.measure) : undefined;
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

  // ------------------------------------------------------------------ the finger

  private down = (e: PointerEvent): void => {
    if (!this.on || !e.isPrimary || e.button !== 0) return;
    this.held = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastT: e.timeStamp, moved: false };
    this.dragV = 0;
    this.st.canvas.setPointerCapture(e.pointerId);
  };

  private dragged = (e: PointerEvent): void => {
    const f = this.held;
    if (!f || !e.isPrimary) return;
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > TAP) f.moved = true;
    const turn = -(e.clientX - f.lastX) * 0.008;
    // in 'geometry' the bike only gives a little under the finger: the measure is read from the side
    const flat = this.scene.look === 'geometry';
    this.drag += flat ? turn * 0.12 : turn;
    this.dragV = flat ? 0 : turn / Math.max(0.008, (e.timeStamp - f.lastT) / 1000);
    f.lastX = e.clientX;
    f.lastT = e.timeStamp;
  };

  private up = (e: PointerEvent): void => {
    const f = this.held;
    if (!f || !e.isPrimary) return;
    this.held = null;
    this.idle = 0;
    // the browser took the finger (a scroll), or the canvas moved to a new place on the page
    if (e.type !== 'pointerup') return;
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
  state(): { look: string | null; flying: boolean; turned: number; fov: number; size: P2; canvas: P2; ends: { a: P2; b: P2 } | null } {
    const c = this.st.canvas;
    return {
      look: this.scene.look, flying: this.k < 1, turned: this.drag, fov: this.st.view.camera.fov, size: this.size, canvas: [c.width, c.height],
      ends: this.drawn && this.alpha > 0.5 ? { a: this.px(...this.drawn.a), b: this.px(...this.drawn.b) } : null,
    };
  }
}
