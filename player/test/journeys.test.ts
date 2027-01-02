// The profile journeys walked through core (core/walk.ts) on the app's bundle: peeking, blocks and stops,
// the stand's jump ahead, a routine to-do. That every journey ends as the profile says is the check's test
// (tools/test/check.test.ts: the endings of the real content).

import { describe, expect, it } from 'vitest';
import { Sandbox, show, step } from '../../tools/test/helpers.js';
import { Journey, Session, type Screen } from '../../core/journey.js';
import { memoryKV, Store, today } from '../src/engine/store.js';
import { Content } from '../../core/content.js';
import { todos } from '../../core/garage.js';
import { check, content } from './bundle.js';
import { begun, journey as begin, pastMadeFor, screensOf, walkProfile, worldOf, worldWith } from './helpers.js';

describe('profile journeys in the player', () => {
  const cases = [...check.content!.profiles.values()].flatMap((p) => (p.def.journeys as any[]).map((j) => ({ p: p.def, j })));

  it('peeking at the previous and next card changes nothing, and Next leads to the peeked card', () => {
    const id = (s: Screen) => (s.kind === 'card' ? `card ${s.card.id}` : s.kind);
    let peeks = 0;
    for (const { p, j } of cases) {
      let last: { from: string; next: ReturnType<Journey['peekNext']>[number] | null } | null = null;
      const got = walkProfile(content, p, j, (journey) => {
        const s = journey.screen();
        // What the last card's peek promised is where the owner arrived.
        if (last && id(s) !== last.from && last.next) {
          const want = id(last.next.screen);
          if (last.next.open) expect(`${p.id}/${j.id}: ${id(s)}`).toBe(`${p.id}/${j.id}: ${want}`);
          else if (s.kind === 'card' && last.next.screen.kind === 'card') expect(`${p.id}/${j.id}: ${id(s)}`).toBe(`${p.id}/${j.id}: ${want}`);
        }
        last = null;
        if (s.kind !== 'card') return;
        const before = JSON.stringify([s, journey.canBack, journey.context(), journey.minutes, journey.garage()]);
        const next = journey.peekNext()[0] ?? null;
        journey.peekBack();
        expect(JSON.stringify([journey.screen(), journey.canBack, journey.context(), journey.minutes, journey.garage()])).toBe(before);
        if (next) peeks++;
        // Next's promise holds when the owner just taps Next; a card the profile answers first may go elsewhere.
        const sees = s.card.flowKind === 'tutorial' ? j.tutorial_sees ?? {} : j.sees ?? {};
        const taps = s.card.chosen === undefined && sees[s.card.id] !== undefined;
        last = { from: id(s), next: next && (!next.open || !taps) ? next : null };
      });
      expect(got.missing).toBeUndefined();
    }
    expect(peeks).toBeGreaterThan(20);
  });

  it('peeking along the path: a tutorial\'s cards ahead and behind are the ones Next and Back lead to, one after another', () => {
    const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
    const j = begin(content, worldOf(p), { tutorial: 'adjust-rear-shifting' });
    j.answerFact('drive.shifting', 'mechanical');
    j.answerFact('drive.barrel_adjuster', 'shifter');
    j.keepSkip();
    pastMadeFor(j).startTutorial();
    j.choose('hold_bike', 'upside_down');
    const id = (s: Screen) => (s.kind === 'card' ? `card ${s.card.id}` : s.kind);
    const state = () => JSON.stringify([j.screen(), j.canBack, j.context(), j.garage()]);
    const before = state();
    const ahead = j.peekNext(Infinity);
    expect(state()).toBe(before);
    expect(ahead.every((x) => x.open)).toBe(true);
    expect(j.peekNext(2).map((x) => id(x.screen))).toEqual(ahead.slice(0, 2).map((x) => id(x.screen)));
    // Next, one card after another, leads to the very screens the peek listed, up to the end of the work.
    const went: string[] = [];
    for (let s = j.screen(); s.kind === 'card' && s.card.nextEnabled; s = j.screen()) {
      j.next();
      went.push(id(j.screen()));
    }
    expect(ahead.map((x) => id(x.screen))).toEqual(went);
    expect(went.length).toBeGreaterThan(3);
    // From the last card, Back leads card by card to the first, and on to the screen before the work.
    j.backCard();
    const last = state();
    const behind = j.peekBack(Infinity);
    expect(state()).toBe(last);
    const back: string[] = [];
    while (j.screen().kind === 'card' && j.canBack) {
      j.backCard();
      back.push(id(j.screen()));
    }
    expect(behind.map((x) => id(x.screen))).toEqual(back);
    expect(back.at(-1)).toBe('choice');
  });

  it('peeking along the path in a diagnosis stops at the card that waits for its answer', () => {
    const facts = { 'bike.category': 'road_gravel', 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 11 };
    const j = begin(content, worldWith({ facts }), { diagnosis: 'gears-shift-badly' });
    expect(j.screen().kind).toBe('card');
    expect(j.peekNext(Infinity).length).toBeLessThanOrEqual(1);
    j.tap('straight');
    expect(j.peekNext(Infinity).map((x) => x.open)).toEqual([true]);
  });

  it('covers a block, an unsafe exit, and a check not repeated after the diagnosis', () => {
    const results = cases.map(({ p, j }) => ({ id: `${p.id}/${j.id}`, d: walkProfile(content, p, j) }));
    expect(results.some((r) => r.d.blocks > 0)).toBe(true);
    const stop = results.find((r) => r.id === 'road-bike-stand/chain-falls-off-on-test-ride')!;
    expect(stop.d.ending).toBe('exit (unsafe) at test-ride-gears');
    // derailleur-alignment is answered in the diagnosis and not shown again in the tutorial
    const city = results.find((r) => r.id === 'city-derailleur-no-stand/slow-shifting-upside-down')!;
    expect(screensOf(city.d).filter((s) => s === 'card derailleur-alignment')).toHaveLength(1);
  });

  it('a card tells the 3D view how the bike is held before and after it (content/states.yaml scene)', () => {
    const p = cases.find((c) => c.p.id === 'road-bike-stand' && c.j.id === 'chain-falls-off-on-test-ride')!;
    const cards = new Map<string, any>();
    walkProfile(content, p.p, p.j, (journey) => {
      const s = journey.screen();
      if (s.kind === 'card') cards.set(s.card.id, s.card.stage);
    });
    const ground = { hides: [] };
    const stand = { pose: 'stand', hides: [] };
    expect(cards.get('clamp-in-stand')).toMatchObject({ sceneBefore: ground, scene: stand });
    expect(cards.get('check-cable-tension')).toMatchObject({ sceneBefore: stand, scene: stand });
    expect(cards.get('unclamp-from-stand')).toMatchObject({ sceneBefore: stand, scene: ground });
  });

  it('an unsafe exit with the bike in the stand jumps ahead to putting it back', () => {
    // No content reaches a stop while the bike is held any more (2026-11-26), so the test adds one to a copy.
    const box = new Sandbox();
    try {
      const r = box
        .edit('content/jobs/adjust-rear-shifting.yaml', (d) => step(d, 'check-low-limit-by-hand').buttons.push({
          id: 'caught', label: 'It catches in the spokes',
          exit: { kind: 'unsafe', text: 'Do not ride. Put the bike back on its wheels and take it to a shop.', show_how_from: 'release-bike' },
        }))
        .edit('profiles/road-bike-stand.yaml', (d) => {
          const j = d.profile.journeys.find((x: any) => x.id === 'chain-falls-off-on-test-ride');
          const sees = { ...j.tutorial_sees, 'check-low-limit-by-hand': 'caught' };
          delete sees['test-ride-gears'];
          d.profile.journeys.push({ ...j, id: 'caught-in-stand', tutorial_sees: sees, after_stop: 'show_how' });
        })
        .run();
      expect(show(r)).toBe('');
      const p = r.content!.profiles.get('road-bike-stand')!.def;
      const j = p.journeys.find((x: any) => x.id === 'caught-in-stand');
      const d = walkProfile(new Content(JSON.parse(r.bundle!)), p, j);
      expect(d.missing).toBeUndefined();
      expect(d.ending).toBe('stop, jump ahead, bike put back, shop');
      // the stop screen tells the 3D view how the bike is held now
      const exit = d.steps.find((s) => s.screen.kind === 'exit')!.screen;
      expect(exit.kind === 'exit' && exit.scene).toEqual({ pose: 'stand', hides: [] });
    } finally {
      box.dispose();
    }
  });

  it('a routine check creates a to-do item that opens its tutorial', () => {
    const p = check.content!.profiles.get('city-derailleur-no-stand')!.def;
    const j = p.journeys.find((x: any) => x.id === 'routine-check-slow-shifting');
    const store = new Store(memoryKV());
    const bike = store.addBike(p.name, { ...p.facts, ...p.answers });
    const session = new Session();
    // As the app does: the world comes from the store, and each journey's garage result is written back.
    const world = () => ({ bike: store.bike(bike.id)!, tools: store.data.tools, session, date: today() });
    const routine = begin(content, world(), { check: j.start.check });
    for (let i = 0; i < 20 && routine.screen().kind === 'card'; i++) {
      const s = routine.screen();
      if (s.kind !== 'card') break;
      routine.tap(j.sees[s.card.id]);
      routine.next();
    }
    const end = routine.screen();
    expect(end.kind).toBe('todo');
    const g = routine.garage();
    store.apply(g, bike.id);
    Object.assign(session, g.session);
    const item = todos(bike).find((f) => f.job === 'adjust-rear-gears')!;
    expect(item).toBeDefined();
    // Opened later from the home screen: the job screen, then the tutorial's first pre-steps (its part, which answers
    // what the guide would ask).
    const todo = begin(content, world(), { job: item.job!, urgency: item.urgency });
    expect(todo.screen().kind).toBe('job');
    todo.jobDiy();
    begun(todo);
    expect(todo.screen().kind).toBe('find-part');
    todo.setPart({ part: p.part });
    expect(todo.screen().kind).toBe('part-look');
    todo.acceptPart(false);
    expect(todo.screen().kind).toBe('tools');
  });
});
