// The whole check as one function, so tests can run it on a copy of the content.
//
// Stages: 1 schema, 2 references and static rules, 3 expansion, simulation, coverage and
// profile journeys, 4 output. A stage runs only when the stages before it found no errors.

import { loadContent, type CatalogOverride, type Content } from './content.js';
import { buildFlows, type Flows } from './flows.js';
import { Issues } from './issues.js';
import { Content as CoreContent } from '../../core/content.js';
import { runProfile, type JourneyResult } from './journey-file.js';
import { bundleObject, bundleText, journeyFiles, pathCount, renderReport, writeOutputs, type Outputs } from './output.js';
import { checkStatic } from './refs.js';
import { checkLedger, flowUnits, isApproved, journeyUnits, reviewFiles, sheetUnits, statusOf, type UnitStatus } from './review.js';
import { todo3d } from './todo3d.js';
import { buildVariants, variantsField } from './variants.js';

export interface RunOptions {
  /** write the review files (reviews/) and build/ (the bundle only when there are no errors) */
  write: boolean;
  /** the dev server's bundle: with the review grid's `variants` (never in `vite build` or npm run check; not in content_hash) */
  dev?: boolean;
  /** only for tests: names added to or replaced in the 3D catalog the check reads, e.g. `planned: { nodes: new Set(['x']) }` */
  catalog?: CatalogOverride;
}

export interface RunResult {
  issues: Issues;
  content: Content | null;
  flows: Flows | null;
  profiles: Map<string, { markdown: string; results: JourneyResult[] }>;
  outputs: Outputs | null;
  /** every review unit with its sign-off status */
  review: UnitStatus[];
  report: string | null;
  bundle: string | null;
  summary: string[];
}

export function runCheck(root: string, opts: RunOptions): RunResult {
  const issues = new Issues();
  const result: RunResult = { issues, content: null, flows: null, profiles: new Map(), outputs: null, review: [], report: null, bundle: null, summary: [] };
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

  // Each flow's test bikes, walked with default taps: the card links of the flow files and the dev bundle's variants.
  const variants = buildVariants(content, core);
  const units = [...flowUnits(content, flows, result.profiles, variants), ...sheetUnits(content), ...journeyUnits(result.profiles)];
  result.review = statusOf(units, checkLedger(content, units, issues));
  result.outputs = { files: reviewFiles(result.review, journeyFiles(result.profiles)) };
  const todos = todo3d(content, flows);
  result.report = renderReport(content, flows, result.profiles, issues, result.review, variants, todos);
  result.bundle = issues.errors.length ? null : bundleText(opts.dev ? { ...bundle, variants: variantsField(variants) } : bundle);
  if (opts.write) writeOutputs(root, result.outputs, result.report, result.bundle);

  result.summary.push(`Validated ${content.files.length} files; expanded ${pathCount(flows)} paths.`);
  for (const t of flows.tutorials) result.summary.push(`  tutorial ${t.id}: ${t.paths.length} paths, ${t.exits.length} exits before the first step`);
  for (const d of flows.diagnoses) result.summary.push(`  diagnosis ${d.id}: ${d.paths.length} paths, ${d.exits.length} not-covered exits`);
  for (const [id, p] of result.profiles) for (const r of p.results) result.summary.push(`  profile ${id} / ${r.journey}: ${r.ending}, ${r.minutes} min`);
  const planned = new Set(todos.flatMap((t) => t.names.map((n) => `${n.kind} ${n.name}`)));
  const planFlows = todos.filter((t) => t.names.length).length;
  if (planned.size) result.summary.push(`3D to-do: ${planned.size} planned name${planned.size === 1 ? '' : 's'} in ${planFlows} flow${planFlows === 1 ? '' : 's'}, see build/report.md`);
  const open = result.review.filter((s) => !isApproved(s)).length;
  result.summary.push(`Review: ${units.length} units, ${open} not approved by a mechanic. See reviews/index.md.`);
  if (opts.write) result.summary.push(`Wrote reviews/ (${result.outputs.files.size} files), build/report.md${result.bundle ? ', build/bundle.json' : ''}.`);
  return result;
}
