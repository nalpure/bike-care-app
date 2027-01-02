// The bike page: the bike in 3D on top, one screen under it, the rings that lead to the bike's systems, a sheet that asks
// for one fact. This file is the frame around the screens (ui/bike-*.ts): what is open, Back, the picture and its height.
//
// The frame's elements stay on the page while the bike page is open (`patchBike`), like the card column's: a redraw
// changes only what differs, so the 3D view, a glide, the scroll position, the focus and a number being typed live on.

import { decide, type Value } from '../../../core/conditions.js';
import type { Bike } from '../../../core/garage.js';
import type { Known } from '../../../core/known.js';
import { chainMark } from '../engine/service-page.js';
import { today } from '../engine/store.js';
import { addable, answerWay, measuresSystem, shownValue, systemsOf } from '../engine/systems.js';
import { h, icon, ICON } from '../dom.js';
import type { App, View } from './app.js';
import { placeSoon } from './assistant.js';
import { ADD, addContent } from './bike-add.js';
import { geometryPart, type GeometryPart } from './bike-geometry.js';
import { mainPart } from './bike-main.js';
import { later, newState, rings, swap, verdict, type BikeState, type Page, type Part } from './bike-parts.js';
import { ridingPart } from './bike-riding.js';
import { servicePart } from './bike-service.js';
import { pullDown, sheetContent } from './bike-sheet.js';
import { systemPart } from './bike-system.js';

type BikeView = Extract<View, { k: 'bike' }>;

/** Screens that show the whole bike, small: their content matters more. */
const SMALL = new Set(['service', 'riding']);
/** A finger that moved further (px) did not tap. */
const TAP = 8;
/** Landscape phones and wide screens: the picture left, the screen right (styles.css has the same condition). */
const WIDE = '(min-width: 560px) and (orientation: landscape), (min-width: 860px)';

const stateOf = (view: BikeView): BikeState => (view.s ??= newState());

/** The name of the open screen, for `#root[data-view]`: `bike:<id>`, `bike:<id>:gears`. */
export const bikeKey = (view: BikeView): string => ['bike', view.id, stateOf(view).at].filter(Boolean).join(':');

/** The screen Back leads to. */
const above = (app: App, at: string): string | null => (at === 'riding' ? 'service' : at === 'geometry' ? measuresSystem(app.c.bundle.systems) ?? null : null);

/** What Back does: the sheet or the menu closes first (the Add ring's question goes back to the offers), then one screen up, then `leave` (the garage). */
export function bikeBack(app: App, view: BikeView, leave: () => void): () => void {
  const s = stateOf(view);
  if (s.sheet || s.menu) {
    return () => {
      s.sheet = s.sheet?.startsWith(`${ADD}:`) ? ADD : null;
      s.menu = false;
      app.render();
    };
  }
  const { at } = s;
  if (at === null) return leave;
  return () => open?.go(above(app, at));
}

/** Escape closes the sheet or the menu, nothing else. */
export function bikeEscape(app: App, view: BikeView): void {
  const s = stateOf(view);
  if (!s.sheet && !s.menu) return;
  s.sheet = null;
  s.menu = false;
  app.render();
}

let open: BikePageView | null = null;

const hasPicture = (app: App) => !!app.stage.bikePage && !app.store.data.textOnly;

/** The page of the view's bike, made anew and still empty until `bikeShown`; null when the garage has no such bike. */
export function renderBike(app: App, view: BikeView): HTMLElement | null {
  leaveBike(app);
  if (!app.store.bike(view.id)) return null;
  open = new BikePageView(app, view, hasPicture(app));
  return open.el;
}

/** The new page is in the document: it can measure itself, so it draws now. */
export const bikeShown = (): void => open?.enter();

/** Brings the page that is on the screen up to date in place; false: it is another bike's, or not there. */
export function patchBike(app: App, view: BikeView): boolean {
  if (!open || open.view !== view || !open.el.isConnected || open.picture !== hasPicture(app) || !app.store.bike(view.id)) return false;
  open.update();
  return true;
}

/** Another screen opens: the 3D view is free again (a card takes it by itself). */
export function leaveBike(app: App): void {
  open?.gone();
  open = null;
  app.stage.endBikePage?.();
}

class BikePageView implements Page {
  readonly s: BikeState;
  bike!: Bike;
  known!: Known;
  systems: any[] = [];
  offers: any[] = [];
  readonly el: HTMLElement;

  private part: Part | null = null;
  /** the screen `part` shows; undefined: none yet */
  private at: string | null | undefined;
  private row: string | null = null;
  private sheet: HTMLElement | null = null;
  private sheetKey: string | null = null;
  /** where a press beside the open sheet began */
  private press: { x: number; y: number } | null = null;
  private wide = matchMedia(WIDE);
  private size = new ResizeObserver(() => {
    this.fit();
    this.part?.shown?.();
  });

  private backText = h('span');
  private back = h('button.bk-back', { 'data-test': 'bike-back', onclick: () => this.app.goBack() }, icon(ICON.back), this.backText);
  private more = h('button.bk-more', {
    'aria-label': 'More', 'aria-controls': 'bike-menu', 'data-test': 'bike-menu',
    onclick: () => {
      this.s.menu = !this.s.menu;
      this.redraw();
    },
  }, icon(ICON.more));
  private menu = h('div.bk-menu', { id: 'bike-menu' },
    h('button', { 'data-test': 'bike-rename', onclick: () => this.rename() }, 'Rename'),
    h('button.bad', { 'data-test': 'remove-bike', onclick: () => this.remove() }, 'Delete this bike'));
  /** on the main screen until the bike is first turned or zoomed on this device */
  private turnHint = h('p.bk-turnhint', { 'data-test': 'turn-hint', hidden: true },
    'Drag to turn · ', h('span.ontouch', 'Pinch to zoom'), h('span.onmouse', 'Scroll to zoom'));
  private host = h('div.bk-stage.still', { 'data-test': 'preview' }, this.turnHint);
  private panel = h('div.bk-panel', { 'data-test': 'bike-panel' });
  private dock = h('nav.bk-dock', { 'aria-label': 'Parts of the bike', 'data-test': 'dock' });
  private side = h('div.bk-side', this.panel, this.dock);

  constructor(readonly app: App, readonly view: BikeView, readonly picture: boolean) {
    this.s = stateOf(view);
    this.el = h(picture ? 'section.screen.bikepage' : 'section.screen.bikepage.plain',
      h('div.bk-view', h('div.bk-top', this.back, this.more, this.menu), picture ? this.host : null),
      this.side);
    this.panel.addEventListener('scroll', () => { this.s.scroll = this.panel.scrollTop; });
    // a field that a redraw kept in place (`swap`) goes when it is left
    this.panel.addEventListener('focusout', (e) => (e.target as HTMLElement).matches('input') && later(this.redraw));
    this.host.addEventListener('transitionend', () => placeSoon(app));
    this.el.addEventListener('pointerdown', this.pressed, true);
    this.el.addEventListener('click', this.clicked);
  }

  /** The page is in the document: only now its sizes are known. */
  enter(): void {
    this.update();
    this.size.observe(this.el);
    void document.fonts?.ready.then(() => this.fit());
  }

  gone(): void {
    this.size.disconnect();
  }

  // ------------------------------------------------------------------ Page

  redraw = (): void => {
    // a redraw that waited for the end of a tap may come after the page was left
    if (open === this) this.app.render();
  };

  go(at: string | null): void {
    Object.assign(this.s, newState(at), { measure: this.s.measure });
    this.redraw();
  }

  set(key: string, v: Value | undefined): void {
    this.app.store.setFact(this.bike, key, v);
    this.s.sheet = null;
    this.redraw();
  }

  spots(key: string): string[] {
    const { c, stage } = this.app;
    const answers = answerWay(c.fact(key) ?? { key }, c.factValues(key), c).values.map(String);
    return (this.picture && stage.spotsFor?.(this.known.values, key, answers)) || [];
  }

  drawStage(sliding?: number): void {
    if (!this.picture) return;
    const { app, s } = this;
    const look = SMALL.has(s.at ?? '') ? null : s.at;
    const measure = look === 'geometry' ? app.c.measures()[s.measure]?.key : undefined;
    const values = measure && sliding !== undefined ? { ...this.known.values, [measure]: sliding } : this.known.values;
    const answers = s.sheet ? this.spots(s.sheet) : [];
    app.stage.bikePage!(values, this.host, {
      name: this.bike.name,
      look,
      systems: this.systems.map((x) => x.id),
      measure,
      measureText: measure && (values[measure] === undefined ? '?' : shownValue(app.c, measure, values[measure])),
      sliding: sliding !== undefined,
      spots: s.sheet && answers.length ? { fact: s.sheet, answers } : undefined,
      mark: s.at === null ? chainMark(this.bike, [...app.c.ix.jobs.values()], today()) : undefined,
      onSystem: (id) => {
        // while the sheet is open a tap on the bike closes it (`clicked`)
        if (!s.sheet && !SMALL.has(s.at ?? '') && id !== s.at && this.systems.some((x) => x.id === id)) this.go(id);
      },
      onSpot: (v) => s.sheet && this.set(s.sheet, v),
      onMark: () => this.go('service'),
      onSwipe: (dir) => (this.part as GeometryPart | null)?.turn?.(dir),
      onTurn: () => {
        if (app.store.data.turned) return;
        app.store.data.turned = true;
        app.store.save();
        this.turnHint.hidden = true;
      },
    });
  }

  // ------------------------------------------------------------------ redraw

  update(): void {
    const { app, s } = this;
    this.bike = app.store.bike(this.view.id)!;
    this.known = verdict(app, this.bike);
    this.systems = systemsOf(app.c.bundle.systems ?? [], this.known, decide);
    this.offers = addable(app.c.bundle.systems ?? [], this.known, decide);
    // an answer can take a system away (no e-bike after all)
    if (s.at !== null && !['geometry', ...SMALL].includes(s.at) && !this.systems.some((x) => x.id === s.at)) s.at = null;

    const focus = document.activeElement as HTMLElement | null;
    const had = focus && this.el.contains(focus) ? focus.dataset.key ?? focus.dataset.test : undefined;
    const before = this.sheetKey;
    const turned = this.at !== s.at;

    const up = s.at === null ? undefined : above(app, s.at);
    this.backText.textContent = s.at === null ? 'Garage' : up === 'service' ? 'Service' : up ? app.c.t(this.systems.find((x) => x.id === up)?.label) : this.bike.name;
    this.back.setAttribute('aria-label', `Back to ${this.backText.textContent}`);
    this.showMenu();
    // without WebGL there is no bike to turn
    this.turnHint.hidden = s.at !== null || !!app.store.data.turned || app.stage.el.classList.contains('no3d');
    if (turned) this.turn();
    else this.part!.update();
    this.dock.hidden = s.at === null || SMALL.has(s.at);
    if (!this.dock.hidden) rings(this.dock, this, true);
    else {
      this.dock.replaceChildren();
      delete this.dock.dataset.ids;
    }
    this.drawSheet();
    this.fit();
    this.drawStage();
    if (turned) {
      this.part!.shown?.();
      this.panel.scrollTop = s.scroll;
    }
    if (s.row !== this.row) {
      this.row = s.row;
      if (s.row && !turned) this.panel.querySelector('.open')?.scrollIntoView({ block: 'nearest' });
    }
    this.focusOn(had, turned, before);
  }

  /** Another screen comes into the panel. */
  private turn(): void {
    const first = this.at === undefined;
    const at = this.s.at;
    this.at = at;
    this.part = at === null ? mainPart(this)
      : at === 'geometry' ? geometryPart(this)
        : at === 'service' ? servicePart(this)
          : at === 'riding' ? ridingPart(this)
            : systemPart(this);
    if (!first) this.part.el.classList.add('enter');
    this.panel.replaceChildren(this.part.el);
  }

  /** A redraw or a new screen took the focused element away: the focus goes on to what stands for it now. */
  private focusOn(had: string | undefined, turned: boolean, sheetBefore: string | null): void {
    const find = (key: string) => this.el.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"], [data-test="${CSS.escape(key)}"]`);
    const focus = (e: HTMLElement | null) => e?.focus({ preventScroll: true });
    if (this.s.naming) {
      const name = this.panel.querySelector<HTMLInputElement>('.bk-name');
      if (document.activeElement === name) return;
      focus(name);
      name?.select();
    } else if (this.sheetKey && this.sheetKey !== sheetBefore) {
      const field = this.sheet!.querySelector<HTMLInputElement>('input.text');
      focus(field ?? this.sheet);
      field?.select();
    } else if (sheetBefore && !this.sheetKey) focus(find(!sheetBefore.startsWith(ADD) ? `row-${sheetBefore}` : `ring-${this.s.added ?? ADD}`));
    else if (had && !this.el.contains(document.activeElement)) focus((turned ? null : find(had)) ?? this.panel.querySelector('.bk-title'));
  }

  private drawSheet(): void {
    const key = this.s.sheet;
    const close = () => {
      this.s.sheet = null;
      this.redraw();
    };
    const content = (key: string) => (key.startsWith(ADD) ? addContent(this, key, close) : sheetContent(this, key, close));
    if (this.sheet && key) {
      swap(this.sheet.firstElementChild as HTMLElement, content(key));
      this.sheetKey = key;
    } else if (key !== this.sheetKey) {
      this.sheet?.remove();
      this.sheet = key ? h('div.bk-sheet', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-title', tabindex: -1, 'data-test': 'sheet' }, content(key)) : null;
      this.sheetKey = key;
      if (this.sheet) {
        pullDown(this.sheet, close);
        this.side.append(this.sheet);
      }
    }
    this.panel.inert = this.dock.inert = !!key;
  }

  private showMenu(): void {
    this.menu.hidden = !this.s.menu;
    this.more.setAttribute('aria-expanded', String(this.s.menu));
  }

  // ------------------------------------------------------------------ the finger

  private pressed = (e: PointerEvent): void => {
    const on = e.target as HTMLElement;
    // in the sheet, a tap can put other content in place of what it hit: whether it was beside the sheet is known only now
    this.press = this.sheet && !this.sheet.contains(on) ? { x: e.clientX, y: e.clientY } : null;
    if (this.s.menu && !this.menu.contains(on) && !this.more.contains(on)) {
      this.s.menu = false;
      this.showMenu();
    }
  };

  /** A tap beside the open sheet closes it. The click, not the finger's lift: until then the rows under it are inert. */
  private clicked = (e: MouseEvent): void => {
    const { press } = this;
    this.press = null;
    const on = e.target as HTMLElement;
    if (!press || !this.s.sheet || on.closest('.bk-top, .spot')) return;
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > TAP) return;
    this.s.sheet = null;
    this.redraw();
  };

  private rename(): void {
    Object.assign(this.s, newState(), { measure: this.s.measure, naming: true });
    this.redraw();
  }

  private remove(): void {
    this.s.menu = false;
    this.app.confirmDelete(this.bike, () => { this.app.view = { k: 'garage' }; });
  }

  // ------------------------------------------------------------------ the picture's height

  /** The picture takes what the screen under it leaves free, within bounds; on the main screen it gives way first. */
  private fit(): void {
    if (!this.picture || !this.el.clientHeight) return;
    if (this.wide.matches) {
      this.host.style.height = '';
      return;
    }
    const { at } = this.s;
    const all = this.el.clientHeight;
    const pad = getComputedStyle(this.panel);
    const need = this.part!.el.offsetHeight + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom);
    const free = all - need - this.dock.offsetHeight;
    const [low, high] = at === null ? [0.16, 0.56] : SMALL.has(at) ? [0.2, 0.27] : at === 'geometry' ? [0.28, 0.42] : [0.36, 0.42];
    const height = `${Math.round(Math.max(low * all, Math.min(high * all, free)))}px`;
    if (this.host.style.height === height) return;
    this.host.style.height = height;
    placeSoon(this.app);
    // the first height is simply there; later ones glide
    if (this.host.classList.contains('still')) requestAnimationFrame(() => requestAnimationFrame(() => this.host.classList.remove('still')));
  }
}
