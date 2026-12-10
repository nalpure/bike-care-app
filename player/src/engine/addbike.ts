// Adding a bike by name, field by field: brand, model, version, year (ui/addbike.ts draws it). Each field offers
// what the catalog (content/models.yaml, fictional sample data) has under the fields above it; free text is
// always possible. A bike that matches a catalog model is stored as that model (`Bike.spec`), so its values are
// known from there (`knownBike` in core/known.ts); what was typed and matches nothing becomes told facts.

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

/** A name as compared: lower case, letters and digits only ("sl3" = "SL 3", "etour" = "E-Tour"). */
const norm = (s: string | undefined) => (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const same = (a: string | undefined, b: string | undefined) => norm(a) === norm(b);
const unique = (xs: string[]) => [...new Set(xs)];
const isYear = (s: string) => /^\d{4}$/.test(s.trim());

/** The catalog models under the brand and the model named so far. */
function under(models: ModelEntry[], n: Named, field: Field): ModelEntry[] {
  const upTo = FIELDS.indexOf(field);
  return models.filter((m) =>
    (upTo < 1 || same(m.brand, n.brand)) && (upTo < 2 || same(m.model, n.model)) && (upTo < 3 || same(m.version, n.version)));
}

/** The fields the screen shows: the version only when the bike may have one. */
export function fields(models: ModelEntry[], n: Named): Field[] {
  const ms = n.model !== undefined ? under(models, n, 'version') : [];
  const noVersion = ms.length > 0 && ms.every((m) => !m.version);
  return noVersion ? FIELDS.filter((f) => f !== 'version') : FIELDS;
}

/** The first field shown that is not filled yet; undefined when all are. */
export function nextField(models: ModelEntry[], n: Named): Field | undefined {
  return fields(models, n).find((f) => n[f] === undefined);
}

/** Everything the field offers, given the fields above it. */
function offer(models: ModelEntry[], n: Named, field: Field): string[] {
  const ms = under(models, n, field);
  if (field === 'brand') return unique(ms.map((m) => m.brand));
  if (field === 'model') return unique(ms.map((m) => m.model));
  if (field === 'version') {
    const versions = unique(ms.filter((m) => m.version).map((m) => m.version!));
    return !ms.length || ms.some((m) => !m.version) ? [...versions, NO_VERSION] : versions;
  }
  const m = match(models, n);
  return [...(m ? m.years.map(String) : []), NOT_SURE];
}

/** What the field offers, given the fields above it, filtered by what is typed in it ("No version" and "Not sure" stay). */
export function options(models: ModelEntry[], n: Named, field: Field, typed = ''): string[] {
  const t = norm(typed);
  return offer(models, n, field).filter((o) => o === NO_VERSION || o === NOT_SURE || norm(o).includes(t));
}

/** The field set to a chosen option or typed text (in the catalog's spelling when it matches one); the fields below are cleared. */
export function choose(models: ModelEntry[], n: Named, field: Field, value: string): Named {
  const v = value.trim();
  const known = offer(models, n, field).find((o) => o !== NO_VERSION && o !== NOT_SURE && same(o, v));
  const out: Named = {};
  for (const f of FIELDS.slice(0, FIELDS.indexOf(field))) if (n[f] !== undefined) out[f] = n[f];
  out[field] = known ?? (value === NO_VERSION || value === NOT_SURE ? value : v);
  // a model without a version: the version is settled, the field is not shown
  if (field === 'model' && !fields(models, out).includes('version')) out.version = NO_VERSION;
  return out;
}

/** Is the typed text new, so the screen offers to use it as typed? A year must be four digits. */
export function isNew(models: ModelEntry[], n: Named, field: Field, typed: string): boolean {
  if (!norm(typed)) return false;
  if (field === 'year' && !isYear(typed)) return false;
  return !offer(models, n, field).some((o) => o !== NO_VERSION && o !== NOT_SURE && same(o, typed));
}

/** The catalog model the brand, model and version name; undefined while the version is open or nothing matches. */
export function match(models: ModelEntry[], n: Named): ModelEntry | undefined {
  if (n.brand === undefined || n.model === undefined || n.version === undefined) return undefined;
  return models.find((m) => same(m.brand, n.brand) && same(m.model, n.model) && same(m.version, n.version));
}

/** Enough is known to add the bike: a brand and a model. */
export function ready(n: Named): boolean {
  return !!n.brand?.trim() && !!n.model?.trim();
}

/** The name a new bike gets: brand, model and version, e.g. "Corvana Strada SL 3". */
export function defaultName(n: Named): string {
  return [n.brand, n.model, n.version].filter((x) => x?.trim()).join(' ');
}

/** The year as a number when one is given; undefined for "Not sure" or nothing. */
const yearOf = (n: Named) => (n.year && isYear(n.year) ? Number(n.year) : undefined);

/** The catalog model as `Bike.spec` (`World.spec` for a flow), with the year when it is one of the model's years. */
export function specOf(models: ModelEntry[], n: Named, size?: string): Bike['spec'] | undefined {
  const m = match(models, n);
  if (!m) return undefined;
  const year = yearOf(n);
  return {
    model: m.id,
    ...(year !== undefined && m.years.includes(year) ? { year } : {}),
    ...(size !== undefined && m.sizes?.[size] ? { size } : {}),
  };
}

/** The told facts: every field typed for a bike the catalog does not have, and a year the matched model does not list. */
export function toldFacts(models: ModelEntry[], n: Named): Record<string, Value> {
  const m = match(models, n);
  const year = yearOf(n);
  const out: Record<string, Value> = {};
  if (!m) {
    if (n.brand?.trim()) out['bike.brand'] = n.brand.trim();
    if (n.model?.trim()) out['bike.model'] = n.model.trim();
    if (n.version?.trim()) out['bike.version'] = n.version.trim();
  }
  if (year !== undefined && !m?.years.includes(year)) out['bike.year'] = year;
  return out;
}

/** The bike the garage adds: its name, told facts (with the colour) dated `date`, and its catalog model. */
export function newBike(models: ModelEntry[], n: Named, extra: { size?: string; colour?: string }, date: string): NewBike {
  const facts = { ...toldFacts(models, n), ...(extra.colour ? { 'bike.colour': extra.colour } : {}) };
  const spec = specOf(models, n, extra.size);
  return {
    name: defaultName(n),
    facts,
    from: Object.fromEntries(Object.keys(facts).map((k) => [k, { date }])),
    ...(spec ? { spec } : {}),
  };
}

/** Frame sizes the matched model lists, as printed. */
export function sizes(models: ModelEntry[], n: Named): string[] {
  return Object.keys(match(models, n)?.sizes ?? {});
}

/**
 * What is known per system, in the systems' order: the known values among its `values`, and the names in its
 * parts (each name once). A system with nothing known is left out. `values`: `Known.values` (core/known.ts).
 */
export function knownBySystem(systems: any[], values: Record<string, Value>): Array<{ system: any; values: Array<[string, Value]>; parts: string[] }> {
  const out: Array<{ system: any; values: Array<[string, Value]>; parts: string[] }> = [];
  for (const s of systems ?? []) {
    const vals = (s.values ?? []).filter((k: string) => k in values).map((k: string) => [k, values[k]] as [string, Value]);
    const parts = unique((s.parts ?? []).filter((p: any) => p.fact in values).map((p: any) => String(values[p.fact])));
    if (vals.length || parts.length) out.push({ system: s, values: vals, parts });
  }
  return out;
}
