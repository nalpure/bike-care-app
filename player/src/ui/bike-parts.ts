// Shared by the screens of the bike page (ui/bike.ts and ui/bike-*.ts): what the page has open, what a screen gets to
// work with, and the two ways a redraw leaves the user's finger and field alone (`swap`, `later`).

import { knownBike, sourceLine, type CatalogData, type Known } from '../../../core/known.js';
import type { Bike } from '../../../core/garage.js';
import type { Value } from '../../../core/conditions.js';
import { FROM_NOW } from '../engine/months.js';
import { knownShare } from '../engine/systems.js';
import { today } from '../engine/store.js';
import { h, icon, ICON, SYSTEM_ICON } from '../dom.js';
import type { App } from './app.js';

/**
 * What the bike page has open. It lives in the app's view (`View` 'bike'), so a guide started here comes back to the
 * same place, and the bike opened anew from the garage starts on its main screen.
 */
export interface BikeState {
  /** null: the main screen; 'about', 'geometry', 'service', 'riding', or a system's id */
  at: string | null;
  /** the fact whose sheet is open */
  sheet: string | null;
  menu: boolean;
  /** the name is being changed */
  naming: boolean;
  /** "Exact parts" is open */
  parts: boolean;
  /** the measure Geometry shows (index in `Content.measures`) */
  measure: number;
  /** Service: the open row, its history, the rows as first listed, the days taken away since */
  row: string | null;
  history: boolean;
  order: string[];
  removed: Array<{ job: string; day: string }>;
  /** How much you ride: the chosen columns (engine/months.ts) */
  chosen: number[];
  scroll: number;
}

export const newState = (at: string | null = null): BikeState => ({
  at, sheet: null, menu: false, naming: false, parts: false, measure: 0,
  row: null, history: false, order: [], removed: [], chosen: [FROM_NOW], scroll: 0,
});

/** The open bike page, as its screens see it. */
export interface Page {
  readonly app: App;
  readonly s: BikeState;
  /** read anew at every redraw */
  bike: Bike;
  known: Known;
  /** the systems this bike shows (bundle.systems) */
  systems: any[];
  /** there is a 3D view: not in text-only mode */
  readonly picture: boolean;
  go(at: string | null): void;
  /** stores a told value (undefined clears it), closes the sheet and redraws */
  set(key: string, v: Value | undefined): void;
  redraw(): void;
  /** only the 3D view: the measure changed under the finger; `sliding`: the open measure's number while its slider moves, not stored yet */
  drawStage(sliding?: number): void;
  /** the answers of the open sheet that have a numbered dot on the bike, in the order of their numbers */
  spots(key: string): string[];
}

/** One screen of the page. `update` brings it up to date in place; `shown` runs once it is on the page and when its size changes. */
export interface Part {
  el: HTMLElement;
  update(): void;
  shown?(): void;
}

/** A screen that is simply built again at every redraw. */
export function builtPart(build: () => HTMLElement): Part {
  const part: Part = { el: build(), update: () => { part.el = swap(part.el, build()); } };
  return part;
}

/** What is known about a bike: what was told, its catalog model and its components. Every bike screen reads this, never `bike.facts` alone. */
export const verdict = (app: App, b: Bike): Known => knownBike(app.c.bundle as CatalogData, b);

export const label = (app: App, key: string): string => app.c.t(app.c.fact(key)?.label) || key;

/** Where a known value came from, in the wording of "Made for your bike"; '' for a value not known. */
export const source = (p: Page, key: string): string => sourceLine(p.known.from[key] ?? [], p.app.c.sourceNames(), today());

export const chevron = () => icon(ICON.chevron);

/** The heading of a screen; it takes the focus when the screen opens and the button that opened it is gone. */
export const title = (text: string) => h('h1.bk-title', { tabindex: -1 }, text);

// ---------------------------------------------------------------- redraws

const nameOf = (e: Element) => (e as HTMLElement).dataset.test ?? `${e.tagName}.${e.className}`;

/**
 * Puts `fresh` in the place of `old`. The field the user is in (a number half typed, an open date or colour picker)
 * stays as it is: a new one would lose the text, the focus and the picker. So the elements around the field stay too,
 * and everything beside them is new. When the field's place is gone in `fresh`, it stays where it was until it is left
 * (the page redraws then). Elements are matched by `data-test`, else by tag and class. Returns the element on the page.
 */
export function swap(old: HTMLElement, fresh: HTMLElement): HTMLElement {
  const field = document.activeElement;
  if (!field?.matches('input, textarea') || field === old || !old.contains(field)) {
    old.replaceWith(fresh);
    return fresh;
  }
  const at = [...old.children].findIndex((e) => e.contains(field));
  const keep = old.children[at] as HTMLElement;
  const twin = [...fresh.children].find((e) => nameOf(e) === nameOf(keep)) as HTMLElement | undefined;
  const nodes = [...fresh.childNodes];
  const cut = twin ? nodes.indexOf(twin) : Math.min(at, nodes.length);
  old.className = fresh.className;
  while (old.firstChild !== keep) old.firstChild!.remove();
  while (old.lastChild !== keep) old.lastChild!.remove();
  keep.before(...nodes.slice(0, cut));
  keep.after(...nodes.slice(twin ? cut + 1 : cut));
  if (twin && keep !== field) swap(keep, twin);
  return old;
}

let pressed = false;
let waiting: (() => void) | null = null;
const flush = () => setTimeout(() => {
  if (pressed) return;
  const run = waiting;
  waiting = null;
  run?.();
});
document.addEventListener('pointerdown', () => { pressed = true; }, true);
for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { pressed = false; flush(); }, true);

/**
 * Redraws once the tap that is under way is over. A tap on a button first takes the focus from a field, which fires its
 * `change`; a redraw right there would replace the button before its `click`, and the tap would do nothing.
 */
export function later(redraw: () => void): void {
  waiting = redraw;
  if (!pressed) flush();
}

// ---------------------------------------------------------------- rings

const SVG = 'http://www.w3.org/2000/svg';
const R = 22;
const ROUND = 2 * Math.PI * R;

/** The entries of the page: every system the bike shows, then Geometry. The ring says how much of it is known. */
function entries(p: Page): Array<{ id: string; label: string; icon: string; known: number; of: number }> {
  const c = p.app.c;
  return [
    ...p.systems.map((s) => ({ id: s.id as string, label: c.t(s.label) || s.id, icon: SYSTEM_ICON[s.icon] ?? ICON.garage, ...knownShare(s.values ?? [], p.known) })),
    { id: 'geometry', label: 'Geometry', icon: ICON.ruler, ...knownShare(c.measures().map((m) => m.key), p.known) },
  ];
}

/** Draws the rings into a box, or brings the ones there up to date, so a ring glides on when an answer fills it. */
export function rings(box: HTMLElement, p: Page, dock: boolean): void {
  const all = entries(p);
  const ids = all.map((e) => e.id).join();
  if (box.dataset.ids !== ids) {
    box.dataset.ids = ids;
    box.classList.toggle('four', all.length > 6);
    box.replaceChildren(...all.map((e) => ring(e, () => p.go(dock && p.s.at === e.id ? null : e.id))));
  }
  all.forEach((e, i) => {
    const b = box.children[i] as HTMLElement;
    b.classList.toggle('empty', !e.known);
    if (dock) b.setAttribute('aria-pressed', String(p.s.at === e.id));
    b.setAttribute('aria-label', `${e.label}, ${e.known} of ${e.of} known`);
    b.querySelector<SVGElement>('.arc')!.style.strokeDasharray = `${(ROUND * e.known) / e.of} ${ROUND}`;
  });
}

function ring(e: { id: string; label: string; icon: string }, onclick: () => void): HTMLElement {
  const pic = document.createElementNS(SVG, 'svg');
  pic.setAttribute('viewBox', '0 0 48 48');
  pic.setAttribute('aria-hidden', 'true');
  for (const cls of ['track', 'arc']) {
    const c = document.createElementNS(SVG, 'circle');
    for (const [k, v] of Object.entries({ class: cls, cx: 24, cy: 24, r: R, transform: 'rotate(-90 24 24)' })) c.setAttribute(k, String(v));
    pic.append(c);
  }
  const g = document.createElementNS(SVG, 'g');
  g.setAttribute('transform', 'translate(13 13) scale(.917)');
  g.append(...icon(e.icon).childNodes);
  pic.append(g);
  return h('button.ring', { type: 'button', 'data-test': `ring-${e.id}`, onclick }, pic, h('span', e.label));
}
