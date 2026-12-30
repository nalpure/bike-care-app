// The bike page's main screen, under the picture: the name, who the bike is, one line that opens Service, and the rings
// that lead to everything known about the bike.

import { UNKNOWN } from '../../../core/conditions.js';
import type { Finding } from '../../../core/garage.js';
import { serviceLine, type ServiceLine } from '../engine/service-page.js';
import { aboutLine } from '../engine/systems.js';
import { today } from '../engine/store.js';
import { h } from '../dom.js';
import type { App } from './app.js';
import { builtPart, chevron, later, rings, title, type Page, type Part } from './bike-parts.js';

/** What a check reported, in its own words. */
export function foundText(app: App, f: Finding): string {
  return app.c.inspection(f.inspection)?.states.find((x: any) => x.id === f.state)?.label ?? '';
}

export const lineOf = (p: Page): ServiceLine => serviceLine(p.bike, [...p.app.c.ix.jobs.values()], today(), (f) => foundText(p.app, f));

export function mainPart(p: Page): Part {
  return builtPart(() => {
    const { app, bike, known } = p;
    const facts = Object.values(known.values).filter((v) => String(v) !== UNKNOWN).length;
    const line = lineOf(p);
    const grid = h('div.bk-grid', { 'data-test': 'rings' });
    rings(grid, p, false);
    return h('div.bk-part', { 'data-test': 'bike-main' },
      h('div.bk-head', { 'data-test': 'bike-head' },
        p.s.naming ? nameField(p) : title(bike.name),
        h('button.bk-about', { 'data-test': 'header', onclick: () => p.go('about') }, aboutLine(app.c.bundle.header ?? [], known, app.c, bike.name, facts)),
      ),
      h('button.bk-svc', { class: line.tone, 'data-test': 'service-line', onclick: () => p.go('service') },
        h('i.bk-dot'), h('span.tx', h('b', line.title), line.sub ? h('span', line.sub) : null), chevron()),
      grid,
    );
  });
}

function nameField(p: Page): HTMLElement {
  const inp = h('input.bk-name', { value: p.bike.name, maxlength: 32, 'aria-label': 'Bike name', 'data-test': 'bike-name', enterkeyhint: 'done' }) as HTMLInputElement;
  const done = (save: boolean) => {
    if (!p.s.naming) return;
    p.s.naming = false;
    const name = inp.value.trim();
    if (save && name && name !== p.bike.name) {
      p.bike.name = name;
      p.app.store.save();
    }
    later(p.redraw);
  };
  inp.addEventListener('blur', () => done(true));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inp.blur();
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    done(false);
    inp.blur();
  });
  return inp;
}
