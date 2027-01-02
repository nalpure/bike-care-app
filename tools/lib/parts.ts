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
    const manual = c.manuals.get(d.manual)?.def;
    if (d.manual && !manual) miss(e, `component ${d.id}`, ['manual'], `Manual "${d.manual}" is not in content/manuals.yaml.`);
    if (d.chapter && manual && !manual.chapters.some((x: any) => x.id === d.chapter)) miss(e, `component ${d.id}`, ['chapter'], `Manual ${d.manual} has no chapter "${d.chapter}". Its chapters: ${manual.chapters.map((x: any) => x.id).join(', ')}.`);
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
    });
  }
  const slots = new Set([...c.systems.values()].flatMap((s) => s.def.parts.map((p: any) => p.fact)));
  for (const e of c.jobs.values()) {
    const { id, part, old_version_of: next } = e.def;
    if (part && !slots.has(part)) miss(e, `job ${id}`, ['part'], `Slot ${part} is not a part of any system in content/facts.yaml.`);
    if (part && !c.coverage.has(id)) miss(e, `job ${id}`, ['part'], `The job asks for its part, but content/coverage/${id}.yaml does not exist, so it covers none.`);
    if (next && !c.jobs.has(next)) miss(e, `job ${id}`, ['old_version_of'], `Job "${next}" does not exist.`);
    if (c.jobs.get(next)?.def.old_version_of) issues.error(e.file.rel, `job ${id}`, 'old-version', `Job "${next}" is an old version itself. Name the newest one.`, lineAt(e.file, [...e.path, 'old_version_of']));
  }
  checkLooks(c, issues);
  checkOldVersions(c, issues);
}

/** Before the work the user compares the part with the look points of its family: they must exist and tell it apart. */
function checkLooks(c: Content, issues: Issues): void {
  const covered = new Set([...c.coverage.values()].flatMap((e) => e.def.families.filter((f: any) => !f.not_covered).map((f: any) => f.family)));
  const points = (f: any) => JSON.stringify((f.look ?? []).map((l: any) => l.text).sort());
  for (const e of c.families.values()) {
    const f = e.def;
    if (!covered.has(f.id)) continue;
    const bad = (rule: string, message: string) => issues.error(e.file.rel, `family ${f.id}`, rule, message, lineAt(e.file, e.path));
    if (!f.look) bad('family-look', `Family ${f.id} is covered but has no look points, so the user cannot see whether the part is theirs.`);
    const twin = f.look && [...c.families.values()].find((x) => x.def.id !== f.id && points(x.def) === points(f));
    if (twin) bad('family-twin', `Family ${f.id} has the same look points as ${twin.def.id}, so the user cannot tell them apart. Change a point.`);
  }
  const words = new Set([...c.components.values()].flatMap((e) => (e.def.codes ? e.def.words : [])).map((w: string) => w.toLowerCase()));
  const file = [...c.families.values()][0]?.file;
  c.wall.forEach((w, i) => {
    if (!words.has(w.toLowerCase())) issues.error(file!.rel, 'wall', 'wall-word', `"${w}" on the wall is a word of no part, so a tap on it finds nothing.`, lineAt(file!, ['wall', i]));
  });
}

/** The old version of a guide stays in the menu only. */
function checkOldVersions(c: Content, issues: Issues): void {
  const check = (e: Entry, id: string, sub: YPath, job?: string) => {
    const next = job && c.jobs.get(job)?.def.old_version_of;
    if (next) issues.error(e.file.rel, id, 'old-version', `This leads to ${job}, the old version of ${next}. Lead to ${next}.`, lineAt(e.file, [...e.path, ...sub]));
  };
  const leads = (e: Entry, id: string, list: string) =>
    e.def[list].forEach((x: any, i: number) => {
      for (const [state, lead] of Object.entries<any>(x.leads_to ?? {})) check(e, id, [list, i, 'leads_to', state], lead.job);
    });
  for (const e of c.diagnoses.values()) {
    const id = `diagnosis ${e.def.id}`;
    leads(e, id, 'checks');
    check(e, id, ['all_fine'], e.def.all_fine.leads_to.job);
    check(e, id, ['covers_like'], e.def.covers_like);
  }
  for (const e of c.checks.values()) leads(e, `check ${e.def.id}`, 'inspections');
}
