// Which kind of flow is open (owner, 2026-12-07: diagnosis, routine check and tutorial each have their own
// colour): `Journey.kind` names it on every screen, and a screen between two flows (what now?, the shop,
// a stop) keeps the kind of the flow it came from.

import { describe, expect, it } from 'vitest';
import { check, content } from './bundle.js';
import { walkProfile } from './helpers.js';

describe('the kind of the open flow', () => {
  it('is the card\'s kind on every card, and stays set on the screens after a flow', () => {
    const cases = [...check.content!.profiles.values()].flatMap((p) => (p.def.journeys as any[]).map((j) => ({ p: p.def, j })));
    const wrong: string[] = [];
    let cards = 0;
    for (const { p, j } of cases) {
      let seen = false;
      walkProfile(content, p, j, (journey) => {
        const s = journey.screen();
        const at = `${p.id}/${j.id} ${s.kind}`;
        if (s.kind === 'card') {
          cards++;
          seen = true;
          if (journey.kind !== s.card.flowKind) wrong.push(`${at} ${s.card.id}: ${journey.kind} for a ${s.card.flowKind} card`);
        } else if (seen && s.kind !== 'closed' && !journey.kind) wrong.push(`${at}: no kind after a flow`);
      });
    }
    expect(wrong).toEqual([]);
    expect(cards).toBeGreaterThan(20);
  });
});
