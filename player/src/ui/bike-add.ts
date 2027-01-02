// What only some bikes have (battery and motor, suspension): the sheet of the Add ring that offers what the bike lacks,
// the question where there is more than one kind, and the button that takes it away again. What is offered, its wording
// and the values come from the bundle's systems (`add`, content/facts.yaml).

import type { Value } from '../../../core/conditions.js';
import { addChoice } from '../engine/systems.js';
import { h, icon, ICON, SYSTEM_ICON } from '../dom.js';
import { label, type Page } from './bike-parts.js';
import { answers, sheetHead } from './bike-sheet.js';

/** `BikeState.sheet` while the offer is open; `add:<system>` while it asks which kind (a fact's key has no colon). */
export const ADD = 'add';

/** What the sheet of the Add ring shows for `key`: the offers, or the kinds of one of them. */
export function addContent(p: Page, key: string, close: () => void): HTMLElement {
  const { c } = p.app;
  const asked = p.offers.find((s) => key === `${ADD}:${s.id}`);
  if (asked) {
    const { fact, values } = addChoice(asked);
    return h('div.in', { 'data-test': `sheet-${key}` },
      sheetHead(c.t(c.fact(fact)?.question) || label(p.app, fact), close),
      answers(p, fact, values, false, (v) => addSystem(p, asked, v)));
  }
  return h('div.in', { 'data-test': 'sheet-add' },
    sheetHead('What else does it have?', close),
    p.offers.map((s) => h('button.bk-offer', { 'data-test': `add-${s.id}`, onclick: () => choose(p, s) },
      h('span.pic', picture(p, s)),
      h('span.tx', h('b', c.t(s.add.label)), h('span', c.t(s.add.text))),
      icon(ICON.plus))));
}

function choose(p: Page, s: any): void {
  const { values } = addChoice(s);
  if (values.length === 1) return addSystem(p, s, values[0]);
  p.s.sheet = `${ADD}:${s.id}`;
  p.redraw();
}

function addSystem(p: Page, s: any, v: Value): void {
  p.s.added = s.id;
  p.set(addChoice(s).fact, v);
}

/** The button at the end of a system that can be taken away; it asks first. The names of its parts stay with the bike. */
export function removeButton(p: Page, s: any): HTMLElement {
  const words = p.app.c.t(s.add.remove);
  return h('button.bk-remove', {
    'data-test': `remove-${s.id}`,
    onclick: () => p.app.openOverlay({
      k: 'confirm',
      title: `${words}?`,
      text: 'The names of its parts stay saved. You can add it back at any time.',
      ok: 'Remove',
      run: () => {
        p.app.store.setFact(p.bike, addChoice(s).fact, s.add.without);
        p.go(null);
      },
    }),
  }, words);
}

/** Pictures drawn once: the sheet redraws, and drawing one takes a moment. */
const pictures = new Map<string, string | null>();

/** This bike with the system on it, as the system's own page shows it; its icon without the 3D view. */
function picture(p: Page, s: any): Element {
  const { fact, values } = addChoice(s);
  const facts = { ...p.known.values, [fact]: values[0] };
  const key = JSON.stringify([s.id, facts]);
  if (p.picture && !pictures.has(key)) {
    if (pictures.size > 10) pictures.clear();
    const px = 108 * Math.min(3, Math.max(2, window.devicePixelRatio));
    pictures.set(key, p.app.stage.snapshot?.(facts, px, px, p.bike.name, s.id) ?? null);
  }
  const url = p.picture && pictures.get(key);
  return url ? h('img', { src: url, alt: '' }) : icon(SYSTEM_ICON[s.icon] ?? ICON.garage);
}
