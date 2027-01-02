// What core's Content hands the app from the bundle, apart from flows: the part texts the 3D view gets once at start.

import { describe, expect, it } from 'vitest';
import { bundle, content } from './bundle.js';

describe('Content', () => {
  it('nodeTexts gives every node of content/nodes.yaml its English texts, by node id', () => {
    const texts = content.nodeTexts();
    expect(Object.keys(texts)).toEqual(bundle.nodes.map((n: any) => n.id));
    expect(texts.frame).toEqual({ label: 'Frame', name: 'Frame', aliases: 'Main frame and rear triangle', about: 'Everything else is fixed to it.' });
  });

  // The Geometry pages of the bike page: one per measure, what a rider feels most first; the wheel size is a list, not a scale.
  it('gives the measures in the order a rider feels them, each with its texts in both languages and a scale', () => {
    const measures: any[] = (content as any).measures?.() ?? [];
    expect(measures.map((f) => f.key.replace('geometry.', ''))).toEqual([
      'reach_mm', 'stack_mm', 'top_tube_mm', 'seat_tube_mm', 'wheelbase_mm', 'head_angle_deg', 'seat_angle_deg', 'chainstay_mm', 'head_tube_mm', 'bb_drop_mm',
    ]);
    for (const f of measures) {
      expect(f.min, f.key).toBeLessThan(f.max);
      for (const part of ['feel', 'text', 'low', 'high']) for (const lang of ['en', 'de']) expect(f.measure[part][lang], `${f.key} ${part} ${lang}`).toBeTruthy();
    }
    expect(content.t(measures[0].measure.feel)).toBe('How far the frame reaches forward');
  });

  // The repair menu groups symptoms and tutorials by their area, in the order areas first appear.
  it('groups the symptoms and the tutorials by area', () => {
    expect(content.byArea(content.diagnoses())).toEqual([{ area: 'Gears and chain', items: content.diagnoses() }]);
    const tutorials = content.byArea(content.tutorialJobs());
    expect(tutorials.map((g) => g.area)).toEqual(['Gears and chain']);
    expect(tutorials[0].items.map((j: any) => j.tutorial)).toEqual(['adjust-rear-gears', 'adjust-rear-shifting']);
  });
});
