// The bundle data (build/bundle.json without its header), built once per content load, and a
// locator that maps each bundle object back to its YAML file and path, for error messages.
// The shared resolver (resolve.ts) works on this data, in the build tool and in the player.

import type { Content, Entry } from './content.js';
import type { Src } from './expand.js';
import { indexBundle, type BundleData, type Index, type Locate } from '../../core/resolve.js';

export interface BundleView {
  data: BundleData;
  index: Index;
  locate: Locate<Src>;
}

const cache = new WeakMap<Content, BundleView>();

export function bundleOf(c: Content): BundleView {
  const hit = cache.get(c);
  if (hit) return hit;
  const where = new WeakMap<object, Src>();
  const defs = (m: Map<string, Entry>) =>
    [...m.values()].map((e) => {
      if (e.def && typeof e.def === 'object') where.set(e.def, { file: e.file, path: e.path });
      return e.def;
    });

  // Each case gets its way's sequence and finish inlined as `case` (the shape resolve.ts reads).
  const tutorials = [...c.tutorials.values()].map((t) => {
    const cases = t.def.cases.map((cs: any, i: number) => {
      const { way, ...out } = cs;
      where.set(out, { file: t.file, path: [...t.path, 'cases', i] });
      const cf = t.cases.get(way)!;
      out.case = { name: way, sequence: cf.data.sequence, finish: cf.data.finish ?? [] };
      where.set(out.case, { file: cf, path: [] });
      return out;
    });
    const node = { ...t.def, cases };
    where.set(node, { file: t.file, path: t.path });
    return node;
  });

  const data: BundleData = {
    header: [...c.header],
    systems: defs(c.systems),
    facts: defs(c.facts),
    models: defs(c.models),
    components: defs(c.components),
    families: defs(c.families),
    wall: [...c.wall],
    complete: [...c.complete],
    manuals: defs(c.manuals),
    part_words: defs(c.partWords),
    part_texts: c.partTexts,
    // only which families: no screen reads the manuals' pages yet
    coverage: [...c.coverage.values()].map(({ def }) => ({ job: def.job, families: def.families })),
    controls: defs(c.controls),
    choices: defs(c.choices),
    states: defs(c.states),
    tools: defs(c.tools),
    tool_sets: defs(c.toolSets),
    parts: defs(c.parts),
    nodes: defs(c.nodeTexts),
    inspections: defs(c.inspections),
    jobs: defs(c.jobs),
    steps: defs(c.steps),
    procedures: defs(c.procedures),
    tutorials,
    diagnoses: defs(c.diagnoses),
    checks: defs(c.checks),
    // The garage's test bikes. Only names and facts: the app never reads journeys.
    demo_bikes: [...c.profiles.values()]
      .filter((p) => Object.keys(p.def.facts ?? {}).length)
      .map((p) => ({ id: p.def.id, name: p.def.bike_name ?? p.def.name, facts: { ...p.def.facts } })),
  };
  const locate: Locate<Src> = (node, ...sub) => {
    const base = where.get(node);
    if (!base) throw new Error('bundle object without a source location');
    return { file: base.file, path: [...base.path, ...sub] };
  };
  const view = { data, index: indexBundle(data), locate };
  cache.set(c, view);
  return view;
}
