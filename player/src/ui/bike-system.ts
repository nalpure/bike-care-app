// One system of the bike ("Gears"), and "About this bike" (the header facts): one calm list of what is asked about it;
// a tap opens the answers in a sheet (ui/bike-sheet.ts). Then the exact parts, folded away. No service in here.

import { answerParts, knownShare, shownValue, systemView } from '../engine/systems.js';
import { decide } from '../../../core/conditions.js';
import { h, icon, ICON } from '../dom.js';
import { builtPart, chevron, label, later, source, title, type Page, type Part } from './bike-parts.js';

export const ABOUT = 'about';

/** The open system as the bundle describes it; the header facts look like one. */
function openSystem(p: Page): any {
  const c = p.app.c;
  if (p.s.at === ABOUT) return { id: ABOUT, label: 'About this bike', values: c.bundle.header ?? [], parts: [] };
  return p.systems.find((s) => s.id === p.s.at);
}

export function systemPart(p: Page): Part {
  return builtPart(() => {
    const c = p.app.c;
    const s = openSystem(p);
    const keys: string[] = s.values ?? [];
    const { known, of } = knownShare(keys, p.known);
    const { parts } = systemView(s, p.known, decide, c);
    return h('div.bk-part', { 'data-test': `system-page-${s.id}` },
      h('div.bk-row', title(c.t(s.label) || s.id), h('span.bk-of', { 'data-test': 'known-of' }, `${known} of ${of} known`)),
      h('div.bk-facts', { 'data-test': 'facts' }, keys.map((k) => (k === 'bike.colour' ? colourRow(p, k) : factRow(p, k)))),
      parts.length ? exactParts(p, parts.map((x) => x.key)) : null,
    );
  });
}

function factRow(p: Page, key: string): HTMLElement {
  const c = p.app.c;
  const v = p.known.values[key];
  const open = () => {
    p.s.sheet = key;
    p.redraw();
  };
  const text = v !== undefined ? answerParts(shownValue(c, key, v))[0] : c.factValues(key).length ? 'Choose' : 'Add';
  return h(v === undefined ? 'button.bk-fact.no' : 'button.bk-fact', { 'data-test': `row-${key}`, 'aria-haspopup': 'dialog', 'aria-expanded': String(p.s.sheet === key), onclick: open },
    h('span', label(p.app, key)), h('b', text), chevron());
}

/** The frame colour: the device's own picker behind a swatch. */
function colourRow(p: Page, key: string): HTMLElement {
  const v = p.known.values[key];
  const known = v !== undefined && /^#[0-9a-f]{6}$/i.test(String(v));
  // not known: the plain paint the 3D view draws
  const plain = getComputedStyle(document.documentElement).getPropertyValue('--m-paint').trim();
  const pick = h('input', { type: 'color', value: (known ? String(v) : plain).toLowerCase(), 'aria-label': label(p.app, key), 'data-test': 'colour' }) as HTMLInputElement;
  pick.addEventListener('change', () => {
    p.app.store.setFact(p.bike, key, pick.value.toLowerCase());
    later(p.redraw);
  });
  return h(known ? 'label.bk-fact' : 'label.bk-fact.no', { 'data-test': `row-${key}` }, h('span', label(p.app, key)), known ? null : h('b', 'Choose'), pick);
}

function exactParts(p: Page, keys: string[]): HTMLElement {
  const named = keys.filter((k) => p.known.values[k] !== undefined).length;
  const box = h('details.bk-parts', { open: p.s.parts, 'data-test': 'parts' },
    h('summary', { 'data-test': 'parts-open' }, h('span', 'Exact parts'), h('b', named ? `${named} of ${keys.length} named` : 'None named yet'), icon(ICON.chevron)),
    keys.map((k) => partField(p, k))) as HTMLDetailsElement;
  box.addEventListener('toggle', () => { if (box.isConnected) p.s.parts = box.open; });
  return box;
}

function partField(p: Page, key: string): HTMLElement {
  const v = p.known.values[key];
  const inp = h('input', { value: v === undefined ? '' : String(v), placeholder: 'Type its name', maxlength: 60, 'aria-label': label(p.app, key), 'data-test': `part-${key}`, enterkeyhint: 'done' }) as HTMLInputElement;
  inp.addEventListener('change', () => {
    p.app.store.setFact(p.bike, key, inp.value.trim() || undefined);
    later(p.redraw);
  });
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());
  const from = source(p, key);
  return h('label.bk-part1', { 'data-test': `row-${key}` }, h('span', label(p.app, key)), h('span.in', { 'data-test': `in-${key}` }, inp, from ? h('small', { 'data-test': `src-${key}` }, from) : null));
}
