// Adding a bike by name, field by field (brand, model, version, year), then an optional step for the frame size
// and colour. One piece of UI for the garage (View 'add') and for an unknown bike before a flow (pick.ts, step
// 'form'). What each field offers and what is stored is decided in engine/addbike.ts; this file draws it.

import { knownBike, type CatalogData } from '../../../core/known.js';
import { decide } from '../../../core/conditions.js';
import { systemsOf, systemView } from '../engine/systems.js';
import { choose, fields, isNew, match, newBike, NO_VERSION, NOT_SURE, nextField, options, ready, sizes, specOf, toldFacts, type Field, type Named } from '../engine/addbike.js';
import { numberProblem } from '../engine/bikes.js';
import { today } from '../engine/store.js';
import type { App } from './app.js';
import { h, icon, ICON } from '../dom.js';

/** The screen's state, kept in the view so Back and a redraw keep it. */
export interface AddState {
  named: Named;
  /** the field opened by a tap; none: the first one not filled yet */
  open?: Field;
  /** after the name fields: frame size and colour (garage only) */
  step: 'fields' | 'extra';
  size?: string;
  colour?: string;
}

export const newAdd = (): AddState => ({ named: {}, step: 'fields' });

const LABEL: Record<Field, string> = { brand: 'Brand', model: 'Model', version: 'Version', year: 'Model year' };
const HINT: Record<Field, string> = { brand: 'e.g. Specialized', model: 'e.g. Allez', version: 'e.g. Elite', year: 'e.g. 2020' };
const optionText = (o: string) => (o === NO_VERSION ? 'No version' : o === NOT_SURE ? 'Not sure' : o);

const catalog = (app: App): CatalogData => app.c.bundle as CatalogData;
const models = (app: App) => catalog(app).models ?? [];

/** The fact's label from the bundle, else the screen's own word. */
const fieldLabel = (app: App, f: Field) => app.c.t(app.c.fact(`bike.${f}`)?.label) || LABEL[f];

/**
 * The name fields. `finish`: the button under them (the garage goes on to size and colour, a flow starts);
 * it is enabled once a brand and a model are given.
 */
export function addFields(app: App, s: AddState, set: (s: AddState) => void, finish: { label: string; test: string; run: () => void }): { body: HTMLElement[]; cta: HTMLElement[] } {
  const all = models(app);
  const n = s.named;
  const open = s.open ?? nextField(all, n);
  const pick = (f: Field, value: string) => set({ ...s, named: choose(all, n, f, value), open: undefined });

  const row = (f: Field, i: number, shown: Field[]): HTMLElement => {
    const reachable = i === 0 || n[shown[i - 1]] !== undefined;
    const value = n[f];
    if (f !== open || !reachable) {
      return h('button.opt.afield', { 'data-test': `add-field-${f}`, disabled: !reachable, onclick: () => set({ ...s, open: f }) },
        h('span.ol', h('small', fieldLabel(app, f)), h('span', value !== undefined ? optionText(value) : reachable ? 'Choose' : '–')),
      );
    }
    const input = h('input.text', {
      type: 'text', placeholder: `Type to search, ${HINT[f]}`, maxlength: 40, 'aria-label': fieldLabel(app, f), 'data-test': `add-input-${f}`,
      inputmode: f === 'year' ? 'numeric' : undefined, value: value !== undefined && value !== NO_VERSION && value !== NOT_SURE ? value : '',
    }) as HTMLInputElement;
    const offer = h('div.chips');
    const problem = h('div');
    /** a typed year outside the fact's range is refused with its reason */
    const yearProblem = (t: string) => (f === 'year' ? numberProblem(app.c.fact('bike.year'), Number(t)) : null);
    const use = (t: string) => {
      const why = yearProblem(t);
      if (why) problem.replaceChildren(h('div.note.bad', { role: 'alert', 'data-test': 'add-error' }, why));
      else pick(f, t);
    };
    const fill = () => {
      const t = input.value;
      const list = options(all, n, f, t);
      offer.replaceChildren(
        ...list.map((o) => h('button.cb', { 'aria-pressed': String(value === o), 'data-test': `add-opt-${optionText(o)}`, onclick: () => pick(f, o) }, optionText(o))),
        ...(isNew(all, n, f, t) ? [h('button.cb', { 'data-test': 'add-use', onclick: () => use(t) }, `Use “${t.trim()}”`)] : []),
      );
      problem.replaceChildren();
    };
    fill();
    input.addEventListener('input', fill);
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const list = options(all, n, f, input.value).filter((o) => o !== NO_VERSION && o !== NOT_SURE);
      if (isNew(all, n, f, input.value)) use(input.value);
      else if (list.length === 1) pick(f, list[0]);
    });
    return h('div.field.afield.open', { 'data-test': `add-field-${f}` },
      h('label', fieldLabel(app, f)),
      input,
      offer,
      h('small.addhint', all.length ? 'Not listed? Type it.' : 'Type it as written on the frame.'),
      problem,
    );
  };

  const shown = fields(all, n);
  const m = match(all, n);
  let found: HTMLElement | null = null;
  if (m) {
    const known = knownBike(catalog(app), { facts: toldFacts(all, n), spec: specOf(all, n) });
    // The same summaries as the garage's list of systems (engine/systems.ts); a system with nothing known is left out.
    // The header's facts (brand, model, year) are the fields above, so no summary repeats them.
    const header: string[] = app.c.bundle.header ?? [];
    const views = systemsOf(catalog(app).systems ?? [], known, decide)
      .map((s) => ({ s, v: systemView({ ...s, values: s.values.filter((k: string) => !header.includes(k)) }, known, decide, app.c) })).filter((x) => x.v.summary);
    found = h('div.field', { 'data-test': 'add-found' },
      h('div.note', `${[m.brand, m.model, m.version].filter(Boolean).join(' ')} is in the catalog: its parts are filled in.`),
      h('ul.list', { 'data-test': 'add-known' }, views.map(({ s, v }) =>
        h('li', h('div.li', h('span.tx',
          h('b', app.c.t(s.label)),
          h('span', v.summary),
        ))))),
      h('small.addhint', 'The catalog in this test build holds made-up sample bikes and parts.'),
    );
  }

  return {
    body: [
      h('h1.h2q', 'Which bike is it?'),
      h('p.lead', 'As written on the frame. Each field offers only what fits the one above.'),
      ...shown.map((f, i) => row(f, i, shown)),
      found,
    ].filter((x): x is HTMLElement => !!x),
    cta: [
      ready(n) ? null : h('small', 'Choose at least the brand and the model.'),
      h('button.btn.primary.wide', { 'data-test': finish.test, disabled: !ready(n), onclick: finish.run }, finish.label),
    ].filter((x): x is HTMLElement => !!x),
  };
}

/** The optional step: frame size (when the catalog model lists sizes) and frame colour. */
export function addExtra(app: App, s: AddState, set: (s: AddState) => void, save: (s: AddState) => void): { body: HTMLElement[]; cta: HTMLElement[] } {
  const list = sizes(models(app), s.named);
  // without a colour yet, the picker starts at the browser's own default (a colour value here would be an app colour: palette.test.ts)
  const colour = h('input', { type: 'color', value: s.colour, 'data-none': !s.colour, 'aria-label': 'Frame colour', 'data-test': 'add-colour' }) as HTMLInputElement;
  colour.addEventListener('change', () => set({ ...s, colour: colour.value }));
  return {
    body: [
      h('h1.h2q', 'Size and colour'),
      h('p.lead', 'Both are optional. You can change them later in the garage.'),
      list.length
        ? h('div.field',
            h('label', 'Frame size, as printed on the frame'),
            h('div.chips', [...list, NOT_SURE].map((z) => h('button.cb', {
              'aria-pressed': String((s.size ?? NOT_SURE) === z), 'data-test': `add-size-${optionText(z)}`,
              onclick: () => set({ ...s, size: z === NOT_SURE ? undefined : z }),
            }, optionText(z)))),
          )
        : null,
      h('div.field',
        h('label', 'Frame colour'),
        h('div.swatches', colour, h('small.addhint', s.colour ? 'Tap to change it' : 'Tap to choose any colour')),
      ),
    ].filter((x): x is HTMLElement => !!x),
    cta: [
      h('button.btn.primary.wide', { 'data-test': 'add-save', onclick: () => save(s) }, 'Add to my garage'),
      h('button.btn.plain.wide', { 'data-test': 'add-skip', onclick: () => save({ ...s, size: undefined, colour: undefined }) }, 'Skip'),
    ],
  };
}

// ---------------------------------------------------------------- the garage's "Add a bike" (View 'add')

/** Back on the garage's screen: from size and colour to the fields, from the fields to the garage. */
export function addBack(app: App, s: AddState): void {
  if (s.step === 'extra') app.go({ k: 'add', s: { ...s, step: 'fields' } });
  else app.go({ k: 'garage' });
}

export function renderAdd(app: App, s: AddState): HTMLElement {
  const set = (x: AddState) => app.go({ k: 'add', s: x });
  const save = (x: AddState) => {
    const nb = newBike(models(app), x.named, { size: x.size, colour: x.colour }, today());
    const b = app.store.addBike(nb.name, nb.facts, [], { spec: nb.spec, from: nb.from });
    app.toast(`Added "${b.name}" to your garage`);
    app.go({ k: 'bike', id: b.id });
  };
  const part = s.step === 'fields'
    ? addFields(app, s, set, { label: 'Next: size and colour', test: 'add-next', run: () => set({ ...s, step: 'extra' }) })
    : addExtra(app, s, set, save);
  return h('section.screen',
    h('div.wh',
      h('button.ib', { 'aria-label': 'Back', 'data-test': 'back', onclick: () => addBack(app, s) }, icon(ICON.back)),
      h('div.t', h('small', 'Garage'), h('b', 'Add a bike')),
    ),
    h('div.scroll', part.body),
    h('div.cta', part.cta),
  );
}
