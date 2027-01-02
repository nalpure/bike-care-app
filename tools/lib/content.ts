// Loads every content file, validates it against its schema and builds an index by id.

import { existsSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { CLIPS, MOTIONS, NODES, POSES, POSITIONS, VIEWS } from '../../catalog/3d.js';
import type { Issues } from './issues.js';
import { SchemaValidator, type SchemaName } from './schema.js';
import { expandJobFile } from './jobfile.js';
import { lineAt, listYaml, parseYamlFile, type YamlFile, type YPath } from './yamlfile.js';

export interface Entry<T = any> {
  def: T;
  file: YamlFile;
  path: YPath;
  /** a card: the job whose file defines it; unset for a shared card in content/steps/ */
  job?: string;
}

export interface TutorialEntry extends Entry {
  /** way name -> the way's case (a view of the job file with sequence and finish) */
  cases: Map<string, YamlFile>;
}

export interface Catalog3d {
  nodes: Set<string>;
  views: Set<string>;
  clips: Set<string>;
  motions: Set<string>;
  poses: Set<string>;
  /** what `<pos>` in a 3D name stands for */
  positions: readonly string[];
  source: string;
}

/** What a test may change in the catalog the check reads (`RunOptions.catalog`): built names. */
export type CatalogOverride = Partial<Catalog3d>;

export interface Content {
  root: string;
  files: YamlFile[];
  facts: Map<string, Entry>;
  /** the facts that say which bike it is (facts.yaml, header) */
  header: string[];
  /** the bike as systems, each with its values and parts (facts.yaml, systems) */
  systems: Map<string, Entry>;
  /** fictional components by id (content/components.yaml) */
  components: Map<string, Entry>;
  /** families of parts by id (content/families.yaml), the words the finder offers first and the complete brands */
  families: Map<string, Entry>;
  wall: string[];
  complete: any[];
  /** the makers' manuals by id (content/manuals.yaml) */
  manuals: Map<string, Entry>;
  /** kinds of part a rider may name by mistake (content/part-words.yaml) */
  partWords: Map<string, Entry>;
  /** what the finder's screens say about the part (same file) */
  partTexts: Record<string, any>;
  /** what each control does when it is turned, by its 3D name (content/controls.yaml); only the check reads it */
  controls: Map<string, Entry>;
  /** job id -> its families and what the manuals say (content/coverage/<job id>.yaml), as { job, families, not_described, chapters } */
  coverage: Map<string, Entry>;
  /** fictional bike models by id (content/models.yaml) */
  models: Map<string, Entry>;
  choices: Map<string, Entry>;
  states: Map<string, Entry>;
  tools: Map<string, Entry>;
  toolSets: Map<string, Entry>;
  parts: Map<string, Entry>;
  /** the texts shown when a 3D node is tapped (content/nodes.yaml), by node id */
  nodeTexts: Map<string, Entry>;
  inspections: Map<string, Entry>;
  jobs: Map<string, Entry>;
  steps: Map<string, Entry>;
  procedures: Map<string, Entry>;
  tutorials: Map<string, TutorialEntry>;
  diagnoses: Map<string, Entry>;
  checks: Map<string, Entry>;
  profiles: Map<string, Entry>;
  catalog: Catalog3d;
}

export function where(e: Entry): { file: string; line?: number } {
  return { file: e.file.rel, line: lineAt(e.file, e.path) };
}

export function loadContent(root: string, issues: Issues, catalog?: CatalogOverride): Content | null {
  const validator = new SchemaValidator(root);
  const c: Content = {
    root,
    files: [],
    facts: new Map(), header: [], systems: new Map(), components: new Map(), families: new Map(), wall: [], complete: [], manuals: new Map(), partWords: new Map(), partTexts: {}, controls: new Map(), coverage: new Map(), models: new Map(), choices: new Map(), states: new Map(), tools: new Map(), toolSets: new Map(), parts: new Map(), nodeTexts: new Map(),
    inspections: new Map(), jobs: new Map(), steps: new Map(), procedures: new Map(),
    tutorials: new Map(), diagnoses: new Map(), checks: new Map(), profiles: new Map(),
    catalog: { nodes: new Set(), views: new Set(), clips: new Set(), motions: new Set(), poses: new Set(), positions: [], source: '' },
  };
  let ok = true;

  const load = (rel: string, schema: SchemaName, required = true): YamlFile | null => {
    if (!existsSync(join(root, rel))) {
      if (required) {
        issues.error(rel, '-', 'missing-file', `Required file ${rel} does not exist.`);
        ok = false;
      }
      return null;
    }
    const f = parseYamlFile(root, rel, issues);
    if (!f) {
      ok = false;
      return null;
    }
    c.files.push(f);
    if (!validator.validate(schema, f, issues)) ok = false;
    return f;
  };

  const register = (map: Map<string, Entry>, kind: string, f: YamlFile, list: string, idKey = 'id') => {
    const arr = f.data?.[list];
    if (!Array.isArray(arr)) return;
    arr.forEach((def: any, i: number) => {
      const id = def?.[idKey];
      if (typeof id !== 'string') return;
      const prev = map.get(id);
      if (prev) {
        issues.error(f.rel, `${kind} ${id}`, 'duplicate-id', `${kind} "${id}" is already defined in ${prev.file.rel}.`, lineAt(f, [list, i]));
        ok = false;
        return;
      }
      map.set(id, { def, file: f, path: [list, i] });
    });
  };

  const single = (map: Map<string, Entry>, kind: string, f: YamlFile, top: string) => {
    const def = f.data?.[top];
    if (!def || typeof def.id !== 'string') return;
    const prev = map.get(def.id);
    if (prev) {
      issues.error(f.rel, `${kind} ${def.id}`, 'duplicate-id', `${kind} "${def.id}" is already defined in ${prev.file.rel}.`, lineAt(f, [top]));
      ok = false;
      return;
    }
    map.set(def.id, { def, file: f, path: [top] });
  };

  // Catalog files
  const factsF = load('content/facts.yaml', 'facts');
  if (factsF) {
    register(c.facts, 'fact', factsF, 'facts', 'key');
    register(c.systems, 'system', factsF, 'systems');
    c.header = Array.isArray(factsF.data?.header) ? factsF.data.header : [];
  }
  const componentsF = load('content/components.yaml', 'components');
  if (componentsF) register(c.components, 'component', componentsF, 'components');
  for (const rel of listYaml(root, 'content/derailleurs')) {
    const f = load(rel, 'components');
    if (f) register(c.components, 'component', f, 'components');
  }
  const familiesF = load('content/families.yaml', 'families');
  if (familiesF) {
    register(c.families, 'family', familiesF, 'families');
    c.wall = familiesF.data?.wall ?? [];
    c.complete = familiesF.data?.complete ?? [];
  }
  const manualsF = load('content/manuals.yaml', 'manuals');
  if (manualsF) register(c.manuals, 'manual', manualsF, 'manuals');
  const wordsF = load('content/part-words.yaml', 'part-words');
  if (wordsF) {
    register(c.partWords, 'kind', wordsF, 'kinds');
    c.partTexts = wordsF.data?.texts ?? {};
  }
  const controlsF = load('content/controls.yaml', 'controls');
  if (controlsF) register(c.controls, 'control', controlsF, 'controls', 'node');
  for (const rel of listYaml(root, 'content/coverage')) {
    const f = load(rel, 'coverage');
    const job = posix.basename(rel).replace(/\.ya?ml$/, '');
    if (f) c.coverage.set(job, { def: { job, families: f.data?.coverage ?? [], not_described: f.data?.not_described ?? {}, chapters: f.data?.chapters ?? [] }, file: f, path: ['coverage'] });
  }
  const modelsF = load('content/models.yaml', 'models');
  if (modelsF) register(c.models, 'model', modelsF, 'models');
  const choicesF = load('content/choices.yaml', 'choices');
  if (choicesF) register(c.choices, 'choice', choicesF, 'choices');
  const statesF = load('content/states.yaml', 'states');
  if (statesF) register(c.states, 'state', statesF, 'states');
  const toolsF = load('content/tools.yaml', 'tools');
  if (toolsF) {
    register(c.tools, 'tool', toolsF, 'tools');
    register(c.toolSets, 'tool set', toolsF, 'tool_sets');
    register(c.parts, 'part', toolsF, 'parts');
  }
  const nodesF = load('content/nodes.yaml', 'nodes');
  if (nodesF) register(c.nodeTexts, 'node', nodesF, 'nodes');
  const inspF = load('content/inspections.yaml', 'inspections');
  if (inspF) register(c.inspections, 'inspection', inspF, 'inspections');
  const procF = load('content/procedures.yaml', 'procedures');
  if (procF) register(c.procedures, 'procedure', procF, 'procedures');

  for (const rel of listYaml(root, 'content/steps')) {
    const f = load(rel, 'steps');
    if (f) register(c.steps, 'step', f, 'steps');
  }

  // One file per job: the header, the flow (the tutorial) and the job's own cards, expanded into a job entry,
  // a tutorial with one case per way, and steps (jobfile.ts).
  for (const rel of listYaml(root, 'content/jobs')) {
    const f = load(rel, 'job');
    const header = f?.data?.job;
    if (!f || !header || typeof header.id !== 'string') continue;
    const name = posix.basename(rel).replace(/\.ya?ml$/, '');
    if (name !== header.id) {
      issues.error(rel, `job ${header.id}`, 'job-file-name', `The file is named "${name}", but the job's id is "${header.id}". Name the file after its job.`, lineAt(f, ['job', 'id']));
      ok = false;
      continue;
    }
    const x = expandJobFile(f, issues);
    if (!x) {
      ok = false;
      continue;
    }
    c.jobs.set(header.id, { def: x.job, file: f, path: ['job'] });
    if (x.tutorial) {
      x.job.tutorial = header.id;
      c.tutorials.set(header.id, { def: x.tutorial.def, file: x.tutorial.file, path: ['tutorial'], cases: x.tutorial.cases });
    }
    const before = c.steps.size;
    register(c.steps, 'step', f, 'cards');
    const own = (f.data.cards ?? []).map((s: any) => s?.id).filter((s: unknown) => typeof s === 'string');
    for (const e of c.steps.values()) if (e.file === f) e.job = header.id;
    if (c.steps.size - before === own.length) {
      // The cards in the order the flow first uses them, so the file reads top to bottom.
      const order = x.firstUse.filter((s) => own.includes(s));
      const rest = own.filter((s: string) => !order.includes(s));
      const want = [...order, ...rest];
      const i = own.findIndex((s: string, k: number) => s !== want[k]);
      if (i >= 0) {
        issues.warn(rel, `step ${want[i]}`, 'card-order', `Card ${want[i]} should come before card ${own[i]}: the flow uses it first. Keep the cards in the order the flow first uses them (${want.join(', ')}).`, lineAt(f, ['cards', own.indexOf(want[i])]));
      }
    }
  }

  for (const rel of listYaml(root, 'content/diagnoses')) {
    const f = load(rel, 'diagnosis');
    if (f) single(c.diagnoses, 'diagnosis', f, 'diagnosis');
  }
  for (const rel of listYaml(root, 'content/checks')) {
    const f = load(rel, 'check');
    if (f) single(c.checks, 'check', f, 'check');
  }
  for (const rel of listYaml(root, 'profiles')) {
    const f = load(rel, 'profile');
    if (f) single(c.profiles, 'profile', f, 'profile');
  }

  // 3D names: catalog/3d.ts, plain data, imported directly (nothing to export).
  c.catalog = {
    nodes: new Set(Object.keys(NODES)), views: new Set<string>(VIEWS), clips: new Set<string>(CLIPS), motions: new Set<string>(MOTIONS), poses: new Set<string>(POSES),
    positions: POSITIONS, source: 'catalog/3d.ts',
  };
  // Only tests pass an override (RunOptions.catalog), to declare built names of their own.
  if (catalog) c.catalog = { ...c.catalog, ...catalog };

  // Files in content/ that no loader reads
  const known = new Set(c.files.map((f) => f.rel));
  const walk = (dir: string) => {
    const abs = join(root, dir);
    if (!existsSync(abs)) return;
    for (const d of readdirSync(abs, { withFileTypes: true })) {
      const rel = `${dir}/${d.name}`;
      if (d.isDirectory()) {
        if (rel !== 'content/review') walk(rel);
      } else if ((d.name.endsWith('.yaml') || d.name.endsWith('.yml')) && !known.has(rel)) {
        issues.warn(rel, '-', 'unread-file', 'No part of the build reads this file. Check its folder and name against CLAUDE.md.');
      }
    }
  };
  walk('content');

  return ok ? c : null;
}
