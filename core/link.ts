// The link of a journey state: the page's address plus `#r=<base64url of JSON>` holding the recording
// (`Journey.recording()`), the content hash it was made with, and a version. No DOM; no compression.
// The query string is left out on purpose: `?dev` (ui/dev.ts) must not travel to testers.

import { doneDays } from './garage.js';
import type { Recording } from './journey.js';

const PREFIX = '#r=';

function toBase64Url(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** `baseUrl` (any URL of the page; its query and hash are dropped) + the recording and the content hash. */
export function encodeLink(baseUrl: string, recording: Recording, contentHash: string): string {
  const u = new URL(baseUrl);
  u.search = '';
  u.hash = '';
  const { world, start, log } = recording;
  return u.href + PREFIX + toBase64Url(JSON.stringify({ v: 1, h: contentHash, world, start, log }));
}

/** Reads `location.hash` (or the part of a link from `#`). Null when it is not a link of this version. */
export function decodeLink(hash: string): { hash: string; recording: Recording } | null {
  if (!hash.startsWith(PREFIX)) return null;
  try {
    const d: unknown = JSON.parse(fromBase64Url(hash.slice(PREFIX.length)));
    if (!isObject(d) || d.v !== 1 || typeof d.h !== 'string') return null;
    const { world, start, log } = d;
    if (!isObject(world) || !isObject(start) || !Array.isArray(log)) return null;
    if (!log.every((a) => Array.isArray(a) && typeof a[0] === 'string')) return null;
    const recording = { world, start, log } as unknown as Recording;
    // A link made when a bike kept one day per job: the one place an old recording enters.
    const { bike } = recording.world;
    if (bike) bike.done = doneDays(bike.done);
    return { hash: d.h, recording };
  } catch {
    return null;
  }
}
