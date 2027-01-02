// The phase a tutorial with a part opens with (job.part): find the part, compare it, or stop. The finder's own answers
// are tested in tools/test/find-part.test.ts. The real bundle and its job "Adjust the rear gears".

import { describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import { Journey, type Screen } from '../../core/journey.js';
import { knownBike, type CatalogData } from '../../core/known.js';
import { bundle } from './bundle.js';
import { journey, startWork, worldWith } from './helpers.js';

const c = new Content(bundle);
const gears = { tutorial: 'adjust-rear-gears' };
const RD = 'drive.rear_derailleur_model';
const of = <K extends Screen['kind']>(j: Journey, kind: K) => {
  const s = j.screen();
  expect(s.kind).toBe(kind);
  return s as Extract<Screen, { kind: K }>;
};
const open = (bike: Parameters<typeof worldWith>[0] = {}) => journey(c, worldWith(bike), gears);
/** the ids of the cards to the end, with the default answers */
function cards(j: Journey): string[] {
  const out: string[] = [];
  for (let s = j.screen(); s.kind === 'card'; s = j.screen()) {
    out.push(s.card.id);
    j.next();
  }
  return out;
}

describe('a tutorial with a part asks for it first', () => {
  it('after the intro, before any question; the intro counts the parts it covers', () => {
    const j = new Journey(c, worldWith({}), gears);
    expect(of(j, 'intro').parts).toBeGreaterThan(10);
    j.startFlow();
    expect(of(j, 'find-part').answer.kind).toBe('start');
  });

  it('a part that fits is compared; then gear type and shifting are never asked, and no "Made for your bike" comes', () => {
    const j = open({});
    j.setPart({ text: 'sx eagle' });
    const look = of(j, 'part-look');
    expect([look.family.id, look.names, look.remember]).toEqual(['sram', ['SRAM SX Eagle RD-SX-1-B1'], true]);
    j.acceptPart(true);
    expect(j.screen().kind).toBe('tools');
    startWork(j);
    expect(j.bikeFacts['drive.barrel_adjuster']).toBe('shifter');
    expect(cards(j)).not.toContain('flip-switch-off');
    expect(j.screen().kind).toBe('done');
  });

  it('what neither the family nor the part says is still asked, and its own card shows', () => {
    const j = open({});
    j.setPart({ text: 'm9120' });
    j.acceptPart(true);
    expect(of(j, 'question').key).toBe('drive.barrel_adjuster');
    j.answerFact('drive.barrel_adjuster', 'shifter');
    startWork(j);
    expect(cards(j)).toContain('flip-switch-off');
  });

  it('a clue that leaves a question keeps the finder open; Back takes back the last tap and keeps what was typed', () => {
    const j = open({});
    j.setPart({ text: 'gx eagle', shifting: 'mechanical' });
    of(j, 'part-look');
    j.back();
    const s = of(j, 'find-part');
    expect([s.ev.text, s.answer.kind]).toEqual(['gx eagle', 'ask']);
  });
});

describe('stops', () => {
  it('a known part that is not covered, with the reason', () => {
    const j = open({});
    j.setPart({ text: 'eagle 90' });
    const s = of(j, 'part-stop');
    expect([s.why, s.names.length]).toEqual(['not-covered', 1]);
    expect(s.message).toContain('screws');
    j.setPart({});
    expect(j.screen().kind).toBe('find-part');
  });

  it('a part that looks different, and one nobody can read', () => {
    const j = open({});
    j.setPart({ text: 'sx eagle' });
    j.rejectPart();
    expect(of(j, 'part-stop').why).toBe('unknown');
    const k = open({});
    k.setPart({ nothing: true, count: 12, shifting: 'mechanical' });
    expect(of(k, 'part-stop').why).toBe('unknown');
    // a question nobody can answer
    const m = open({});
    m.setPart({ text: 'RD-X' });
    m.setPart({ text: 'Tourney', nothing: true });
    expect(of(m, 'part-stop').why).toBe('unknown');
  });

  it('"My bike has no part like this" asks the kind of gears: another kind stops with the job\'s text, a derailleur goes back', () => {
    const j = open({});
    j.noSuchPart();
    expect(of(j, 'question').key).toBe('drive.gear_type');
    j.answerFact('drive.gear_type', 'hub_gear');
    if (j.screen().kind === 'keep') j.keepSkip();
    const s = of(j, 'part-stop');
    expect([s.why, s.message]).toEqual(['other', expect.stringContaining('Hub gears are not covered yet')]);
    j.back();
    while (j.screen().kind !== 'question') j.back();
    j.answerFact('drive.gear_type', 'derailleur');
    expect(j.screen().kind).toBe('find-part');
  });

  it('a bike known to have a hub gear hears so at once', () => {
    const s = of(open({ facts: { 'drive.gear_type': 'hub_gear' } }), 'part-stop');
    expect(s.why).toBe('other');
  });

  it('the shop summary says what could be read', () => {
    const j = open({});
    j.setPart({ text: 'eagle 90' });
    j.exitFindShop();
    expect(of(j, 'shop').summary.extra.join()).toContain('eagle 90');
  });
});

describe('the part on the bike', () => {
  const first = (save: boolean) => {
    const j = open({});
    j.setPart({ text: 'GX eagle', shifting: 'mechanical', count: 12 });
    j.acceptPart(save);
    return j.garage().bike!;
  };

  it('is remembered with the count, as told facts that say what the family says', () => {
    const b = first(true);
    expect(b.facts).toEqual({ [RD]: 'SRAM GX Eagle RD-GX-1-B1', 'drive.rear_speeds': 12 });
    expect(b.from[RD]?.flow).toBe('adjust-rear-gears');
    expect(knownBike(c.bundle as typeof c.bundle & CatalogData, { facts: b.facts }).values['drive.barrel_adjuster']).toBe('shifter');
  });

  it('is not remembered when the switch is off, and nothing asks again', () => {
    expect(first(false).facts).toEqual({});
    const j = open({});
    j.setPart({ text: 'sx eagle' });
    j.acceptPart(false);
    expect(j.screen().kind).toBe('tools');
  });

  it('a remembered part takes one confirm; "No" looks again', () => {
    const facts = first(true).facts;
    const j = open({ facts });
    const s = of(j, 'part-look');
    expect([s.saved, s.remember]).toEqual(['You told us earlier', false]);
    j.acceptPart(false);
    expect(j.screen().kind).toBe('tools');
    const k = open({ facts });
    k.setPart({});
    expect(k.screen().kind).toBe('find-part');
  });

  it('several parts with the same steps are remembered by a text that finds them again', () => {
    const j = open({});
    j.setPart({ word: 'Altus' });
    expect(of(j, 'part-look').names.length).toBeGreaterThan(1);
    j.acceptPart(true);
    const facts = j.garage().bike!.facts;
    expect(facts[RD]).toBe('Shimano Altus');
    expect(open({ facts }).screen().kind).toBe('part-look');
  });

  it('remembering it replaces told values the part contradicts', () => {
    const j = open({ facts: { 'drive.barrel_adjuster': 'inline' } });
    j.setPart({ text: 'sx eagle' });
    j.acceptPart(true);
    expect(j.garage().bike!.facts['drive.barrel_adjuster']).toBe('shifter');
  });

  it('other values the guide uses are listed on the comparison and can be asked again', () => {
    const j = open({ facts: { 'drive.barrel_adjuster': 'inline' } });
    j.setPart({ text: 'm9120' });
    expect(of(j, 'part-look').lines.map((l) => l.key)).toEqual(['drive.barrel_adjuster']);
    j.reaskFact('drive.barrel_adjuster');
    j.answerFact('drive.barrel_adjuster', 'shifter');
    expect(j.screen().kind).toBe('part-look');
  });

  it('an unknown bike gets today\'s offer to keep it', () => {
    const j = open(null);
    j.setPart({ text: 'sx eagle' });
    expect(of(j, 'part-look').remember).toBe(false);
    j.acceptPart(false);
    expect(of(j, 'keep').learned.map(([k]) => k)).toEqual([RD]);
  });
});

describe('links, and what the finder reads while typing', () => {
  it('a replay comes to the same screen; an action that does not fit is refused', () => {
    const j = open({});
    j.setPart({ text: 'gx eagle' });
    j.setPart({ text: 'gx eagle', shifting: 'mechanical' });
    j.acceptPart(true);
    const rep = Journey.replay(c, JSON.parse(JSON.stringify(j.recording())));
    expect(rep.error).toBeUndefined();
    expect(JSON.stringify(rep.journey.screen())).toBe(JSON.stringify(j.screen()));
    const rec = open({}).recording();
    rec.log.push(['acceptPart', true]);
    expect(Journey.replay(c, rec).error).toContain('no part to accept');
  });

  it('partAnswer reads without changing the journey', () => {
    const j = open({});
    const before = JSON.stringify(j.recording());
    expect(j.partAnswer({ text: 'sx eagle' }).kind).toBe('fits');
    expect([j.screen().kind, JSON.stringify(j.recording())]).toEqual(['find-part', before]);
  });
});
