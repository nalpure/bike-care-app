// The 3D stage: a three.js port of the first prototype's pinned view (see CLAUDE.md in this folder).
// It implements the Stage interface of stage/types.ts. Its element is created once and moved into
// each card, so the canvas, camera and animation carry on while the text changes.
//
// What it shows comes only from the StageView: focus nodes, a named view, an animation, the scene
// before and after the card (how the bike is held, what is off) and the bike's facts; plus the part
// texts it is made with. It never reads the content bundle. A name it does not know shows the whole
// bike without highlight and logs a warning; it never throws into the card.
//
// The scene and what moves in it are a ViewScene (view.ts); this class holds the DOM, the card, explore, the
// garage preview and the renderer.

import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { h, icon } from '../dom.js';
import type { NodeText, Stage, StageView } from './types.js';
import { makeAnim, type Anim, type AnimCtx, type Frame } from './anim.js';
import { bikeSpec, HP, type BikeSpec, type Part } from './bike.js';
import { StageRenderer } from './renderer.js';
import { visTargets } from './visibility.js';
import { BARREL_FACT, barrelPick } from './barrel.js';
import { animProblems, cardScene, withClipScene } from './card-scene.js';
import { boxOf, seenShare, shownPoints, type Box } from './framing.js';
import { NODES } from '../../../catalog/3d.js';
import { modelOf, partsOf, previewNode } from './registry.js';
import { poseVals } from './pose.js';
import { FIT_VIEWS, previewPose, viewPose, type ViewPose } from './views.js';
import { reduceMotion, ViewScene } from './view.js';

const nowS = () => performance.now() / 1000;
const ICON_EXPAND = 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5';
const ICON_CLOSE = 'M6 6l12 12|M18 6L6 18';

interface Playing { anim?: Anim; caption: string; view?: string }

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
  /** full screen's help at the bottom: how to turn, or the tapped part */
  private pcard: HTMLElement;
  private xall: HTMLElement;
  private xfocus: HTMLElement;
  private ptag: HTMLElement;
  /** the preview's full-screen button (expand, or close while full) */
  private pfull: HTMLButtonElement;

  /** the renderer: this stage's own, or one shared with other stages (renderer.ts); null without WebGL */
  private r: StageRenderer | null = null;
  private gl: T.WebGLRenderer | null = null;
  /** the scene, the bike and what moves in it */
  private v = new ViewScene();
  private controls: OrbitControls | null = null;
  /** removes the page listeners and observers this stage added (dispose) */
  private stops: Array<() => void> = [];
  private disposed = false;

  // what the current card asks for
  private view: StageView = { focus: [], facts: {} };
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
  /** the card's own drawn parts; a playing clip's Frame.scene and Frame.colour add to them */
  private cardShown: Set<string> | null = null;
  /** the parts the playing clip colours now: always drawn */
  private coloured = new Set<string>();
  private sceneKey = '';

  // tags, explore
  /** the tags of the card's nodes: where each sits, and the parts it names (a tag hides while none of them is drawn) */
  private tagList: Array<{ el: HTMLElement; obj: T.Object3D; parts: Part[]; w?: number; h?: number }> = [];
  private tagTimer = 0;
  private noteTimer = 0;
  private exploring = false;
  /** the user turned the card's camera outside full screen: it stays there until the next flight (`fly`) */
  private turned = false;
  /** full screen's "Bike" (everything) or "Focus" (the card's parts); each full screen starts on Focus */
  private showAll = false;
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
  private readonly texts: Record<string, NodeText>;

  /**
   * A stage with its own renderer (the app), or one that shares `shared` with other stages, to show several 3D views
   * on one page. `texts`: the part texts by node id, handed over by the app (core's `Content.nodeTexts()`). Without WebGL it shows the written steps only.
   */
  constructor(shared?: StageRenderer, texts: Record<string, NodeText> = {}) {
    this.texts = texts;
    this.canvas = h('canvas.gl', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
    this.noglEl = h('div.nogl', { hidden: true });
    this.tagsEl = h('div.tags3d', { 'aria-hidden': 'true' });
    this.capEl = h('div.cap', { 'aria-live': 'polite', 'data-test': 'stage-caption' });
    this.noteEl = h('div.stnote');
    this.pname = h('strong');
    this.palias = h('span.alias');
    this.pdesc = h('span.about');
    this.pcard = h('div.pcard.glass', { 'aria-live': 'polite' }, this.pname, this.palias, this.pdesc);
    this.xfocus = h('button', { 'aria-pressed': 'true', 'data-test': 'show-focus', onclick: () => this.setShowAll(false) }, 'Focus');
    this.xall = h('button', { 'aria-pressed': 'false', 'data-test': 'show-bike', onclick: () => this.setShowAll(true) }, 'Bike');
    this.ptag = h('div.ptag', { 'aria-live': 'polite', 'data-test': 'preview-tag' });
    this.pfull = h('button.fab', { 'data-test': 'preview-full', onclick: () => this.setFull(!this.el.classList.contains('full')) }) as HTMLButtonElement;
    this.el = h('section.stage.stage3d', { 'aria-label': '3D view of the bike', 'data-test': 'stage' },
      this.canvas, this.noglEl, this.tagsEl, this.ptag, this.capEl, this.noteEl,
      h('div.pfabs', this.pfull),
      // only Full screen (owner, 2026-12-09: no replay button)
      h('div.fabs',
        h('button.fab', { 'aria-label': 'Explore in 3D', 'data-test': 'explore', onclick: () => this.enterExplore() }, icon(ICON_EXPAND)),
      ),
      h('div.xui.xtop',
        h('button.fab', { 'aria-label': 'Close 3D explorer', 'data-test': 'explore-close', onclick: () => this.exitExplore() }, icon(ICON_CLOSE)),
        h('div.seg.glass', { role: 'group', 'aria-label': 'Which parts to show' }, this.xfocus, this.xall),
      ),
      h('div.xui.xbottom', this.pcard),
    );
    this.setFull(false);
    this.showInfo(null);

    try {
      this.r = shared ?? new StageRenderer(this.canvas);
      this.gl = this.r.gl;
    } catch (e) {
      console.warn('[stage] WebGL is not available; showing the written steps only.', e);
    }
    if (this.gl) this.setUp();
    else this.el.classList.add('no3d');
  }

  // ------------------------------------------------------------------ set-up

  private setUp(): void {
    const controls = new OrbitControls(this.v.camera, this.canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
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
    this.setControls('card');
    if (!document.getElementById('stage-preview-css')) document.head.append(h('style', { id: 'stage-preview-css' }, PREVIEW_CSS));

    this.readColors();
    const off = new AbortController();
    const themeObs = new MutationObserver(() => this.readColors());
    const sizeObs = new ResizeObserver(() => this.resize());
    this.stops.push(() => off.abort(), () => themeObs.disconnect(), () => sizeObs.disconnect(), () => controls.dispose());
    // the highlight takes the open flow's colour (data-kind on <html>, palette.css)
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-kind'] });
    document.fonts?.ready.then(() => this.v.model?.redrawDecal());
    sizeObs.observe(this.el);
    // the browser's own full screen ended (Escape, its gesture): leave full screen here too
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement && this.exploring) this.exitExplore();
    }, { signal: off.signal });
    document.addEventListener('keydown', (e) => {
      if (this.previewing && this.el.classList.contains('full')) {
        e.stopPropagation();
        if (e.key === 'Escape') this.setFull(false);
        return;
      }
      if (!this.exploring) return;
      e.stopPropagation();
      if (e.key === 'Escape') this.exitExplore();
    }, { capture: true, signal: off.signal });
    this.attachPicking();
    this.rebuild(bikeSpec({}));
    requestAnimationFrame(this.tick);
  }

  /**
   * Stops this stage for good: no more frames, page listeners removed, its bike freed. Its own renderer is freed too;
   * a shared one stays for the other stages. For pages that make and drop stages (several views); the app keeps its one.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const stop of this.stops) stop();
    clearTimeout(this.tagTimer);
    clearTimeout(this.noteTimer);
    clearTimeout(this.idleTimer);
    this.v.dispose();
    if (this.r?.own) this.r.dispose();
    this.el.remove();
  }

  /**
   * What the user's fingers do to the camera. On a card ('card'): turn only (no zoom or pan, so the card's framing
   * stays and the wheel over the view does nothing), at any distance, so a close-up does not jump on the first touch.
   * In full screen and the garage preview ('free'): turn, pinch to zoom and pan, within a sane distance.
   */
  private setControls(mode: 'card' | 'free'): void {
    const c = this.controls;
    if (!c) return;
    const free = mode === 'free';
    c.enabled = true;
    c.enableZoom = free;
    c.enablePan = free;
    c.minDistance = free ? 0.35 : 0;
    c.maxDistance = free ? 9 : Infinity;
  }

  /**
   * Flies the camera to a view pose (a new card, a solution's view, back from full screen). It starts from where the
   * camera is, so also from where the user turned it, and the user's turn ends there.
   */
  private fly(vp: ViewPose | undefined, instant: boolean): void {
    if (!vp) return;
    this.turned = false;
    this.v.goCam(vp, instant);
  }

  private readColors(): void {
    const cs = getComputedStyle(document.documentElement);
    this.v.setColours((n) => cs.getPropertyValue(n).trim());
  }

  private rebuild(spec: BikeSpec): void {
    this.v.rebuild(spec);
    this.clearPick();
  }

  private resize = (): void => {
    if (!this.r) return;
    const w = this.el.clientWidth;
    const hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    this.r.setSize(this.canvas, w, hgt);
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
    const key = JSON.stringify([v.id, v.focus, v.show, v.view, v.animation, v.scene, v.sceneBefore, pick]);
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
    const cs = cardScene(v, m, pick);
    // Unknown names (content the check has not passed): whole bike, no highlight, a warning. Never block the card.
    const fallback = cs.problems.length > 0;
    if (fallback) this.warnOnce(`${v.id}|${cs.problems.join()}`, `[stage] ${v.id ?? 'card'}: unknown ${cs.problems.join(', ')}. Showing the whole bike without highlight.`);

    vs.poseAfter = cs.poseAfter;
    vs.poseBefore = cs.poseBefore;
    this.hidden = cs.hidden;
    if (cs.pose !== vs.poseTo) {
      vs.poseFrom = { ...vs.poseNow };
      vs.posePrev = vs.poseTo;
      vs.poseTo = cs.pose;
      vs.poseK = this.first || reduceMotion() ? 1 : 0;
    }
    this.hotParts = cs.hot;
    this.shown = cs.shown;
    this.cardShown = this.shown && new Set(this.shown);
    this.coloured = new Set();
    this.sceneKey = '';
    this.ctxAll = cs.ctxAll;
    this.applyFocus();
    if (this.first || reduceMotion()) vs.standVis = vs.frameGone ? 0 : 1;
    vs.restZ = cs.restGear === 'smallest' ? m.zOf(0) : cs.restGear === 'largest' ? m.zOf(m.spec.n - 1) : undefined;

    const a = v.animation;
    this.stepAnim = !fallback && a ? { anim: makeAnim(a, this.animCtx()), caption: a.caption ?? '', view: a.view } : null;
    this.t0 = nowS();
    this.cardView = this.poseFor(cs.viewName);
    if (!this.exploring) this.fly(this.stepAnim?.view ? this.vpose(this.stepAnim.view) : this.cardView, this.first);
    this.buildTags(cs.focus);
    this.setNote();
    this.first = false;
  }

  playSolution(anims: any[]): void {
    if (!this.gl || !this.v.model) return;
    const list: Playing[] = [];
    for (const a of anims ?? []) {
      const bad = animProblems(a).length > 0;
      if (bad) this.warnOnce(`sol|${JSON.stringify(a)}`, `[stage] solution ${JSON.stringify(a)} names something the stage does not have; showing its caption only.`);
      list.push({ anim: bad ? undefined : makeAnim(a, this.animCtx()), caption: a.caption ?? '', view: bad ? undefined : a.view });
    }
    if (!list.length) return;
    this.sol = { list, i: 0, t0: nowS() };
    if (this.exploring) this.exitExplore();
    const vn = list[0].view;
    if (vn) this.fly(this.vpose(vn), false);
  }

  replay(): void {
    this.stopSolution();
    this.t0 = nowS();
    this.revealTags();
  }

  private stopSolution(): void {
    const hadView = this.sol?.list.some((p) => p.view);
    this.sol = null;
    if (hadView && !this.exploring && this.v.model) this.fly(this.stepAnim?.view ? this.vpose(this.stepAnim.view) : this.cardView, false);
  }

  /** The texts of a node (from content/nodes.yaml); a node without text shows its id, which the check's rule node-text prevents. */
  private text(id: string): NodeText {
    return this.texts[id] ?? { label: id, name: id, aliases: '', about: '' };
  }

  /** Without WebGL: the names of the parts in focus and the caption, as text. */
  private showText(v: StageView): void {
    this.noglEl.hidden = false;
    const names = v.focus.filter((f) => NODES[f] && f !== 'bike').map((f) => this.text(f).label);
    this.noglEl.replaceChildren(h('div',
      h('span', 'The 3D view is not available on this device. The written steps still work.'),
      names.length ? h('div.tags', names.map((n) => h('span.tag', n))) : null,
      v.animation?.caption ? h('small', v.animation.caption) : null,
    ));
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
      coloured: this.coloured,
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
      const el = h('div.tag', this.text(n).label);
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
   * What the playing clip adds to the card's scene (card-scene.ts, withClipScene): its Frame.scene.show nodes and the
   * nodes it colours are drawn as well as the card's own. Applied only when that changes; while exploring or in the
   * preview, the card's own scene.
   */
  private applyScene(fr: Frame): void {
    const own = this.exploring || this.previewing;
    const add = { scene: own ? undefined : fr.scene, colour: own ? undefined : fr.colour };
    const key = add.scene || add.colour ? JSON.stringify([add.scene?.show, Object.keys(add.colour ?? {}).sort()]) : '';
    if (key === this.sceneKey) return;
    this.sceneKey = key;
    const s = withClipScene(this.cardShown, add, this.v.model!, this.v.barrels);
    this.shown = s.shown;
    this.coloured = s.coloured;
    this.applyFocus();
  }

  /** The named view for this card; on a card with `show`, a wide view also frames what is drawn (FIT_VIEWS). */
  private poseFor(name: string): ViewPose | undefined {
    const vp = this.vpose(name);
    if (!vp || !this.shown || vp.space !== 'bike' || !FIT_VIEWS.includes(name)) return vp;
    return { ...vp, fit: shownPoints(this.v.model!, this.shown) };
  }

  /**
   * For checks without pictures (`npm run shots` prints it): the parts drawn now, and how far the
   * card's subject (the marked parts: its focus and what a playing clip colours; and the show parts on a card with `show`) sits from each edge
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
    // marked: the card's focus and whatever the playing clip colours (green, red or yellow)
    const hot = parts.filter((id) => this.hotParts.has(id) || this.coloured.has(id));
    const subject = this.shown ? parts : hot;
    // seen: a few small pictures, at most 480 pixels wide
    const k = Math.min(1, 480 / Math.max(this.el.clientWidth, this.el.clientHeight, 1));
    const W = Math.max(1, Math.round(this.el.clientWidth * k));
    const H = Math.max(1, Math.round(this.el.clientHeight * k));
    const seen = opts.seen && hot.length && this.gl ? seenShare(this.gl, this.v.scene, this.v.camera, m, hot, W, H) : null;
    const box = (ids: string[]) => boxOf(m, this.v.camera, ids);
    const marked = hot.length ? { ids: hot, ...box(hot), each: Object.fromEntries(hot.map((id) => [id, { ...box([id]), ...(seen ? { seen: seen[id] } : {}) }])) } : null;
    return { parts, subject, playing: this.playing(), ...box(subject), marked };
  }

  // ------------------------------------------------------------------ garage preview

  /**
   * Garage preview: the bike drawn from `facts`, whole, turning slowly. Drag to turn it, pinch
   * to zoom; tap a part for a tag with its name and, when the bike's facts know it, its model in
   * small text. The stage element moves into `host`, which gives it its size. Showing a card
   * (`show`) or `endPreview()` leaves the preview. Calling it again with other facts redraws.
   * There is one stage (one WebGL context), so for a list of bikes use `snapshot`. Without WebGL
   * the host shows a one-line note. `PlaceholderStage` (ui/stage.ts, the Stage type is in stage/types.ts) has no preview: callers check
   * `'preview' in stage`. The tag shows the node's name (`texts`) and `modelOf(node, facts)`, of the node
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
    this.view = { focus: [], facts, bike: opts.name };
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
    this.setControls('free');
    c.maxPolarAngle = HP * 1.02;
    c.minDistance = 1.2;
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
    return this.r ? this.r.snapshot(facts, width, height, name, this.v.COL, this.v.standMat) : null;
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
      this.controls.autoRotate = false;
      this.controls.maxPolarAngle = Math.PI;
      this.setControls('card');
    }
    this.turned = false;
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
    const info = this.text(node);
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

  /**
   * Full screen on a card (owner, 2026-12-09): the 3D view over the whole screen (`.explore` in styles.css), and the
   * browser's own full screen where it allows it (not Safari on iPhone). It starts from the camera as it is, also
   * turned by the user, and on Focus; closing it flies back to the card's view.
   */
  private enterExplore(): void {
    if (!this.gl || !this.controls) return;
    this.exploring = true;
    this.selected = null;
    this.v.tw = null;
    this.el.classList.add('explore');
    if (document.fullscreenEnabled && !document.fullscreenElement) this.el.requestFullscreen?.().catch(() => {});
    this.setControls('free');
    this.controls.target.copy(this.v.look);
    this.controls.update();
    this.showInfo(null);
    this.setShowAll(false);
    this.resize();
  }

  private exitExplore(): void {
    if (!this.exploring) return;
    this.exploring = false;
    this.selected = null;
    this.el.classList.remove('explore');
    if (document.fullscreenElement === this.el) document.exitFullscreen().catch(() => {});
    this.setControls('card');
    this.applyFocus();
    this.resize();
    if (this.v.model) this.fly(this.v.camVp ?? this.cardView, false);
  }

  private setShowAll(all: boolean): void {
    this.showAll = all;
    this.xall.setAttribute('aria-pressed', String(all));
    this.xfocus.setAttribute('aria-pressed', String(!all));
    this.applyFocus();
  }

  private showInfo(id: string | null): void {
    const key = id ? (NODES[id] ? id : NODES[previewNode(id)] ? previewNode(id) : null) : null;
    const n = key ? this.text(key) : null;
    // nothing tapped: one small line on how to use the view; a tapped part: its name, other names and what it does
    this.pcard.classList.toggle('idle', !n);
    this.pname.textContent = n ? n.name : '';
    this.palias.textContent = n ? n.aliases : 'Drag to turn · pinch to zoom · tap a part';
    this.pdesc.textContent = n ? n.about : '';
  }

  private attachPicking(): void {
    const ray = new T.Raycaster();
    const ndc = new T.Vector2();
    let down: { x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    this.canvas.addEventListener('pointercancel', () => (down = null));
    // On a card, a drag past a tap turns the camera; it takes over from the card's flight where the camera is now.
    this.canvas.addEventListener('pointermove', (e) => {
      if (!down || this.turned || this.exploring || this.previewing || !this.controls) return;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 8) return;
      this.turned = true;
      this.controls.target.copy(this.v.look);
    });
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
        const key = id ? (NODES[id] ? id : NODES[previewNode(id)] ? previewNode(id) : null) : null;
        if (key) {
          this.setNote(this.text(key).name);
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
        if (s.list.length > 1 && p.view && this.v.model) this.fly(this.vpose(p.view), false);
      }
      if (this.heldT !== null) return { play: p, t: Math.min(Math.max(0, this.heldT), dur) };
      return { play: p, t: now - s.t0 };
    }
    const p = this.stepAnim;
    if (!p?.anim) return { play: p, t: 0 };
    const d = p.anim.duration;
    const t = this.heldT ?? now - this.t0;
    return { play: p, t: ((t % d) + d) % d };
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
      if (vn && this.v.model) this.fly(this.vpose(vn), false);
    }
    if (s && t === null && this.heldT !== null) s.t0 = nowS();
    this.heldT = t;
  }

  /** Whether a clip plays now (a step's clip or a solution): its parts move, so `framing` changes with it. */
  playing(): boolean {
    return !!(this.sol?.list.length ? this.sol.list.some((p) => p.anim) : this.stepAnim?.anim);
  }

  private tick = (): void => {
    if (this.disposed) return;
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
    this.applyScene(fr);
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
    const user = (this.exploring || this.previewing || this.turned) && this.controls ? this.controls : null;
    user?.update();
    vs.camStep(fr, dt, { held, user: user ? user.target : null });

    vs.colourParts(fr, dt, this.exploring);

    if (this.previewing) this.placePickTag();
    else if (!this.exploring) this.placeTags();
    this.r!.render(this.canvas, vs.scene, vs.camera, this.el.clientWidth, this.el.clientHeight);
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
