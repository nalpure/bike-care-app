// A note keeps the lines that describe its screen, written when it is saved (`describeJourney` reads them
// off the running journey); the exported notes text prints them as they were saved, with no replay
// (see "Notes" in src/engine/CLAUDE.md).

import { describe, expect, it } from 'vitest';
import * as journeyModule from '../../core/journey.js';
import { Journey, type Recording } from '../../core/journey.js';
import { encodeLink } from '../../core/link.js';
import * as notesModule from '../src/engine/notes.js';
import type { Note } from '../src/engine/store.js';
import { check, content } from './bundle.js';
import { walkProfile } from './helpers.js';

const HASH = content.bundle.content_hash;

/** The recording of the first card screen with at least two cards behind it, and what the journey said there. */
function somewhereInAFlow() {
  const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
  const j = p.journeys.find((x: any) => x.start.tutorial) ?? p.journeys[0];
  let found: { rec: Recording; ctx: any; bike: string } | undefined;
  walkProfile(content, p, j, (journey) => {
    const ctx = journey.context();
    if (!found && journey.screen().kind === 'card' && ctx.path.length >= 2) {
      found = { rec: JSON.parse(JSON.stringify(journey.recording())), ctx, bike: journey.bikeName };
    }
  });
  return found!;
}

describe('describeJourney', () => {
  const at = somewhereInAFlow();

  it('says the flow, the cards on the way and the facts; not the screen or the bike, which the note keeps itself', () => {
    expect((journeyModule as any).describeJourney).toBeTypeOf('function');
    const text = (journeyModule as any).describeJourney(Journey.replay(content, at.rec).journey).join('\n');
    expect(text).toContain(`Flow: ${at.ctx.flow}`);
    expect(text).toContain(`Cards on the way: ${at.ctx.path.join(' > ')}`);
    const [k, v] = Object.entries(at.ctx.facts)[0] as [string, unknown];
    expect(text).toContain(`${k}=${v}`);
    expect(text).not.toContain('Screen:');
    expect(text).not.toContain('Bike:');
  });
});

describe('the notes text', () => {
  const at = somewhereInAFlow();
  const link = encodeLink('https://example.org/app/', at.rec, HASH);
  // lines no replay of the link could give: the export must print the saved ones
  const lines = ['Flow: saved-flow', 'Cards on the way: x > y', 'Facts: gears=7'];
  const inFlow = { id: 'n1', date: '2026-02-03T10:20:30.000Z', text: 'Which side is behind?', bike: 'Blue bike', unit: 'card:step:x', title: 'X', link, lines, content_hash: 'oldhash' } as Note;
  const general = { id: 'n2', date: '2026-02-04T10:00:00.000Z', text: 'General thought', bike: '(none chosen)', lines: [], content_hash: HASH } as Note;

  it('prints a note written in a flow with its screen, bike, content hash, saved lines and link', () => {
    expect(notesModule.notesText).toBeTypeOf('function');
    const text = (notesModule.notesText as any)([inFlow]);
    for (const want of ['Note: Which side is behind?', 'Screen: card:step:x · X', 'Bike: Blue bike', 'Content: oldhash', ...lines, `Link: ${link}`]) expect(text).toContain(want);
    expect(text).not.toContain(`Flow: ${at.ctx.flow}`);
    expect(text.toLowerCase()).not.toContain('warning');
  });

  it('prints a note outside a flow without a link', () => {
    const text = (notesModule.notesText as any)([general]);
    for (const want of ['General thought', 'Bike: (none chosen)', `Content: ${HASH}`]) expect(text).toContain(want);
    expect(text).not.toContain('Link:');
  });

  it('numbers the notes and says how many; the screen once per note', () => {
    const text = (notesModule.notesText as any)([inFlow, general]);
    expect(text).toContain('Feedback notes (2)');
    for (const n of ['#1', '#2']) expect(text).toContain(n);
    expect(text.match(/Screen:/g)).toHaveLength(2);
  });

  it('says the version of the app sending them, and the version each note was written with (owner, 2026-12-09)', () => {
    const text = (notesModule.notesText as any)([{ ...inFlow, version: 'a3f9c21 · 2026-12-01' }, general], 'b4e0d32 · 2026-12-09');
    expect(text.split('\n')[0]).toContain('App version: b4e0d32 · 2026-12-09');
    expect(text).toContain('Version: a3f9c21 · 2026-12-01');
    // a note saved before notes kept a version says nothing about it
    expect(text.match(/\nVersion:/g)).toHaveLength(1);
  });
});

describe('the line under a note in the Notes tab', () => {
  const mk = (id: string, bike: string, date: string) => ({ id, date, text: 't', bike, unit: 'card:step:x', title: 'X', lines: [], content_hash: HASH }) as Note;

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
