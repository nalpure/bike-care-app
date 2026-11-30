// Notes as text, for the Notes tab and the export. No DOM. A note written in a flow keeps only its
// screen and its link (`describeLink` reads the link back); an old note keeps the fields it was written with.

import type { Content } from '../../../core/content.js';
import { describeLink } from '../../../core/link.js';
import type { Note } from './store.js';

/** The unit id and title of the screen a note was written on. */
function screenOf(n: Note): string {
  return [n.unit ?? n.item ?? n.flow ?? 'general', n.title].filter(Boolean).join(' · ');
}

/** The line under a note in a group of the Notes tab: the group header has the screen, so only the date, and the bike when the group's notes differ in it. */
export function noteMeta(group: Note[], n: Note): string {
  const date = n.date.slice(0, 10);
  return group.some((m) => m.bike !== n.bike) ? `${date} · ${n.bike}` : date;
}

/** What a note says about where it was written, after its text: the link read back (without its Screen line: the note's own says it with the unit id), or the old fields. */
export function noteLines(c: Content, n: Note): string[] {
  if (n.link) return [...describeLink(c, n.link).filter((l) => !l.startsWith('Screen: ')), `Link: ${n.link}`];
  const L = [`Bike: ${n.bike}`];
  if (n.flow) L.push(`Flow: ${n.flow}`);
  if (n.last?.length) L.push(`Last steps: ${n.last.join(' > ')}`);
  if (n.path) L.push(`Path: ${n.path.join(' > ') || '(none)'}`);
  if (n.facts) L.push(`Facts: ${Object.entries(n.facts).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}`);
  return L;
}

/** The notes as one text to send, one block per note. */
export function notesText(c: Content, notes: Note[]): string {
  const L = [`Feedback notes (${notes.length}) · content ${c.bundle.content_hash}`, ''];
  notes.forEach((n, i) => {
    L.push(`#${i + 1} · ${n.date.slice(0, 16).replace('T', ' ')}`);
    L.push(`Screen: ${screenOf(n)}`);
    L.push(`Note: ${n.text}`);
    L.push(...noteLines(c, n), '');
  });
  return L.join('\n');
}
