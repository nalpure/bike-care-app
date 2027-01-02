// Static rules for the bike data: the header and the systems (content/facts.yaml), the bike
// models (content/models.yaml) and components (content/components.yaml). run.ts calls it after
// checkStatic; ids are already unique (content.ts, rule duplicate-id).

import { conditionPairs, type Condition } from '../../core/conditions.js';
import type { Content, Entry } from './content.js';
import type { Issues } from './issues.js';
import { factDef } from './refs.js';
import { lineAt, type YamlFile, type YPath } from './yamlfile.js';

interface Ctx {
  c: Content;
  issues: Issues;
}

interface Loc {
  file: YamlFile;
  path: YPath;
  id: string;
}

const err = (x: Ctx, loc: Loc, rule: string, msg: string) => x.issues.error(loc.file.rel, loc.id, rule, msg, lineAt(loc.file, loc.path));
const sub = (loc: Loc, ...p: YPath): Loc => ({ ...loc, path: [...loc.path, ...p] });
const locOf = (e: Entry, kind: string): Loc => ({ file: e.file, path: e.path, id: `${kind} ${e.def.id}` });

/** Names as a user may type them: case, spaces and punctuation ignored ("shimano 105 r-7000" is "Shimano 105 R7000"). */
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Why `v` does not fit fact `f`, or '' when it fits (enum value, true or false, number in range or list, text). */
function misfit(f: any, v: unknown): string {
  const s = String(v);
  if (f.type === 'boolean') return s === 'true' || s === 'false' ? '' : 'is true or false';
  if (f.type === 'enum') return f.values.map(String).includes(s) ? '' : `has the values ${f.values.join(', ')}`;
  if (f.type === 'text') return typeof v === 'string' ? '' : 'is text';
  const n = typeof v === 'number' ? v : Number.NaN;
  if (!Number.isFinite(n)) return 'is a number';
  if (f.values && !f.values.includes(n)) return `is one of ${f.values.join(', ')}`;
  if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return `lies between ${f.min ?? '…'} and ${f.max ?? '…'}`;
  return '';
}

/** The fact exists (unknown-fact); returns its definition. */
function fact(x: Ctx, loc: Loc, key: string, where: string): any {
  const f = factDef(x.c, key)?.def;
  if (!f) err(x, loc, 'unknown-fact', `${where} names fact "${key}", which is not in content/facts.yaml.`);
  return f;
}

/** A model's or component's facts: they exist, fit, and are categories and counts. */
function checkFacts(x: Ctx, values: Record<string, unknown> | undefined, loc: Loc, where: string, onlyGeometry = false): void {
  for (const [k, v] of Object.entries(values ?? {})) {
    const l = sub(loc, k);
    const f = fact(x, l, k, where);
    if (!f) continue;
    if (onlyGeometry && !k.startsWith('geometry.')) {
      err(x, l, 'model-size', `${where} sets ${k}: a size holds geometry facts only. Put it in the model's facts.`);
      continue;
    }
    if (k === 'bike.year') err(x, l, 'catalog-fact', `${where} sets bike.year: the year comes from the model's years.`);
    else if (f.type === 'text') err(x, l, 'catalog-fact', `${where} sets ${k}, a text fact: names come from the model's brand, model and version, and a slot from its components.`);
    else if (f.safety) err(x, l, 'catalog-fact', `${where} sets ${k}, a safety fact: the catalog holds only categories and counts, never safety values.`);
    const why = misfit(f, v);
    if (why) err(x, l, 'catalog-value', `${where} sets ${k} to "${v}", but ${k} ${why}.`);
  }
}

/** A system's or slot's `when`: facts only, never text, each value fits. */
function checkWhen(x: Ctx, cond: Condition | undefined, loc: Loc): void {
  for (const [k, v] of conditionPairs(cond)) {
    const f = fact(x, loc, k, 'The condition');
    if (!f) continue;
    if (f.type === 'text') err(x, loc, 'condition-on-text', `The condition tests ${k}, a free-text fact.`);
    else {
      const why = misfit(f, v);
      if (why) err(x, loc, 'catalog-value', `The condition tests ${k} for "${v}", but ${k} ${why}.`);
    }
  }
}

/** A place a fact is shown in: the `when` of its system and, for a slot, its own. */
interface Place {
  where: string;
  system: Condition | undefined;
  slot: Condition | undefined;
}

/**
 * No bike shows both places: they ask one fact for different values, and while that fact is not known at least one of them
 * is hidden (a system is; a slot is not). `any_of` is not looked into.
 */
function neverBoth(a: Place, b: Place): boolean {
  const wants = (p: Place) => [[p.system, true], [p.slot, false]].flatMap(([cond, hides]) =>
    Object.entries((cond as Condition | undefined) ?? {}).filter(([k]) => k !== 'any_of').map(([k, vs]) => ({ k, vs: vs.map(String), hides })));
  return wants(a).some((x) => wants(b).some((y) => x.k === y.k && (x.hides || y.hides) && !x.vs.some((v) => y.vs.includes(v))));
}

/** A system that can be added: one fact in its `when` adds it, and `without` takes it away. */
function checkAdd(x: Ctx, s: any, loc: Loc): void {
  const [key, ...more] = Object.keys(s.when ?? {});
  const f = key && !more.length && key !== 'any_of' ? factDef(x.c, key)?.def : undefined;
  if (!f || (f.type !== 'enum' && f.type !== 'boolean')) {
    err(x, loc, 'system-add', `System ${s.id} can be added, but its when is not one fact with fixed values: the app would not know what to set.`);
    return;
  }
  const why = misfit(f, s.add.without);
  if (why) err(x, sub(loc, 'add', 'without'), 'system-add', `System ${s.id} sets ${key} to "${s.add.without}" when it is removed, but ${key} ${why}.`);
  else if (s.when[key].map(String).includes(String(s.add.without))) err(x, sub(loc, 'add', 'without'), 'system-add', `System ${s.id} sets ${key} to "${s.add.without}" when it is removed, but its when shows it for that value.`);
}

export function checkBikeData(c: Content, issues: Issues): void {
  const x: Ctx = { c, issues };

  // header: every fact exists and is a value of one system without a `when`
  const systems = [...c.systems.values()].map((e) => e.def);
  const factsFile = c.files.find((f) => f.rel === 'content/facts.yaml');
  if (factsFile) {
    const head = (i: number): Loc => ({ file: factsFile, path: ['header', i], id: 'header' });
    const home = systems.find((s) => !s.when && s.values.includes(c.header[0]));
    c.header.forEach((k, i) => {
      if (fact(x, head(i), k, 'The header') && !home?.values.includes(k)) err(x, head(i), 'header-system', `${k} is not a value of ${home ? `system ${home.id}, as ${c.header[0]} is` : 'a system that every bike shows'}: which bike it is has one place.`);
    });
    if (!systems.some((s) => s.measures_after)) err(x, head(0), 'system-measures', "No system has measures_after, so the bike's measures (Geometry) cannot be opened.");
  }

  // systems: every fact exists, parts are text facts, a fact in two places only when no bike shows both
  const placed = new Map<string, Place[]>();
  let measures: string | undefined;
  const slots = new Set<string>();
  for (const e of c.systems.values()) {
    const loc = locOf(e, 'system');
    const s = e.def;
    checkWhen(x, s.when, sub(loc, 'when'));
    if (s.add) checkAdd(x, s, loc);
    if (s.measures_after) {
      if (measures) err(x, sub(loc, 'measures_after'), 'system-measures', `System ${measures} already has the row of the bike's measures.`);
      else if (!s.values.includes(s.measures_after)) err(x, sub(loc, 'measures_after'), 'system-measures', `measures_after names ${s.measures_after}, which is not a value of system ${s.id}.`);
      measures ??= s.id;
    }
    const place = (k: string, l: Loc, slot?: Condition) => {
      const here: Place = { where: `system ${s.id}`, system: s.when, slot };
      const list = placed.get(k) ?? [];
      const prev = list.find((p) => !neverBoth(p, here));
      if (prev) err(x, l, 'system-once', `${k} is already in ${prev.where}, and a bike could show both. Give the two places conditions that exclude each other, or keep one.`);
      placed.set(k, [...list, here]);
    };
    s.values.forEach((k: string, i: number) => {
      const l = sub(loc, 'values', i);
      if (fact(x, l, k, `System ${s.id}`)) place(k, l);
    });
    s.parts.forEach((p: any, i: number) => {
      const l = sub(loc, 'parts', i);
      checkWhen(x, p.when, sub(l, 'when'));
      const f = fact(x, l, p.fact, `System ${s.id}`);
      if (!f) return;
      if (f.type !== 'text') err(x, l, 'system-part', `Part ${p.fact} is a ${f.type} fact. A part is a slot: a text fact that names the component there. Put ${p.fact} under values.`);
      else slots.add(p.fact);
      place(p.fact, l, p.when);
    });
  }

  // components: a slot of some system, a name unique in its slot, facts that are categories and counts
  const byName = new Map<string, string>();
  for (const e of c.components.values()) {
    const loc = locOf(e, 'component');
    const d = e.def;
    if (!slots.has(d.slot)) err(x, sub(loc, 'slot'), 'component-slot', `Slot ${d.slot} is not a part of any system in content/facts.yaml.`);
    const key = `${d.slot} ${norm(d.name)}`;
    const prev = byName.get(key);
    if (prev) err(x, sub(loc, 'name'), 'component-name', `Component ${prev} in ${d.slot} has the same name ("${d.name}", with case, spaces and punctuation ignored), so a typed name could match either.`);
    else byName.set(key, d.id);
    checkFacts(x, d.facts, sub(loc, 'facts'), `Component ${d.id}`);
  }

  // families: facts as for a component
  for (const e of c.families.values()) checkFacts(x, e.def.facts, sub(locOf(e, 'family'), 'facts'), `Family ${e.def.id}`);

  // models
  const year = factDef(c, 'bike.year')?.def;
  const names = new Map<string, string>();
  for (const e of c.models.values()) {
    const loc = locOf(e, 'model');
    const m = e.def;
    const name = [m.brand, m.model, m.version].map(norm).join(' ');
    const prev = names.get(name);
    if (prev) err(x, loc, 'model-name', `Model ${prev} has the same brand, model and version (case, spaces and punctuation ignored). Give one a different version.`);
    else names.set(name, m.id);
    m.years.forEach((y: number, i: number) => {
      const why = year ? misfit(year, y) : '';
      if (why) err(x, sub(loc, 'years', i), 'model-year', `Year ${y}: bike.year ${why}.`);
    });
    const components = (list: Record<string, string> | undefined, l: Loc) => {
      for (const [slot, id] of Object.entries(list ?? {})) {
        const comp = c.components.get(id);
        if (!comp) err(x, sub(l, slot), 'model-component', `Component "${id}" (for ${slot}) is not in content/components.yaml.`);
        else if (comp.def.slot !== slot) err(x, sub(l, slot), 'model-component', `Component ${id} sits in ${comp.def.slot}, not in ${slot}.`);
      }
    };
    checkFacts(x, m.facts, sub(loc, 'facts'), `Model ${m.id}`);
    components(m.components, sub(loc, 'components'));
    for (const [y, change] of Object.entries<any>(m.year_changes ?? {})) {
      const l = sub(loc, 'year_changes', Number(y));
      if (!m.years.includes(Number(y))) err(x, l, 'model-year', `year_changes has ${y}, which is not in years (${m.years.join(', ')}).`);
      checkFacts(x, change.facts, sub(l, 'facts'), `Model ${m.id} in ${y}`);
      components(change.components, sub(l, 'components'));
    }
    for (const [size, geo] of Object.entries<any>(m.sizes ?? {})) checkFacts(x, geo, sub(loc, 'sizes', size), `Model ${m.id} size "${size}"`, true);
  }
}
