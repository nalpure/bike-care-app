// The first screen of every flow: which bike is it? A bike from the garage, or an unknown bike,
// described either by its name, field by field (ui/addbike.ts; a catalog match starts the flow with
// its model), or by answering the flow's questions as they come.

import { specOf, toldFacts } from '../engine/addbike.js';
import type { CatalogData } from '../../../core/known.js';
import type { Start } from '../../../core/journey.js';
import type { App, View } from './app.js';
import { h, icon, ICON } from '../dom.js';
import { bikeSummary, thumb } from './home.js';
import { addFields, newAdd, type AddState } from './addbike.js';

export type PickStep =
  | { k: 'list' }
  | { k: 'unknown' }
  | { k: 'form'; s: AddState };

type PickView = Extract<View, { k: 'pick' }>;

/** What the flow is, for the header: the symptom, the guide or the check. */
export function flowTitle(app: App, start: Start): string {
  const c = app.c;
  if ('diagnosis' in start) return c.ix.diagnoses.get(start.diagnosis)?.symptom ?? start.diagnosis;
  if ('tutorial' in start) {
    const t = c.ix.tutorials.get(start.tutorial);
    return t ? c.jobTitle(t.job) : start.tutorial;
  }
  if ('check' in start) return c.ix.checks.get(start.check)?.title ?? start.check;
  return c.jobTitle(start.job);
}

function head(app: App, v: PickView, title: string, back: () => void): HTMLElement {
  return h('div.wh',
    h('button.ib', { 'aria-label': 'Back', 'data-test': 'back', onclick: back }, icon(ICON.back)),
    h('div.t', h('small', flowTitle(app, v.start)), h('b', title)),
  );
}

/** The list on Care the flow was chosen from; a to-do item starts on its bike and never shows the picker. */
function doorOf(start: Start): View {
  if ('diagnosis' in start) return { k: 'door', kind: 'diagnosis' };
  if ('tutorial' in start) return { k: 'door', kind: 'tutorial' };
  if ('check' in start) return { k: 'door', kind: 'routine' };
  return { k: 'home' };
}

/** What the back arrow does on each step; the edge swipe and the browser's back do the same. */
export function pickBack(app: App, v: PickView): void {
  const step = v.step;
  const to = (s: PickStep) => app.go({ ...v, step: s });
  if (step.k === 'list') app.go(doorOf(v.start));
  else if (step.k === 'unknown') to({ k: 'list' });
  else to({ k: 'unknown' });
}

export function renderPick(app: App, v: PickView): HTMLElement {
  const step = v.step;
  const to = (s: PickStep) => app.go({ ...v, step: s });
  const screen = (title: string, back: () => void, body: (HTMLElement | null)[], cta?: (HTMLElement | null)[]) =>
    h('section.screen', head(app, v, title, back), h('div.scroll', body), cta ? h('div.cta', cta) : null);

  if (step.k === 'list') {
    const bikes = app.store.garage();
    return screen('Which bike?', () => app.go(doorOf(v.start)), [
      h('h1.h2q', 'Which bike is it?'),
      bikes.length
        ? h('ul.list.pickbikes', bikes.map((b) => h('li', h('button.li', { 'data-test': `pick-${b.id}`, onclick: () => app.run(v.start, b, {}, v) },
          thumb(app, b),
          h('span.tx', h('b', b.name), h('span', bikeSummary(app, b))),
        ))))
        : h('p.lead', 'Your garage is empty.'),
      h('button.opt', { 'data-test': 'pick-unknown', onclick: () => to({ k: 'unknown' }) },
        h('span.ol', h('span', 'An unknown bike'), h('small', 'Not in your garage yet')),
      ),
    ]);
  }

  if (step.k === 'unknown') {
    return screen('An unknown bike', () => to({ k: 'list' }), [
      h('h1.h2q', 'How do you want to describe it?'),
      h('div.qopts',
        h('button.opt', { 'data-test': 'unknown-complete', onclick: () => to({ k: 'form', s: newAdd() }) },
          h('span.ol', h('span', 'Add the complete bike'), h('small', 'Best if you bought it complete and know its exact name')),
        ),
        h('button.opt', { 'data-test': 'unknown-questions', onclick: () => app.run(v.start, null, {}, v) },
          h('span.ol', h('span', 'Answer a few questions'), h('small', 'Only what this needs')),
        ),
      ),
    ]);
  }

  // the name, field by field: a catalog match runs the flow with its model, typed fields as told facts
  const models = (app.c.bundle as CatalogData).models ?? [];
  const n = step.s.named;
  const part = addFields(app, step.s, (s) => to({ k: 'form', s }), {
    label: 'Continue', test: 'add-continue', run: () => app.run(v.start, null, toldFacts(models, n), v, specOf(models, n)),
  });
  return screen('The complete bike', () => to({ k: 'unknown' }), part.body, part.cta);
}
