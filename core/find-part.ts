// From scraps (a word, a code, a count, a bike's name) to the part in a slot, and whether a job covers it. Pure: the
// journey keeps the evidence, the screens draw the answer. It reads only the lists it is given.
//
// Two promises: it never says `fits` while a part of another family is left, and it never rules a part out in silence
// (a part whose sprocket count is not known stays in for every count).

import type { Value } from './conditions.js';
import type { ComponentEntry, FamilyEntry, ModelEntry } from './known.js';

/** What the rider has told so far. Plain JSON; a tap adds a field, typing replaces the text. */
export interface Evidence {
  /** typed */
  text?: string;
  /** a word tapped */
  word?: string;
  /** a component tapped, by id */
  part?: string;
  /** a bike tapped, by model id: its part's name is a clue, never proof */
  model?: string;
  /** rear sprockets counted */
  count?: number;
  shifting?: 'mechanical' | 'electronic';
  /** the family tapped in a comparison */
  look?: string;
  /** "I can't read anything" */
  nothing?: boolean;
}

/** What a question of the finder asks: for shifting, its two values; else counts, words, family ids or codes. */
export type Ask = 'count' | 'shifting' | 'word' | 'compare' | 'code';

/**
 * parts: the component ids left. read: the words understood, as written in the data. skipped: the words not understood.
 * fits: every part left is in one covered family; `sure` is false when no name was read. not-covered: `why` is the
 * content's reason, '' when it gives none. wrong: `is` is the sentence of content/part-words.yaml, `tryWord` the word
 * the right part probably carries too.
 */
export type Answer = { parts: string[]; read: string[]; skipped: string[] } & (
  | { kind: 'start' | 'unknown' }
  | { kind: 'typing'; codes: string[] }
  | { kind: 'fits'; family: string; sure: boolean }
  | { kind: 'ask'; what: Ask; options: string[] }
  | { kind: 'bike'; models: string[] }
  | { kind: 'near'; codes: string[] }
  | { kind: 'clash'; counts: number[] }
  | { kind: 'wrong'; is: string; tryWord?: string }
  | { kind: 'not-covered'; why: string });

/** A kind of part a rider may name by mistake (content/part-words.yaml). */
export interface PartWords {
  id: string;
  title: string;
  prefixes?: string[];
  words?: string[];
  teeth?: boolean;
  not_covered?: string;
}

export interface PartData {
  /** the slot's components that have codes */
  parts: ComponentEntry[];
  families: FamilyEntry[];
  kinds: PartWords[];
  complete: Array<{ brand: string; sprockets: number }>;
  models: ModelEntry[];
  /** every component of the slot by id, to name the part a bike model was sold with */
  slot: string;
  all: ComponentEntry[];
}

/** One job's families (content/coverage/<job>.yaml); a family without an entry is not covered. */
export type Coverage = Array<{ family: string; not_covered?: string; checked?: string; cards?: Record<string, unknown> }>;

export function findPart(data: PartData, coverage: Coverage, ev: Evidence): Answer {
  void data; void coverage; void ev;
  return { kind: 'unknown', parts: [], read: [], skipped: [] };
}

/** A name for the parts left that finds the same parts again when it is read, or null when no words do. */
export function textOf(data: PartData, coverage: Coverage, ev: Evidence, a: Answer): string | null {
  void data; void coverage; void ev; void a;
  return null;
}

/** What a family says about a bike with these parts: a value for every key the family gives. */
export type PartFacts = Record<string, Value>;
