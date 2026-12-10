// The bike page: a 3D preview, the bike's name and a line saying who it is, then three tabs: Components (one
// row per system of the bundle; a row opens the system with its values and parts), Geometry (a table and a 2D
// drawing) and Service (a traffic light per job). Everything shown is what is known about the bike (`knownBike`,
// core/known.ts: what the user told, its catalog model, the components in its slots); what a row shows and which
// parts a system has are decided in engine/systems.ts. Labels, systems, ranges, jobs and intervals come from the bundle.

import { decide, type Value } from '../../../core/conditions.js';
import { knownBike, type CatalogData, type Known } from '../../../core/known.js';
import { fitProblem, numberProblem } from '../engine/bikes.js';
import { redItems, serviceItems, type Light, type ServiceItem } from '../engine/service.js';
import { headerLine, shownValue, sourceLine, systemsOf, systemView, type SourceNames } from '../engine/systems.js';
import { todos, type Bike } from '../../../core/garage.js';
import { today } from '../engine/store.js';
import type { App } from './app.js';
import { h, icon, ICON, SYSTEM_ICON } from '../dom.js';
import { renderSchematic } from './schematic.js';

export type BikeTab = 'components' | 'geometry' | 'service';

const TABS: Array<[BikeTab, string]> = [
  ['components', 'Components'],
  ['geometry', 'Geometry'],
  ['service', 'Service'],
];

/** The page's own system for the header facts (who the bike is), opened from the line under the name. */
const ABOUT = 'about';

/** What the page has open. Kept while the user stays on the same bike. */
const ui = { id: '', tab: 'components' as BikeTab, system: null as string | null, edit: null as string | null, sel: null as string | null };

/** The values the stage was last asked to preview, so a redraw of the page does not restart the 3D view. */
let previewSig = '';
export function endPreview(app: App): void {
  previewSig = '';
  app.stage.endPreview?.();
}

/** Back on the bike page: from a system to the list of systems, else `leave` (the garage). */
export function bikeBack(app: App, leave: () => void): () => void {
  return () => {
    if (ui.system === null) return leave();
    ui.system = null;
    ui.edit = null;
    app.render();
  };
}

/** The frame's colour while none is set: the 3D view's plain paint (palette.css, --m-paint). */
const PLAIN_PAINT = '#59616c';

const label = (app: App, key: string) => app.c.t(app.c.fact(key)?.label) || key;
/** What is known about a bike: what was told, its catalog model and its components. Every bike screen reads this, never `bike.facts` alone. */
export const verdict = (app: App, b: Bike): Known => knownBike(app.c.bundle as CatalogData, b);

function sourceNames(app: App): SourceNames {
  const c = app.c;
  return {
    flow: (id) => {
      const tut = c.ix.tutorials.get(id);
      if (tut) return c.t(c.jobTitle(tut.job ?? id));
      return c.t(c.ix.diagnoses.get(id)?.symptom) || c.t(c.ix.checks.get(id)?.title) || undefined;
    },
    model: (id) => {
      const m = (c.bundle.models ?? []).find((x: any) => x.id === id);
      return m ? [m.brand, m.model, m.version].filter(Boolean).join(' ') : undefined;
    },
    component: (id) => (c.bundle.components ?? []).find((x: any) => x.id === id)?.name,
  };
}

/** The grey line under a known value or part: where it came from. */
function source(app: App, known: Known, key: string): HTMLElement | null {
  const s = sourceLine(known.from[key], sourceNames(app), today());
  return s ? h('p.src', { 'data-test': `src-${key}` }, s) : null;
}

// ---------------------------------------------------------------- red banner

/** One line when a job is overdue or a finding says not to ride; null when nothing is red. */
export function redText(app: App, b: Bike): string | null {
  const items = redItems(b, [...app.c.ix.jobs.values()], today());
  if (!items.length) return null;
  return items.map((i) => app.c.jobTitle(i.job)).join(', ');
}

export function redBanner(app: App, b: Bike): HTMLElement | null {
  const t = redText(app, b);
  return t ? h('div.note.bad', { role: 'status', 'data-test': 'red-banner' }, h('b', 'Needs attention: '), t) : null;
}

// ---------------------------------------------------------------- editing one value

/** Sets a told value (the store dates it); undefined clears what the user set, so the model's value shows again. */
function setter(app: App, b: Bike, key: string) {
  return (v: Value | undefined) => {
    app.store.setFact(b, key, v);
    ui.edit = null;
    app.render();
  };
}

function editor(app: App, b: Bike, known: Known, key: string): HTMLElement {
  const f = app.c.fact(key) ?? { key };
  const set = setter(app, b, key);
  const told = b.facts[key] !== undefined;
  const cur = known.values[key];
  const clear = told ? h('button.btn', { onclick: () => set(undefined), 'data-test': 'fact-clear' }, 'Clear') : null;
  const values = app.c.factValues(key);
  if (values.length) {
    return h('div.field',
      h('div.chips', { role: 'group', 'aria-label': label(app, key) },
        values.map((v) => h('button.cb', { 'aria-pressed': String(String(cur) === String(v)), onclick: () => set(v), 'data-test': `fact-${key}-${v}` }, app.c.valueText(key, v))),
      ),
      clear);
  }
  const isNum = f.type === 'number';
  const err = h('div.note.bad', { role: 'alert', 'data-test': 'fact-error', hidden: true });
  const inp = h('input.text', {
    value: cur === undefined ? '' : String(cur), type: isNum ? 'number' : 'text',
    inputmode: isNum ? 'decimal' : undefined, step: isNum ? 'any' : undefined, maxlength: isNum ? undefined : 60,
    'aria-label': label(app, key), 'data-test': `fact-${key}`,
  }) as HTMLInputElement;
  const save = () => {
    const raw = inp.value.trim();
    if (raw === '') return set(undefined);
    if (!isNum) return set(raw);
    const n = Number(raw);
    const why = numberProblem(f, n) ?? (key.startsWith('geometry.') ? fitProblem(known.values, key, n, (k) => label(app, k)) : null);
    if (why) {
      err.textContent = `${label(app, key)}: ${why}`;
      err.hidden = false;
      return;
    }
    set(n);
  };
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  inp.addEventListener('input', () => (err.hidden = true));
  return h('div.field', inp, err, h('div.row2', clear, h('button.btn.primary', { onclick: save, 'data-test': 'fact-save' }, 'Save')));
}

/** A line "Label ... value" with where it came from under it; a tap opens the editor. A value not known is quiet. */
function valueRow(app: App, b: Bike, known: Known, key: string, onOpen?: (key: string) => void): HTMLElement {
  if (key === 'bike.colour') return colourRow(app, b, known, key);
  const open = ui.edit === key;
  const v = known.values[key];
  const f = app.c.fact(key);
  return h(v === undefined ? 'div.frow.quiet' : 'div.frow', { 'data-test': `row-${key}` },
    h('button.fline', {
      'aria-expanded': String(open),
      onclick: () => {
        ui.edit = open ? null : key;
        onOpen?.(key);
        app.render();
      },
    }, h('span.fl', label(app, key)), h('span.fv', v === undefined ? 'Add' : shownValue(app.c, key, v))),
    v === undefined ? null : source(app, known, key),
    open ? h('div.fedit', f?.help ? h('p.s', app.c.t(f.help)) : null, editor(app, b, known, key)) : null,
  );
}

/** The frame colour: one swatch that opens the device's full colour picker. */
function colourRow(app: App, b: Bike, known: Known, key: string): HTMLElement {
  const cur = known.values[key];
  const ok = cur !== undefined && /^#[0-9a-f]{6}$/i.test(String(cur));
  const pick = h('input.swatch', { type: 'color', value: ok ? String(cur).toLowerCase() : PLAIN_PAINT, 'aria-label': label(app, key), 'data-test': 'colour' }) as HTMLInputElement;
  pick.addEventListener('change', () => setter(app, b, key)(pick.value.toLowerCase()));
  return h('div.frow', { 'data-test': `row-${key}` },
    h('label.fline', h('span.fl', label(app, key)), h('span.fv', ok ? '' : 'Pick a colour'), pick),
    ok ? source(app, known, key) : null,
  );
}

/** A part: its name with where it came from (a tap edits it), or a quiet field to type its name. */
function partRow(app: App, b: Bike, known: Known, key: string): HTMLElement {
  if (known.values[key] !== undefined) return valueRow(app, b, known, key);
  const inp = h('input.text.partin', { placeholder: 'Type its name', maxlength: 60, 'aria-label': label(app, key), 'data-test': `part-${key}` }) as HTMLInputElement;
  const save = () => inp.value.trim() && setter(app, b, key)(inp.value.trim());
  inp.addEventListener('change', save);
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());
  return h('div.frow.quiet', { 'data-test': `row-${key}` }, h('label.fline', h('span.fl', label(app, key)), inp));
}

// ---------------------------------------------------------------- tabs

function systemDefs(app: App): any[] {
  return app.c.bundle.systems ?? [];
}

function systemIcon(s: any): SVGSVGElement {
  return icon(SYSTEM_ICON[s.icon] ?? ICON.garage);
}

function systemPage(app: App, b: Bike, known: Known, s: any): HTMLElement {
  const v = systemView(s, known, decide, app.c);
  const known1 = v.values.filter((x) => x.known);
  const rest = v.values.filter((x) => !x.known);
  return h('div.syspage', { 'data-test': `system-page-${s.id}` },
    h('button.link.back', { 'data-test': 'system-back', onclick: () => { ui.system = null; ui.edit = null; app.render(); } }, icon(ICON.back), 'All components'),
    h('h2.h2g', s.icon ? systemIcon(s) : null, app.c.t(s.label) || s.id),
    known1.length ? h('div.group', known1.map((x) => valueRow(app, b, known, x.key))) : null,
    v.parts.length ? [h('h3.h3s', 'Parts'), h('div.group', v.parts.map((p) => partRow(app, b, known, p.key)))] : null,
    rest.length ? [known1.length || v.parts.length ? h('h3.h3s.quiet', 'More') : null, h('div.group', rest.map((x) => valueRow(app, b, known, x.key)))] : null,
  );
}

function components(app: App, b: Bike, known: Known): HTMLElement {
  if (ui.system === ABOUT) {
    return systemPage(app, b, known, { id: ABOUT, label: 'About this bike', values: app.c.bundle.header ?? [], parts: [] });
  }
  const shown = systemsOf(systemDefs(app), known, decide);
  const open = shown.find((s) => s.id === ui.system);
  if (open) return systemPage(app, b, known, open);
  const views = shown.map((s) => ({ s, v: systemView(s, known, decide, app.c) }));
  const empty = views.every(({ v }) => !v.summary && !v.colour);
  return h('div.gcards',
    empty ? h('p.s.learn', { 'data-test': 'learns' }, 'The app learns your bike as you fix it: when a guide needs to know something, it asks once and keeps the answer here.') : null,
    views.map(({ s, v }) => {
      const dot = v.colour ? h('span.cdot', { 'aria-hidden': 'true' }) : null;
      if (dot) dot.style.backgroundColor = v.colour!;
      return h(v.summary || v.colour ? 'button.gcard' : 'button.gcard.quiet', { 'data-test': `system-${s.id}`, onclick: () => { ui.system = s.id; ui.edit = null; app.render(); } },
        h('span.gic', systemIcon(s)),
        h('span.tx', h('b', app.c.t(s.label) || s.id), v.summary || dot ? h('span.s', { 'data-test': `summary-${s.id}` }, dot, v.summary) : null),
        h('span.chev', icon(ICON.back)),
      );
    }));
}

/** Facts a system shows (wheel size is under Wheels) are not repeated under Geometry. */
function geometry(app: App, b: Bike, known: Known): HTMLElement {
  const inSystem = new Set(systemDefs(app).flatMap((s) => s.values ?? []));
  const keys = [...app.c.ix.facts.keys()].filter((k) => k.startsWith('geometry.') && !inSystem.has(k));
  const drawing = h('div.sc', renderSchematic(known.values, ui.sel, (k) => label(app, k)));
  return h('div.geo',
    h('div.geoview', drawing, h('p.s', 'Tap a row to see what it measures. Values not known yet are drawn as typical ones.')),
    h('div.group', keys.map((k) => valueRow(app, b, known, k, (key) => { ui.sel = key; }))),
  );
}

const LIGHT_TEXT: Record<Light, string> = { green: 'OK', yellow: 'Soon', red: 'Overdue', unknown: 'Not known' };

function serviceRow(app: App, b: Bike, i: ServiceItem): HTMLElement {
  const job = app.c.job(i.job);
  const go = () => {
    const t = job?.tutorial && app.c.ix.tutorials.has(job.tutorial) ? { tutorial: job.tutorial } : { job: i.job };
    app.start(i.todos[0] ? { job: i.job, urgency: i.todos[0].urgency, params: i.todos[0].pos ? { pos: i.todos[0].pos } : {} } : t, b);
  };
  const sub = i.light === 'unknown'
    ? 'Enter how far you ride to see this.'
    : i.why || (i.km !== undefined && i.interval ? `about ${i.km} km since last time (every ${i.interval} km)` : '');
  return h('li', h('button.li', { 'data-test': `service-${i.job}`, onclick: go },
    h('span.dot', { class: i.light, 'aria-hidden': 'true' }),
    h('span.tx', h('b', app.c.jobTitle(i.job)), sub ? h('span', sub) : null),
    h('span.badge', { class: i.light === 'red' ? 'warn' : '', 'data-light': i.light }, LIGHT_TEXT[i.light]),
  ));
}

function service(app: App, b: Bike): HTMLElement {
  const jobs = [...app.c.ix.jobs.values()];
  const items = serviceItems(b, jobs, today());
  const km = h('input.text', {
    type: 'number', inputmode: 'numeric', min: 0, max: 2000, placeholder: 'e.g. 40', value: b.kmPerWeek ?? '',
    'aria-label': 'Kilometres per week, roughly', 'data-test': 'km-week',
  }) as HTMLInputElement;
  const save = () => {
    const n = Number(km.value);
    if (km.value.trim() === '' || !Number.isFinite(n) || n < 0 || n > 2000) return app.toast('Enter a distance between 0 and 2000 km.');
    b.kmPerWeek = Math.round(n);
    app.store.save();
    app.render();
  };
  km.addEventListener('keydown', (e) => e.key === 'Enter' && save());
  const unverified = jobs.some((j) => j.service && /^<.*>$/.test(String(j.service.source ?? '')));
  return h('div',
    h('div.field',
      h('label', 'Kilometres per week, roughly'),
      h('div.inl', km, h('button.btn.primary', { onclick: save, 'data-test': 'km-save' }, 'Save')),
      h('p.s', `Used to estimate the distance since each job was last done (since ${b.added}, the day the bike was added, if never).`),
    ),
    items.length
      ? h('ul.list', { 'data-test': 'service-list' }, items.map((i) => serviceRow(app, b, i)))
      : h('div.note', 'No service items yet.'),
    unverified ? h('p.s', 'The service distances in this test build are placeholders and not checked. Follow the maker\'s advice for your bike.') : null,
  );
}

// ---------------------------------------------------------------- the page

export function renderBike(app: App, id: string, back: () => void): HTMLElement | null {
  const b = app.store.bike(id);
  if (!b) return null;
  if (ui.id !== id) Object.assign(ui, { id, tab: 'components', system: null, edit: null, sel: null });
  const known = verdict(app, b);

  const nameInput = h('input.text', { value: b.name, maxlength: 32, placeholder: 'Name this bike', 'aria-label': 'Bike name', 'data-test': 'bike-name' }) as HTMLInputElement;
  nameInput.addEventListener('change', () => {
    b.name = nameInput.value.trim() || b.name;
    app.store.save();
    app.render();
  });
  const who = headerLine(app.c.bundle.header ?? [], known, app.c, b.name);
  const about = () => { ui.tab = 'components'; ui.system = ABOUT; ui.edit = null; app.render(); };
  const header = h(who ? 'button.hdline' : 'button.hdline.quiet', { 'data-test': 'header', onclick: about }, who || 'Add brand, model and type');

  const pv = h('div.pv', { 'data-test': 'preview' });
  const sig = JSON.stringify([b.id, known.values]);
  if (app.stage.preview) {
    if (sig !== previewSig) {
      app.stage.preview(known.values, pv, { name: b.name });
      previewSig = sig;
    } else {
      pv.append(app.stage.el);
    }
  }
  const open = todos(b);

  const tabs = h('div.tabs2', { role: 'tablist' }, TABS.map(([k, text]) =>
    h('button', {
      role: 'tab', 'aria-selected': String(ui.tab === k), 'data-test': `tab-${k}`,
      onclick: () => { ui.tab = k; ui.edit = null; ui.system = null; app.render(); },
    }, text)));
  const body = ui.tab === 'components' ? components(app, b, known) : ui.tab === 'geometry' ? geometry(app, b, known) : service(app, b);

  return h('section.screen',
    h('div.wh', h('button.ib', { 'aria-label': 'Back', onclick: bikeBack(app, back) }, icon(ICON.back)), h('div.t', h('small', 'Garage'), h('b', b.name))),
    h('div.scroll',
      h('div.bikepage',
        h('div.bp-top',
          pv,
          h('div.field', h('label', 'Name'), nameInput, header),
        ),
        h('div.bp-main',
          redBanner(app, b),
          open.length && ui.tab !== 'service' ? h('div.note', `${open.length === 1 ? 'One to-do item' : `${open.length} to-do items`}. See Service.`) : null,
          tabs,
          h('div.tabbody', { 'data-tab': ui.tab }, body),
          h('button.link', { 'data-test': 'remove-bike', onclick: () => app.confirmDelete(b, () => (app.view = { k: 'garage' })) }, 'Delete this bike'),
        ),
      ),
    ),
  );
}
