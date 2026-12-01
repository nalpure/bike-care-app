// A card link (`#card=<flow>/<card>@<variant>[&via=<card>:<button>,...]`, the short dev link in the review
// files): decoded, walked through core to that card, and replayed like a part-1 link. See core/link.ts.

import { describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import { Journey } from '../../core/journey.js';
import { decodeCardLink, encodeCardLink } from '../../core/link.js';
import { walkToCard } from '../../core/walk.js';
import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';

const dev = runCheck(REPO, { write: false, dev: true });
const content = new Content(JSON.parse(dev.bundle!));

/** The card a link opens, or null. */
function open(hash: string): string | null {
  const link = decodeCardLink(hash);
  if (!link) return null;
  const rec = walkToCard(content, content.bundle.variants?.[link.flow], link.variant, link.card, link.via);
  if (!rec) return null;
  const { journey, error } = Journey.replay(content, JSON.parse(JSON.stringify(rec)));
  expect(error).toBeUndefined();
  const s = journey.screen();
  return s.kind === 'card' ? s.card.id : s.kind;
}

describe('a card link', () => {
  it('encodes and decodes, with and without via', () => {
    const a = encodeCardLink('http://localhost:5173/?dev', { flow: 'adjust-rear-shifting', card: 'check-b-gap', variant: 'road-bike-stand/stand', via: {} });
    expect(a).toBe('http://localhost:5173/?dev#card=adjust-rear-shifting/check-b-gap@road-bike-stand/stand');
    const b = encodeCardLink('http://localhost:5173/?dev', { flow: 'gears-shift-badly', card: 'shift-test-ride', variant: 'unknown-bike', via: { 'derailleur-alignment': 'straight', 'chain-condition': 'clean' } });
    expect(b).toBe('http://localhost:5173/?dev#card=gears-shift-badly/shift-test-ride@unknown-bike&via=derailleur-alignment:straight,chain-condition:clean');
    expect(decodeCardLink(b.slice(b.indexOf('#')))).toEqual({ flow: 'gears-shift-badly', card: 'shift-test-ride', variant: 'unknown-bike', via: { 'derailleur-alignment': 'straight', 'chain-condition': 'clean' } });
    for (const bad of ['', '#card=', '#card=x', '#card=a/b', '#card=a@b', '#r=abc']) expect([bad, decodeCardLink(bad)]).toEqual([bad, null]);
  });

  it('walks the variant to the card and replays to it', () => {
    expect(open('#card=adjust-rear-shifting/check-b-gap@road-bike-stand/stand')).toBe('check-b-gap');
    expect(open('#card=adjust-rear-shifting/park-bike@unknown-bike/ground')).toBe('park-bike');
    expect(open('#card=gears-shift-badly/shift-test-ride@city-derailleur-no-stand')).toBe('shift-test-ride');
    expect(open('#card=routine-check/chain-condition@road-bike-stand')).toBe('chain-condition');
  });

  it('a card off the default walk is reached through via', () => {
    // The default walk answers the derailleur as straight; crooked ends the diagnosis at the job screen.
    expect(open('#card=gears-shift-badly/chain-condition@unknown-bike&via=derailleur-alignment:crooked')).toBeNull();
    expect(open('#card=gears-shift-badly/chain-condition@unknown-bike&via=derailleur-alignment:straight')).toBe('chain-condition');
  });

  it('an unknown card, flow or variant gives null', () => {
    expect(open('#card=adjust-rear-shifting/no-such-card@road-bike-stand/stand')).toBeNull();
    expect(open('#card=adjust-rear-shifting/check-b-gap@no-such-bike')).toBeNull();
    expect(open('#card=no-such-flow/check-b-gap@road-bike-stand/stand')).toBeNull();
    // a card the variant's own way never shows: park-bike is only on the ground
    expect(open('#card=adjust-rear-shifting/park-bike@road-bike-stand/stand')).toBeNull();
  });
});
