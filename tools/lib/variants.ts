// The test bikes of each flow (variants) and the card links of the review files.
//
// A flow's variants: every test bike (profile) x each option of the flow's run choices x each value of its
// positions (params), with the profile's facts, answers and tools. Each is walked through core with default
// taps (`core/walk.ts`); one that shows no card (not covered, or the profile has no answer before the
// first card) is dropped. The dev bundle carries the kept ones (`Bundle.variants`, part 1b's review grid);
// the flow files link every card to the first variant and walk that reach it. Every walk, a dropped one too, counts
// for `worst`: the most questions one test bike gets in the flow (build/report.md, Flows).

import type { Content as CoreContent } from '../../core/content.js';
import type { Start } from '../../core/journey.js';
import { fromProfile, walk, type Variant, type VariantSet, type Walk } from '../../core/walk.js';
import type { Content } from './content.js';

/** Where the review files' card links open: the dev server. */
export const DEV_URL = 'http://localhost:5173/?dev';

export interface FlowVariants {
  set: VariantSet;
  /** the default walk of each kept variant, by variant id */
  walks: Map<string, Walk>;
  /** variants that show no card, with the walk's ending */
  dropped: Array<{ id: string; ending: string }>;
  /** card id -> the first variant (and the taps off the default walk) that reaches it */
  links: Map<string, { variant: string; via: Record<string, string> }>;
  /** the most questions one test bike gets, over every variant walked (dropped ones too), and that bike (the first on a tie) */
  worst: { questions: number; profile: string };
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
    const fv: FlowVariants = { set: { start: flow.start, variants: [] }, walks: new Map(), dropped: [], links: new Map(), worst: { questions: 0, profile: '' } };
    for (const p of profiles) {
      const base = fromProfile(p, { start: {} }).variant;
      for (const ch of product<string>(choices)) {
        for (const pos of product<string>(params)) {
          const v: Variant = {
            ...base,
            id: [p.id, ...ch.map(([, x]) => x), ...pos.map(([, x]) => x)].join('/'),
            ...(ch.length ? { choices: Object.fromEntries(ch) } : {}),
            ...(pos.length ? { params: Object.fromEntries(pos) } : {}),
          };
          const w = walk(core, v, flow.start, { defaults: true });
          const questions = w.steps.filter((s) => s.screen.kind === 'question').length;
          if (questions > fv.worst.questions || !fv.worst.profile) fv.worst = { questions, profile: p.id };
          if (w.steps.some((s) => s.screen.kind === 'card')) {
            fv.set.variants.push(v);
            fv.walks.set(v.id, w);
          } else fv.dropped.push({ id: v.id, ending: w.missing ? `${w.ending}: ${w.missing.message}` : w.ending });
        }
      }
    }
    fv.links = linksOf(core, flow.id, fv);
    out.set(flow.id, fv);
  }
  return out;
}

/**
 * The link of each card: the default walks of all variants first (no taps in the link), then, for each card
 * on them, a walk that taps another of its buttons (one branch level). The first walk that reaches a card wins.
 */
function linksOf(core: CoreContent, flowId: string, fv: FlowVariants): FlowVariants['links'] {
  const links: FlowVariants['links'] = new Map();
  const take = (w: Walk, variant: string, via: Record<string, string>) => {
    for (const s of w.steps) if (s.screen.kind === 'card' && s.screen.card.flow === flowId && !links.has(s.screen.card.id)) links.set(s.screen.card.id, { variant, via });
  };
  for (const v of fv.set.variants) take(fv.walks.get(v.id)!, v.id, {});
  for (const v of fv.set.variants) {
    for (const s of fv.walks.get(v.id)!.steps) {
      if (s.screen.kind !== 'card' || s.screen.card.flow !== flowId) continue;
      const card = s.screen.card;
      const tapped = s.actions.find((a) => a[0] === 'tap')?.[1];
      for (const b of card.buttons) {
        if (b.id === tapped) continue;
        const via = { [card.id]: b.id };
        take(walk(core, v, fv.set.start, { sees: via, tutorial_sees: via, defaults: true }), v.id, via);
      }
    }
  }
  return links;
}

/** The dev bundle's `variants` field. */
export function variantsField(all: Map<string, FlowVariants>): Record<string, VariantSet> {
  return Object.fromEntries([...all].map(([id, fv]) => [id, fv.set]));
}
