// A note carries the link of its screen; describeLink reads the link as a few lines, and the exported
// notes text shows them (see "Notes" in src/engine/CLAUDE.md). Old notes (flow, last, path, facts) still show.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';
import { Content } from '../src/engine/content.js';
import type { Recording } from '../src/engine/journey.js';
import * as linkModule from '../src/engine/link.js';
import * as notesModule from '../src/engine/notes.js';
import { encodeLink } from '../src/engine/link.js';
import type { Note } from '../src/engine/store.js';
import { drive, worldOf } from './drive.js';

const check = runCheck(REPO, { write: false });
const content = new Content(JSON.parse(readFileSync(join(REPO, 'build/bundle.json'), 'utf8')));
const HASH = content.bundle.content_hash;

/** The recording of the first card screen with at least two cards behind it, and what the journey said there. */
function somewhereInAFlow() {
  const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
  const j = p.journeys.find((x: any) => x.start.tutorial) ?? p.journeys[0];
  let found: { rec: Recording; ctx: any; bike: string } | undefined;
  drive(content, p, j, (journey) => {
    const ctx = journey.context();
    if (!found && journey.screen().kind === 'card' && ctx.path.length >= 2) {
      found = { rec: JSON.parse(JSON.stringify(journey.recording())), ctx, bike: journey.bikeName };
    }
  });
  return found!;
}

describe('describeLink', () => {
  const at = somewhereInAFlow();
  const link = encodeLink('https://example.org/app/', at.rec, HASH);

  it('says the bike, flow, screen, cards on the way and facts; no warning when the content is the same', () => {
    expect(linkModule.describeLink).toBeTypeOf('function');
    const text = linkModule.describeLink(content, link).join('\n');
    expect(text).toContain(at.bike);
    expect(text).toContain(at.ctx.flow);
    expect(text).toContain(at.ctx.title);
    expect(text).toContain(at.ctx.path.join(' > '));
    const [k, v] = Object.entries(at.ctx.facts)[0] as [string, unknown];
    expect(text).toContain(`${k}=${v}`);
    expect(text.toLowerCase()).not.toContain('warning');
  });

  it('warns when the link was made with other content', () => {
    const other = encodeLink('https://example.org/app/', at.rec, 'someoldhash');
    const text = linkModule.describeLink(content, other).join('\n');
    expect(text).toContain('Warning');
    expect(text).toContain('someoldhash');
  });

  it('reads a bare hash too, and never throws on a link that is broken or starts what the content does not know', () => {
    expect(linkModule.describeLink(content, link.slice(link.indexOf('#'))).join('\n')).toContain(at.ctx.title);
    const unknownStart: Recording = { ...at.rec, start: { tutorial: 'no-such-job', params: {} }, log: [] };
    for (const bad of ['', 'https://example.org/#r=%%%']) {
      expect(linkModule.describeLink(content, bad).join('\n')).toMatch(/cannot be read/i);
    }
    // the journey shows its "not covered" screen for a job it does not know; it is described like any other
    expect(linkModule.describeLink(content, encodeLink('https://example.org/', unknownStart, HASH)).join('\n')).toContain('no-such-job');
  });
});

describe('the notes text', () => {
  const at = somewhereInAFlow();
  const link = encodeLink('https://example.org/app/', at.rec, HASH);
  const fresh: Note = { id: 'n1', date: '2026-02-03T10:20:30.000Z', text: 'Which side is behind?', bike: at.bike, unit: at.ctx.unit, title: at.ctx.title, link, content_hash: HASH };
  const old: Note = { id: 'n0', date: '2026-01-01T08:00:00.000Z', text: 'Old words', bike: 'Grandma bike', flow: 'old-flow', item: 'old-step', unit: 'card:step:old-step', title: 'Old step', last: ['a', 'b'], path: ['a', 'b', 'c'], facts: { gears: 7 }, content_hash: 'oldhash' };
  const general: Note = { id: 'n2', date: '2026-02-04T10:00:00.000Z', text: 'General thought', bike: '(none chosen)', content_hash: HASH };

  it('shows a new note with its text, screen, unit, the lines of its link and the link itself', () => {
    expect(notesModule.notesText).toBeTypeOf('function');
    const text = notesModule.notesText(content, [fresh]);
    for (const want of ['Which side is behind?', at.ctx.unit, at.ctx.title, at.bike, at.ctx.flow, at.ctx.path.join(' > '), link]) expect(text).toContain(want);
    // the old flat fields are not written any more, so nothing of them is invented
    expect(text).not.toContain('Last steps');
    expect(text).not.toContain('Details');
  });

  it('shows an old note by its old fields, and a note outside a flow without a link', () => {
    const text = notesModule.notesText(content, [old, general]);
    for (const want of ['Old words', 'card:step:old-step', 'Old step', 'Grandma bike', 'old-flow', 'a > b', 'a > b > c', 'gears=7', 'General thought']) expect(text).toContain(want);
    expect(text).not.toContain('#r=');
  });

  it('numbers the notes and says how many and which content', () => {
    const text = notesModule.notesText(content, [old, fresh, general]);
    expect(text).toContain('Feedback notes (3)');
    expect(text).toContain(HASH);
    for (const n of ['#1', '#2', '#3']) expect(text).toContain(n);
  });

  it('says the screen once per note, with its unit id and title', () => {
    const text = notesModule.notesText(content, [fresh]);
    expect(text.match(/Screen:/g)).toHaveLength(1);
    expect(text).toContain(`Screen: ${at.ctx.unit} · ${at.ctx.title}`);
    // the rest of what the link says is still there
    for (const want of [`Bike: ${at.bike}`, `Flow: ${at.ctx.flow}`, 'Cards on the way:', 'Facts:']) expect(text).toContain(want);
  });
});

describe('the line under a note in the Notes tab', () => {
  const mk = (id: string, bike: string, date: string): Note => ({ id, date, text: 't', bike, unit: 'card:step:x', title: 'X', content_hash: HASH });

  it('shows the date only, when the group header already has the screen and the bike is the same', () => {
    expect(notesModule.noteMeta).toBeTypeOf('function');
    const g = [mk('a', 'Blue', '2026-02-03T10:20:30.000Z'), mk('b', 'Blue', '2026-02-04T10:00:00.000Z')];
    expect(g.map((n) => notesModule.noteMeta(g, n))).toEqual(['2026-02-03', '2026-02-04']);
  });

  it('adds the bike when the notes of a group were written on different bikes', () => {
    const g = [mk('a', 'Blue', '2026-02-03T10:20:30.000Z'), mk('b', 'Red', '2026-02-04T10:00:00.000Z')];
    expect(g.map((n) => notesModule.noteMeta(g, n))).toEqual(['2026-02-03 · Blue', '2026-02-04 · Red']);
  });
});
