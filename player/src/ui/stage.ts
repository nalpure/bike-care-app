// The stage above each card: what the 3D view shows for the current step.
// The element is kept across renders, so the view stays pinned while the text changes.
// The three.js stage is in player/src/stage/; the placeholder here names the parts in focus and
// is used by tests and when the 3D view is switched off.

import { h } from '../dom.js';
import type { Stage, StageView } from '../stage/types.js';

export class PlaceholderStage implements Stage {
  readonly el: HTMLElement;
  private body: HTMLElement;

  constructor() {
    this.body = h('div.ph');
    this.el = h('section.stage', { 'aria-label': 'Picture of the bike' }, this.body);
  }

  show(v: StageView): void {
    // v.show only matters to the 3D view.
    const names = (list: string[]) => list.map((n) => n.replace(/_/g, ' '));
    this.body.replaceChildren(
      h('span.eyebrow', v.view ? `View: ${v.view.replace(/_/g, ' ')}` : 'Whole bike'),
      h('div.tags', names(v.focus).map((n) => h('span.tag', n))),
      h('span.s', v.animation?.caption ?? ''),
      h('small.s', '3D view coming in the next build'),
    );
  }

  playSolution(anims: any[]): void {
    const caps = anims.map((a) => a.caption).filter(Boolean);
    if (caps.length) this.body.append(h('div.tags', caps.map((c: string) => h('span.tag', c))));
  }

  replay(): void {}
}
