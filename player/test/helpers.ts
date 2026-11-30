// Small helpers of the player tests: a world with one bike, and a profile journey walked by core's walker.

import type { Content } from '../../core/content.js';
import { Session, type Journey, type World } from '../../core/journey.js';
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

/** The screens a walk showed: `card <id>` for a card, else the screen's kind. */
export function screensOf(w: Walk): string[] {
  return w.steps.map((s) => (s.screen.kind === 'card' ? `card ${s.screen.card.id}` : s.screen.kind));
}
