// The whole check as one function, so tests can run it on a copy of the content.
//
// Stages: 1 schema, 2 references and static rules, 3 expansion, simulation, coverage and
// profile journeys, 4 output. A stage runs only when the stages before it found no errors.

import { loadContent, type CatalogOverride, type Content } from './content.js';
import { buildFlows, type Flows } from './flows.js';
import { Issues } from './issues.js';
import { Content as CoreContent } from '../../core/content.js';
import { runProfile, type JourneyResult } from './journey-file.js';
import { bundleObject, bundleText, pathCount, renderReport, writeOutputs } from './output.js';
import { checkStatic } from './refs.js';
import { todo3d } from './todo3d.js';

export interface RunOptions {
  /** write build/ (the bundle only when there are no errors) */
  write: boolean;
  /** only for tests: names added to or replaced in the 3D catalog the check reads, e.g. `planned: { nodes: new Set(['x']) }` */
  catalog?: CatalogOverride;
}

export interface RunResult {
  issues: Issues;
  content: Content | null;
  flows: Flows | null;
  profiles: Map<string, { results: JourneyResult[] }>;
  report: string | null;
  bundle: string | null;
  summary: string[];
}

export function runCheck(root: string, opts: RunOptions): RunResult {
  const issues = new Issues();
  const result: RunResult = { issues, content: null, flows: null, profiles: new Map(), report: null, bundle: null, summary: [] };
  const content = loadContent(root, issues, opts.catalog);
  result.content = content;
  if (!content) {
    result.summary.push('Stopped after schema validation. Fix the errors above first.');
    return result;
  }
  checkStatic(content, issues);
  if (issues.errors.length) {
    result.summary.push('Stopped after reference checks. Fix the errors above first.');
    return result;
  }
  const flows = buildFlows(content, issues);
  result.flows = flows;
  // The profile journeys walk through core on the very bundle the app gets.
  const bundle = bundleObject(content);
  const core = new CoreContent(bundle);
  for (const p of content.profiles.values()) result.profiles.set(p.def.id, runProfile(content, core, p, issues));

  const todos = todo3d(content, flows);
  result.report = renderReport(content, flows, result.profiles, issues, todos);
  result.bundle = issues.errors.length ? null : bundleText(bundle);
  if (opts.write) writeOutputs(root, result.report, result.bundle);

  result.summary.push(`Validated ${content.files.length} files; expanded ${pathCount(flows)} paths.`);
  for (const t of flows.tutorials) result.summary.push(`  tutorial ${t.id}: ${t.paths.length} paths, ${t.exits.length} exits before the first step`);
  for (const d of flows.diagnoses) result.summary.push(`  diagnosis ${d.id}: ${d.paths.length} paths, ${d.exits.length} not-covered exits`);
  for (const [id, p] of result.profiles) for (const r of p.results) result.summary.push(`  profile ${id} / ${r.journey}: ${r.ending}, ${r.minutes} min`);
  const planned = new Set(todos.flatMap((t) => t.names.map((n) => `${n.kind} ${n.name}`)));
  const planFlows = todos.filter((t) => t.names.length).length;
  if (planned.size) result.summary.push(`3D to-do: ${planned.size} planned name${planned.size === 1 ? '' : 's'} in ${planFlows} flow${planFlows === 1 ? '' : 's'}, see build/report.md`);
  if (opts.write) result.summary.push(`Wrote build/report.md${result.bundle ? ', build/bundle.json' : ''}.`);
  return result;
}
