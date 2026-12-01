// Developer tools. Every one hides behind `DEV` (see "Developer tools" in player/CLAUDE.md).

import { encodeLink } from '../../../core/link.js';
import type { App } from './app.js';
import { h } from '../dom.js';

/** True while the page address has `?dev`. Not remembered: the next visit without it is a normal one. */
export const DEV = typeof location !== 'undefined' && new URLSearchParams(location.search).has('dev');

/** The link of the screen the journey is on (see `core/link.ts`). */
export function currentLink(app: App): string | null {
  return app.journey ? encodeLink(location.href, app.journey.recording(), app.c.bundle.content_hash) : null;
}

/** "Copy link" for the top bar of the journey screens; nothing without `?dev`. */
export function copyLinkButton(app: App): HTMLElement | null {
  if (!DEV) return null;
  return h('button.toggle', { 'data-test': 'copy-link', onclick: () => void copyLink(app) }, 'Copy link');
}

async function copyLink(app: App): Promise<void> {
  const link = currentLink(app);
  if (!link) return;
  try {
    // Only on https or localhost; elsewhere `navigator.clipboard` is missing.
    await navigator.clipboard.writeText(link);
    app.toast('Link copied');
    return;
  } catch {
    /* fall through to the text field */
  }
  const field = h('input.linkfield', { value: link, readonly: true, 'aria-label': 'Link to this screen', 'data-test': 'link-field' }) as HTMLInputElement;
  document.body.append(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    /* the user copies it by hand */
  }
  app.toast(copied ? 'Link copied' : 'Link selected: copy it', 4000);
  field.addEventListener('blur', () => field.remove());
}
