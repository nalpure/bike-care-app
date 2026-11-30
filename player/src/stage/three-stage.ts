// The 3D stage: a three.js port of the prototype's pinned view (legacy/Bikefix-garage-guide v2.html).
// It implements the Stage interface of ui/stage.ts. Its element is created once and moved into
// each card, so the canvas, camera and animation carry on while the text changes.
//
// What it shows comes only from the StageView: focus nodes, a named view, an animation, the
// session state labels and the bike's facts. A name it does not know shows the whole bike
// without highlight and logs a warning; it never throws into the card.
//
// The scene and what moves in it are a ViewScene (view.ts); this class holds the DOM, the card, explore, the
// garage preview and the renderer.

import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { h, icon } from '../ui/dom.js';
import type { Stage, StageView } from '../ui/stage.js';
import { makeAnim, type Anim, type AnimCtx, type Frame } from './anim.js';
import { BikeModel, bikeSpec, HP, type BikeSpec, type Part } from './bike.js';
import { addHeld, shownParts, visTargets } from './visibility.js';
import { BARREL_FACT, BARREL_HOLDERS, barrelPick, pickedParts } from './barrel.js';
import { CLIPS, HELD_PARTS, LABEL_SCENES, modelOf, MOTIONS, NODES, partsOf, previewNode, showPartsOf, VIEWS, type Pose } from './registry.js';
import { poseVals } from './pose.js';
import { FIT_VIEWS, previewPose, viewPose, type ViewPose } from './views.js';
import { addLights, fovFor, reduceMotion, ViewScene } from './view.js';

const nowS = () => performance.now() / 1000;
const ICON_REPLAY = 'M3 12a9 9 0 1 0 3-6.7|M3 4v5h5';
const ICON_EXPAND = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
const ICON_CLOSE = 'M6 6l12 12|M18 6L6 18';

interface Playing { anim?: Anim; caption: string; view?: string }

/** How far parts sit from each edge of the 3D view (framing). */
type Box = { left: number; right: number; top: number; bottom: number; behind: number };

/** What the user tapped in the garage preview. */
export interface PreviewPick {
  /** registry node, e.g. rear_derailleur */
  node: string;
  /** generic name, e.g. "Rear derailleur" */
  name: string;
  /** the part's model from the bike's facts ("Shimano XT RD-M8100"), or '' */
  model: string;
}

export interface PreviewOptions {
  /** the bike's name, written on the down tube */
  name?: string;
  /** called when the user taps a part (null: tapped beside the bike) */
  onPick?: (pick: PreviewPick | null) => void;
}

/** Styles for the preview mode, kept here so the stage folder carries its own look. */
const PREVIEW_CSS = `
.stage3d.preview { flex: none; width: 100%; height: 100%; min-height: 0; }
.stage3d.preview .fabs, .stage3d.preview .cap, .stage3d.preview .tags3d { display: none; }
.stage3d .pfabs, .stage3d.no3d.preview .pfabs { display: none; }
.stage3d .pfabs { position: absolute; right: 10px; bottom: 10px; }
.stage3d.preview .pfabs { display: flex; }
.stage3d.preview.full { position: fixed; inset: 0; z-index: 75; width: auto; height: auto; border-radius: 0; border: 0; }
.stage3d.preview.full .pfabs { bottom: auto; top: calc(12px + env(safe-area-inset-top, 0px)); right: max(12px, env(safe-area-inset-right, 0px)); }
.stage3d.preview.full .stnote { bottom: calc(14px + env(safe-area-inset-bottom, 0px)); }
.stage-full .assist { visibility: hidden; }
.stage3d .ptag { position: absolute; left: 0; top: 0; display: none; flex-direction: column; gap: 2px; max-width: min(70%, 260px); padding: 6px 9px; border-radius: 9px; background: var(--panel); color: var(--ink); border: 1px solid var(--line); font: 600 14px/1.2 var(--f-body); pointer-events: none; will-change: transform; box-shadow: 0 2px 10px rgba(0,0,0,.12); }
.stage3d .ptag.on { display: flex; }
.stage3d .ptag small { font: 500 10.5px/1.25 var(--f-mono); letter-spacing: .02em; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stage3d .ptag::after { content: ""; position: absolute; left: 50%; bottom: -5px; width: 8px; height: 8px; margin-left: -4px; transform: rotate(45deg); background: var(--panel); border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); }
`;

export class ThreeStage implements Stage {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private tagsEl: HTMLElement;
  private capEl: HTMLElement;
  private noteEl: HTMLElement;
  private noglEl: HTMLElement;
  private pname: HTMLElement;
  private palias: HTMLElement;
  private pdesc: HTMLElement;
  private xall: HTMLElement;
  private xfocus: HTMLElement;
  private ptag: HTMLElement;
  /** the preview's full-screen button (expand, or close while full) */
  private pfull: HTMLButtonElement;

  private gl: T.WebGLRenderer | null = null;
  /** the scene, the bike and what moves in it */
  private v = new ViewScene();
  /** lights only; snapshot() renders a bike in it */
  private snapScene = new T.Scene();
  private controls: OrbitControls | null = null;

  // what the current card asks for
  private view: StageView = { focus: [], labels: [], facts: {} };
  private cardKey = '';
  private cardView: ViewPose | undefined;
  private hotParts = new Set<string>();
  private ctxAll = true;
  private hidden = new Set<string>();
  /** the parts drawn plain on a card with `show`; null on a card without (then nothing is hidden by the card) */
  private shown: Set<string> | null = null;
  private stepAnim: Playing | null = null;
  private sol: { list: Playing[]; i: number; t0: number } | null = null;
  private t0 = nowS();
  private warned = new Set<string>();
  /** a clip time held for pictures (holdClip), else null */
  private heldT: number | null = null;
  /** the card's own marked and drawn parts; a clip's Frame.scene adds to them while it plays */
  private cardHot = new Set<string>();
  private cardShown: Set<string> | null = null;
  private sceneKey = '';

  // tags, explore
  /** the tags of the card's nodes: where each sits, and the parts it names (a tag hides while none of them is drawn) */
  private tagList: Array<{ el: HTMLElement; obj: T.Object3D; parts: Part[]; w?: number; h?: number }> = [];
  private tagTimer = 0;
  private noteTimer = 0;
  private exploring = false;
  private showAll = true;
  private selected: string | null = null;
  private lastCap: string | null = null;
  // garage preview
  private previewing = false;
  private previewOpts: PreviewOptions = {};
  private pickAnchor = new T.Object3D();
  private pickOn = false;
  private pickParts = new Set<string>();
  private idleTimer = 0;
  private last = nowS();
  private first = true;

  constructor() {
    this.canvas = h('canvas.gl', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
    this.noglEl = h('div.nogl', { hidden: true });
    this.tagsEl = h('div.tags3d', { 'aria-hidden': 'true' });
    this.capEl = h('div.cap', { 'aria-live': 'polite', 'data-test': 'stage-caption' });
    this.noteEl = h('div.stnote');
    this.pname = h('strong', 'Tap a part');
    this.palias = h('span', 'Drag to turn, pinch to zoom.');
    this.pdesc = h('span');
    this.xfocus = h('button', { 'aria-pressed': 'false', onclick: () => this.setShowAll(false) }, 'Step focus');
    this.xall = h('button', { 'aria-pressed': 'true', onclick: () => this.setShowAll(true) }, 'Show all');
    this.ptag = h('div.ptag', { 'aria-live': 'polite', 'data-test': 'preview-tag' });
    this.pfull = h('button.fab', { 'data-test': 'preview-full', onclick: () => this.setFull(!this.el.classList.contains('full')) }) as HTMLButtonElement;
    this.el = h('section.stage.stage3d', { 'aria-label': '3D view of the bike', 'data-test': 'stage' },
      this.canvas, this.noglEl, this.tagsEl, this.ptag, this.capEl, this.noteEl,
      h('div.pfabs', this.pfull),
      h('div.fabs',
        h('button.fab', { 'aria-label': 'Replay animation', 'data-test': 'replay', onclick: () => this.replay() }, icon(ICON_REPLAY)),
        h('button.fab', { 'aria-label': 'Explore in 3D', 'data-test': 'explore', onclick: () => this.enterExplore() }, icon(ICON_EXPAND)),
      ),
      h('div.xui.xtop',
        h('button.fab', { 'aria-label': 'Close 3D explorer', 'data-test': 'explore-close', onclick: () => this.exitExplore() }, icon(ICON_CLOSE)),
        h('div.seg', { role: 'group', 'aria-label': 'Which parts to show' }, this.xfocus, this.xall),
      ),
      h('div.xui.xbottom', h('div.pcard', { 'aria-live': 'polite' }, this.pname, this.palias, this.pdesc)),
    );
    this.setFull(false);

    try {
      this.gl = new T.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    } catch (e) {
      this.gl = null;
      console.warn('[stage] WebGL is not available; showing the written steps only.', e);
    }
    if (this.gl) this.setUp(this.gl);
    else this.el.classList.add('no3d');
  }

  // ------------------------------------------------------------------ set-up

  private setUp(gl: T.WebGLRenderer): void {
    // The prototype ran on three r128 without colour management and with legacy light units.
    // Keep that look: colours pass through unchanged, and light intensities are scaled by pi (addLights).
    T.ColorManagement.enabled = false;
    gl.outputColorSpace = T.LinearSRGBColorSpace;
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    addLights(this.snapScene);

    const controls = new OrbitControls(this.v.camera, this.canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.35;
    controls.maxDistance = 9;
    controls.enabled = false;
    controls.autoRotateSpeed = 0.7;
    // in the preview, the bike stops turning while the user drags it and starts again later
    controls.addEventListener('start', () => {
      controls.autoRotate = false;
      clearTimeout(this.idleTimer);
    });
    controls.addEventListener('end', () => {
      clearTimeout(this.idleTimer);
      if (this.previewing && !reduceMotion()) this.idleTimer = window.setTimeout(() => (controls.autoRotate = this.previewing), 6000);
    });
    this.controls = controls;
    if (!document.getElementById('stage-preview-css')) document.head.append(h('style', { id: 'stage-preview-css' }, PREVIEW_CSS));

    this.readColors();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.readColors());
    new MutationObserver(() => this.readColors()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    document.fonts?.ready.then(() => this.v.model?.redrawDecal());
    new ResizeObserver(() => this.resize()).observe(this.el);
    document.addEventListener('keydown', (e) => {
      if (this.previewing && this.el.classList.contains('full')) {
        e.stopPropagation();
        if (e.key === 'Escape') this.setFull(false);
        return;
      }
      if (!this.exploring) return;
      e.stopPropagation();
      if (e.key === 'Escape') this.exitExplore();
    }, true);
    this.attachPicking();
    this.rebuild(bikeSpec({}));
    requestAnimationFrame(this.tick);
  }

  private readColors(): void {
    const cs = getComputedStyle(document.documentElement);
    this.v.setColours((n, d) => cs.getPropertyValue(n).trim() || d);
  }

  private rebuild(spec: BikeSpec): void {
    this.v.rebuild(spec);
    this.clearPick();
  }

  private resize = (): void => {
    if (!this.gl) return;
    const w = this.el.clientWidth;
    const hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    this.gl.setSize(w, hgt, false);
    this.v.setAspect(w / hgt);
  };

  // ------------------------------------------------------------------ Stage interface

  show(v: StageView): void {
    if (this.previewing) this.endPreview();
    if (!this.gl) {
      this.showText(v);
      return;
    }
    const vs = this.v;
    const spec = bikeSpec(v.facts);
    if (JSON.stringify(spec) !== vs.specKey) {
      this.rebuild(spec);
      this.cardKey = '';
    }
    const pick = barrelPick(spec.bar, v.facts[BARREL_FACT]);
    const key = JSON.stringify([v.id, v.focus, v.show, v.view, v.animation, v.labels, v.labelsBefore, pick]);
    const prevChosen = this.view.chosen;
    this.view = v;
    vs.bikeName = v.bike ?? '';
    if (key === this.cardKey) {
      // the same card again (a tap, choose again): only a changed answer stops a solution
      if (v.chosen !== prevChosen && this.sol) this.stopSolution();
      return;
    }
    this.cardKey = key;
    this.sol = null;
    vs.barrels = pick;
    const m = vs.model!;
    const parts = (n: string) => pickedParts(n, pick, partsOf);

    // Unknown names: whole bike, no highlight, a warning. Never block the card.
    const problems: string[] = [];
    for (const f of [...v.focus, ...(v.show ?? [])]) if (!NODES[f]) problems.push(`node "${f}"`);
    if (v.view && !(VIEWS as readonly string[]).includes(v.view)) problems.push(`view "${v.view}"`);
    const a = v.animation;
    if (a?.clip && !(CLIPS as readonly string[]).includes(a.clip)) problems.push(`clip "${a.clip}"`);
    if (a && !a.clip && (!NODES[a.target] || !(MOTIONS as readonly string[]).includes(a.motion))) problems.push(`animation ${a.motion ?? '?'} on "${a.target ?? '?'}"`);
    if (a?.view && !(VIEWS as readonly string[]).includes(a.view)) problems.push(`view "${a.view}"`);
    const fallback = problems.length > 0;
    if (fallback) this.warnOnce(`${v.id}|${problems.join()}`, `[stage] ${v.id ?? 'card'}: unknown ${problems.join(', ')}. Showing the whole bike without highlight.`);

    // How the bike is held, and what is off the bike. A step that sets or clears a label shows
    // the bike held during the step (in the stand while the clamp opens), and a part is hidden
    // only when it is off both before and after the step, so taking it off or putting it on shows.
    const after = this.sceneOf(v.labels);
    const before = this.sceneOf(v.labelsBefore ?? v.labels);
    vs.poseAfter = after.pose;
    vs.poseBefore = before.pose;
    const pose: Pose = after.pose !== 'ground' ? after.pose : before.pose;
    this.hidden = new Set([...after.hides].filter((p) => before.hides.has(p)));
    if (pose !== vs.poseTo) {
      vs.poseFrom = { ...vs.poseNow };
      vs.posePrev = vs.poseTo;
      vs.poseTo = pose;
      vs.poseK = this.first || reduceMotion() ? 1 : 0;
    }

    // Focus: highlighted parts, and the parts that stay visible around them
    const focus = fallback ? [] : v.focus.filter((f) => f !== 'bike');
    this.hotParts = new Set();
    for (const f of focus) {
      const ps = parts(f).filter((p) => m.has(p));
      if (!ps.length) console.debug(`[stage] ${f} is not on this bike`);
      for (const p of ps) this.hotParts.add(p);
    }
    // Show: only the focus parts and these are drawn; every other part fades out and is then not drawn.
    // A card without show keeps the old rule (the rest of the bike stays, faded).
    this.shown = null;
    if (v.show && !fallback) {
      this.shown = addHeld(addHeld(shownParts(this.hotParts, v.show, (n) => pickedParts(n, pick, showPartsOf), (p) => m.has(p)), BARREL_HOLDERS, (p) => m.has(p)), HELD_PARTS, (p) => m.has(p));
    }
    this.cardHot = new Set(this.hotParts);
    this.cardShown = this.shown && new Set(this.shown);
    this.sceneKey = '';
    const viewName = fallback ? 'whole_bike' : v.view ?? 'whole_bike';
    this.ctxAll = viewName === 'whole_bike' || this.hotParts.size === 0;
    this.applyFocus();
    if (this.first || reduceMotion()) vs.standVis = vs.frameGone ? 0 : 1;

    // Where the derailleur rests on this card
    if (focus.includes('smallest_sprocket')) vs.restZ = m.zOf(0);
    else if (focus.includes('largest_sprocket')) vs.restZ = m.zOf(m.spec.n - 1);
    else vs.restZ = undefined;

    this.stepAnim = !fallback && a ? { anim: makeAnim(a, this.animCtx()), caption: a.caption ?? '', view: a.view } : null;
    this.t0 = nowS();
    this.cardView = this.poseFor(viewName);
    if (!this.exploring) vs.goCam(this.stepAnim?.view ? this.vpose(this.stepAnim.view) : this.cardView, this.first);
    this.buildTags(focus);
    this.setNote();
    this.first = false;
  }

  playSolution(anims: any[]): void {
    if (!this.gl || !this.v.model) return;
    const list: Playing[] = [];
    for (const a of anims ?? []) {
      const bad = (a.clip && !(CLIPS as readonly string[]).includes(a.clip)) || (!a.clip && (!NODES[a.target] || !(MOTIONS as readonly string[]).includes(a.motion))) || (a.view && !(VIEWS as readonly string[]).includes(a.view));
      if (bad) this.warnOnce(`sol|${JSON.stringify(a)}`, `[stage] solution ${JSON.stringify(a)} names something the stage does not have; showing its caption only.`);
      list.push({ anim: bad ? undefined : makeAnim(a, this.animCtx()), caption: a.caption ?? '', view: bad ? undefined : a.view });
    }
    if (!list.length) return;
    this.sol = { list, i: 0, t0: nowS() };
    if (this.exploring) this.exitExplore();
    const vn = list[0].view;
    if (vn) this.v.goCam(this.vpose(vn), false);
  }

  replay(): void {
    this.stopSolution();
    this.t0 = nowS();
    this.revealTags();
  }

  private stopSolution(): void {
    const hadView = this.sol?.list.some((p) => p.view);
    this.sol = null;
    if (hadView && !this.exploring && this.v.model) this.v.goCam(this.stepAnim?.view ? this.vpose(this.stepAnim.view) : this.cardView, false);
  }

  /** Without WebGL: the names of the parts in focus and the caption, as text. */
  private showText(v: StageView): void {
    this.noglEl.hidden = false;
    const names = v.focus.filter((f) => NODES[f] && f !== 'bike').map((f) => NODES[f].label);
    this.noglEl.replaceChildren(h('div',
      h('span', 'The 3D view is not available on this device. The written steps still work.'),
      names.length ? h('div.tags', names.map((n) => h('span.tag', n))) : null,
      v.animation?.caption ? h('small', v.animation.caption) : null,
    ));
  }

  private sceneOf(labels: string[]): { pose: Pose; hides: Set<string> } {
    let pose: Pose = 'ground';
    const hides = new Set<string>();
    for (const l of labels) {
      const sc = LABEL_SCENES[l];
      if (!sc) {
        this.warnOnce(`label|${l}`, `[stage] state label "${l}" has no scene; the bike is drawn as usual.`);
        continue;
      }
      if (sc.pose) pose = sc.pose;
      for (const n of sc.hides ?? []) for (const p of partsOf(n)) hides.add(p);
    }
    return { pose, hides };
  }

  private warnOnce(key: string, msg: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(msg);
  }

  private animCtx(): AnimCtx {
    return this.v.animCtx(this.view.focus);
  }

  // ------------------------------------------------------------------ focus, tags, note

  private applyFocus(): void {
    const m = this.v.model;
    if (!m) return;
    const hotCtx = new Set<string>();
    for (const id of this.hotParts) for (const c of m.parts.get(id)!.ctx) hotCtx.add(c);
    if (this.previewing) {
      for (const p of m.parts.values()) {
        p.visT = this.hidden.has(p.id) ? 0 : 1;
        p.hotT = this.pickParts.has(p.id) ? 1 : 0;
      }
      this.v.frameGone = false;
      return;
    }
    const { targets, frameGone } = visTargets({
      ids: [...m.parts.keys()],
      hot: this.hotParts,
      shown: this.shown,
      hidden: this.hidden,
      context: (id) => this.ctxAll || m.parts.get(id)!.ctx.includes('frame') || m.parts.get(id)!.ctx.some((c) => hotCtx.has(c)),
      exploring: this.exploring,
      showAll: this.showAll,
      selected: this.selected,
    });
    for (const [id, t] of targets) {
      const p = m.parts.get(id)!;
      p.visT = t.vis;
      p.hotT = t.hot;
    }
    this.v.frameGone = frameGone;
  }

  private buildTags(nodes: string[]): void {
    const m = this.v.model!;
    this.tagsEl.replaceChildren();
    this.tagList = [];
    // barrel_adjuster gets a tag on each barrel it marks (both while the fact is unknown)
    const tags = nodes.flatMap((n) => (n === 'barrel_adjuster' ? this.v.barrels.marked.map((p) => ({ n, at: p as string })) : [{ n, at: n }]));
    for (const { n, at } of tags.slice(0, 4)) {
      const obj = m.anchors.get(at) ?? m.anchors.get(partsOf(at)[0]);
      if (!obj || !partsOf(at).some((p) => m.has(p))) continue;
      const el = h('div.tag', NODES[n].label);
      this.tagsEl.append(el);
      this.tagList.push({ el, obj, parts: partsOf(at).flatMap((p) => m.parts.get(p) ?? []) });
    }
    clearTimeout(this.tagTimer);
    this.tagTimer = window.setTimeout(() => this.revealTags(), 700);
  }

  private revealTags(): void {
    for (const t of this.tagList) t.el.classList.add('on');
    clearTimeout(this.tagTimer);
    this.tagTimer = window.setTimeout(() => this.tagList.forEach((t) => t.el.classList.remove('on')), 4500);
  }

  private setNote(text?: string): void {
    this.noteEl.classList.toggle('pick', !!text);
    this.noteEl.textContent = text ?? this.view.bike ?? '';
  }

  // ------------------------------------------------------------------ camera

  /** A named view on this bike, with the barrel the card's facts pick. */
  private vpose(name: string): ViewPose | undefined {
    return viewPose(name, this.v.model!.spec, this.v.barrels.main);
  }

  /**
   * A clip's Frame.scene: its show and focus nodes are drawn and marked as well as the card's own; without one, the
   * card's own scene. Applied only when it changes.
   */
  private applyScene(sc: Frame['scene']): void {
    const key = sc && !this.exploring && !this.previewing ? JSON.stringify(sc) : '';
    if (key === this.sceneKey) return;
    this.sceneKey = key;
    const m = this.v.model!;
    const parts = (n: string) => pickedParts(n, this.v.barrels, partsOf).filter((p) => m.has(p));
    this.hotParts = new Set(this.cardHot);
    this.shown = this.cardShown && new Set(this.cardShown);
    if (key && sc) {
      for (const n of sc.focus ?? []) for (const p of parts(n)) this.hotParts.add(p);
      if (this.shown) {
        for (const p of this.hotParts) this.shown.add(p);
        for (const n of sc.show ?? []) for (const p of parts(n)) this.shown.add(p);
        this.shown = addHeld(addHeld(this.shown, BARREL_HOLDERS, (p) => m.has(p)), HELD_PARTS, (p) => m.has(p));
      }
    }
    this.applyFocus();
  }

  /** The named view for this card; on a card with `show`, a wide view also frames what is drawn (FIT_VIEWS). */
  private poseFor(name: string): ViewPose | undefined {
    const vp = this.vpose(name);
    if (!vp || !this.shown || vp.space !== 'bike' || !FIT_VIEWS.includes(name)) return vp;
    return { ...vp, fit: this.shownPoints() };
  }

  /**
   * Corners of the box of every mesh of a drawn part, in bike space. A mesh in the crank set is
   * also taken turned about the bottom bracket, so the pedals' circle fits whatever the crank angle.
   */
  private shownPoints(shown: Set<string> = this.shown!): Array<[number, number, number]> {
    const m = this.v.model!;
    m.bike.updateMatrixWorld(true);
    const inv = m.bike.matrixWorld.clone().invert();
    const pts: Array<[number, number, number]> = [];
    const mat = new T.Matrix4();
    const v = new T.Vector3();
    const turn = new T.Matrix4();
    const bb = m.crankset.position;
    m.bike.traverse((o: any) => {
      if (!o.isMesh || !shown.has(o.userData.partId)) return;
      const g = o.geometry as T.BufferGeometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox!;
      let inCranks = false;
      for (let a: T.Object3D | null = o; a; a = a.parent) if (a === m.crankset) inCranks = true;
      const turns = inCranks ? 8 : 1;
      const n = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < n; i++) {
        if (o.isInstancedMesh) o.getMatrixAt(i, mat);
        else mat.identity();
        mat.premultiply(o.matrixWorld).premultiply(inv);
        for (let k = 0; k < turns; k++) {
          if (inCranks) turn.makeTranslation(bb.x, bb.y, 0).multiply(new T.Matrix4().makeRotationZ((k / turns) * 2 * Math.PI)).multiply(new T.Matrix4().makeTranslation(-bb.x, -bb.y, 0));
          for (let c = 0; c < 8; c++) {
            v.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).applyMatrix4(mat);
            if (inCranks) v.applyMatrix4(turn);
            pts.push([v.x, v.y, v.z]);
          }
        }
      }
    });
    return pts;
  }

  /**
   * For checks without pictures (`npm run shots` prints it): the parts drawn now, and how far the
   * card's subject (the focus parts, and the show parts on a card with `show`) sits from each edge
   * of the 3D view, as a fraction of its width or height (negative: cut off). Corners behind the
   * camera are counted in `behind`, not in the box; no subject gives an empty `subject` and zeros.
   * Uses the camera as it is now, so call it once the camera has settled. `marked` is the same box for the
   * marked parts alone (a close-up frames them, not everything drawn), with their ids and one box per part (`each`);
   * null when none is drawn. A box does not see what covers a part: with `{ seen: true }` each marked part also gets
   * `seen`, the share of it in sight (see seenShare; a few small extra pictures, so only once the camera has settled).
   * `playing`: a clip moves parts now, so the numbers change with it (holdClip holds it).
   */
  framing(opts: { seen?: boolean } = {}): { parts: string[]; subject: string[]; playing: boolean; left: number; right: number; top: number; bottom: number; behind: number; marked: { ids: string[]; left: number; right: number; top: number; bottom: number; behind: number; each: Record<string, Box & { seen?: number | null }> } | null } | null {
    const m = this.v.model;
    if (!m) return null;
    const parts = [...m.parts.values()].filter((p) => p.visT > 0.5).map((p) => p.id);
    const subject = this.shown ? parts : parts.filter((id) => this.hotParts.has(id));
    const hot = parts.filter((id) => this.hotParts.has(id));
    const seen = opts.seen && hot.length && this.gl ? this.seenShare(hot) : null;
    const marked = hot.length ? { ids: hot, ...this.boxOf(hot), each: Object.fromEntries(hot.map((id) => [id, { ...this.boxOf([id]), ...(seen ? { seen: seen[id] } : {}) }])) } : null;
    return { parts, subject, playing: this.playing(), ...this.boxOf(subject), marked };
  }

  /**
   * How much of each part is in sight, for framing's `seen`: a small picture where every drawn mesh has the colour
   * of its part, against one picture per part with only that part drawn. 1: nothing covers it; 0.3: something in
   * front covers 70 % of it. Everything drawn covers (the stand too); faded parts, see-through helpers and lines do
   * not. null: the part has no pixel in view (outside it, or smaller than a pixel); the box numbers tell which.
   */
  private seenShare(ids: string[]): Record<string, number | null> {
    const gl = this.gl!;
    const m = this.v.model!;
    const scene = this.v.scene;
    const k = Math.min(1, 480 / Math.max(this.el.clientWidth, this.el.clientHeight, 1));
    const W = Math.max(1, Math.round(this.el.clientWidth * k));
    const H = Math.max(1, Math.round(this.el.clientHeight * k));
    // a mesh belongs to the part whose material it has (BikeModel.add gives each mesh its own, and may hang the
    // mesh under another part's frame), else to its nearest part group
    const matPart = new Map<T.Material, string>();
    const groupPart = new Map<T.Object3D, string>();
    for (const p of m.parts.values()) {
      groupPart.set(p.group, p.id);
      for (const mt of p.mats) matPart.set(mt, p.id);
    }
    const partOf = (o: T.Mesh) => {
      const mt = Array.isArray(o.material) ? o.material[0] : o.material;
      if (matPart.has(mt)) return matPart.get(mt)!;
      for (let x: T.Object3D | null = o; x; x = x.parent) if (groupPart.has(x)) return groupPart.get(x)!;
      return null;
    };
    // colour codes: 0 nothing, 1 anything else drawn, 2.. the parts asked about
    const code = new Map(ids.map((id, i) => [id, i + 2]));
    const mats = new Map<string, T.MeshBasicMaterial>();
    const matFor = (c: number, side: T.Side) => {
      const key = `${c}|${side}`;
      let mt = mats.get(key);
      if (!mt) mats.set(key, (mt = new T.MeshBasicMaterial({ color: new T.Color((c & 255) / 255, (c >> 8) / 255, 0), side, toneMapped: false, fog: false })));
      return mt;
    };
    const meshes: Array<{ o: T.Mesh; mat: T.Material | T.Material[]; c: number | null }> = [];
    const hide: T.Object3D[] = [];
    scene.traverseVisible((o) => {
      const mesh = o as T.Mesh;
      if (!mesh.isMesh) {
        if ((o as T.Line).isLine || (o as T.Points).isPoints || (o as T.Sprite).isSprite) hide.push(o);
        return;
      }
      const mat0 = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const inSight = mat0 && mat0.visible && mat0.colorWrite && (!mat0.transparent || mat0.opacity >= 0.5);
      const id = partOf(mesh);
      meshes.push({ o: mesh, mat: mesh.material, c: inSight ? (id && code.get(id)) || 1 : null });
    });
    const target = new T.WebGLRenderTarget(W, H);
    const bg = scene.background;
    const clearCol = gl.getClearColor(new T.Color());
    const clearA = gl.getClearAlpha();
    const px = new Uint8Array(W * H * 4);
    // not drawn in a picture: a material that writes nothing (hiding the mesh would hide meshes inside it too)
    const none = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const count = (only: number | null): number[] => {
      for (const it of meshes) {
        const drawn = it.c !== null && (only === null || it.c === only);
        it.o.material = drawn ? matFor(it.c!, (Array.isArray(it.mat) ? it.mat[0] : it.mat).side) : none;
      }
      gl.setRenderTarget(target);
      gl.clear();
      gl.render(scene, this.v.camera);
      gl.readRenderTargetPixels(target, 0, 0, W, H, px);
      const n = new Array(ids.length + 2).fill(0);
      for (let i = 0; i < px.length; i += 4) {
        const c = px[i] + px[i + 1] * 256;
        if (c < n.length) n[c]++;
      }
      return n;
    };
    try {
      for (const o of hide) o.visible = false;
      scene.background = null;
      gl.setClearColor(0x000000, 1);
      const all = count(null);
      return Object.fromEntries(ids.map((id, i) => {
        const alone = count(i + 2)[i + 2];
        return [id, alone ? Math.min(1, all[i + 2] / alone) : null];
      }));
    } finally {
      for (const it of meshes) it.o.material = it.mat;
      for (const o of hide) o.visible = true;
      scene.background = bg;
      gl.setRenderTarget(null);
      gl.setClearColor(clearCol, clearA);
      target.dispose();
      none.dispose();
      for (const mt of mats.values()) mt.dispose();
    }
  }

  /** How far the parts sit from each edge of the 3D view now (see framing). */
  private boxOf(ids: string[]): Box {
    const m = this.v.model!;
    const camera = this.v.camera;
    const pts = this.shownPoints(new Set(ids));
    if (!pts.length) return { left: 0, right: 0, top: 0, bottom: 0, behind: 0 };
    m.bike.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = 0;
    const v = new T.Vector3();
    const toCam = new T.Vector3();
    for (const p of pts) {
      v.set(...p).applyMatrix4(m.bike.matrixWorld);
      if (toCam.copy(v).applyMatrix4(camera.matrixWorldInverse).z > -camera.near) {
        behind++;
        continue;
      }
      v.project(camera);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    return { left: (x0 + 1) / 2, right: (1 - x1) / 2, top: (1 - y1) / 2, bottom: (y0 + 1) / 2, behind };
  }

  // ------------------------------------------------------------------ garage preview

  /**
   * Garage preview: the bike drawn from `facts`, whole, turning slowly. Drag to turn it, pinch
   * to zoom; tap a part for a tag with its name and, when the bike's facts know it, its model in
   * small text. The stage element moves into `host`, which gives it its size. Showing a card
   * (`show`) or `endPreview()` leaves the preview. Calling it again with other facts redraws.
   * There is one stage (one WebGL context), so for a list of bikes use `snapshot`. Without WebGL
   * the host shows a one-line note. `PlaceholderStage` (ui/stage.ts) has no preview: callers check
   * `'preview' in stage`. The tag shows `NODES[node].name` and `modelOf(node, facts)`, of the node
   * `previewNode` maps the tapped part to.
   */
  preview(facts: Record<string, unknown>, host: HTMLElement, opts: PreviewOptions = {}): void {
    if (this.el.parentElement !== host) host.append(this.el);
    this.el.classList.add('preview');
    this.previewOpts = opts;
    if (!this.gl || !this.controls) {
      this.noglEl.hidden = false;
      this.noglEl.replaceChildren(h('div', h('span', 'The 3D view is not available on this device.')));
      return;
    }
    if (this.exploring) this.exitExplore();
    this.previewing = true;
    const vs = this.v;
    const spec = bikeSpec(facts);
    if (JSON.stringify(spec) !== vs.specKey) this.rebuild(spec);
    const m = vs.model!;
    this.view = { focus: [], labels: [], facts, bike: opts.name };
    vs.bikeName = opts.name ?? '';
    this.cardKey = '';
    this.sol = null;
    this.stepAnim = null;
    vs.restZ = undefined;
    this.hotParts = new Set();
    this.hidden = new Set();
    this.ctxAll = true;
    this.shown = null;
    vs.standVis = 1;
    vs.poseTo = vs.posePrev = vs.poseBefore = vs.poseAfter = 'ground';
    vs.poseFrom = poseVals('ground', m.spec);
    vs.poseK = 1;
    this.tagsEl.replaceChildren();
    this.tagList = [];
    this.clearPick();
    const vp = previewPose(m.spec);
    vs.camera.position.set(...vp.p);
    vs.look.set(...vp.t);
    vs.tw = null;
    vs.camVp = null;
    const c = this.controls;
    c.target.copy(vs.look);
    c.maxPolarAngle = HP * 1.02;
    c.minDistance = 1.2;
    c.enabled = true;
    c.autoRotate = !reduceMotion();
    c.update();
    this.noteEl.classList.remove('pick');
    this.noteEl.textContent = 'Tap a part';
    this.applyFocus();
    this.resize();
  }

  /**
   * A still picture of the bike drawn from `facts` (the preview's camera, transparent
   * background), as a PNG data URL, or null without WebGL. For lists that show several bikes;
   * it does not disturb the live stage. A few milliseconds per bike: cache it per bike and its
   * facts. Width and height in CSS pixels.
   */
  snapshot(facts: Record<string, unknown>, width = 320, height = 200, name?: string): string | null {
    const gl = this.gl;
    if (!gl || typeof document === 'undefined') return null;
    const k = 2;
    const W = Math.round(width * k);
    const H = Math.round(height * k);
    const COL = this.v.COL;
    const m = new BikeModel(bikeSpec(facts), this.v.standMat);
    const target = new T.WebGLRenderTarget(W, H);
    try {
      const frameCol = m.spec.colour ? new T.Color(m.spec.colour) : null;
      for (const p of m.parts.values()) {
        for (const mat of p.mats) {
          mat.opacity = 1;
          mat.depthWrite = true;
          if (mat.userData.dark) mat.color.copy(COL.part).multiplyScalar(0.22);
          else if (frameCol && mat.userData.tint === 'frame') mat.color.copy(frameCol);
          else mat.color.copy(COL.part).multiplyScalar(mat.userData.k);
        }
      }
      m.drawDecal(name ?? '', frameCol ?? COL.part, 1);
      this.snapScene.add(m.bike);
      const vp = previewPose(m.spec);
      const cam = new T.PerspectiveCamera(35, W / H, 0.05, 60);
      cam.fov = fovFor(cam.aspect);
      cam.updateProjectionMatrix();
      cam.position.set(...vp.p);
      cam.lookAt(...vp.t);
      const clear = gl.getClearAlpha();
      gl.setRenderTarget(target);
      gl.setClearAlpha(0);
      gl.clear();
      gl.render(this.snapScene, cam);
      const px = new Uint8Array(W * H * 4);
      gl.readRenderTargetPixels(target, 0, 0, W, H, px);
      gl.setRenderTarget(null);
      gl.setClearAlpha(clear);
      // WebGL rows run bottom to top; draw at double size, then scale down for smooth edges
      const big = document.createElement('canvas');
      big.width = W;
      big.height = H;
      const img = new ImageData(W, H);
      for (let y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      big.getContext('2d')?.putImageData(img, 0, 0);
      const out = document.createElement('canvas');
      out.width = Math.round(width);
      out.height = Math.round(height);
      const c = out.getContext('2d');
      if (!c) return null;
      c.imageSmoothingQuality = 'high';
      c.drawImage(big, 0, 0, out.width, out.height);
      return out.toDataURL('image/png');
    } catch (e) {
      console.warn('[stage] snapshot failed', e);
      return null;
    } finally {
      this.snapScene.remove(m.bike);
      m.dispose();
      target.dispose();
    }
  }

  /** Leaves the garage preview; the next `show` flies the camera to its card. Optional: `show` also ends it. */
  endPreview(): void {
    if (!this.previewing) return;
    this.previewing = false;
    clearTimeout(this.idleTimer);
    this.setFull(false);
    this.el.classList.remove('preview');
    this.clearPick();
    if (this.controls) {
      this.controls.enabled = false;
      this.controls.autoRotate = false;
      this.controls.maxPolarAngle = Math.PI;
      this.controls.minDistance = 0.35;
    }
    this.cardKey = '';
    this.noteEl.textContent = '';
    this.applyFocus();
    this.resize();
  }

  /**
   * The garage preview over the whole screen (like explore on a card), or back in its box. The
   * bike keeps turning and taps still show tags. Escape, the close button or leaving the preview
   * ends it. The assistant button is hidden meanwhile (`.stage-full` on the page).
   */
  private setFull(on: boolean): void {
    this.el.classList.toggle('full', on);
    document.documentElement.classList.toggle('stage-full', on);
    this.pfull.replaceChildren(icon(on ? ICON_CLOSE : ICON_EXPAND));
    this.pfull.setAttribute('aria-label', on ? 'Close full screen' : 'Full screen');
    this.resize();
  }

  private pick(hit: { id: string; obj: T.Object3D; at: T.Vector3 } | null): void {
    const node = hit ? previewNode(hit.id) : null;
    if (!hit || !node || !NODES[node]) {
      this.clearPick();
      this.previewOpts.onPick?.(null);
      return;
    }
    const info = NODES[node];
    const model = modelOf(node, this.view.facts);
    hit.obj.add(this.pickAnchor);
    this.pickAnchor.position.copy(hit.obj.worldToLocal(hit.at.clone()));
    this.pickOn = true;
    this.pickParts = new Set(partsOf(node));
    this.ptag.replaceChildren(h('span', info.name), ...(model ? [h('small', model)] : []));
    this.ptag.classList.add('on');
    this.applyFocus();
    this.previewOpts.onPick?.({ node, name: info.name, model });
  }

  private clearPick(): void {
    this.pickOn = false;
    this.pickParts = new Set();
    this.pickAnchor.removeFromParent();
    this.ptag.classList.remove('on');
    if (this.previewing) this.applyFocus();
  }

  private placePickTag(): void {
    if (!this.pickOn) return;
    const w = this.el.clientWidth;
    const hgt = this.el.clientHeight;
    const pv = this.pickAnchor.getWorldPosition(new T.Vector3()).project(this.v.camera);
    const tw = this.ptag.offsetWidth;
    const th = this.ptag.offsetHeight;
    const x = Math.max(6, Math.min(w - tw - 6, (pv.x * 0.5 + 0.5) * w - tw / 2));
    const y = Math.max(6, (-pv.y * 0.5 + 0.5) * hgt - th - 10);
    this.ptag.style.visibility = pv.z > 1 ? 'hidden' : 'visible';
    this.ptag.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  // ------------------------------------------------------------------ explore and picking

  private enterExplore(): void {
    if (!this.gl || !this.controls) return;
    this.exploring = true;
    this.selected = null;
    this.v.tw = null;
    this.el.classList.add('explore');
    this.controls.target.copy(this.v.look);
    this.controls.enabled = true;
    this.controls.update();
    this.showInfo(null);
    this.applyFocus();
    this.resize();
  }

  private exitExplore(): void {
    if (!this.exploring) return;
    this.exploring = false;
    this.selected = null;
    this.el.classList.remove('explore');
    if (this.controls) this.controls.enabled = false;
    this.applyFocus();
    this.resize();
    if (this.v.model) this.v.goCam(this.v.camVp ?? this.cardView, false);
  }

  private setShowAll(all: boolean): void {
    this.showAll = all;
    this.xall.setAttribute('aria-pressed', String(all));
    this.xfocus.setAttribute('aria-pressed', String(!all));
    this.applyFocus();
  }

  private showInfo(id: string | null): void {
    const n = id ? NODES[id] ?? NODES[previewNode(id)] : null;
    this.pname.textContent = n ? n.name : 'Tap a part';
    this.palias.textContent = n ? n.aliases : 'Drag to turn, pinch to zoom.';
    this.pdesc.textContent = n ? n.about : '';
  }

  private attachPicking(): void {
    const ray = new T.Raycaster();
    const ndc = new T.Vector2();
    let down: { x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || !this.v.model) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 8) return;
      const r = this.canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.v.camera);
      const m = this.v.model;
      const hit = ray.intersectObjects([m.bike, m.standG], true).find((x) => {
        const p = m.parts.get(x.object.userData.partId);
        return p && p.vis > 0.3 && x.object.visible;
      });
      const id: string | null = hit ? hit.object.userData.partId : null;
      if (this.previewing) {
        this.pick(id && hit ? { id, obj: hit.object, at: hit.point } : null);
        return;
      }
      if (this.exploring) {
        this.selected = id;
        this.showInfo(id);
        this.applyFocus();
      } else {
        this.revealTags();
        const info = id ? NODES[id] ?? NODES[previewNode(id)] : undefined;
        if (info) {
          this.setNote(info.name);
          clearTimeout(this.noteTimer);
          this.noteTimer = window.setTimeout(() => this.setNote(), 3000);
        }
      }
    });
  }

  // ------------------------------------------------------------------ per frame

  private current(now: number): { play: Playing | null; t: number } {
    if (this.sol) {
      const s = this.sol;
      let p = s.list[s.i];
      const dur = p.anim?.duration ?? 3;
      if (now - s.t0 > dur) {
        s.i = (s.i + 1) % s.list.length;
        s.t0 = now;
        p = s.list[s.i];
        if (s.list.length > 1 && p.view && this.v.model) this.v.goCam(this.vpose(p.view), false);
      }
      if (this.heldT !== null) return { play: p, t: Math.min(Math.max(0, this.heldT), dur) };
      return { play: p, t: now - s.t0 };
    }
    const p = this.stepAnim;
    if (!p?.anim) return { play: p, t: 0 };
    const d = p.anim.duration;
    const t = this.heldT ?? now - this.t0;
    return { play: p, t: p.anim.once ? Math.min(Math.max(0, t), d) : ((t % d) + d) % d };
  }

  /**
   * For pictures and numbers (`npm run shots`): holds the step's clip, or a playing solution's first clip, at
   * t seconds, or lets it run again (null). While held, the derailleur jumps to its place and the crank, wheels,
   * sprockets and pulleys stand still at their start angle (also on a card without a clip), so the same card and
   * t give the same picture on every run.
   * Not used by the app.
   */
  holdClip(t: number | null): void {
    const s = this.sol;
    if (s && t !== null && s.i !== 0) {
      s.i = 0;
      const vn = s.list[0].view;
      if (vn && this.v.model) this.v.goCam(this.vpose(vn), false);
    }
    if (s && t === null && this.heldT !== null) s.t0 = nowS();
    this.heldT = t;
  }

  /** Whether a clip plays now (a step's clip or a solution): its parts move, so `framing` changes with it. */
  playing(): boolean {
    return !!(this.sol?.list.length ? this.sol.list.some((p) => p.anim) : this.stepAnim?.anim);
  }

  private tick = (): void => {
    requestAnimationFrame(this.tick);
    const now = nowS();
    const dt = Math.min(0.05, now - this.last);
    this.last = now;
    const vs = this.v;
    if (!this.gl || !vs.model) return;
    if (!this.el.isConnected) {
      if (this.exploring) this.exitExplore();
      return;
    }
    if (!this.el.clientWidth || !this.el.clientHeight) return;
    const { play, t } = this.current(now);
    let fr: Frame = {};
    try {
      fr = play?.anim?.frame(t) ?? {};
    } catch (e) {
      this.warnOnce(`anim|${this.cardKey}`, `[stage] animation failed: ${String(e)}`);
    }

    const held = this.heldT !== null;
    this.applyScene(fr.scene);
    vs.step(fr, dt, { held, exploring: this.exploring });
    vs.pulseArrow(now);

    const cap = !this.exploring && play ? play.caption : '';
    if (cap !== this.lastCap) {
      this.capEl.textContent = cap;
      this.capEl.classList.toggle('on', !!cap);
      // a caption longer than a line wraps (the barrel tour explains where to look)
      this.capEl.classList.toggle('long', cap.length > 48);
      this.lastCap = cap;
    }

    // camera
    const user = (this.exploring || this.previewing) && this.controls ? this.controls : null;
    user?.update();
    vs.camStep(fr, dt, { held, user: user ? user.target : null });

    vs.colourParts(fr, dt, this.exploring);

    if (this.previewing) this.placePickTag();
    else if (!this.exploring) this.placeTags();
    this.gl.render(vs.scene, vs.camera);
  };

  /**
   * Each tag sits above its anchor. Close views bring anchors together, so a tag that would
   * cover one already placed (lowest first) moves up above it.
   */
  private placeTags(): void {
    const w = this.el.clientWidth;
    const hgt = this.el.clientHeight;
    const pv = new T.Vector3();
    const placed: Array<{ l: number; r: number; t: number; b: number }> = [];
    const items = this.tagList.map((tg) => {
      tg.obj.getWorldPosition(pv);
      pv.project(this.v.camera);
      if (!tg.w) {
        tg.w = tg.el.offsetWidth;
        tg.h = tg.el.offsetHeight;
      }
      return { tg, x: (pv.x * 0.5 + 0.5) * w, y: (-pv.y * 0.5 + 0.5) * hgt, z: pv.z };
    }).sort((a, b) => b.y - a.y);
    for (const { tg, x, y, z } of items) {
      const gone = !tg.parts.some((p) => p.vis * p.fade > 0.05);
      const off = gone || z > 1 || x < 12 || x > w - 12 || y < 24 || y > hgt - 12;
      tg.el.style.visibility = off ? 'hidden' : 'visible';
      if (off) continue;
      const tw = tg.w ?? 0;
      const th = tg.h ?? 0;
      const box = { l: x - tw / 2, r: x + tw / 2, t: y - th * 1.5, b: y - th * 0.5 };
      for (let moved = true, n = 0; moved && n < 8; n++) {
        moved = false;
        for (const o of placed) {
          if (box.l < o.r + 2 && box.r > o.l - 2 && box.t < o.b + 2 && box.b > o.t - 2) {
            box.b = o.t - 2;
            box.t = box.b - th;
            moved = true;
          }
        }
      }
      placed.push(box);
      tg.el.style.transform = `translate(${box.l.toFixed(1)}px,${box.t.toFixed(1)}px)`;
    }
  }
}
