// The bike page as data: which systems and parts a bike shows, a system's short summary, the bike's header
// line, and the grey line that says where a value came from. Pure; the screen (ui/bike.ts) draws it. The
// verdict on the bike (`knownBike`, core/known.ts) and the condition check (`decide`, core/conditions.ts) are
// handed in by the screen, as the engine runs no core code itself.

import type { Condition, Value } from '../../../core/conditions.js';
import type { Known, Source } from '../../../core/known.js';

export type Decide = (cond: Condition | undefined, known: (key: string) => Value | undefined) => boolean | undefined;

/** What the page reads from the bundle's texts; core/content.ts's `Content` has all of it. */
export interface Texts {
  fact(key: string): any | undefined;
  t(v: any): string;
  valueText(key: string, v: Value): string;
}

export interface SystemView {
  id: string;
  /** the system's values: the known ones first, each part in the system's order */
  values: Array<{ key: string; known: boolean }>;
  /** the slots whose `when` the known values do not rule out */
  parts: Array<{ key: string; known: boolean }>;
  /** the known values and part names, short; '' when nothing is known */
  summary: string;
  /** a known value that is a colour (#rrggbb): drawn as a swatch, not in the summary */
  colour?: string;
}

/** The systems a bike shows: those whose `when` the known values make true. */
export function systemsOf(systems: any[], known: Known, decide: Decide): any[] {
  return systems;
}

export function systemView(system: any, known: Known, decide: Decide, texts: Texts): SystemView {
  return { id: system.id, values: [], parts: [], summary: '' };
}

/** How a value reads: its answer text, a number with its unit. */
export function shownValue(texts: Texts, key: string, v: Value): string {
  return String(v);
}

export function headerLine(header: string[], known: Known, texts: Texts, name = ''): string {
  return '';
}

export interface SourceNames {
  flow(id: string): string | undefined;
  model(id: string): string | undefined;
  component(id: string): string | undefined;
}

export function sourceLine(from: Source[] | undefined, names: SourceNames, today: string): string {
  return '';
}
