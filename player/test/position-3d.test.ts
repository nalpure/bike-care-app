// Front and rear share one 3D name (owner, 2026-12-01): a card writes `<pos>_wheel`, and core fills the run's
// position in, so the 3D view only ever gets `front_wheel` or `rear_wheel`. No content has a position yet: the test
// gives the shifting tutorial one in a copy of the bundle.

import { describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import type { Card, Journey } from '../../core/journey.js';
import { walk } from '../../core/walk.js';
import { bundleText } from './bundle.js';

const CARD = 'check-cable-tension';

function walkAt(pos: string): Card[] {
  const b = JSON.parse(bundleText);
  b.tutorials.find((t: any) => t.id === 'adjust-rear-shifting').params = { pos: { values: ['front', 'rear'], from: 'entry' } };
  const step = b.steps.find((s: any) => s.id === CARD);
  step.focus = ['<pos>_wheel'];
  step.show = ['<pos>_barrel'];
  step.animation = { target: '<pos>_wheel', motion: 'rotate', view: 'drive_side', caption: 'x' };
  step.buttons[0].solution = [{ target: '<pos>_wheel', motion: 'rotate', caption: 'x' }];
  b.states.push({ id: 'wheel_out.<pos>', scene: { pose: 'stand', hides: ['<pos>_wheel'] } });
  step.sets = ['wheel_out.<pos>'];
  const variant = {
    id: 'v', profile: 'p', name: 'Test bike', tools: ['bike-stand'], answers: {}, choices: { hold_bike: 'stand' }, params: { pos },
    facts: { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.barrel_adjuster': 'derailleur' },
  };
  // the card as it arrives, and after the tap (with its solution)
  const cards: Card[] = [];
  const keep = (j: Journey) => {
    const s = j.screen();
    if (s.kind === 'card' && s.card.id === CARD) cards.push(s.card);
  };
  walk(new Content(b), variant, { tutorial: 'adjust-rear-shifting' }, { tutorial_sees: { [CARD]: step.buttons[0].id }, defaults: true }, { onScreen: keep, onAction: keep });
  return cards;
}

describe('a position in 3D names', () => {
  for (const pos of ['front', 'rear']) {
    it(`is filled in by core: ${pos}`, () => {
      const cards = walkAt(pos);
      expect(cards.length).toBeGreaterThan(0);
      const tapped = cards.find((c) => c.chosen)!;
      expect(tapped.stage.focus).toEqual([`${pos}_wheel`]);
      expect(tapped.stage.show).toEqual([`${pos}_barrel`]);
      expect(tapped.stage.animation).toMatchObject({ target: `${pos}_wheel` });
      expect(tapped.solution?.[0]).toMatchObject({ target: `${pos}_wheel` });
      // a state label's scene too: wheel_out.<pos> hides <pos>_wheel
      expect(tapped.stage.scene).toEqual({ pose: 'stand', hides: [`${pos}_wheel`] });
    });
  }
});
