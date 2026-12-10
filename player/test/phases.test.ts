// The phases of every flow (docs/architecture/content-model.md, "How a flow runs"): position, facts, the save
// offer, "Made for your bike" (tutorials), tools and parts, holding, then the main phase; each flow opens with its intro; the holding
// question only where the flow branches on it and more than one option is left, skipped with a work stand.

import { describe, expect, it } from 'vitest';
import { Sandbox, show } from '../../tools/test/helpers.js';
import { buildVariants } from '../../tools/lib/variants.js';
import type { Screen } from '../../core/journey.js';
import { Content } from '../../core/content.js';
import type { Walk } from '../../core/walk.js';
import { check, content } from './bundle.js';
import { journey, walkProfile, worldOf } from './helpers.js';

const profile = (id: string) => check.content!.profiles.get(id)!.def;
const journeyOf = (p: any, id: string) => p.journeys.find((x: any) => x.id === id);

/** A screen as these tests name it: `card <id>`, else its kind. */
function nameOf(s: Screen): string {
  return s.kind === 'card' ? `card ${s.card.id}` : s.kind;
}

const names = (w: Walk) => w.steps.map((s) => nameOf(s.screen));

/** The rank of a screen's phase; an ending (rank 7) closes the flow, so the next flow starts again at 0. */
function rank(s: Screen): number {
  switch (s.kind as string) {
    case 'intro': return -1;
    case 'position': return 0;
    case 'question': case 'parts-fix': return 2;
    case 'keep': return 3;
    case 'made-for': return 3.5;
    case 'tools': return 4;
    case 'choice': case 'tool-question': return 5;
    case 'card': return 6;
    default: return 7;
  }
}

/** Every walk the check knows: the profile journeys and every flow variant (default taps). */
function allWalks(): Array<{ id: string; w: Walk }> {
  const out: Array<{ id: string; w: Walk }> = [];
  for (const p of check.content!.profiles.values()) {
    for (const j of p.def.journeys) out.push({ id: `profile ${p.def.id}/${j.id}`, w: walkProfile(content, p.def, j) });
  }
  for (const [flow, fv] of buildVariants(check.content!, content)) {
    for (const [id, w] of fv.walks) out.push({ id: `flow ${flow} ${id}`, w });
  }
  return out;
}

/** The city bike's journey on a copy of the content whose shifting job offers only `offers` for holding the bike. */
function cityWithOffers(offers: string): Walk {
  const box = new Sandbox();
  try {
    const r = box
      .replace('content/jobs/adjust-rear-shifting.yaml', 'choices: [{ hold_bike: [stand, hang, upside_down, ground] }]', `choices: [{ hold_bike: [${offers}] }]`)
      .edit('profiles/unknown-bike.yaml', (d) => (d.profile.journeys[0].choices = { hold_bike: 'upside_down' }))
      .run();
    expect(show(r)).toBe('');
    const p = r.content!.profiles.get('city-derailleur-no-stand')!.def;
    return walkProfile(new Content(JSON.parse(r.bundle!)), p, journeyOf(p, 'slow-shifting-upside-down'));
  } finally {
    box.dispose();
  }
}

describe('the phases of every flow', () => {
  const walks = allWalks();

  it('every flow runs its phases in order: position, facts, save offer, made for your bike, tools and parts, holding, main phase', () => {
    for (const { id, w } of walks) {
      let top = -1;
      for (const s of w.steps) {
        const r = rank(s.screen);
        // the offer to keep a new bike's findings may come at the end
        if (s.screen.kind === 'keep' && top >= 6) continue;
        expect(`${id}: ${nameOf(s.screen)} after phase ${top}`).toBe(`${id}: ${nameOf(s.screen)} after phase ${Math.min(top, r)}`);
        top = r === 7 ? -1 : Math.max(top, r);
      }
    }
  });

  it('every flow opens with its intro, once: the first screen, and the first after a hand-over', () => {
    for (const { id, w } of walks) {
      const n = names(w);
      if (n[0] === 'not-covered') continue;
      expect(`${id}: starts with ${n[0]}`).toBe(`${id}: starts with intro`);
      n.forEach((x, i) => {
        if (x === 'intro' && i > 0) expect(`${id}: intro after ${n[i - 1]}`).toBe(`${id}: intro after job`);
      });
    }
  });

  it('a diagnosis goes from its questions to its checks; the tutorial from it asks its own facts and shows its tools', () => {
    const p = profile('city-derailleur-no-stand');
    const w = walkProfile(content, p, journeyOf(p, 'slow-shifting-upside-down'));
    // the gear type comes from the garage, so the tutorial says what it is made from
    expect(names(w).slice(0, 13)).toEqual([
      'intro', 'question', 'keep', 'card derailleur-alignment', 'card chain-condition', 'card shift-test-ride',
      'job', 'intro', 'question', 'made-for', 'tools', 'choice', 'card turn-upside-down',
    ]);
    const asked = w.steps.filter((s) => s.screen.kind === 'question').map((s) => (s.screen as any).key);
    expect(asked).toEqual(['drive.shifting', 'drive.barrel_adjuster']);
  });

  it('with a work stand ticked the holding question is skipped; the stand shows under Helpful with its warning, never the hook', () => {
    const p = profile('road-bike-stand');
    const w = walkProfile(content, p, journeyOf(p, 'chain-falls-off-on-test-ride'));
    expect(names(w).slice(0, 11)).toEqual([
      'intro', 'card derailleur-alignment', 'card chain-condition', 'card shift-test-ride',
      'job', 'intro', 'question', 'keep', 'made-for', 'tools', 'card clamp-in-stand',
    ]);
    const tools = w.steps.find((s) => s.screen.kind === 'tools')!.screen as any;
    const stand = content.ix.choices.get('hold_bike').options.find((o: any) => o.id === 'stand');
    expect(tools.helpful).toContain('bike-stand');
    expect(tools.ticked).toContain('bike-stand');
    expect(tools.holdBy).toEqual([{ tool: 'bike-stand', choice: 'hold_bike', option: 'stand', label: stand.label, warning: stand.warning }]);
    const listed = [...tools.required, ...tools.oneOf.flatMap((u: any) => u.options), ...tools.helpful];
    expect(listed).not.toContain('hook-or-rope');
    // Aids of one holding way only (the mat for upside down) show on that way's card, not on the list.
    expect(listed).not.toContain('work-mat');
  });

  it('without a stand the holding question offers the job\'s other options', () => {
    const p = profile('city-derailleur-no-stand');
    const w = walkProfile(content, p, journeyOf(p, 'slow-shifting-upside-down'));
    const choice = w.steps.find((s) => s.screen.kind === 'choice')!.screen as any;
    expect(choice.choice.options.map((o: any) => o.id)).toEqual(['hang', 'upside_down', 'ground']);
  });

  it('the holding question offers only the options the job allows', () => {
    const w = cityWithOffers('stand, hang, upside_down');
    const choice = w.steps.find((s) => s.screen.kind === 'choice')!.screen as any;
    expect(choice.choice.options.map((o: any) => o.id)).toEqual(['hang', 'upside_down']);
  });

  it('with one option left the holding question is not asked: that option is taken', () => {
    const w = cityWithOffers('stand, upside_down');
    expect(names(w)).not.toContain('choice');
    expect(names(w).slice(names(w).indexOf('tools'), names(w).indexOf('tools') + 2)).toEqual(['tools', 'card turn-upside-down']);
  });

  it('Back goes from the first card to the holding question, and from there to the tools', () => {
    const p = profile('city-derailleur-no-stand');
    const j = journey(content, worldOf(p), { tutorial: 'adjust-rear-shifting' });
    const at = () => nameOf(j.screen());
    j.answerFact('drive.shifting', 'mechanical');
    j.answerFact('drive.barrel_adjuster', 'shifter');
    j.keepSkip();
    expect(at()).toBe('made-for');
    j.acceptMadeFor();
    expect(at()).toBe('tools');
    j.startTutorial();
    expect(at()).toBe('choice');
    const before = JSON.stringify([j.screen(), j.garage()]);
    j.choose('hold_bike', 'upside_down');
    expect(at()).toBe('card turn-upside-down');
    expect(j.peekBack()[0]?.screen.kind).toBe('choice');
    j.backCard();
    expect(JSON.stringify([j.screen(), j.garage()])).toBe(before);
    j.back();
    expect(at()).toBe('tools');
  });

  it('the routine check asks its facts before its first check', () => {
    for (const { id, w } of walks.filter((x) => x.w.steps.some((s) => s.screen.kind === 'card' && s.screen.card.flowKind === 'routine'))) {
      const firstCard = w.steps.findIndex((s) => s.screen.kind === 'card');
      const lastQuestion = w.steps.findLastIndex((s, i) => s.screen.kind === 'question' && i < w.steps.findIndex((x) => x.screen.kind === 'todo'));
      expect(`${id}: last question ${lastQuestion} < first card ${firstCard}`).toBe(`${id}: last question ${Math.min(lastQuestion, firstCard - 1)} < first card ${firstCard}`);
    }
  });

  it('a fact no remaining path reads is not asked: a hub gear ends as not covered without a question', () => {
    const p = profile('e-trekking-hub-gear');
    const w = walkProfile(content, p, journeyOf(p, 'hub-gear-not-covered'));
    expect(names(w)).toEqual(['not-covered']);
  });

  it('a tutorial can be swiped from start to end: no tutorial card locks Next before a tap', () => {
    let cards = 0;
    for (const { id, w } of walks) {
      for (const s of w.steps) {
        if (s.screen.kind !== 'card' || s.screen.card.flowKind !== 'tutorial' || s.screen.card.chosen !== undefined) continue;
        cards++;
        expect(`${id}: ${s.screen.card.id} next ${s.screen.card.nextEnabled}`).toBe(`${id}: ${s.screen.card.id} next true`);
      }
    }
    expect(cards).toBeGreaterThan(20);
  });
});
