// The content bundle as the player sees it: the shared index plus small lookups for display.
// Every text shown to the user comes from here. The player holds no repair text of its own.

import { evaluate, fillText, substCondition, substNames, UNKNOWN, type Value } from './conditions.js';
import { factOf, indexBundle, posify, type BundleData, type Index } from './resolve.js';
import type { Control } from './turns.js';
import type { Coverage, PartData } from './find-part.js';
import { modelName, type CatalogData, type ComponentEntry, type FamilyEntry, type SourceNames } from './known.js';

export interface Bundle extends BundleData {
  format: number;
  content_hash: string;
  notice: string;
  unverified: boolean;
}

/**
 * What the set state labels change in the 3D view: `pose` how the bike is held (one of POSES in catalog/3d.ts, the
 * check's rule unknown-pose; none: on its wheels), `hides` the 3D nodes that are off the bike.
 */
export interface Scene {
  pose?: string;
  hides: string[];
}

export class Content {
  readonly ix: Index;

  constructor(readonly bundle: Bundle) {
    this.ix = indexBundle(bundle);
  }

  get notice(): string {
    return this.bundle.notice;
  }

  fact(key: string): any | undefined {
    return factOf(this.ix, key);
  }

  /** The English text of a translated text field ({en, de}) or a plain string. */
  t(v: any): string {
    if (v == null) return '';
    if (typeof v === 'string') return v;
    return v.en ?? '';
  }

  /** How a fact value reads to the user: its answer text, or the value itself. */
  valueText(key: string, v: Value): string {
    if (String(v) === UNKNOWN) return 'Not known';
    const f = this.fact(key);
    const a = f?.answers?.[String(v)];
    return a ? this.t(a) : String(v);
  }

  /** Values a fact can take, for the question screen and the bike sheet. */
  factValues(key: string): Value[] {
    const f = this.fact(key);
    if (!f) return [];
    if (f.type === 'enum') return f.values;
    if (f.type === 'boolean') return [true, false];
    if (f.type === 'number' && Array.isArray(f.values)) return f.values;
    return [];
  }

  /** The facts that explain themselves as a measure of the bike (`measure`: feel, text, low, high), in display order. */
  measures(): any[] {
    return [...this.ix.facts.values()].filter((f) => f.measure);
  }

  tool(id: string): any | undefined {
    return this.ix.tools.get(id);
  }

  toolName(id: string): string {
    return this.ix.tools.get(id)?.name ?? id;
  }

  part(id: string): any | undefined {
    return this.ix.parts.get(id);
  }

  job(id: string): any | undefined {
    return this.ix.jobs.get(id);
  }

  jobTitle(id: string): string {
    return this.ix.jobs.get(id)?.title ?? id;
  }

  /** What the finder reads for a slot (core/find-part.ts); components without codes are names it does not offer. */
  partData(slot: string): PartData {
    const b = this.bundle;
    const all = b.components.filter((x) => x.slot === slot);
    return { slot, all, parts: all.filter((x) => x.codes), families: b.families, kinds: b.part_words, complete: b.complete, models: b.models };
  }

  /** Which families of parts a job covers (content/coverage/<job id>.yaml). */
  coverage(jobId: string): Coverage {
    return this.bundle.coverage.find((x) => x.job === jobId)?.families ?? [];
  }

  family(id: string): FamilyEntry | undefined {
    return this.bundle.families.find((f) => f.id === id);
  }

  /** The families of parts a job covers, and below the parts in them: what its guide was made for. Empty for a job without a part. */
  coveredFamilies(jobId: string): FamilyEntry[] {
    const ids = this.coverage(jobId).filter((x) => !x.not_covered).map((x) => x.family);
    return this.bundle.families.filter((f) => ids.includes(f.id));
  }

  coveredParts(jobId: string): ComponentEntry[] {
    const ids = this.coveredFamilies(jobId).map((f) => f.id);
    return this.bundle.components.filter((c) => c.codes && ids.includes(c.family ?? ''));
  }

  /** "no estimate yet" for a placeholder price such as "<range>". */
  priceText(jobId: string): string {
    const job = this.job(jobId);
    const p = job?.shop?.price_eur;
    if (!p || /^<.*>$/.test(String(p))) return 'no estimate yet';
    return `${p} EUR${job.shop.price_source && !/^<.*>$/.test(job.shop.price_source) ? ` (${job.shop.price_source})` : ''}`;
  }

  /** What can be turned, in the order an ending lists it (content/controls.yaml). */
  controls(): Control[] {
    return this.bundle.controls ?? [];
  }

  /** The state label definition for a session label such as wheel_out.front. */
  stateLabel(label: string): any | undefined {
    return this.ix.states.get(label) ?? this.ix.states.get(label.replace(/\.(front|rear)$/, '.<pos>'));
  }

  /**
   * What a set of session labels changes in the 3D view (each label's `scene`, content/states.yaml): the last pose a
   * label sets, and every node a label hides, with a positional label's position filled in (wheel_out.front hides
   * front_wheel). A label without a scene changes nothing.
   */
  scene(labels: Iterable<string>): Scene {
    const out: Scene = { hides: [] };
    for (const l of labels) {
      const sc = this.stateLabel(l)?.scene;
      if (!sc) continue;
      const pos = l.match(/\.(front|rear)$/)?.[1];
      if (sc.pose) out.pose = sc.pose;
      out.hides.push(...substNames<string[]>(sc.hides ?? [], pos ? { pos } : {}));
    }
    return out;
  }

  /** The part texts the 3D view shows when a part is tagged or tapped (content/nodes.yaml; English), by node id. */
  nodeTexts(): Record<string, { label: string; name: string; aliases: string; about: string }> {
    const out: ReturnType<Content['nodeTexts']> = {};
    for (const n of this.bundle.nodes ?? []) out[n.id] = { label: this.t(n.label), name: this.t(n.name), aliases: this.t(n.aliases), about: this.t(n.about) };
    return out;
  }

  /** The names the wording of where a value came from needs (`sourceLine`, `disagreement` in known.ts), from the bundle. */
  sourceNames(): SourceNames {
    const data = this.bundle as Bundle & CatalogData;
    return {
      model: (id) => {
        const m = data.models?.find((x) => x.id === id);
        return m ? modelName(m) : id;
      },
      component: (id) => data.components?.find((x) => x.id === id)?.name ?? id,
      slot: (key) => (this.t(this.fact(key)?.label) || key).toLowerCase(),
      flow: (id) => {
        const t = this.ix.tutorials.get(id);
        if (t) return this.jobTitle(t.job ?? id);
        return this.t(this.ix.diagnoses.get(id)?.symptom) || this.t(this.ix.checks.get(id)?.title) || this.job(id)?.title || id;
      },
    };
  }

  inspection(id: string): any | undefined {
    return this.ix.inspections.get(id) ?? this.ix.inspections.get(posify(id));
  }

  tutorialForJob(jobId: string): any | undefined {
    const tid = this.job(jobId)?.tutorial;
    return tid ? this.ix.tutorials.get(tid) : undefined;
  }

  /** Jobs that have a tutorial, for the home screen's list; an old version of another comes last. */
  tutorialJobs(): any[] {
    const jobs = [...this.ix.jobs.values()].filter((j) => j.tutorial && this.ix.tutorials.has(j.tutorial));
    return [...jobs.filter((j) => !j.old_version_of), ...jobs.filter((j) => j.old_version_of)];
  }

  /** Jobs that are an old version of another: old id -> new id. */
  renamedJobs(): Record<string, string> {
    return Object.fromEntries([...this.ix.jobs.values()].filter((j) => j.old_version_of).map((j) => [j.id, j.old_version_of]));
  }

  diagnoses(): any[] {
    return [...this.ix.diagnoses.values()];
  }

  /**
   * Diagnoses or tutorial jobs grouped by their `area` (a diagnosis's own, a job's from its tutorial), in the order
   * the areas first appear: the groups of the repair menu.
   */
  byArea(items: any[]): Array<{ area: string; items: any[] }> {
    const groups = new Map<string, any[]>();
    for (const x of items) {
      const area = this.t(x.area ?? this.ix.tutorials.get(x.tutorial)?.area) || '';
      groups.set(area, [...(groups.get(area) ?? []), x]);
    }
    return [...groups].map(([area, list]) => ({ area, items: list }));
  }

  routineCheck(): any | undefined {
    return this.ix.checks.values().next().value;
  }

  /** Fills {fact.key|fallback} placeholders from the bike's known facts. */
  fill(text: string | undefined, known: (key: string) => Value | undefined, params: Record<string, string> = {}): string {
    if (!text) return '';
    const withParams = text.replace(/<([a-z]+)>/g, (m, name: string) => params[name] ?? m);
    // Same filling as the reviewed walkthroughs (tools/lib/render.ts): the stored value as it is.
    return fillText(withParams, (k) => {
      const v = known(k);
      return v === undefined || String(v) === UNKNOWN ? undefined : v;
    });
  }

  /** details lines whose facts are all known and whose `when` fits (`read` also knows the run choices). */
  details(def: any, known: (key: string) => Value | undefined, params: Record<string, string> = {}, read: (key: string) => Value = (k) => known(k) ?? UNKNOWN): string[] {
    const out: string[] = [];
    for (const d of def?.details ?? []) {
      const needs: string[] = d.needs ?? [];
      if (evaluate(substCondition(d.when, params), read) && needs.every((k) => {
        const v = known(k);
        return v !== undefined && String(v) !== UNKNOWN;
      })) out.push(this.fill(d.text, known, params));
    }
    return out;
  }
}

export async function loadBundle(url = './bundle.json'): Promise<Content> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load the content bundle (${res.status}).`);
  return new Content(await res.json());
}
