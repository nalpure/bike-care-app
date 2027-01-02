// What is known about a bike, and from where: the facts the user told, the catalog model it was added as
// (content/models.yaml, with the year's changes and the frame size's geometry) and the components in its slots
// (content/components.yaml, content/derailleurs/, with their family's facts). `knownBike` is pure and reads plain bundle arrays, so the build, the app and the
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
  /** what the finder reads (core/find-part.ts); a component without codes is a name too vague to be one part */
  brand?: string;
  words?: string[];
  aliases?: string[];
  codes?: string[];
  sprockets?: number[];
  family?: string;
  manual?: string;
  /** the manual's chapter about this part; none: we cannot tell which */
  chapter?: string;
  /** how the manual names this part: its code, only its series, or not at all; none: not known */
  named_in_manual?: 'code' | 'series' | 'no';
}

/** A family of parts that take the same steps (content/families.yaml). */
export interface FamilyEntry {
  id: string;
  name: string;
  facts: Record<string, Value>;
  drawing: { body: string; cable: string; mount: string; barrel?: boolean; switch?: boolean };
  look?: Array<{ at: string; text: string }>;
  confused_with?: Array<{ family: string; at: string; ask: string; mine: string; other: string }>;
}

/** The fact a component's `sprockets` gives when it was made for one count only. */
export const SPROCKETS_FACT = 'drive.rear_speeds';

/** What a component says about the bike: its family's facts, its one sprocket count, its own facts. */
export function componentFacts(c: ComponentEntry, families: FamilyEntry[] = []): Record<string, Value> {
  return {
    ...families.find((f) => f.id === c.family)?.facts,
    ...(c.sprockets?.length === 1 ? { [SPROCKETS_FACT]: c.sprockets[0] } : {}),
    ...c.facts,
  };
}

/** The bundle arrays `knownBike` reads; missing ones count as empty. */
export interface CatalogData {
  models?: ModelEntry[];
  components?: ComponentEntry[];
  families?: FamilyEntry[];
  /** { parts: [{ fact }] }: the slot facts each system lists */
  systems?: any[];
}

export type KnownInput = { facts: Record<string, Value>; from?: Record<string, Told>; spec?: Bike['spec'] };

/**
 * The verdict on a bike. A told fact wins outright; a told 'unknown' is ignored, except in a slot, where it
 * means "the component here is not known" and drops the model's component. The model gives brand, model,
 * version, year, its facts with the year's changes (no year: only what every listed year shares) and the size's
 * geometry. A told name in a slot replaces the model's component there, and counts as the slot's component when
 * it matches its name (case, spaces and punctuation ignored). Every source, the model and each component, is
 * evidence: a key not told is known when all evidence agrees, and open when it differs.
 */
export function knownBike(data: CatalogData, bike: KnownInput): Known {
  const comps = new Map((data.components ?? []).map((c) => [c.id, c]));
  const slots = slotFacts(data);
  const told: Record<string, Value> = {};
  /** slot -> component id, and whether the user named it */
  const inSlot = new Map<string, { id: string; told: boolean }>();
  const evidence = new Map<string, Array<{ value: Value; source: Source }>>();
  const give = (key: string, value: Value, source: Source) => {
    if (!evidence.has(key)) evidence.set(key, []);
    evidence.get(key)!.push({ value, source });
  };

  const spec = bike.spec;
  const m = spec && (data.models ?? []).find((x) => x.id === spec.model);
  const modelSrc: Source | undefined = m && { kind: 'model', model: m.id, ...(spec.year !== undefined ? { year: spec.year } : {}) };
  if (m && modelSrc) {
    give('bike.brand', m.brand, modelSrc);
    give('bike.model', m.model, modelSrc);
    if (m.version) give('bike.version', m.version, modelSrc);
    if (spec.year !== undefined) give('bike.year', spec.year, modelSrc);
    const { facts, components } = spec.year !== undefined ? ofYear(m, spec.year) : sameEveryYear(m);
    for (const [k, v] of Object.entries(facts)) give(k, v, modelSrc);
    for (const [slot, id] of Object.entries(components)) inSlot.set(slot, { id, told: false });
    const size = spec.size !== undefined ? m.sizes?.[spec.size] : undefined;
    for (const [k, v] of Object.entries(size ?? {})) give(k, v, { ...modelSrc, size: spec.size });
  }

  for (const [k, v] of Object.entries(bike.facts)) {
    const unknown = String(v) === UNKNOWN;
    if (!unknown) told[k] = v;
    if (!slots.has(k)) continue;
    // a told name, or 'unknown', in a slot replaces the model's component there
    inSlot.delete(k);
    const named = unknown ? undefined : (data.components ?? []).find((c) => c.slot === k && norm(c.name) === norm(String(v)));
    if (named) inSlot.set(k, { id: named.id, told: true });
  }

  for (const [slot, { id, told: byUser }] of inSlot) {
    const c = comps.get(id);
    if (!c) continue;
    const src: Source = { kind: 'component', slot, component: c.id };
    if (!byUser && modelSrc) give(slot, c.name, modelSrc);
    give(slot, c.name, src);
    for (const [k, v] of Object.entries(componentFacts(c, data.families))) give(k, v, src);
  }

  const out: Known = { values: {}, from: {}, open: {} };
  for (const [k, v] of Object.entries(told)) {
    out.values[k] = v;
    const t = bike.from?.[k];
    out.from[k] = [{ kind: 'told', ...(t?.date ? { date: t.date } : {}), ...(t?.flow ? { flow: t.flow } : {}) }];
    const c = inSlot.get(k);
    if (c?.told) out.from[k].push({ kind: 'component', slot: k, component: c.id });
  }
  for (const [k, list] of evidence) {
    if (k in told) continue;
    const groups: Array<{ value: Value; from: Source[] }> = [];
    for (const { value, source } of list) {
      const g = groups.find((x) => String(x.value) === String(value));
      if (g) g.from.push(source);
      else groups.push({ value, from: [source] });
    }
    if (groups.length === 1) {
      out.values[k] = groups[0].value;
      out.from[k] = groups[0].from;
    } else {
      out.open[k] = groups;
    }
  }
  return out;
}

// ---------------------------------------------------------------- sources in words

/** The names the wording needs: a model's ("Specialized Allez Elite"), a component's, a slot's label in lower case, a flow's title. */
export interface SourceNames {
  model(id: string): string;
  component(id: string): string;
  slot(key: string): string;
  flow(id: string): string;
}

/** A bike model's name as the user reads it: brand, model and version ("Specialized Allez Elite"). */
export const modelName = (m: ModelEntry): string => [m.brand, m.model, m.version].filter(Boolean).join(' ');

const MONTHS =['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A day as the app says it: "3 Dec", with the year when it is not this year's. */
export function dayText(date: string, today: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const out = `${d} ${MONTHS[m - 1] ?? ''}`;
  return String(y) === today.slice(0, 4) ? out : `${out} ${y}`;
}

/**
 * Where a known value came from, as one line: what the user told comes first, then the bike model (its components
 * came with it), then the components by name. "You said so in "<flow>", 3 Dec", "You set it here" (in the garage:
 * typed, tapped or picked), "You told us earlier" (stored before sources were kept), "From the <model> spec",
 * "From your <name> and <name>". The garage and "Made for your bike" both use this one wording.
 */
export function sourceLine(from: Source[], names: SourceNames, today: string): string {
  const told = from.find((s) => s.kind === 'told');
  if (told?.kind === 'told') {
    if (told.flow) return `You said so in "${names.flow(told.flow)}"${told.date ? `, ${dayText(told.date, today)}` : ''}`;
    return told.date ? 'You set it here' : 'You told us earlier';
  }
  const model = from.find((s) => s.kind === 'model');
  if (model?.kind === 'model') return `From the ${names.model(model.model)} spec`;
  const comps = [...new Set(from.flatMap((s) => (s.kind === 'component' ? [names.component(s.component)] : [])))];
  return comps.length ? `From your ${comps.join(' and ')}` : '';
}

/** Who says a value, as the subject of a sentence: "you", "the Specialized Allez Elite spec", "your Shimano 105 R7000 rear derailleur". */
function subject(s: Source, names: SourceNames): string {
  if (s.kind === 'told') return 'you';
  if (s.kind === 'model') return `the ${names.model(s.model)} spec`;
  return `your ${names.component(s.component)} ${names.slot(s.slot)}`;
}

/**
 * What sources that disagree on a key each say, as one plain line for its question:
 * "What we know about your bike disagrees here: the X spec and your Y rear derailleur say “With a cable”, your Z
 * shifter says “Electronically”." `text` is the answer text of a value (from the bundle).
 */
export function disagreement(groups: Known['open'][string], names: SourceNames, text: (v: Value) => string): string {
  const sides = groups.map((g) => {
    const who = g.from.map((s) => subject(s, names));
    return `${who.join(' and ')} ${who.length > 1 ? 'say' : 'says'} “${text(g.value)}”`;
  });
  return `What we know about your bike disagrees here: ${sides.join(', ')}.`;
}

/** The components that said something else than `answer` on a key they disagreed on, each slot once; none for "unknown". */
export function lostParts(groups: Known['open'][string], answer: Value): Array<Extract<Source, { kind: 'component' }>> {
  if (String(answer) === UNKNOWN) return [];
  const out: Array<Extract<Source, { kind: 'component' }>> = [];
  for (const g of groups) {
    if (String(g.value) === String(answer)) continue;
    for (const s of g.from) if (s.kind === 'component' && !out.some((x) => x.slot === s.slot)) out.push(s);
  }
  return out;
}

/** A name as compared with a component's: lower case, letters and digits only ("VELOX r-12" = "Velox R12"). */
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Facts that name a component: the parts of every system, and every slot a model or component uses. */
function slotFacts(data: CatalogData): Set<string> {
  const out = new Set<string>();
  for (const s of data.systems ?? []) for (const p of s.parts ?? []) out.add(p.fact);
  for (const m of data.models ?? []) for (const k of Object.keys(m.components ?? {})) out.add(k);
  for (const c of data.components ?? []) out.add(c.slot);
  return out;
}

function ofYear(m: ModelEntry, year: number): { facts: Record<string, Value>; components: Record<string, string> } {
  const ch = m.year_changes?.[String(year)];
  return { facts: { ...m.facts, ...ch?.facts }, components: { ...m.components, ...ch?.components } };
}

/** The model's facts and components that are the same in every listed year. */
function sameEveryYear(m: ModelEntry): { facts: Record<string, Value>; components: Record<string, string> } {
  const all = m.years.length ? m.years.map((y) => ofYear(m, y)) : [ofYear(m, NaN)];
  const shared = <T>(pick: (x: (typeof all)[number]) => Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(pick(all[0])).filter(([k, v]) => all.every((x) => k in pick(x) && String(pick(x)[k]) === String(v))));
  return { facts: shared((x) => x.facts), components: shared((x) => x.components) };
}
