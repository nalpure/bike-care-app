// What is known about a bike, and from where: the facts the user told, the catalog model it was added as
// (content/models.yaml, with the year's changes and the frame size's geometry) and the components in its slots
// (content/components.yaml). `knownBike` is pure and reads plain bundle arrays, so the build, the app and the
// tests share it. Values from the model or a component are recomputed here, never stored in a bike's facts.

import { UNKNOWN, type Value } from './conditions.js';
import type { Bike, Told } from './garage.js';

/** Where a value came from: the user, the bike's catalog model, or a component in one of its slots. */
export type Source =
  | { kind: 'told'; date?: string; flow?: string }
  | { kind: 'model'; model: string; year?: number; size?: string }
  | { kind: 'component'; slot: string; component: string };

export interface Known {
  /** what flows read: one value per key, never 'unknown' */
  values: Record<string, Value>;
  /** every source that gave the value in `values` */
  from: Record<string, Source[]>;
  /** keys whose sources disagree, each value with its sources; such a key is not in `values` */
  open: Record<string, Array<{ value: Value; from: Source[] }>>;
}

/** A bike model as the bundle carries it (content/models.yaml). */
export interface ModelEntry {
  id: string;
  brand: string;
  model: string;
  version?: string;
  years: number[];
  facts?: Record<string, Value>;
  /** slot fact -> component id */
  components?: Record<string, string>;
  /** year -> what that year changes from `facts` and `components` */
  year_changes?: Record<string, { facts?: Record<string, Value>; components?: Record<string, string> }>;
  /** frame size as printed -> geometry facts of that size */
  sizes?: Record<string, Record<string, Value>>;
}

/** A component as the bundle carries it (content/components.yaml). */
export interface ComponentEntry {
  id: string;
  slot: string;
  name: string;
  facts?: Record<string, Value>;
}

/** The bundle arrays `knownBike` reads; missing ones count as empty. */
export interface CatalogData {
  models?: ModelEntry[];
  components?: ComponentEntry[];
  /** { parts: [{ fact }] }: the slot facts each system lists */
  systems?: any[];
}

export type KnownInput = { facts: Record<string, Value>; from?: Record<string, Told>; spec?: Bike['spec'] };

export function knownBike(_data: CatalogData, _bike: KnownInput): Known {
  void UNKNOWN;
  return { values: {}, from: {}, open: {} };
}
