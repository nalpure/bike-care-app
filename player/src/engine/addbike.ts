// Adding a bike by name, field by field: brand, model, version, year (ui/addbike.ts draws it). Each field offers
// what the catalog (content/models.yaml, fictional sample data) has under the fields above it; free text is
// always possible. A bike that matches a catalog model is stored as that model (`Bike.spec`), so its values are
// known from there; what was typed and matches nothing becomes told facts.

import type { Value } from '../../../core/conditions.js';
import type { Bike, Told } from '../../../core/garage.js';
import type { ModelEntry } from '../../../core/known.js';

export type Field = 'brand' | 'model' | 'version' | 'year';
export const FIELDS: Field[] = ['brand', 'model', 'version', 'year'];

/** The version option of a bike that has none. */
export const NO_VERSION = '';
/** The year option "Not sure". */
export const NOT_SURE = 'unsure';

/**
 * What the user chose or typed so far; a field not filled yet is absent. version NO_VERSION: the bike has
 * none; year: digits or NOT_SURE.
 */
export interface Named {
  brand?: string;
  model?: string;
  version?: string;
  year?: string;
}

/** What the garage stores for a new bike. */
export interface NewBike {
  name: string;
  facts: Record<string, Value>;
  from: Record<string, Told>;
  spec?: Bike['spec'];
}

/** The fields the screen shows: the version only when the bike may have one. */
export function fields(_models: ModelEntry[], _n: Named): Field[] {
  return FIELDS;
}

/** The first field shown that is not filled yet; undefined when all are. */
export function nextField(_models: ModelEntry[], _n: Named): Field | undefined {
  return undefined;
}

/** What the field offers, given the fields above it, filtered by what is typed in it. */
export function options(_models: ModelEntry[], _n: Named, _field: Field, _typed = ''): string[] {
  return [];
}

/** The field set to a chosen option or typed text (in the catalog's spelling when it matches one); the fields below are cleared. */
export function choose(_models: ModelEntry[], n: Named, _field: Field, _value: string): Named {
  return n;
}

/** Is the typed text new, so the screen offers to use it as typed? */
export function isNew(_models: ModelEntry[], _n: Named, _field: Field, _typed: string): boolean {
  return false;
}

/** The catalog model the brand, model and version name; undefined while the version is open or nothing matches. */
export function match(_models: ModelEntry[], _n: Named): ModelEntry | undefined {
  return undefined;
}

/** Enough is known to add the bike: a brand and a model. */
export function ready(_n: Named): boolean {
  return false;
}

/** The name a new bike gets: brand, model and version, e.g. "Corvana Strada SL 3". */
export function defaultName(_n: Named): string {
  return '';
}

/** The catalog model as `Bike.spec` (`World.spec` for a flow), with the year when it is one of the model's years. */
export function specOf(_models: ModelEntry[], _n: Named, _size?: string): Bike['spec'] | undefined {
  return undefined;
}

/** The told facts: every field typed for a bike the catalog does not have, and a year the matched model does not list. */
export function toldFacts(_models: ModelEntry[], _n: Named): Record<string, Value> {
  return {};
}

/** The bike the garage adds: its name, told facts (with the colour) dated `date`, and its catalog model. */
export function newBike(_models: ModelEntry[], _n: Named, _extra: { size?: string; colour?: string }, _date: string): NewBike {
  return { name: '', facts: {}, from: {} };
}

/** Frame sizes the matched model lists, as printed. */
export function sizes(_models: ModelEntry[], _n: Named): string[] {
  return [];
}

/**
 * What is known per system, in the systems' order: the known values among its `values`, and the names in its
 * parts (each name once). A system with nothing known is left out. `values`: `Known.values` (core/known.ts).
 */
export function knownBySystem(_systems: any[], _values: Record<string, Value>): Array<{ system: any; values: Array<[string, Value]>; parts: string[] }> {
  return [];
}
