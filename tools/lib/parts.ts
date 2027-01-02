// Static rules for the parts a tutorial is admitted by: families, manuals and coverage (content/families.yaml,
// manuals.yaml, coverage/) and the components that name them. run.ts calls it after checkBikeData.

import type { Content, Entry } from './content.js';
import type { Issues } from './issues.js';
import { lineAt, type YPath } from './yamlfile.js';

export function checkParts(c: Content, issues: Issues): void {
  const miss = (e: Entry, id: string, sub: YPath, message: string) => issues.error(e.file.rel, id, 'part-refs', message, lineAt(e.file, [...e.path, ...sub]));

  for (const e of c.components.values()) {
    const d = e.def;
    if (d.family && !c.families.has(d.family)) miss(e, `component ${d.id}`, ['family'], `Family "${d.family}" is not in content/families.yaml.`);
    if (d.manual && !c.manuals.has(d.manual)) miss(e, `component ${d.id}`, ['manual'], `Manual "${d.manual}" is not in content/manuals.yaml.`);
  }
  for (const e of c.families.values()) {
    (e.def.confused_with ?? []).forEach((x: any, i: number) => {
      if (!c.families.has(x.family)) miss(e, `family ${e.def.id}`, ['confused_with', i, 'family'], `Family "${x.family}" is not in content/families.yaml.`);
    });
  }
  for (const [job, e] of c.coverage) {
    const id = `coverage ${job}`;
    if (!c.jobs.get(job)?.def.part) miss(e, id, [], `The file is named after job "${job}", which ${c.jobs.has(job) ? 'has no part in its header' : 'does not exist'}.`);
    e.def.families.forEach((f: any, i: number) => {
      if (!c.families.has(f.family)) miss(e, id, [i, 'family'], `Family "${f.family}" is not in content/families.yaml.`);
      for (const [card, v] of Object.entries<any>(f.cards ?? {})) {
        if (v.manual && !c.manuals.has(v.manual)) miss(e, id, [i, 'cards', card, 'manual'], `Manual "${v.manual}" is not in content/manuals.yaml.`);
      }
    });
  }
  const slots = new Set([...c.systems.values()].flatMap((s) => s.def.parts.map((p: any) => p.fact)));
  for (const e of c.jobs.values()) {
    const { id, part, old_version_of: next } = e.def;
    if (part && !slots.has(part)) miss(e, `job ${id}`, ['part'], `Slot ${part} is not a part of any system in content/facts.yaml.`);
    if (part && !c.coverage.has(id)) miss(e, `job ${id}`, ['part'], `The job asks for its part, but content/coverage/${id}.yaml does not exist, so it covers none.`);
    if (next && !c.jobs.has(next)) miss(e, `job ${id}`, ['old_version_of'], `Job "${next}" does not exist.`);
  }
}
