// What core's Content hands the app from the bundle, apart from flows: the part texts the 3D view gets once at start.

import { describe, expect, it } from 'vitest';
import { bundle, content } from './bundle.js';

describe('Content', () => {
  it('nodeTexts gives every node of content/nodes.yaml its English texts, by node id', () => {
    const texts = content.nodeTexts();
    expect(Object.keys(texts)).toEqual(bundle.nodes.map((n: any) => n.id));
    expect(texts.frame).toEqual({ label: 'Frame', name: 'Frame', aliases: 'Main frame and rear triangle', about: 'Everything else is fixed to it.' });
  });
});
