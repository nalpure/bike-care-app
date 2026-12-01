// The link of a journey state: the page's address plus `#r=<base64url of JSON>` holding the recording
// (`Journey.recording()`), the content hash it was made with, and a version. No DOM; no compression.
// The query string is left out on purpose: `?dev` (ui/dev.ts) must not travel to testers.

import type { Content } from './content.js';
import { Journey, type Recording } from './journey.js';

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
    return { hash: d.h, recording: { world, start, log } as unknown as Recording };
  } catch {
    return null;
  }
}

/**
 * A link read as a few lines for a person or an agent: bike, flow, screen, the cards on the way, the
 * bike's facts, and a warning when the content has changed since the link was made. `link` is a whole
 * link or just its `#r=...` part. Never throws: a link that cannot be read says so in one line.
 */
export function describeLink(content: Content, link: string): string[] {
  const hash = link.includes('#') ? link.slice(link.indexOf('#')) : link;
  const d = decodeLink(hash);
  if (!d) return ['The link cannot be read.'];
  let journey: Journey;
  let error: string | undefined;
  try {
    ({ journey, error } = Journey.replay(content, d.recording));
  } catch (e) {
    return [`The link cannot be opened with this content (${e instanceof Error ? e.message : String(e)}).`];
  }
  const ctx = journey.context();
  const facts = Object.entries(ctx.facts).map(([k, v]) => `${k}=${v}`).join(', ');
  const lines = [
    `Bike: ${journey.bikeName}`,
    `Flow: ${ctx.flow ?? '(none)'}`,
    `Screen: ${ctx.title ?? '(none)'}`,
    `Cards on the way: ${ctx.path.join(' > ') || '(none yet)'}`,
    `Facts: ${facts || 'none'}`,
  ];
  if (error) lines.push(`Warning: the link could not be followed to the end (${error}).`);
  if (d.hash !== content.bundle.content_hash) {
    lines.push(`Warning: the link was made with content ${d.hash}, this is ${content.bundle.content_hash}; the screen may differ.`);
  }
  return lines;
}

// ---------------------------------------------------------------- card links

/**
 * A card link, the short dev link of the review files: `<base>#card=<flow>/<card>@<variant>` plus
 * `&via=<card>:<button>,...` when the card sits on a branch the default walk does not take. It holds no
 * recording: the dev app walks the variant (from the dev bundle's `variants`) to the card with
 * `walkToCard` (`walk.ts`), so the link changes only when a flow, card or test bike is renamed.
 */
export interface CardLink {
  flow: string;
  card: string;
  variant: string;
  /** card id -> button id, tapped where the walk reaches that card */
  via: Record<string, string>;
}

const CARD_PREFIX = '#card=';

/** `base` is used as given (the review files use `http://localhost:5173/?dev`). */
export function encodeCardLink(base: string, l: CardLink): string {
  const via = Object.entries(l.via).map(([card, button]) => `${card}:${button}`).join(',');
  return `${base}${CARD_PREFIX}${l.flow}/${l.card}@${l.variant}${via ? `&via=${via}` : ''}`;
}

/** Reads `location.hash` (or the part of a link from `#`). Null when it is not a well-formed card link. */
export function decodeCardLink(hash: string): CardLink | null {
  if (!hash.startsWith(CARD_PREFIX)) return null;
  let text: string;
  try {
    text = decodeURIComponent(hash.slice(CARD_PREFIX.length));
  } catch {
    return null;
  }
  const [main, ...rest] = text.split('&');
  const slash = main.indexOf('/');
  const at = main.indexOf('@', slash + 1);
  if (slash <= 0 || at <= slash + 1 || at === main.length - 1) return null;
  const via: Record<string, string> = {};
  for (const part of rest) {
    if (!part.startsWith('via=')) return null;
    for (const pair of part.slice(4).split(',')) {
      const [card, button] = pair.split(':');
      if (!card || !button) return null;
      via[card] = button;
    }
  }
  return { flow: main.slice(0, slash), card: main.slice(slash + 1, at), variant: main.slice(at + 1), via };
}
