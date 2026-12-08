// Every card carries its help texts (`why` and `how`, required on steps and checks), filled in like its text,
// so the Help sheet of the card screen can show them (owner, 2026-12-07).

import { describe, expect, it } from 'vitest';
import { check, content } from './bundle.js';
import { walkProfile } from './helpers.js';

describe('a card\'s help', () => {
  it('has the why and the how of its step or check, on every card of the profile journeys', () => {
    const cases = [...check.content!.profiles.values()].flatMap((p) => (p.def.journeys as any[]).map((j) => ({ p: p.def, j })));
    const missing = new Set<string>();
    let cards = 0;
    for (const { p, j } of cases) {
      walkProfile(content, p, j, (journey) => {
        const s = journey.screen();
        if (s.kind !== 'card') return;
        cards++;
        const help = (s.card as any).help;
        if (!help?.why?.trim() || !help?.how?.trim() || /\{[a-z_.]+\}/.test(`${help.why} ${help.how}`)) missing.add(s.card.unit);
      });
    }
    expect([...missing]).toEqual([]);
    expect(cards).toBeGreaterThan(20);
  });
});
