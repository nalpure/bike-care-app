// One review file per flow (reviews/flows/<id>.md): the flow's outline (order, branches per choice,
// conditions, exits, coverage) with each card's full text at its first appearance, the questions it asks,
// its run choices, and under each card who reaches it and its card link. Later appearances name the card.
//
// The unit hash (`structure`) covers the outline and the definitions shown (cards, questions, choices,
// tool and job names); never "Reached by" or the links, which change when a test bike does.

import { posify } from '../../core/resolve.js';
import { encodeCardLink } from '../../core/link.js';
import type { Condition } from '../../core/conditions.js';
import type { Content } from './content.js';
import { combined } from './expand.js';
import type { TutorialFlow } from './flows.js';
import { exitTag, leadName, toolName } from './render.js';
import { DEV_URL, type FlowVariants } from './variants.js';

/** What a flow file shows beside the content: who reaches each card, the card links, the test bikes. */
export interface FlowExtras {
  /** `<flow>/<card>` -> profile journeys (`<profile>/<journey>`) whose walk shows it */
  reached: Map<string, string[]>;
  variants: FlowVariants | undefined;
}

export interface FlowRender {
  lines: string[];
  structure: unknown;
}

// ---------------------------------------------------------------- small pieces

export function cond(cnd: Condition | undefined): string {
  if (!cnd) return '';
  return Object.entries(cnd)
    .map(([k, v]) => (k === 'any_of' ? `any of (${(v as Condition[]).map(cond).join(' | ')})` : `${k} is ${(v as unknown[]).join(' or ')}`))
    .join(' and ');
}

export function anim(a: any): string {
  return a.clip ? `"${a.caption}" (clip ${a.clip})` : `"${a.caption}" (${a.target} ${a.motion}${a.direction ? `, ${a.direction}` : ''}${a.amount ? `, ${a.amount}` : ''})`;
}

function toolsLine(c: Content, tools: any): string | null {
  if (!tools) return null;
  const name = (t: any) => (typeof t === 'string' ? toolName(c, t) : `${toolName(c, t.id)} (when ${cond(t.when)})`);
  const req = (tools.required ?? []).map(name);
  const sets = (tools.one_of ?? []).map((id: string) => c.toolSets.get(id)?.def.name ?? id);
  const help = (tools.helpful ?? []).map(name);
  if (!req.length && !sets.length && !help.length) return null;
  return `Tools. Needed: ${req.join('; ') || 'none'}.${sets.length ? ` One of these, depending on your part: ${sets.join('; ')}.` : ''} Helpful: ${help.join('; ') || 'none'}.`;
}

export function sceneLine(def: any): string | null {
  const p: string[] = [];
  if (def.focus?.length) p.push(`focus ${def.focus.join(', ')}`);
  if (def.show?.length) p.push(`show ${def.show.join(', ')}`);
  if (def.view) p.push(`view ${def.view}`);
  return p.length ? `<sub>3D: ${p.join(' · ')}</sub>` : null;
}

const tr = (t: any) => `${t?.en ?? ''}${t?.de ? ` / ${t.de}` : ''}`;

/** The help icon's texts of a card or check (the app adds "ask the assistant" itself). */
const helpLines = (d: any): string[] => ['', `> **Why:** ${d.why}`, '>', `> **How:** ${d.how}`];

/** A step's full text: kind and time, text, conditions, details, tools, 3D, animation, state labels, question and buttons. */
function stepCard(c: Content, s: any): string[] {
  const kind = s.kind === 'safety_check' ? 'safety check' : s.kind;
  const L = [`<sub>${kind} · ${s.minutes} min</sub>`, '', `${s.text}`];
  if (s.when) L.push('', `<sub>Only when ${cond(s.when)}; if unknown: ${s.if_unknown}.</sub>`);
  if (s.generic_text) L.push('', `Generic text (fact unknown): ${s.generic_text}`);
  for (const d of s.details ?? []) L.push('', `> _When ${d.needs.join(', ')} is known:_ ${d.text}`);
  L.push(...helpLines(s));
  const tl = toolsLine(c, s.tools);
  if (tl) L.push('', tl);
  const scene = sceneLine(s);
  if (scene) L.push('', scene);
  if (s.animation) L.push('', `Animation: ${anim(s.animation)}`);
  const labels = [
    ...(s.sets ?? []).map((l: string) => `sets ${l}`),
    ...(s.clears ?? []).map((l: string) => `clears ${l}`),
    ...(s.forbidden_while ?? []).map((l: string) => `never while ${l}`),
  ];
  if (labels.length) L.push('', `<sub>State: ${labels.join(' · ')}</sub>`);
  if (s.buttons?.length) {
    L.push('');
    if (s.question) L.push(`**${s.question}**`, '');
    for (const b of s.buttons) {
      let res = b.text ?? '';
      if (b.block) res = `**BLOCK** (${s.question ? 'Next means it is fixed now' : 'Next stays disabled'}): ${b.block}`;
      if (b.exit) res = `${exitTag(b.exit.kind)}: ${b.exit.text}${b.exit.show_how_from ? ` · jump: \`${b.exit.show_how_from}\`` : ''}`;
      if (b.text && (b.block || b.exit)) res = `${b.text} ${res}`;
      L.push(`- [ ] **${b.label}** <sub>\`${b.id}\`${b.when ? `, only when ${cond(b.when)}` : ''}</sub> → ${res}`);
      for (const a of b.solution ?? []) L.push(`  - Show solution: ${anim(a)}`);
      if (b.skips?.length) L.push(`  - Skips: ${b.skips.map((x: string) => `\`${x}\``).join(', ')}`);
    }
    if (s.question) L.push('- [ ] **Next** (no answer) → the goal in the text is met');
  }
  L.push('');
  return L;
}

/** An inspection's full text; `result` says what each state does in this flow. */
function inspectionCard(c: Content, d: any, result: (st: any) => string): string[] {
  const L = [`<sub>inspection · ${d.minutes} min</sub>`, '', d.text];
  if (d.applies_when) L.push('', `<sub>Only when ${cond(d.applies_when)}.</sub>`);
  if (d.ride) L.push('', '<sub>Needs riding.</sub>');
  for (const x of d.details ?? []) L.push('', `> _When ${x.needs.join(', ')} is known:_ ${x.text}`);
  L.push(...helpLines(d));
  const tl = toolsLine(c, d.tools);
  if (tl) L.push('', tl);
  const scene = sceneLine(d);
  if (scene) L.push('', scene);
  if (d.animation) L.push('', `Animation: ${anim(d.animation)}`);
  L.push('');
  if (d.question) L.push(`**${d.question}**${d.default ? ` <sub>In tutorials "${d.states.find((s: any) => s.id === d.default)?.label}" has no button; Next means it.</sub>` : ''}`, '');
  for (const st of d.states) L.push(`- [ ] **${st.label}** <sub>\`${st.id}\`</sub> — ${st.meaning} ${result(st)}`);
  L.push('');
  return L;
}

/** A question the flow asks: its text, help, answers, picture and 3D. */
function questionCard(f: any): string[] {
  const L = [`"${f.question.en}"${f.question.de ? ` / "${f.question.de}"` : ''}`, '', `<sub>Label on the bike sheet: ${tr(f.label)}</sub>`, ''];
  if (f.help) L.push(`Help behind "?": ${tr(f.help)}`, '');
  for (const [v, a] of Object.entries<any>(f.answers ?? {})) L.push(`- \`${v}\`: ${tr(a)}`);
  L.push(f.allow_unknown === false ? '- <sub>No "I\'ll check later": the user picks one of the answers (allow_unknown: false).</sub>' : '- I\'ll check later (unknown)');
  if (f.question.picture) L.push('', `<sub>Picture set: ${f.question.picture}</sub>`);
  // Optional 3D (owner, 2026-11-27): asked with the 3D view, after the plain questions.
  const scene = sceneLine(f);
  if (scene || f.animation) L.push('', '<sub>Asked with the 3D view; a flow lists it after its plain questions.</sub>');
  if (scene) L.push('', scene);
  if (f.animation) L.push('', `Animation: ${anim(f.animation)}`);
  L.push('');
  return L;
}

/** A run choice with the options the job offers (`offered`; every option when undefined). */
function choiceCard(c: Content, ch: any, offered?: string[]): string[] {
  const L = [`"${ch.question}"`, ''];
  if (offered) L.push(`<sub>Options this job offers: ${offered.map((o) => `\`${o}\``).join(', ')}.</sub>`, '');
  for (const o of ch.options.filter((x: any) => !offered || offered.includes(x.id))) {
    L.push(`- **${o.label}** <sub>\`${o.id}\`${o.recommended ? ', recommended' : ''}${o.requires_tools?.length ? `, needs ${o.requires_tools.map((t: string) => toolName(c, t)).join(', ')}` : ''}</sub>`);
    if (o.note) L.push(`  - ${o.note}`);
    if (o.warning) L.push(`  - ⚠ ${o.warning}`);
  }
  L.push('');
  return L;
}

/** The facts phase and the run choices, each question and choice in full. */
function askedLines(c: Content, def: any): string[] {
  const L: string[] = [];
  for (const key of def.questions ?? []) {
    const f = c.facts.get(key)?.def;
    if (f?.question) L.push(`### Question \`${key}\``, '', ...questionCard(f));
  }
  for (const id of def.choices ?? []) {
    const ch = c.choices.get(id)?.def;
    if (ch) L.push(`### Run choice \`${id}\``, '', ...choiceCard(c, ch, def.offers?.[id]));
  }
  return L;
}

/** The definitions a flow shows, for its hash: cards, questions, choices, and the tool and job names they print. */
function shown(c: Content, def: any, steps: Iterable<string>, inspections: Iterable<string>) {
  const cards = [...[...steps].map((id) => c.steps.get(id)?.def), ...[...inspections].map((id) => c.inspections.get(id)?.def)];
  const tools = new Set<string>();
  const sets = new Set<string>();
  const jobs = new Set<string>();
  for (const d of cards) {
    for (const t of [...(d?.tools?.required ?? []), ...(d?.tools?.helpful ?? [])]) tools.add(typeof t === 'string' ? t : t.id);
    for (const s of d?.tools?.one_of ?? []) sets.add(s);
  }
  const diagnoses = new Set<string>();
  const leads = [...[...(def.checks ?? []), ...(def.inspections ?? [])].flatMap((it: any) => Object.values<any>(it.leads_to ?? {})), ...(def.all_fine ? [def.all_fine.leads_to] : [])];
  for (const l of leads) {
    if (l.job) jobs.add(l.job);
    if (l.diagnosis) diagnoses.add(l.diagnosis);
  }
  for (const id of def.choices ?? []) for (const o of c.choices.get(id)?.def.options ?? []) for (const t of o.requires_tools ?? []) tools.add(t);
  return {
    cards,
    questions: (def.questions ?? []).map((k: string) => c.facts.get(k)?.def),
    choices: (def.choices ?? []).map((id: string) => c.choices.get(id)?.def),
    tools: [...tools].sort().map((id) => [id, toolName(c, id)]),
    toolSets: [...sets].sort().map((id) => [id, c.toolSets.get(id)?.def.name]),
    jobs: [...jobs].sort().map((id) => [id, c.jobs.get(id)?.def.title]),
    ...(diagnoses.size ? { diagnoses: [...diagnoses].sort().map((id) => [id, c.diagnoses.get(id)?.def.symptom]) } : {}),
  };
}

function itemTitle(c: Content, kind: 'step' | 'inspect', id: string): string {
  const def = kind === 'step' ? c.steps.get(id)?.def : c.inspections.get(id)?.def;
  return `${def?.title ?? id} · \`${id}\``;
}

function buttonsSummary(s: any): string {
  return (s.buttons ?? [])
    .map((b: any) => {
      const marks = [b.block ? 'BLOCK' : '', b.exit ? `EXIT ${b.exit.kind}${b.exit.show_how_from ? ` → jump to \`${b.exit.show_how_from}\`` : ''}` : '', b.skips ? `skips ${b.skips.join(', ')}` : '', b.when ? `only when ${cond(b.when)}` : '']
        .filter(Boolean)
        .join(', ');
      return `\`${b.id}\`${marks ? ` (${marks})` : ''}`;
    })
    .join(' · ');
}

/** The bikes a job covers, and the not-covered texts for the others (the covers in its job file). */
function coverageLines(c: Content, jobId: string, via?: string): string[] {
  const cv = c.jobs.get(jobId)?.def.covers;
  if (!cv) return [];
  const L = ['## Bikes covered', '', `${via ? `${via} ` : ''}From job \`${jobId}\` (content/jobs/${jobId}.yaml). Covers bikes where ${cond(cv.when)}. Any other bike ends at the first match:`, ''];
  for (const nc of cv.not_covered) L.push(`- when ${cond(nc.when)} → ${exitTag('not_covered')}: "${nc.text}"`);
  L.push('');
  return L;
}

/** The author's order of the facts phase (owner, 2026-11-27). */
function questionsLine(order: string[] | undefined): string {
  const list = (order ?? []).map((k) => `\`${k}\``).join(', ') || 'none';
  return `- Questions, in this order, each only when not yet known and a path ahead reads it: ${list}`;
}

// ---------------------------------------------------------------- reached by, links, test bikes

/** Under a card: the profile journeys that show it and its card link, for each card id the item becomes. */
function footer(flow: string, ids: string[], x: FlowExtras): string[] {
  const L: string[] = [];
  for (const id of ids) {
    const name = ids.length > 1 ? `\`${id}\`: ` : '';
    const by = x.reached.get(`${flow}/${id}`) ?? [];
    L.push(`<sub>${name}Reached by: ${by.length ? by.map((j) => `\`${j}\``).join(', ') : 'no profile journey'}</sub>`, '');
    const l = x.variants?.links.get(id);
    if (!l) {
      L.push(`<sub>${name}No test bike reaches this card.</sub>`, '');
      continue;
    }
    const via = Object.entries(l.via).map(([card, b]) => `\`${b}\` at \`${card}\``).join(', ');
    L.push(`<sub>${name}[Open in the app](${encodeCardLink(DEV_URL, { flow, card: id, variant: l.variant, via: l.via })}) · test bike \`${l.variant}\`${via ? `, tapping ${via}` : ''}</sub>`, '');
  }
  return L;
}

/** The card ids a content id becomes on the walks: itself, or its positions (`remove-<pos>-wheel` -> `remove-rear-wheel`). */
function cardIds(flow: string, id: string, x: FlowExtras): string[] {
  const known = new Set([...(x.variants?.links.keys() ?? []), ...[...x.reached.keys()].filter((k) => k.startsWith(`${flow}/`)).map((k) => k.slice(flow.length + 1))]);
  const ids = [...known].filter((k) => k !== id && posify(k) === id).sort();
  return ids.length ? ids : [id];
}

/** The test bikes the flow's variants come from: where each default walk ends, and those it does not cover. */
function testBikes(x: FlowExtras): string[] {
  const v = x.variants;
  if (!v) return [];
  const L = ['## Test bikes', '', 'The variants of this flow (dev server bundle; card links and the review grid use them). Each walks with default taps: the first good answer on a card that needs one.', ''];
  for (const s of v.set.variants) L.push(`- \`${s.id}\`: ${v.walks.get(s.id)!.ending}`);
  for (const d of v.dropped) L.push(`- \`${d.id}\`: shows no card (${d.ending})`);
  L.push('');
  return L;
}

// ---------------------------------------------------------------- tutorial

export function tutorialFile(c: Content, flow: TutorialFlow, x: FlowExtras): FlowRender {
  const t = flow.entry;
  const def = t.def;
  const L: string[] = [];
  const used = { steps: new Set<string>(), inspections: new Set<string>(), procedures: new Set<string>() };
  /** where each card was first written in full */
  const first = new Map<string, string>();

  const silent = new Set<string>();
  for (const e of [...flow.paths.map((p) => p.combo), ...flow.exits.map((e) => e.combo)]) for (const k of e.silent ?? []) silent.add(k);
  L.push('## Before the first step', '');
  L.push(questionsLine(def.questions));
  if (silent.size) L.push(`- Read from the bike's data, never asked: ${[...silent].map((k) => `\`${k}\``).join(', ')}`);
  L.push(`- Run choices: ${(def.choices ?? []).map((k: string) => `\`${k}\``).join(', ') || 'none'}`, `- Difficulty ${def.difficulty}`, '');
  L.push(...askedLines(c, def));

  L.push(...coverageLines(c, def.job));

  L.push('## Branches', '', 'Evaluated top to bottom; the first match wins.', '');
  // One case per way of the job file's flow.
  for (const cs of def.cases) L.push(`- when ${cs.when ? cond(cs.when) : 'always'} → case \`${cs.way}\``);
  L.push('');

  const outcomeOf = (o: any): string =>
    o === 'continue' || o === undefined ? 'continue' : o.block ? `**BLOCK**: "${o.block}"` : `${exitTag(o.exit.kind)}: "${o.exit.text}"${o.exit.show_how_from ? ` · jump to \`${o.exit.show_how_from}\`` : ''}`;
  const outcomeLines = (it: any): string[] => Object.entries<any>(it.outcomes ?? {}).map(([state, o]) => `   - \`${state}\` → ${outcomeOf(o)}`);

  /** A step's full card the first time, else a pointer to it. */
  const stepBody = (id: string, where: string): string[] => {
    used.steps.add(id);
    const s = c.steps.get(id)?.def;
    if (first.has(id)) {
      const L2 = [`<sub>Card text: in ${first.get(id)} above.</sub>`, ''];
      if (s?.buttons?.some((b: any) => b.block || b.exit || b.skips)) L2.push(`- buttons: ${buttonsSummary(s)}`, '');
      return L2;
    }
    first.set(id, where);
    return [...stepCard(c, s ?? {}), ...footer(flow.id, cardIds(flow.id, id, x), x)];
  };
  /** The steps of a procedure's implementations, nested procedures included. */
  const procSteps = (id: string, out: string[] = []): string[] => {
    used.procedures.add(id);
    for (const impl of c.procedures.get(id)?.def.implementations ?? []) {
      for (const s of impl.steps) {
        if (typeof s === 'string') out.push(s);
        else if (s.procedure) procSteps(s.procedure, out);
      }
    }
    return out;
  };

  for (const [name, cf] of t.cases) {
    const where = `case \`${name}\``;
    const paths = flow.paths.filter((p) => p.run.caseLabel === name);
    const complete = paths.filter((p) => p.variant.ending === 'complete' && !p.variant.skip);
    const choices = [...new Set(complete.map((p) => p.combo.asked.filter((k) => k.startsWith('choice.')).map((k) => String(p.combo.assign[k])).join(', ')))].filter(Boolean);
    L.push(`## Case \`${name}\`${choices.length ? ` (${choices.join(' · ')})` : ''}`, '');
    const times = complete.map((p) => `${p.minutes} min${p.combo.asked.some((k) => k.startsWith('choice.')) ? ` (${p.combo.asked.filter((k) => k.startsWith('choice.')).map((k) => p.combo.assign[k]).join(', ')})` : ''}`);
    L.push(`Time of the complete path: ${[...new Set(times)].join(', ') || '-'}`, '');
    // what is apart before each case item, over all complete paths of this case
    const apartAt = (list: string, i: number): string => {
      const sets = new Set<string>();
      for (const p of complete) {
        const idx = p.variant.items.findIndex((it) => it.src.file === cf && it.src.path[0] === list && it.src.path[1] === i);
        if (idx >= 0) sets.add(p.before[idx].size ? [...p.before[idx]].join(' + ') : 'nothing');
      }
      return [...sets].join(' / ') || '?';
    };
    let n = 1;
    for (const list of ['sequence', 'finish'] as const) {
      const items: any[] = cf.data[list] ?? [];
      if (!items.length) continue;
      if (list === 'finish') L.push('**Finish** (good path only; skipped after an exit):', '');
      items.forEach((it, i) => {
        const apart = `<sub>apart: ${apartAt(list, i)}</sub>`;
        if (it.step) {
          const s = c.steps.get(it.step)?.def;
          const kind = s?.kind === 'safety_check' ? 'safety check' : s?.kind;
          const extra = [s?.when ? `only when ${cond(s.when)}` : '', ...(s?.sets ?? []).map((l: string) => `+${l}`), ...(s?.clears ?? []).map((l: string) => `−${l}`)].filter(Boolean).join(', ');
          L.push(`### ${n++}. ${itemTitle(c, 'step', it.step)} · ${kind}${extra ? ` · ${extra}` : ''} ${apart}`, '', ...stepBody(it.step, where));
        } else if (it.procedure) {
          const p = c.procedures.get(it.procedure)?.def;
          L.push(`### ${n++}. procedure \`${it.procedure}\` ${apart}`, '');
          for (const impl of p?.implementations ?? []) {
            const steps = impl.steps.map((s: any) => {
              if (typeof s === 'string') {
                const sd = c.steps.get(s)?.def;
                const marks = [...(sd?.sets ?? []).map((l: string) => `+${l}`), ...(sd?.clears ?? []).map((l: string) => `−${l}`)].join(', ');
                return `${itemTitle(c, 'step', s)}${marks ? ` (${marks})` : ''}`;
              }
              if (s.procedure) return `procedure \`${s.procedure}\``;
              return `${exitTag(s.exit.kind)}: "${s.exit.text}"`;
            });
            L.push(`- when ${cond(impl.when)}: ${steps.join(' → ') || 'nothing'}`);
          }
          L.push('');
          for (const s of [...new Set(procSteps(it.procedure))]) L.push(`#### ${itemTitle(c, 'step', s)}`, '', ...stepBody(s, where));
        } else if (it.inspect) {
          used.inspections.add(it.inspect);
          L.push(`### ${n++}. ${itemTitle(c, 'inspect', it.inspect)} · inspection ${apart}`, '');
          if (first.has(it.inspect)) L.push(`<sub>Card text: in ${first.get(it.inspect)} above.</sub>`, '', ...outcomeLines(it), '');
          else {
            first.set(it.inspect, where);
            const d = c.inspections.get(it.inspect)?.def ?? { states: [] };
            L.push(...inspectionCard(c, d, (st) => `→ ${outcomeOf(it.outcomes?.[st.id])}`), ...footer(flow.id, cardIds(flow.id, it.inspect, x), x));
          }
        }
      });
    }
    // Exits with a jump: where they land and what that path does
    const jumps = paths.filter((p) => p.variant.ending === 'jump');
    if (jumps.length) {
      L.push('Jump-ahead paths:', '');
      for (const p of jumps) {
        const all = combined(p.run);
        const sp = p.variant.stop!;
        L.push(`- \`${p.id}\`: exit at \`${all[sp.index].id}\` with ${[...p.before[sp.index]].join(' + ')} → jumps to \`${all[p.variant.jumpIndex!].id}\`, ends with ${p.final.size ? `**${[...p.final].join(', ')} still set**` : 'nothing apart'} and the shop summary`);
      }
      L.push('');
    }
  }

  // Exits before the first step, from the expansion
  if (flow.exits.length) {
    L.push('## Exits before the first step', '');
    for (const e of flow.exits) {
      const facts = [...e.combo.asked, ...(e.combo.silent ?? [])].map((k) => `${k} = ${(e.combo.alt?.[k] ?? [e.combo.assign[k]]).join(' or ')}`).join(', ');
      L.push(`- ${facts || 'any bike'} → ${exitTag(e.exit.kind)}`);
    }
    L.push('');
  }
  L.push(...testBikes(x));

  const structure = {
    tutorial: def,
    cases: [...t.cases.entries()].map(([k, f]) => [k, f.data]),
    procedures: [...used.procedures].map((id) => c.procedures.get(id)?.def),
    states: [...c.states.values()].map((s) => ({ id: s.def.id, safety_checks: s.def.safety_checks })),
    covers: c.jobs.get(def.job)?.def.covers,
    shown: shown(c, def, used.steps, used.inspections),
  };
  return { lines: L, structure };
}

// ---------------------------------------------------------------- diagnosis and routine check

export function diagnosisFile(c: Content, d: any, x: FlowExtras): FlowRender {
  const L = [`Symptom: "${d.symptom}"`, '', questionsLine(d.questions), '', ...askedLines(c, d)];
  if (d.covers_like) L.push(...coverageLines(c, d.covers_like, 'The same bikes as the job (covers_like).'));
  L.push('## Checks', '', 'In order. The first state that leads to a job ends the diagnosis.', '');
  d.checks.forEach((ch: any, i: number) => {
    const insp = c.inspections.get(ch.inspect)?.def ?? { states: [] };
    L.push(`### ${i + 1}. ${itemTitle(c, 'inspect', ch.inspect)}`, '');
    const res = (st: any) => {
      const lead = ch.leads_to?.[st.id];
      return lead ? `→ job ${leadName(c, lead)} (${lead.urgency})` : '→ next check';
    };
    L.push(...inspectionCard(c, insp, res), ...footer(d.id, cardIds(d.id, ch.inspect, x), x));
  });
  L.push('## All fine', '', d.all_fine.text, '', `→ to-do ${leadName(c, d.all_fine.leads_to)} (${d.all_fine.leads_to.urgency})`, '', ...testBikes(x));
  const structure = { diagnosis: d, covers: d.covers_like ? c.jobs.get(d.covers_like)?.def.covers : undefined, shown: shown(c, d, [], d.checks.map((ch: any) => ch.inspect)) };
  return { lines: L, structure };
}

export function checkFile(c: Content, ch: any, x: FlowExtras): FlowRender {
  const L = [questionsLine(ch.questions), '', ...askedLines(c, ch), '## Checks', '', 'Every state that leads to a job or a diagnosis becomes a to-do item. Inspections that do not apply to the bike are skipped.', ''];
  ch.inspections.forEach((it: any, i: number) => {
    const insp = c.inspections.get(it.inspect)?.def ?? { states: [] };
    L.push(`### ${i + 1}. ${itemTitle(c, 'inspect', it.inspect)}${it.pos ? ` (${it.pos.join(', ')})` : ''}`, '');
    const res = (st: any) => {
      const lead = it.leads_to?.[st.id];
      return lead ? `→ to-do ${leadName(c, lead)} (${lead.urgency})` : '→ ok';
    };
    const ids = it.pos ? it.pos.map((p: string) => `${it.inspect}.${p}`) : [it.inspect];
    L.push(...inspectionCard(c, insp, res), ...footer(ch.id, ids, x));
  });
  L.push(...testBikes(x));
  return { lines: L, structure: { check: ch, shown: shown(c, ch, [], ch.inspections.map((it: any) => it.inspect)) } };
}
