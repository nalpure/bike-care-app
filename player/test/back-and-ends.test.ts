// Back and the ends of a diagnosis and the routine check (owner, 2026-12-08, after testing): Back undoes the
// answer it goes back over, the progress follows Back in every flow, a diagnosis ends on the most likely cause,
// and the routine check can end early with what is left unchecked.

import { describe, expect, it } from 'vitest';
import type { Journey, Screen } from '../../core/journey.js';
import { content } from './bundle.js';
import { journey, worldWith } from './helpers.js';

const bike = { facts: { 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 } };
const card = (s: Screen) => (s.kind === 'card' ? s.card : null);

describe('Back in a diagnosis and the routine check', () => {
  it('undoes the answer of the check it goes back to, in a diagnosis', () => {
    const j = journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    expect(card(j.screen())?.id).toBe('derailleur-alignment');
    j.tap('straight');
    j.next();
    expect(card(j.screen())?.id).toBe('chain-condition');
    j.backCard();
    const back = card(j.screen());
    expect(back?.id).toBe('derailleur-alignment');
    expect(back?.chosen).toBeUndefined();
    expect(j.garage().session.answers['derailleur-alignment']).toBeUndefined();
  });

  it('undoes the answer of the check it goes back to, in the routine check', () => {
    const j = journey(content, worldWith(bike), { check: 'routine-check' });
    j.tap('straight');
    j.next();
    j.backCard();
    const back = card(j.screen());
    expect(back?.id).toBe('derailleur-alignment');
    expect(back?.chosen).toBeUndefined();
  });

  it('from the end of a diagnosis goes back to the check that found the cause, unanswered', () => {
    const j = journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    j.tap('straight');
    j.next();
    j.tap('dry-or-rusty');
    j.next();
    expect(j.screen().kind).toBe('job');
    j.backCard();
    const back = card(j.screen());
    expect(back?.id).toBe('chain-condition');
    expect(back?.chosen).toBeUndefined();
    expect(j.garage().bike!.findings.filter((f) => f.inspection === 'chain-condition')).toHaveLength(0);
  });
});

describe('the end of a diagnosis', () => {
  it('ends at the first answer that points to a cause, on the most likely cause: what it means and what the user saw', () => {
    const j = journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    j.tap('straight');
    j.next();
    j.tap('dry-or-rusty');
    j.next();
    const s = j.screen();
    expect(s.kind).toBe('job');
    if (s.kind !== 'job') return;
    expect(s.job.id).toBe('chain-care');
    expect(s.cause).toEqual({
      text: 'The chain needs cleaning and oil. If the gears still shift badly afterwards, check again.',
      saw: 'Dry, rusty, or it squeaks',
    });
    // the test ride after it is not shown
    expect(j.shownPath).toEqual(['derailleur-alignment', 'chain-condition']);
  });

  it('names no cause when no check found anything', () => {
    const j = journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    for (const tap of ['straight', 'clean', 'fine']) {
      j.tap(tap);
      j.next();
    }
    const s = j.screen();
    expect(s.kind).toBe('job');
    expect(s.kind === 'job' && s.cause).toBeUndefined();
  });
});

describe('the routine check after a problem answer', () => {
  /** The routine check on its chain card, the derailleur answered straight and the chain dry. */
  function atProblem() {
    const j = journey(content, worldWith(bike), { check: 'routine-check' });
    j.tap('straight');
    j.next();
    j.tap('dry-or-rusty');
    return j;
  }

  it('can end early: what was found so far, and what is left unchecked', () => {
    const j = atProblem();
    j.stopCheck();
    const s = j.screen();
    expect(s.kind).toBe('todo');
    if (s.kind !== 'todo') return;
    expect(s.items.map((f) => f.job)).toEqual(['chain-care']);
    expect(s.looked).toBe(2);
    expect(s.unchecked).toEqual(['Test ride the gears']);
  });

  it('can still be finished after ending early, on the next check', () => {
    const j = atProblem();
    j.stopCheck();
    j.finishCheck();
    expect(card(j.screen())?.id).toBe('shift-test-ride');
    j.tap('fine');
    j.next();
    const s = j.screen();
    expect(s.kind === 'todo' && { looked: s.looked, unchecked: s.unchecked, items: s.items.length }).toEqual({ looked: 3, unchecked: [], items: 1 });
  });

  it('names the to-do the problem answer makes: its job and urgency (R2Finding)', () => {
    const j = atProblem();
    expect((card(j.screen()) as any)?.chosenLead).toEqual({ job: 'chain-care', urgency: 'soon' });
    const fine = journey(content, worldWith(bike), { check: 'routine-check' });
    fine.tap('straight');
    expect((card(fine.screen()) as any)?.chosenLead).toBeUndefined();
  });

  it('continues by default: Next goes on to the next check', () => {
    const j = atProblem();
    j.next();
    expect(card(j.screen())?.id).toBe('shift-test-ride');
  });

  it('ends early only after a problem answer', () => {
    const j = journey(content, worldWith(bike), { check: 'routine-check' });
    j.tap('straight');
    j.stopCheck();
    expect(card(j.screen())?.id).toBe('derailleur-alignment');
  });

  it('does not list a check that does not apply to the bike as unchecked', () => {
    const j = journey(content, worldWith({ facts: { ...bike.facts, 'drive.gear_type': 'hub_gear' } }), { check: 'routine-check' });
    expect(card(j.screen())?.id).toBe('chain-condition');
    j.tap('dirty');
    j.stopCheck();
    const s = j.screen();
    expect(s.kind === 'todo' && s.unchecked).toEqual([]);
  });

  it('keeps marking a check answered with a problem on the later cards, until Back takes the answer back', () => {
    const j = atProblem();
    j.next();
    expect(card(j.screen())?.position).toEqual({ n: 3, of: 3, bad: [2] });
    j.backCard();
    expect(card(j.screen())?.position).toEqual({ n: 2, of: 3, bad: [] });
  });

  it('Back from ending early returns to the check, unanswered', () => {
    const j = atProblem();
    j.stopCheck();
    j.backCard();
    const back = card(j.screen());
    expect(back?.id).toBe('chain-condition');
    expect(back?.chosen).toBeUndefined();
  });
});

describe('the progress follows Back', () => {
  /** Goes on through `n` cards, answering each with its first answer that goes on; returns the progress of each. */
  function forward(j: Journey, n: number, pick: (c: NonNullable<ReturnType<typeof card>>) => string | undefined): number[] {
    const seen: number[] = [];
    for (let i = 0; i < n; i++) {
      const c = card(j.screen());
      if (!c) throw new Error(`no card but ${j.screen().kind}`);
      seen.push(c.progress);
      const tap = pick(c);
      if (tap) j.tap(tap);
      if (card(j.screen())?.id === c.id) j.next();
    }
    return seen;
  }

  it('in a diagnosis', () => {
    const j = journey(content, worldWith(bike), { diagnosis: 'gears-shift-badly' });
    const seen = forward(j, 2, (c) => c.buttons[0].id);
    const now = card(j.screen())!.progress;
    expect(now).toBeGreaterThan(seen[1]);
    j.backCard();
    expect(card(j.screen())!.progress).toBe(seen[1]);
  });

  it('in a tutorial', () => {
    const j = journey(content, worldWith({ facts: { ...bike.facts, 'drive.barrel_adjuster': 'derailleur' } }), { tutorial: 'adjust-rear-shifting' });
    const s = j.screen();
    if (s.kind === 'tools' && !s.ticked.includes('bike-stand')) j.toggleTool('bike-stand');
    j.startTutorial();
    if (j.screen().kind === 'choice') j.choose('hold_bike', 'stand');
    // a card that waits for a tap gets the first answer that goes on; others just Next
    const seen = forward(j, 4, (c) => (c.nextEnabled ? undefined : c.buttons.find((b) => j.peek((x) => x.tap(b.id)).screen.kind === 'card')?.id));
    const now = card(j.screen())!.progress;
    expect(now).toBeGreaterThan(seen[3]);
    j.backCard();
    expect(card(j.screen())!.progress).toBe(seen[3]);
  });
});
