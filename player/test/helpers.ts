// Small helpers of the player tests: a world with one bike, and a profile journey walked by core's walker.

import type { Content } from '../../core/content.js';
import { Journey, Session, type Start, type World } from '../../core/journey.js';
import type { Bike } from '../../core/garage.js';
import { fromProfile, walk, WALK_DATE, worldOf as variantWorld, type Walk } from '../../core/walk.js';

/** The date every test world has (the walker's date, so findings match). */
export const DATE = WALK_DATE;

/** A world with one garage bike (or none: `null`, an unknown bike), the way the app builds it from the store. */
export function worldWith(bike: Partial<Bike> | null, over: Partial<World> = {}): World {
  return {
    bike: bike && { id: 'b1', name: 'Test bike', facts: {}, findings: [], added: DATE, done: {}, ...bike },
    tools: [],
    session: new Session(),
    date: DATE,
    ...over,
  };
}

/**
 * A journey past its intro (every flow opens with one; `intro.test.ts` tests it), for tests of what follows. A flow
 * the journey hands over to later (a tutorial after a diagnosis) opens with its own: call `begun(j)` there again.
 */
export function journey(c: Content, world: World, start: Start): Journey {
  return begun(new Journey(c, world, start));
}

/** Passes the intro on screen, if there is one. */
export function begun(j: Journey): Journey {
  if (j.screen().kind === 'intro') j.startFlow();
  return j;
}

/** The world of a profile (plain JSON from profiles/*.yaml): its bike with its facts and tools. */
export function worldOf(profile: any): World {
  return variantWorld(fromProfile(profile, { start: {} }).variant);
}

/** Walks one journey of a profile through core's walker (`core/walk.ts`). */
export function walkProfile(
  c: Content, p: any, j: any, onScreen?: (journey: Journey) => void, world?: World,
  onAction?: (journey: Journey, name: string, args: unknown[]) => void,
): Walk {
  const { variant, start, taps } = fromProfile(p, j);
  return walk(c, variant, start, taps, { onScreen, onAction }, world);
}

/** Passes "Made for your bike", if it is on screen (a bike that knew a value the tutorial uses; `made-for.test.ts`). */
export function pastMadeFor(j: Journey): Journey {
  if (j.screen().kind === 'made-for') j.acceptMadeFor();
  return j;
}

/**
 * From a tutorial's "Made for your bike" or tools screen to its first card, in the order of the phases: the work stand
 * ticked for `hold` stand (the holding question is then skipped), otherwise the holding question answered.
 */
export function startWork(j: Journey, hold = 'stand'): void {
  const s = pastMadeFor(j).screen();
  if (s.kind === 'tools' && hold === 'stand' && !s.ticked.includes('bike-stand')) j.toggleTool('bike-stand');
  j.startTutorial();
  if (j.screen().kind === 'choice') j.choose('hold_bike', hold);
}

/** The screens a walk showed: `card <id>` for a card, else the screen's kind. */
export function screensOf(w: Walk): string[] {
  return w.steps.map((s) => (s.screen.kind === 'card' ? `card ${s.screen.card.id}` : s.screen.kind));
}
