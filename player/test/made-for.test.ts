// A tutorial on a bike the app already knows something about: values known from any source are not asked; the
// "Made for your bike" screen (after the questions and the keep screen, before the tools) lists what the guide uses
// and where each value came from; parts that disagree stay silent until a flow reads the value, then its question
// says what they say and, after the answer, offers to mark the part that lost as not sure.
// The real bundle with the made-up catalog of tools/test/catalog.

import { describe, expect, it } from 'vitest';
import { Journey, type Screen } from '../../core/journey.js';
import { Content } from '../../core/content.js';
import { sampleBundle } from './bundle.js';
import { DATE, journey, worldWith } from './helpers.js';

const c = new Content(sampleBundle);
const SH = 'drive.shifter_model';
const spec = { model: 'corvana-strada-sl3', year: 2022 };
const shifting = { tutorial: 'adjust-rear-shifting' };
const SPEC = 'From the Corvana Strada SL 3 spec';
const NOW = 'You told us just now';

/** The fact asked on screen now, or the screen's kind. */
const asked = (j: Journey) => {
  const s = j.screen();
  return s.kind === 'question' ? s.key : s.kind;
};
const madeFor = (j: Journey) => j.screen() as Extract<Screen, { kind: 'made-for' }>;
const line = (j: Journey, key: string) => madeFor(j).lines.find((l) => l.key === key);

/** A catalog bike in the shifting guide, on the "Made for your bike" screen. */
function onMadeFor(bike: Parameters<typeof worldWith>[0] = { spec }): Journey {
  const j = journey(c, worldWith(bike), shifting);
  j.answerFact('drive.barrel_adjuster', 'derailleur');
  if (j.screen().kind === 'keep') j.keepSkip();
  return j;
}

describe('known values are not asked', () => {
  it('on a catalog bike the shifting guide asks only the barrel adjuster', () => {
    const j = journey(c, worldWith({ spec }), shifting);
    expect(asked(j)).toBe('drive.barrel_adjuster');
  });
});

describe('the "Made for your bike" screen', () => {
  it('comes after the questions and the keep screen, before the tools', () => {
    const j = journey(c, worldWith({ spec }), shifting);
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    expect(asked(j)).toBe('keep');
    j.keepSkip();
    expect(asked(j)).toBe('made-for');
    j.acceptMadeFor();
    expect(asked(j)).toBe('tools');
  });

  it('lists what the guide uses: each value, its answer text and where it came from', () => {
    const j = onMadeFor();
    expect(madeFor(j).bike).toBe('Test bike');
    expect(line(j, 'drive.gear_type')).toEqual({ key: 'drive.gear_type', label: 'Gears', answer: 'Chain and derailleur', from: SPEC, ask: true });
    expect(line(j, 'drive.shifting')).toEqual({ key: 'drive.shifting', label: 'Shifting', answer: 'With a cable', from: SPEC, ask: true });
    expect(line(j, 'drive.barrel_adjuster')).toEqual({ key: 'drive.barrel_adjuster', label: 'Barrel adjuster', answer: 'At the derailleur', from: NOW, ask: true });
    // what picks a tool counts too; a value without a question cannot be asked again
    expect(line(j, 'drive.rear_derailleur_screws')).toEqual({ key: 'drive.rear_derailleur_screws', label: 'Derailleur screw heads', answer: 'Hex screws', from: 'From your Velmar R11', ask: false });
    j.reaskFact('drive.rear_derailleur_screws');
    expect(asked(j)).toBe('made-for');
    // the guide's own questions first, in their order
    expect(madeFor(j).lines.slice(0, 3).map((l) => l.key)).toEqual(['drive.gear_type', 'drive.shifting', 'drive.barrel_adjuster']);
  });

  it('an unknown bike named by model is called by its name', () => {
    const j = journey(c, worldWith(null, { spec }), shifting);
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.keepSkip();
    expect(madeFor(j).bike).toBe('Corvana Strada SL 3');
  });

  it('does not show when every value the guide uses was answered in this run', () => {
    const j = journey(c, worldWith({}), shifting);
    j.answerFact('drive.gear_type', 'derailleur');
    j.answerFact('drive.shifting', 'mechanical');
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    j.keepSkip();
    expect(asked(j)).toBe('tools');
  });

  it('values told before say when and where', () => {
    const j = onMadeFor({
      facts: { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical' },
      from: { 'drive.gear_type': { date: '2025-12-03', flow: 'adjust-rear-shifting' } },
    });
    expect(line(j, 'drive.gear_type')?.from).toBe('You said so in "Adjust the rear gears", 3 Dec 2025');
    expect(line(j, 'drive.shifting')?.from).toBe('You told us earlier');
  });

  it('Back from the tools screen returns to it', () => {
    const j = onMadeFor();
    j.acceptMadeFor();
    j.back();
    expect(asked(j)).toBe('made-for');
  });

  it('"Not right?" asks that value again; the answer is then told just now, and the screen stays', () => {
    const j = onMadeFor();
    j.reaskFact('drive.gear_type');
    expect(asked(j)).toBe('drive.gear_type');
    j.back();
    expect(asked(j)).toBe('made-for');
    j.reaskFact('drive.gear_type');
    j.answerFact('drive.gear_type', 'derailleur');
    expect(asked(j)).toBe('made-for');
    expect(line(j, 'drive.gear_type')?.from).toBe(NOW);
  });

  it('a different answer on "Not right?" counts for the guide', () => {
    const j = onMadeFor();
    j.reaskFact('drive.shifting');
    j.answerFact('drive.shifting', 'electronic');
    expect(j.bikeFacts['drive.shifting']).toBe('electronic');
    const s = j.screen();
    expect(s.kind === 'not-covered' && s.wrongBike).toBe(true);
  });

  it('a peek at its actions changes nothing', () => {
    const j = onMadeFor();
    const before = JSON.stringify([j.screen(), j.garage(), j.canBack]);
    j.peek((x) => x.acceptMadeFor());
    j.peek((x) => x.reaskFact('drive.gear_type'));
    expect(JSON.stringify([j.screen(), j.garage(), j.canBack])).toBe(before);
  });

  it('a recording with its actions replays to the same screen', () => {
    const j = onMadeFor();
    j.reaskFact('drive.gear_type');
    j.answerFact('drive.gear_type', 'derailleur');
    j.acceptMadeFor();
    const rep = Journey.replay(c, JSON.parse(JSON.stringify(j.recording())));
    expect(rep.error).toBeUndefined();
    expect(JSON.stringify(rep.journey.screen())).toBe(JSON.stringify(j.screen()));
  });
});

describe('parts that disagree', () => {
  // The Strada's rear derailleur (Velmar R11) and spec say "with a cable"; the shifter the owner typed, electronic.
  const mixed = () => journey(c, worldWith({ spec, facts: { [SH]: 'Velmar R12 E' } }), shifting);

  it('stay silent until a flow reads the value; then its question says what they say', () => {
    const j = mixed();
    expect(j.known.open).toHaveProperty('drive.rear_speeds');
    expect(asked(j)).toBe('drive.shifting');
    const s = j.screen();
    expect(s.kind === 'question' && s.disagree).toBe('What we know about your bike disagrees here: the Corvana Strada SL 3 spec and your Velmar R11 rear derailleur say “With a cable”, your Velmar R12 E shifter says “Electronically”.');
  });

  it('a question on a value they agree on says nothing about parts', () => {
    const j = journey(c, worldWith({}), shifting);
    const s = j.screen();
    expect(s.kind === 'question' && s.disagree).toBeFalsy();
  });

  it('after the answer, the part that lost may be marked as not sure: saved like an answer', () => {
    const j = mixed();
    j.answerFact('drive.shifting', 'mechanical');
    const s = j.screen();
    expect(s.kind).toBe('parts-fix');
    expect(s.kind === 'parts-fix' && s.text).toBe('Then the shifter on your list (Velmar R12 E) is probably not the one on your bike. Mark it as not sure?');
    j.markNotSure();
    expect(j.bikeFacts[SH]).toBe('unknown');
    expect(asked(j)).toBe('drive.barrel_adjuster');
    j.answerFact('drive.barrel_adjuster', 'derailleur');
    const keep = j.screen();
    expect(keep.kind === 'keep' && keep.learned).toContainEqual([SH, 'unknown']);
    j.keepSave();
    expect(j.garage().bike!.facts).toEqual({ [SH]: 'unknown', 'drive.shifting': 'mechanical', 'drive.barrel_adjuster': 'derailleur' });
    expect(j.garage().bike!.from?.[SH]).toEqual({ date: DATE, flow: 'adjust-rear-shifting' });
    // next time the part no longer speaks
    const next = journey(c, worldWith({ spec, facts: { [SH]: 'unknown' } }), shifting);
    expect(next.known.open).not.toHaveProperty('drive.shifting');
    expect(asked(next)).toBe('drive.barrel_adjuster');
  });

  it('"Leave it" changes nothing; Back from the offer asks the question again', () => {
    const j = mixed();
    j.answerFact('drive.shifting', 'mechanical');
    j.leaveParts();
    expect(j.bikeFacts[SH]).toBe('Velmar R12 E');
    expect(asked(j)).toBe('drive.barrel_adjuster');
    j.back();
    expect(asked(j)).toBe('parts-fix');
    j.back();
    expect(asked(j)).toBe('drive.shifting');
  });

  it('"I\'ll check later" offers nothing', () => {
    const j = mixed();
    j.answerFact('drive.shifting', 'unknown');
    expect(asked(j)).not.toBe('parts-fix');
  });

  it('a peek at the offer\'s actions changes nothing', () => {
    const j = mixed();
    j.answerFact('drive.shifting', 'mechanical');
    const before = JSON.stringify([j.screen(), j.garage(), j.bikeFacts]);
    j.peek((x) => x.markNotSure());
    j.peek((x) => x.leaveParts());
    expect(JSON.stringify([j.screen(), j.garage(), j.bikeFacts])).toBe(before);
  });
});
