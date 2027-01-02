// The test bikes of each flow (variants), for `tools/journey-digest.ts` and the flow-phase tests, never for `npm run check`.
//
// A flow's variants: every test bike (profile) x each option of the flow's run choices x each value of its
// positions (params) x one part of each family its job covers, with the profile's facts, answers and tools. Each is walked through core with default
// taps (`core/walk.ts`); one that shows no card (not covered, or the profile has no answer before the
// first card) is dropped.

import type { Content as CoreContent } from '../../core/content.js';
import type { Start } from '../../core/journey.js';
import { fromProfile, walk, type Variant, type VariantSet, type Walk } from '../../core/walk.js';
import type { Content } from './content.js';

export interface FlowVariants {
  set: VariantSet;
  /** the default walk of each kept variant, by variant id */
  walks: Map<string, Walk>;
}

/** Every flow (tutorials, diagnoses, routine checks) with its start and the definition its choices and params come from. */
function flowsOf(c: Content): Array<{ id: string; start: Start; def: any }> {
  return [
    ...[...c.tutorials.values()].map((t) => ({ id: t.def.id, start: { tutorial: t.def.id } as Start, def: t.def })),
    ...[...c.diagnoses.values()].map((d) => ({ id: d.def.id, start: { diagnosis: d.def.id } as Start, def: d.def })),
    ...[...c.checks.values()].map((k) => ({ id: k.def.id, start: { check: k.def.id } as Start, def: k.def })),
  ];
}

/** All combinations of the given lists, in order: [[a, x], [a, y], [b, x], ...]. */
function product<T>(lists: Array<{ key: string; values: T[] }>): Array<Array<[string, T]>> {
  return lists.reduce<Array<Array<[string, T]>>>((acc, l) => acc.flatMap((combo) => l.values.map((v) => [...combo, [l.key, v] as [string, T]])), [[]]);
}

export function buildVariants(c: Content, core: CoreContent): Map<string, FlowVariants> {
  const out = new Map<string, FlowVariants>();
  const profiles = [...c.profiles.values()].map((p) => p.def).sort((a, b) => a.id.localeCompare(b.id));
  for (const flow of flowsOf(c)) {
    // Only the options the job offers (flow.def.offers, a tutorial's).
    const choices = (flow.def.choices ?? []).map((id: string) => ({ key: id, values: flow.def.offers?.[id] ?? (c.choices.get(id)?.def.options ?? []).map((o: any) => String(o.id)) }));
    const params = Object.entries<any>(flow.def.params ?? {}).map(([key, p]) => ({ key, values: (p.values ?? []).map(String) }));
    // one part per family: the families are what the cards differ by
    const parts = core.coveredFamilies(flow.def.job).map((f) => core.coveredParts(flow.def.job).find((p) => p.family === f.id)!);
    const fv: FlowVariants = { set: { start: flow.start, variants: [] }, walks: new Map() };
    for (const p of profiles) {
      const base = fromProfile(p, { start: {} }).variant;
      for (const ch of product<string>(choices)) {
        for (const pos of product<string>(params)) for (const part of parts.length ? parts : [undefined]) {
          const v: Variant = {
            ...base,
            id: [p.id, ...ch.map(([, x]) => x), ...pos.map(([, x]) => x), ...(part ? [part.family] : [])].join('/'),
            ...(part ? { part: part.id } : {}),
            ...(ch.length ? { choices: Object.fromEntries(ch) } : {}),
            ...(pos.length ? { params: Object.fromEntries(pos) } : {}),
          };
          const w = walk(core, v, flow.start, { defaults: true });
          if (w.steps.some((s) => s.screen.kind === 'card')) {
            fv.set.variants.push(v);
            fv.walks.set(v.id, w);
          }
        }
      }
    }
    out.set(flow.id, fv);
  }
  return out;
}
