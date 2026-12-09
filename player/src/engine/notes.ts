// Notes as text, for the Notes tab and the export. No DOM. A note keeps the lines that describe its
// screen as they were when it was saved (the screens write them, `describeJourney` in core); nothing is replayed here.

import type { Note } from './store.js';

/** The unit id and title of the screen a note was written on. */
function screenOf(n: Note): string {
  return [n.unit ?? 'general', n.title].filter(Boolean).join(' · ');
}

/** The line under a note in a group of the Notes tab: the group header has the screen, so only the date, and the bike when the group's notes differ in it. */
export function noteMeta(group: Note[], n: Note): string {
  const date = n.date.slice(0, 10);
  return group.some((m) => m.bike !== n.bike) ? `${date} · ${n.bike}` : date;
}

/** What a note says about where it was written, after its text: its saved lines and its link. */
export function noteLines(n: Note): string[] {
  return n.link ? [...n.lines, `Link: ${n.link}`] : n.lines;
}

/** The notes as one text to send, one block per note; `appVersion` is the version of the app sending them. */
export function notesText(notes: Note[], appVersion: string): string {
  const L = [`Feedback notes (${notes.length}) · App version: ${appVersion}`, ''];
  notes.forEach((n, i) => {
    L.push(`#${i + 1} · ${n.date.slice(0, 16).replace('T', ' ')}`);
    L.push(`Screen: ${screenOf(n)}`);
    L.push(`Note: ${n.text}`);
    L.push(`Bike: ${n.bike}`, `Content: ${n.content_hash}`);
    if (n.version) L.push(`Version: ${n.version}`);
    L.push(...noteLines(n), '');
  });
  return L.join('\n');
}
