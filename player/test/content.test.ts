// What core's Content hands the app from the bundle, apart from flows: the part texts the 3D view gets once at start.

import { describe, expect, it } from 'vitest';
import { bundle, content } from './bundle.js';

describe('Content', () => {
  it('nodeTexts gives every node of content/nodes.yaml its English texts, by node id', () => {
    const texts = content.nodeTexts();
    expect(Object.keys(texts)).toEqual(bundle.nodes.map((n: any) => n.id));
    expect(texts.frame).toEqual({ label: 'Frame', name: 'Frame', aliases: 'Main frame and rear triangle', about: 'Everything else is fixed to it.' });
  });

  // The repair menu groups symptoms and tutorials by their area (owner, 2026-12-07), in the order areas first appear.
  it('groups the symptoms and the tutorials by area', () => {
    expect(content.byArea(content.diagnoses())).toEqual([{ area: 'Gears and chain', items: content.diagnoses() }]);
    const tutorials = content.byArea(content.tutorialJobs());
    expect(tutorials.map((g) => g.area)).toEqual(['Gears and chain']);
    expect(tutorials[0].items.map((j: any) => j.tutorial)).toEqual(['adjust-rear-shifting']);
  });
});
