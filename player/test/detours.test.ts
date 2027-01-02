// Answers that lead to other cards, turns with a counted undo, the chain coming off, and the endings: on a made-up job
// (tools/test/turn-job.ts).

import { afterAll, describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import { Journey, Session, type Card, type Screen, type World } from '../../core/journey.js';
import { walk } from '../../core/walk.js';
import { turnBox } from '../../tools/test/turn-job.js';
import { errorsOf, show } from '../../tools/test/helpers.js';

const box = turnBox();
const run = box.run();
afterAll(() => box.dispose());
if (!run.bundle) throw new Error(show(run));
const content = new Content(JSON.parse(run.bundle));

const world = (barrel: string): World => ({
  bike: { id: 'b', name: 'Bike', facts: { 'drive.barrel_adjuster': barrel }, findings: [], added: '2026-01-01', done: {} },
  tools: [], session: new Session(), date: '2026-01-15',
});

/** The guide on its first card. */
function start(barrel = 'shifter'): Journey {
  const j = new Journey(content, world(barrel), { tutorial: 'test-detours' });
  for (let i = 0; i < 8 && j.screen().kind !== 'card'; i++) {
    const s = j.screen();
    if (s.kind === 'intro') j.startFlow();
    else if (s.kind === 'made-for') j.acceptMadeFor();
    else if (s.kind === 'tools') j.startTutorial();
    else throw new Error(`unexpected screen ${s.kind}`);
  }
  return j;
}
const card = (j: Journey): Card => {
  const s = j.screen();
  if (s.kind !== 'card') throw new Error(`expected a card, got ${s.kind}`);
  return s.card;
};
const ending = (j: Journey): Extract<Screen, { kind: 'exit' }> => {
  const s = j.screen();
  if (s.kind !== 'exit') throw new Error(`expected an ending, got ${s.kind === 'card' ? `card ${s.card.id}` : s.kind}`);
  return s;
};
/** Goes on until this card. */
function to(j: Journey, id: string): Journey {
  for (let i = 0; i < 30; i++) {
    if (card(j).id === id) return j;
    j.next();
  }
  throw new Error(`never came to ${id}`);
}
/** Swipes to the end: the ids of the cards from here on. */
function rest(j: Journey): string[] {
  const out: string[] = [];
  for (let i = 0; i < 40; i++) {
    const s = j.screen();
    if (s.kind !== 'card') return [...out, s.kind];
    out.push(s.card.id);
    j.next();
  }
  return [...out, 'endless'];
}
/** Turns as the helper asks, then judges; for each result in turn. */
const turns = (j: Journey, ...results: Array<'good' | 'better' | 'same' | 'worse'>) => results.forEach((r) => { j.turn('turned'); j.turn(r); });

describe('the check', () => {
  it('accepts the job, and each broken reference is an error', () => {
    expect(show(run)).toBe('');
    const broken = (change: (job: any) => void, rule: string) => {
      const b = turnBox(change);
      try {
        expect(errorsOf(b.run(), rule).length, rule).toBeGreaterThan(0);
      } finally {
        b.dispose();
      }
    };
    const climb = (j: any) => j.cards.find((c: any) => c.id === 'climb').buttons;
    broken((j) => { climb(j)[2].go = ['nowhere', 'here']; }, 'unknown-step');
    broken((j) => { climb(j)[0].turn.end = 'nowhere'; }, 'unknown-ref');
    broken((j) => { delete climb(j)[0].turn.test; }, 'button-kind');
    broken((j) => { delete j.chain_off; }, 'unknown-ref');
  }, 60_000);
});

describe('cards an answer leads to', () => {
  it('without a tap the guide is the straight list, without cards that have nothing to give back', () => {
    expect(rest(start())).toEqual(['lift-it', 'loosen', 'align', 'smallest', 'push-by-thumb', 'climb', 'hold-it', 'put-down', 'ride-it', 'done']);
  });

  it('a detour returns to the card it left and then goes on, and the count of steps stands still', () => {
    const j = to(start(), 'climb');
    const at = card(j).position;
    j.tap('largest');
    expect(card(j).chosenText).toBe('The next card shows why.');
    j.next();
    expect([card(j).id, card(j).detour, card(j).position]).toEqual(['largest', true, at]);
    j.next();
    expect([card(j).id, card(j).again, card(j).chosen, card(j).position]).toEqual(['climb', 1, undefined, at]);
    expect(rest(j)).toEqual(['climb', 'hold-it', 'put-down', 'ride-it', 'done']);
  });

  it('a detour inside a detour comes back to both', () => {
    const j = to(start(), 'smallest');
    j.tap('stays');
    expect([card(j).ask?.question, card(j).nextEnabled]).toEqual(['Is it tight or loose?', false]);
    j.tap('stays/loose');
    expect(card(j).id).toBe('align');
    j.next();
    j.chainOff('spokes');
    expect(rest(j).slice(0, 5)).toEqual(['chain-back', 'turn-in', 'climb-slowly', 'smallest', 'push-by-thumb']);
  });

  it('naming a card already waiting, or one of the main list, drops what was in between', () => {
    const j = to(start(), 'climb');
    j.tap('largest');
    j.next();
    j.tap('before');
    j.next();
    expect(rest(j)).toEqual(['bolt-find', 'bolt-close', 'smallest', 'push-by-thumb', 'climb', 'hold-it', 'put-down', 'ride-it', 'done']);
  });

  it('the last card can send the user back into the work, prepared again', () => {
    const j = to(start(), 'ride-it');
    j.tap('late');
    j.next();
    expect(card(j).labels).toContain('test_lifted');
    expect(rest(j).slice(0, 3)).toEqual(['lift-it', 'smallest', 'push-by-thumb']);
  });

  it('a card marked twice ends the guide the second time', () => {
    const j = to(start(), 'climb');
    for (const _ of [1, 2]) {
      to(j, 'climb');
      j.tap('largest');
      j.next();
      j.tap('before');
      j.next();
    }
    expect(ending(j).ending).toMatchObject({ id: 'clamp-twice', ride: ['Ride only to the shop.', 'Pull each brake lever before you ride.'] });
  });
});

describe('the turn helper', () => {
  it('says what to turn, waits until it is turned, then asks for the test; Good now goes back to the card', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    expect(card(j).turn).toMatchObject({ phase: 'turn', control: 'Cable adjuster', direction: 'counterclockwise', amount: 'a quarter turn', effect: 'it gets longer', stop: 'It came out' });
    expect(card(j).solution).toMatchObject([{ target: 'barrel_adjuster', motion: 'rotate', direction: 'counterclockwise' }]);
    expect(card(j).nextEnabled).toBe(false);
    j.turn('turned');
    expect(card(j).turn).toMatchObject({ phase: 'test', test: 'Click once through the sprockets.' });
    j.turn('good');
    expect([card(j).id, card(j).turn, card(j).chosen, card(j).nextEnabled]).toEqual(['climb', undefined, undefined, true]);
  });

  it('too far: back by half, and from then on in half steps; the third time it ends', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    turns(j, 'better', 'worse');
    expect(card(j).turn).toMatchObject({ said: 'too-far', direction: 'clockwise', amount: 'half of a quarter turn' });
    turns(j, 'worse', 'worse');
    expect(ending(j).ending!.id).toBe('gears-differ');
  });

  it('worse at the first turn: once the other way, then it ends', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    turns(j, 'worse');
    expect(card(j).turn).toMatchObject({ said: 'wrong-way', direction: 'clockwise', amount: 'half a turn' });
    turns(j, 'worse');
    expect(ending(j).ending!.id).toBe('unclear');
  });

  it('four quarter turns without a change end it, and a gain starts the count again', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    turns(j, 'same', 'same', 'same', 'better', 'same', 'same', 'same');
    expect(card(j).turn).toBeDefined();
    turns(j, 'same');
    expect(ending(j).ending!.id).toBe('unclear');
  });

  it('the other answer on the same card turns back half as far', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    turns(j, 'good');
    j.tap('rattles');
    expect(card(j).turn!.amount).toBe('half of a quarter turn');
  });

  it('a screw that made it worse is turned back, then the guide ends; its limit counts over the whole guide', () => {
    const j = to(start(), 'align');
    j.tap('in');
    turns(j, 'worse');
    expect(card(j).turn).toMatchObject({ said: 'turn-back', direction: 'clockwise' });
    j.turn('turned');
    expect(ending(j)).toMatchObject({ exitKind: 'unsafe', putBack: ['Put the bike on its wheels.'] });

    const k = to(start(), 'align');
    k.tap('out');
    turns(k, 'better', 'better', 'good');
    k.tap('out');
    turns(k, 'better');
    expect(ending(k).ending!.id).toBe('outer-stop');
  });

  it('the inner stop turned in and worse stays as it is', () => {
    const j = to(start(), 'push-by-thumb');
    j.tap('past');
    j.tap('past/straight');
    turns(j, 'worse');
    expect(ending(j).putBack[0]).toMatch(/^Leave the L screw/);
  });

  it('a good turn can lead to a test of its own', () => {
    const j = to(start(), 'push-by-thumb');
    j.tap('past');
    j.tap('past/straight');
    turns(j, 'good');
    expect(rest(j).slice(0, 2)).toEqual(['climb-slowly', 'climb']);
  });

  it('a control that goes no further leads on; an adjuster in the middle of the cable has no clock word', () => {
    const j = to(start('inline'), 'smallest');
    j.tap('stays');
    j.tap('stays/tight');
    expect(card(j).turn).toMatchObject({ direction: undefined, effect: 'it gets shorter' });
    j.turn('stop');
    expect(card(j).id).toBe('bolt-find');
  });

  it('a counting card, and the card that gives it back', () => {
    const j = to(start(), 'loosen');
    j.turn('turned');
    j.turn('turned');
    j.turn('turned');
    j.turn('undo');
    expect(card(j).count).toMatchObject({ taps: 2, left: undefined });
    to(j, 'give-back');
    expect(card(j).count).toMatchObject({ taps: 0, left: 2, direction: 'counterclockwise' });
    j.turn('turned');
    j.turn('turned');
    expect(card(j).count).toMatchObject({ left: 0 });
    j.next();
    to(j, 'climb').tap('late');
    turns(j, 'same', 'same', 'same', 'same');
    // nothing is left of the turns given back
    expect(ending(j).putBack[0]).toMatch(/^Cable adjuster: 1 full turn clockwise, seen from/);
  });
});

describe('the chain came off', () => {
  it('is offered on every card on which the chain moves, and only there', () => {
    const j = start();
    const on: string[] = [];
    for (let s = j.screen(); s.kind === 'card'; s = j.screen()) {
      if (s.card.chainOff) on.push(s.card.id);
      j.next();
    }
    expect(on).toEqual(['smallest', 'climb', 'hold-it']);
  });

  it('runs its cards, comes back, and forbids riding until the stop was tested without a problem', () => {
    const j = to(start(), 'climb');
    j.chainOff('frame');
    to(j, 'align').tap('out');
    turns(j, 'better', 'better', 'better', 'better');
    const e = ending(j);
    expect(e.ending).toMatchObject({ ride: ['Do not ride. The chain can fall off again. Push the bike.'] });
    expect(e.putBack).toEqual(['Leave the H screw as it is now. This keeps the chain away from the frame.', 'Put the bike on its wheels.']);

    const k = to(start(), 'climb');
    k.chainOff('frame');
    to(k, 'climb');
    k.tap('late');
    turns(k, 'same', 'same', 'same', 'same');
    expect(ending(k).ending).toMatchObject({ title: 'Turning more does not help', ride: ['You can ride gently.', 'Pull each brake lever before you ride.'] });
  });

  it('puts "Do not ride" before the title of any ending, and tells the shop', () => {
    const j = to(start(), 'climb');
    j.chainOff('spokes');
    to(j, 'climb-slowly').tap('under');
    j.next();
    expect(card(j).id).toBe('push-by-thumb');
    to(j, 'climb').tap('late');
    turns(j, 'same', 'same', 'same', 'same');
    expect(ending(j).ending!.title).toBe('Do not ride: Turning more does not help');
    j.exitFindShop();
    const s = j.screen();
    expect(s.kind === 'shop' && s.summary.tell).toBe('The gears stay slow. The chain fell off towards the spokes during adjusting.');
  });

  it('can be told while the helper waits for the test; the turn made before still counts', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    j.turn('turned');
    j.chainOff('pedals');
    expect(rest(j).slice(0, 2)).toEqual(['chain-back', 'climb']);
    const k = to(start(), 'climb');
    k.tap('late');
    k.turn('turned');
    k.chainOff('pedals');
    to(k, 'climb').tap('largest');
    k.next();
    k.tap('before');
    k.next();
    k.next();
    k.next();
    // the cable was clamped again: the turns no longer matter
    to(k, 'climb').tap('largest');
    k.next();
    k.tap('before');
    k.next();
    expect(ending(k).putBack).toEqual(['Put the bike on its wheels.', 'Leave the cable clamped as it is now.']);
  });
});

describe('Back, links and the column', () => {
  const busy = (): Journey => {
    const j = to(start(), 'loosen');
    j.turn('turned');
    to(j, 'climb');
    j.tap('late');
    turns(j, 'better', 'worse');
    j.turn('turned');
    return j;
  };

  it('says what "Better" meant, and plays no turn while the user tests', () => {
    const j = to(start(), 'climb');
    j.tap('late');
    expect(card(j).solution?.[0]?.motion).toBe('rotate');
    j.turn('turned');
    expect(card(j).turn?.phase).toBe('test');
    expect(card(j).solution, 'a turn still plays while the user tests').toBeUndefined();
    j.turn('better');
    expect(card(j).turn).toMatchObject({ phase: 'turn', said: 'better' });
  });

  it('shows the control to turn, and the picture of the card again while the user tests', () => {
    const j = to(start(), 'climb');
    const own = card(j).stage;
    j.tap('late');
    expect(card(j).stage).toMatchObject({ focus: ['barrel_adjuster'], view: 'barrel_adjuster_close' });
    expect(card(j).stage.show).toEqual(expect.arrayContaining(['cassette', 'rear_derailleur']));
    j.turn('turned');
    expect(card(j).stage).toEqual(own);
  });

  it('Back in the helper takes back one tap', () => {
    const j = busy();
    const before = card(j).turn;
    j.turn('better');
    j.backCard();
    expect(card(j).turn).toEqual(before);
  });

  it('Back to an earlier card forgets no turn that was made', () => {
    const j = to(start(), 'align');
    j.tap('out');
    turns(j, 'good');
    j.backCard();
    expect(card(j).id).toBe('loosen');
    to(j, 'climb').tap('late');
    turns(j, 'same', 'same', 'same', 'same');
    expect(ending(j).putBack.join()).toMatch(/Leave the H screw/);
  });

  it('Back goes through a detour card by card', () => {
    const j = to(start(), 'climb');
    j.tap('largest');
    j.next();
    j.next();
    expect(card(j).again).toBe(1);
    j.backCard();
    expect(card(j).id).toBe('largest');
    j.backCard();
    expect([card(j).id, card(j).again]).toEqual(['climb', undefined]);
  });

  it('a replay, at every point of the way, shows the same screen', () => {
    const j = busy();
    j.turn('better');
    j.chainOff('frame');
    to(j, 'align').tap('in');
    j.turn('turned');
    j.backCard();
    turns(j, 'good');
    to(j, 'climb').tap('rattles');
    turns(j, 'same', 'same', 'same', 'same');
    const rec = JSON.parse(JSON.stringify(j.recording()));
    for (let n = 1; n <= rec.log.length; n++) {
      const a = Journey.replay(content, { ...rec, log: rec.log.slice(0, n) });
      expect(a.error).toBeUndefined();
      if (n === rec.log.length) expect(a.journey.screen()).toEqual(j.screen());
    }
    expect(Journey.replay(content, { ...rec, log: [...rec.log, ['turn', 'good']] }).error).toMatch(/nothing to turn/);
  });

  it('looking ahead and back changes nothing, and names the cards the moves lead to', () => {
    const j = to(start(), 'climb');
    j.tap('largest');
    const was = JSON.stringify([j.screen(), j.recording()]);
    expect(j.peekNext(Infinity).map((p) => (p.screen.kind === 'card' ? p.screen.card.id : p.screen.kind))).toEqual(['largest', 'climb', 'hold-it', 'put-down', 'ride-it', 'done']);
    expect(j.peekBack(Infinity).length).toBeGreaterThan(3);
    expect(JSON.stringify([j.screen(), j.recording()])).toBe(was);
    j.untap();
    j.tap('late');
    expect([j.peekNext(Infinity), j.peekBack(Infinity)]).toEqual([[], []]);
  });

  it('a line for some bikes only', () => {
    expect(card(to(start(), 'put-down')).details).toEqual(['Only with the adjuster at the shifter.']);
    expect(card(to(start('derailleur'), 'put-down')).details).toEqual([]);
  });
});

describe('the walker', () => {
  const walked = (tutorial_sees: Record<string, string>) =>
    walk(content, { id: 'x', profile: 'x', name: 'x', facts: { 'drive.barrel_adjuster': 'shifter' }, answers: {}, tools: [] }, { tutorial: 'test-detours' }, { tutorial_sees });

  it('takes an answer once, its small question and one good turn, and comes to the end', () => {
    const w = walked({ smallest: 'stays/tight', climb: 'largest' });
    expect([w.ending, w.missing]).toEqual(['tutorial complete', undefined]);
    expect(walked({ smallest: 'stays' }).missing?.message).toMatch(/stays\/<button>/);
    expect(walked({ 'push-by-thumb': 'past/crooked' }).ending).toMatch(/^exit \(unsafe\) at push-by-thumb/);
  });
});
