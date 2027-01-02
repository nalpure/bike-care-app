// What an answer can do beyond its text (go, end, turn, a small question; schema/common.schema.json, button), and a job's
// endings and chain_off: every card, ending and label they name exists, and each can be reached.

import type { Content } from './content.js';
import { checkLabels, err, factDef, sub, type Ctx, type Loc } from './refs.js';
import { cardsOf } from './turns.js';
import type { YPath } from './yamlfile.js';

interface Answer {
  loc: Loc;
  /** the card it stands on; undefined for the job's chain_off */
  card?: any;
  def: any;
  go: any[];
  ends: string[];
}

const goOf = (b: any): any[] => [...(b.go ?? []), ...(b.turn?.stop?.go ?? [])].filter((x) => x !== 'here');
const endsOf = (b: any): string[] => [b.end, b.turn?.end, b.turn?.too_far, b.turn?.stop?.end].filter(Boolean);

/** Every answer of a job, on its cards and in chain_off, with the cards it leads to (here left out) and the endings it names. */
export function answersOf(c: Content, t: any): Answer[] {
  const out: Answer[] = [];
  const add = (b: any, loc: Loc, card?: any): void => {
    out.push({ loc, card, def: b, go: goOf(b), ends: endsOf(b) });
    (b.buttons ?? []).forEach((n: any, i: number) => add(n, sub(loc, 'buttons', i), card));
  };
  for (const e of cardsOf(c, t.job)) {
    const loc: Loc = { file: e.file, path: e.path, id: `step ${e.def.id}` };
    (e.def.buttons ?? []).forEach((b: any, i: number) => add(b, sub(loc, 'buttons', i), e.def));
    if (e.def.turn || e.def.twice) out.push({ loc, card: e.def, def: {}, go: [], ends: [...endsOf({ turn: e.def.turn }), ...(e.def.twice ? [e.def.twice] : [])] });
  }
  const job = c.tutorials.get(t.id)!;
  (t.chain_off?.buttons ?? []).forEach((b: any, i: number) => add(b, { file: job.file, path: [...job.path, 'chain_off', 'buttons', i], id: 'chain_off' }));
  return out;
}

export function checkAnswers(x: Ctx, t: any, loc: Loc): void {
  const endings = new Set<string>((t.endings?.list ?? []).map((e: any) => e.id));
  if (endings.size !== (t.endings?.list ?? []).length) err(x, sub(loc, 'endings', 'list'), 'duplicate-id', 'Two endings have the same id.');
  const used = new Set<string>();
  const answers = answersOf(x.c, t);
  for (const a of answers) {
    const b = a.def;
    for (const id of a.ends) {
      used.add(id);
      if (!endings.has(id)) err(x, a.loc, 'unknown-ref', `Ending "${id}" is not in this job's endings (${[...endings].join(', ') || 'it has none'}).`);
    }
    for (const it of a.go) {
      if (typeof it !== 'string') {
        if (!x.c.procedures.has(it.procedure)) err(x, sub(a.loc, 'go'), 'unknown-procedure', `go names procedure "${it.procedure}", which is not in content/procedures.yaml.`);
        continue;
      }
      const e = x.c.steps.get(it);
      if (!e) err(x, sub(a.loc, 'go'), 'unknown-step', `go names card "${it}", which is not a card of this job file or of content/steps/.`);
      else if (e.job && e.job !== t.job) err(x, sub(a.loc, 'go'), 'card-outside-job', `go names card "${it}" of job ${e.job}. A card used by more than one job goes in content/steps/.`);
    }
    checkLabels(x, b.sets, a.loc, 'sets');
    const leads = ['block', 'exit', 'end'].filter((k) => b[k] !== undefined);
    if (leads.length > 1 || (leads.length && (b.go || b.turn || b.buttons))) err(x, a.loc, 'button-kind', `Button "${b.label}" ends or blocks here, so it cannot also lead on (${leads.join(', ')} with ${['go', 'turn', 'buttons'].filter((k) => b[k]).join(', ') || 'another'}).`);
    if (b.buttons && (b.go || b.turn)) err(x, a.loc, 'button-kind', `Button "${b.label}" asks a question, so go and turn belong to its answers.`);
    if (b.buttons?.some((n: any) => n.buttons)) err(x, a.loc, 'button-kind', `An answer of a small question cannot ask another one ("${b.label}").`);
    if (b.turn && (!b.turn.test || !b.turn.end)) err(x, sub(a.loc, 'turn'), 'button-kind', `The turn of "${b.label}" needs test (what to repeat after each turn) and end (where it leads when turning does not help).`);
    if (b.turn?.back) err(x, sub(a.loc, 'turn'), 'button-kind', 'back belongs to an action card that counts, not to an answer.');
    if (!a.card && b.go === undefined) err(x, a.loc, 'button-needs-text', `"${b.label}" in chain_off names no cards (go).`);
  }
  for (const e of cardsOf(x.c, t.job)) {
    const at: Loc = { file: e.file, path: e.path, id: `step ${e.def.id}` };
    if (e.def.turn && e.def.kind !== 'action') err(x, sub(at, 'turn'), 'button-kind', 'A card that counts turns is an action card. On a check, the turn belongs to an answer.');
    if (e.def.chain_moves && !t.chain_off) err(x, sub(at, 'chain_moves'), 'unknown-ref', "chain_moves offers the job's chain_off, which this job does not have.");
  }
  (t.endings?.list ?? []).forEach((e: any, i: number) => {
    const at = sub(loc, 'endings', 'list', i);
    if (!used.has(e.id)) x.issues.warn(at.file.rel, at.id, 'unused', `No answer leads to ending "${e.id}".`);
    for (const m of e.tell.matchAll(/\{([^}]*)\}/g)) if (!['part', 'turned'].includes(m[1])) err(x, at as Loc & { path: YPath }, 'placeholder-form', `The message of ending "${e.id}" may hold {part} and {turned}, not {${m[1]}}.`);
  });
  for (const c of x.c.controls.values()) if (c.def.view && !x.c.catalog.views.has(c.def.view)) err(x, { file: c.file, path: c.path, id: `control ${c.def.node}` }, 'unknown-view', `View "${c.def.view}" is not in ${x.c.catalog.source}.`);
  for (const c of x.c.controls.values()) for (const k of Object.keys(c.def.no_clock ?? {})) if (!factDef(x.c, k)) err(x, { file: c.file, path: c.path, id: `control ${c.def.node}` }, 'unknown-fact', `no_clock reads "${k}", which is not in content/facts.yaml.`);
}
