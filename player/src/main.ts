// Starts the player: loads the content bundle, the stored bikes and the stage, then renders.

import { loadBundle } from '../../core/content.js';
import { browserKV, readOnlyKV, Store } from './engine/store.js';
import { App } from './ui/app.js';
import { h } from './dom.js';
import { loadLibrary } from './stage/library.js';
import { stageContent } from './stage/registry.js';
import { ThreeStage } from './stage/three-stage.js';
import type { Stage } from './stage/types.js';
import { PlaceholderStage } from './ui/stage.js';

/** A screen link (`#r=`, core/link.ts) or a card link from the review files (`#card=`). */
function isLink(hash: string): boolean {
  return hash.startsWith('#r=') || hash.startsWith('#card=');
}

async function boot(): Promise<void> {
  const root = document.getElementById('root')!;
  try {
    const content = await loadBundle();
    // A page opened from a link (#r=..., or a dev card link #card=...) reads the garage but never writes to it.
    const link = isLink(location.hash);
    const store = new Store(link ? readOnlyKV() : browserKV(), content.bundle.demo_bikes ?? []);
    let stage: Stage;
    try {
      await loadLibrary();
      stage = new ThreeStage(undefined, stageContent(content.bundle));
    } catch (e) {
      console.warn('[stage] The 3D view could not start (or the parts library did not load); using the text stage.', e);
      stage = new PlaceholderStage();
    }
    const app = new App(content, store, root, stage);
    (window as any).__app = app;
    if (link) app.openLink(location.hash);
    else app.render();
  } catch (e) {
    root.replaceChildren(h('section.screen', h('div.scroll',
      h('h1.h1', 'Could not start'),
      h('p.lead', String((e as Error)?.message ?? e)),
      h('button.btn.primary', { onclick: () => location.reload() }, 'Try again'),
    )));
  }
}

// A link pasted into a tab that is already open only changes the hash: load the page again, so it starts read-only.
window.addEventListener('hashchange', () => isLink(location.hash) && location.reload());

boot();
