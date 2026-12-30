// Home, garage, bike sheet, shop placeholder and feedback notes.

import { UNKNOWN } from '../../../core/conditions.js';
import { roughMinutes } from '../../../core/journey.js';
import { noteLines, noteMeta, notesText } from '../engine/notes.js';
import { todos, type Bike } from '../../../core/garage.js';
import { paceNow } from '../engine/rides.js';
import { bikeStatus, type BikeStatus, type Light } from '../engine/service.js';
import { today, type Note } from '../engine/store.js';
import type { App } from './app.js';
import { h, icon, ICON, KIND } from '../dom.js';
import { verdict } from './bike.js';
import { newAdd } from './addbike.js';
import { swipeRow } from './swipe.js';
import { APP_VERSION } from '../version.js';

function brand(app: App, title: string): HTMLElement {
  return h('div.brandrow', h('span.brand', title), h('button.demo', { onclick: () => app.openOverlay({ k: 'notice' }) }, 'Test build'));
}

/** One line about what is known: "Road or gravel bike · derailleur …". */
export function bikeSummary(app: App, b: Bike): string {
  // Name facts and the colour say nothing new next to the name; geometry is for the bike page.
  const skip = (k: string) => /^bike\.(brand|model|version|year|colour)$/.test(k) || k.startsWith('geometry.') || k.endsWith('_model');
  const known = Object.entries(verdict(app, b).values).filter(([k, v]) => String(v) !== UNKNOWN && !skip(k));
  if (!known.length) return 'Nothing known yet. The app asks when it needs to.';
  return known.slice(0, 4).map(([k, v]) => app.c.valueText(k, v)).join(' · ');
}

function urgencyBadge(u?: string): HTMLElement | null {
  if (u === 'do_not_ride') return h('span.badge.warn', 'Do not ride');
  if (u === 'soon') return h('span.badge', 'Soon');
  return null;
}

// ---------------------------------------------------------------- home

export type DoorKind = keyof typeof KIND;

/** The three doors on Care, in this order (rows leading to their lists: design board R2HomeNew). */
const DOORS: Record<DoorKind, { title: string; sub: string; lead: string }> = {
  routine: { title: 'Check my bike', sub: 'Stay ahead of problems', lead: 'Stay ahead of problems. Anything that needs work lands on the bike\'s to-do list.' },
  diagnosis: { title: 'Something is wrong', sub: 'Find the cause', lead: 'Find the cause. Not sure? Ask the assistant with the sparkle button.' },
  tutorial: { title: 'Fix something', sub: 'Step-by-step guides', lead: 'Step-by-step guides, with 3D.' },
};

/** Which doors have something behind them. */
function doorsOpen(app: App): DoorKind[] {
  const c = app.c;
  return (['routine', 'diagnosis', 'tutorial'] as const).filter((k) =>
    k === 'routine' ? !!c.routineCheck() : k === 'diagnosis' ? c.diagnoses().length > 0 : c.tutorialJobs().length > 0);
}

export function renderHome(app: App): HTMLElement {
  const c = app.c;
  const open = app.store.garage().flatMap((b) => todos(b).map((f) => ({ b, f })));
  const row = (title: string, sub: string, onclick: () => void, badge?: HTMLElement | null, test?: string) =>
    h('li', h('button.li', { onclick, 'data-test': test }, h('span.tx', h('b', title), sub ? h('span', sub) : null), badge ?? null));

  // The to-do list first, then the doors (design board R2Home, chosen 2026-12-08).
  const todoBlock = open.length
    ? h('div.section', { 'data-test': 'todo-block' },
      h('span.eyebrow', 'To do'),
      h('ul.list', open.map(({ b, f }) => {
        const st = c.inspection(f.inspection)?.states.find((x: any) => x.id === f.state);
        return row(c.jobTitle(f.job!), [b.name, st?.label].filter(Boolean).join(' · '), () => app.openTodo(b, f), urgencyBadge(f.urgency), `todo-${f.job}`);
      })),
    )
    : null;

  return h('section.screen',
    brand(app, 'Care'),
    h('div.scroll',
      todoBlock,
      h('h1.h1.ask', 'What do you need?'),
      h('div.doors', doorsOpen(app).map((k) =>
        h('button.door', { 'data-kind': k, 'data-test': `door-${k}`, onclick: () => app.go({ k: 'door', kind: k }) },
          h('span.dicon', icon(KIND[k].icon)),
          h('span.tx', h('b', DOORS[k].title), h('span', DOORS[k].sub)),
          icon(ICON.chevron),
        ))),
    ),
  );
}

/** Behind a door: the kind's chip and title, then its flows, symptoms and guides grouped by area. */
export function renderDoor(app: App, kind: DoorKind): HTMLElement {
  const c = app.c;
  const entry = (title: string, sub: string, onclick: () => void, test: string) =>
    h('button.entry', { onclick, 'data-test': test }, h('span.tx', h('b', title), sub ? h('span', sub) : null), icon(ICON.chevron));
  let body: HTMLElement[] = [];
  if (kind === 'routine') {
    const check = c.routineCheck();
    const mins = (check?.inspections ?? []).reduce((a: number, x: any) => a + (c.inspection(x.inspect)?.minutes ?? 0), 0);
    // The flow keeps its name "Routine check"; its entry here reads "Quick check".
    if (check) body = [entry('Quick check', mins ? roughMinutes(mins, mins) : '', () => app.start({ check: check.id }), 'routine')];
  } else if (kind === 'diagnosis') {
    body = areas(c.byArea(c.diagnoses()), (list) => h('div.entries', list.map((d) =>
      entry(d.symptom, 'A few checks to find the cause', () => app.start({ diagnosis: d.id }), `diagnosis-${d.id}`))));
  } else {
    body = areas(c.byArea(c.tutorialJobs()), (list) => h('div.entries', { 'data-test': 'guides' }, list.map((j) => {
      const t = c.ix.tutorials.get(j.tutorial);
      return entry(j.title, t?.difficulty ? `Difficulty ${t.difficulty} of 3` : '', () => app.start({ tutorial: j.tutorial }), `tutorial-${j.tutorial}`);
    })));
  }
  return h('section.screen.doorlist', { 'data-kind': kind },
    h('div.wh',
      h('button.ib', { 'aria-label': 'Back', 'data-test': 'back', onclick: () => app.go({ k: 'home' }) }, icon(ICON.back)),
      h('span.kchip', { 'data-test': 'kind-chip' }, icon(KIND[kind].icon), KIND[kind].name),
    ),
    h('div.scroll',
      h('h1.h1', DOORS[kind].title),
      h('p.lead', DOORS[kind].lead),
      body,
    ),
  );
}

/** Groups of a door, each under its area's name; without a name while there is only one area. */
function areas(groups: Array<{ area: string; items: any[] }>, list: (items: any[]) => HTMLElement): HTMLElement[] {
  if (groups.length === 1) return [list(groups[0].items)];
  return groups.flatMap((g) => [h('span.eyebrow', g.area), list(g.items)]);
}

// ---------------------------------------------------------------- garage

/** Pictures drawn once per bike and its facts: a list redraws often, and drawing one takes a moment. */
const thumbs = new Map<string, string | null>();

/** The bike's picture (garage and "Which bike is it?"), or null without the 3D stage. Drawn sharp for the garage's 350 px. */
export function thumb(app: App, b: Bike): HTMLElement | null {
  if (!app.stage.snapshot) return null;
  const key = JSON.stringify([b.id, b.name, b.facts, b.spec]);
  if (!thumbs.has(key)) {
    if (thumbs.size > 40) thumbs.clear();
    const k = Math.min(3, Math.max(2, window.devicePixelRatio));
    thumbs.set(key, app.stage.snapshot(verdict(app, b).values, 350 * k, 219 * k, b.name));
  }
  const url = thumbs.get(key);
  // not draggable: a mouse dragging the picture itself would cancel the row's swipe
  return url ? h('img.thumb', { src: url, alt: '', width: 120, height: 75, draggable: 'false' }) : null;
}

/** The service light: the dot's colour and its words. */
const STATUS: Record<BikeStatus, { dot: Light; text: string }> = {
  stop: { dot: 'red', text: 'Do not ride' },
  due: { dot: 'red', text: 'Service due' },
  soon: { dot: 'yellow', text: 'Service soon' },
  none: { dot: 'green', text: 'Nothing due' },
  unknown: { dot: 'unknown', text: 'Service not known yet' },
};

export function renderGarage(app: App): HTMLElement {
  const jobs = [...app.c.ix.jobs.values()];
  const row = (b: Bike) => {
    const known = Object.values(verdict(app, b).values).filter((v) => String(v) !== UNKNOWN).length;
    const pace = paceNow(b);
    const about = [
      pace !== undefined && `${pace} km a month`,
      known > 0 && `${known} ${known === 1 ? 'fact' : 'facts'} known`,
    ].filter(Boolean).join(' · ');
    const status = bikeStatus(b, jobs, today());
    const light = status === 'unknown' && pace === undefined ? { ...STATUS.unknown, text: 'Add km per month' } : STATUS[status];
    return swipeRow(
      h('button.bikerow', { onclick: () => app.go({ k: 'bike', id: b.id }), 'data-test': `bike-${b.id}` },
        thumb(app, b),
        h('span.nm', h('b', b.name), icon(ICON.chevron)),
        h('span.ln',
          about ? h('span.about', about) : null,
          h('span.light', { class: light.dot }, h('span.dot', { class: light.dot }), light.text),
        ),
      ),
      h('button.del', { 'aria-label': `Delete ${b.name}`, 'data-test': `delete-${b.id}`, onclick: () => app.confirmDelete(b) }, icon(ICON.trash), 'Delete'),
      `row-${b.id}`,
    );
  };
  const bikes = app.store.garage();
  return h('section.screen',
    brand(app, 'Garage'),
    h('div.scroll',
      bikes.length ? h('div.bikes', bikes.map(row)) : h('p.lead', 'No bikes yet. Add yours by its name; the app learns the rest as you use it.'),
      h('button.addbike', { onclick: () => app.go({ k: 'add', s: newAdd() }), 'data-test': 'add-bike' }, icon(ICON.plus), bikes.length ? 'Add another bike' : 'Add a bike'),
      h('button.link', { 'data-test': 'reset-garage', onclick: () => app.openOverlay({
        k: 'confirm',
        title: 'Reset the test garage?',
        text: 'All bikes go back to the test bikes as they come with this build. Your notes stay.',
        ok: 'Reset',
        run: () => {
          app.store.reset();
          app.toast('The garage is back to the test bikes');
        },
      }) }, 'Reset the test garage'),
    ),
  );
}

// ---------------------------------------------------------------- shop (placeholder)

export function renderShopTab(app: App): HTMLElement {
  return h('section.screen',
    brand(app, 'Shop'),
    h('div.scroll',
      h('p.lead', 'Parts that fit your bike and local repair shops will appear here.'),
      h('div.note', 'Not built yet in this test build.'),
    ),
  );
}

// ---------------------------------------------------------------- feedback notes

/** Notes grouped by the screen they were written on, newest group first. */
function noteGroups(notes: Note[]): HTMLElement {
  const groups = new Map<string, Note[]>();
  for (const n of notes) {
    const k = n.unit ?? 'general';
    groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  return h('div.ngroups', [...groups.values()].reverse().map((g) =>
    h('section.ngroup', { 'data-test': 'note-group' },
      h('div.ghead', h('b', g[0].title ?? g[0].unit ?? 'General'), h('span.badge', String(g.length))),
      h('span.s', g[0].unit ?? ''),
      g.map((n) => h('div.note1', { 'data-test': 'note-item' },
        h('p', n.text),
        h('span.s', noteMeta(g, n)),
        h('details', h('summary.s', 'Details'), noteLines(n).map((l) => h('p.s', l))),
      )),
    )));
}

export function renderNotes(app: App): HTMLElement {
  const notes = app.store.data.notes;
  const text = notesText(notes, APP_VERSION);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      app.toast('Copied. Paste it into a message to the team.');
    } catch {
      const ta = document.querySelector<HTMLTextAreaElement>('[data-test="notes-export"]');
      ta?.select();
      app.toast('Select the text and copy it.');
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: 'Feedback notes', text });
    } catch {
      /* the user closed the share sheet, or sharing is not available */
    }
  };
  return h('section.screen',
    brand(app, 'Notes'),
    h('div.scroll',
      h('p.lead', 'Your feedback on this test build. On any step, tap Help, then "Tell us", to add one. Send them to the team when you are done.'),
      notes.length ? noteGroups(notes) : h('div.note', 'No notes yet.'),
      notes.length ? h('div.field',
        h('span.lbl', 'Text to send'),
        h('textarea.text', { readonly: true, rows: 8, 'data-test': 'notes-export' }, text),
        h('div.row2',
          h('button.btn.primary', { onclick: copy, 'data-test': 'notes-copy' }, 'Copy all'),
          typeof navigator.share === 'function' ? h('button.btn', { onclick: share }, 'Share') : null,
        ),
        h('button.link', { onclick: () => {
          if (confirm('Delete all notes on this phone?')) {
            app.store.clearNotes();
            app.render();
          }
        } }, 'Delete all notes'),
      ) : null,
      // which build this is, for testers and the owner; the copied text says it too
      h('p.version', { 'data-test': 'app-version' }, `Version ${APP_VERSION}`),
    ),
  );
}
