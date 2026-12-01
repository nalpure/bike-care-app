// Profile journeys: each test bike's journeys walked step by step through core (`core/walk.ts`), the
// profile rules raised from the walks, and reviews/journeys/<profile>.md rendered from them.
//
// What the owner sees, taps and reaches, the ending and the time come from the walk, so the file shows
// what the app does. The definitions shown on each card (texts, every button and where it leads) come
// from the content. A diff in these committed files after a change to core is a change for the user.

import type { Content as CoreContent } from '../../core/content.js';
import { UNKNOWN, type Value } from '../../core/conditions.js';
import type { Screen } from '../../core/journey.js';
import { fromProfile, walk, type Walk, type WalkStep } from '../../core/walk.js';
import type { Content, Entry } from './content.js';
import { leadsOf, type Lead } from '../../core/resolve.js';
import { combined, resolveDiagnosis, resolveTutorial, type PathItem, type Reader } from './expand.js';
import { tutorialTimeRange } from './flows.js';
import type { Issues } from './issues.js';
import {
  choiceBlock, exitScreen, factLine, NOTICE, priceText, questionLine, renderCard, renderDiagnosisCheck, renderJobScreen, toolName, toolTiers, type Known,
} from './render.js';
import { lineAt } from './yamlfile.js';

export interface JourneyResult {
  profile: string;
  journey: string;
  title: string;
  ending: string;
  minutes: number;
  questions: number;
  /** the cards its walk shows, as `<flow>/<card>`, each once */
  cards: string[];
  /** this journey on its own, for its review hash */
  markdown: string;
}

/** Walks every journey of a profile, raises the profile rules and renders the profile's review file. */
export function runProfile(c: Content, core: CoreContent, p: Entry, issues: Issues): { markdown: string; results: JourneyResult[] } {
  const prof = p.def;
  const L: string[] = [`# Profile: ${prof.name}`, '', `> ${NOTICE}`, ''];
  if (prof.description) L.push(prof.description, '');
  L.push(...bikeTable(c, prof));
  const results: JourneyResult[] = [];
  prof.journeys.forEach((j: any, ji: number) => {
    const { variant, start, taps } = fromProfile(prof, j);
    const w = walk(core, variant, start, taps);
    profileRules(c, p, j, ji, w, issues);
    const r = new Render(c, prof, j, w);
    const md = r.journey(ji);
    L.push(...md);
    const cards = [...new Set(w.steps.flatMap((s) => (s.screen.kind === 'card' ? [`${s.screen.card.flow}/${s.screen.card.id}`] : [])))];
    results.push({ profile: prof.id, journey: j.id, title: j.title, ending: w.ending, minutes: w.journey.minutes, questions: r.asked.length, cards, markdown: md.join('\n') });
  });
  return { markdown: L.join('\n'), results };
}

// ---------------------------------------------------------------- rules

/** The profile rules a walk shows: what the owner had no answer for (`missing`), a job done without a guide, entries never read. */
function profileRules(c: Content, p: Entry, j: any, ji: number, w: Walk, issues: Issues): void {
  const id = `profile ${p.def.id} / journey ${j.id}`;
  const at = (...path: (string | number)[]) => lineAt(p.file, [...p.path, 'journeys', ji, ...path]);
  const error = (rule: string, msg: string, ...path: (string | number)[]) => issues.error(p.file.rel, id, rule, msg, at(...path));
  const m = w.missing;
  const last = w.steps[w.steps.length - 1]?.screen;
  const card = last?.kind === 'card' ? last.card : undefined;
  if (m) {
    switch (m.kind) {
      case 'answer':
        error('profile-missing-answer', `The journey asks "${m.key}", but the profile has neither a fact nor an answer for it. Add it to answers (use unknown for "I'll check later").`, 'start');
        break;
      case 'params':
        error('profile-missing-answer', `The journey asks which ${m.key}, but the journey has no params.${m.key}.`, 'params');
        break;
      case 'sees':
        if (card?.flowKind === 'routine') error('profile-missing-sees', `The routine check reaches "${m.key}", but the journey has no sees.${m.key}.`, 'sees');
        else error('profile-missing-sees', `The diagnosis reaches inspection "${m.key}", but the journey has no sees.${m.key}.`, 'sees');
        break;
      case 'tutorial_sees':
        if (card?.itemKind === 'inspect') error('profile-missing-sees', `The tutorial reaches inspection "${m.key}", but the journey has no tutorial_sees.${m.key}.`, 'tutorial_sees');
        else error('profile-missing-sees', `The tutorial reaches step "${m.key}", which can block or exit, but the journey has no tutorial_sees.${m.key} (the id of the button the owner taps).`, 'tutorial_sees');
        break;
      case 'button': {
        const which = card?.flowKind === 'tutorial' ? 'tutorial_sees' : 'sees';
        error('unknown-button', `Step ${m.key} shows no button with id "${j[which]?.[m.key]}" on this path.`, which, m.key);
        break;
      }
      case 'choice':
        error('profile-missing-choice', `The journey reaches the run choice "${m.key}", but the journey has no choices.${m.key}.`, 'choices');
        break;
      case 'job_choice':
        error('profile-missing-job-choice', `The journey reaches the job screen for ${m.key}, but has no job_choice (diy or shop).`, 'job_choice');
        break;
      case 'after_stop':
        error('profile-missing-after-stop', `The journey reaches a stop with a jump button at "${m.key}", but has no after_stop (show_how or find_shop).`, 'after_stop');
        break;
      default:
        // block, closed, too-long: no profile can cause these (block-needs-fix rules out a block without a way
        // on), so the app itself cannot finish the journey: a bug in core, not in the content.
        throw new Error(`${id}: the app cannot finish this journey (${m.message}); a bug in core/journey.ts or core/walk.ts`);
    }
  }
  // The tutorial whose run choices come next: the start's, or the one behind the last job screen.
  let tut: string | undefined = j.start.tutorial;
  for (const s of w.steps) {
    if (s.screen.kind === 'job' && !s.screen.diy && j.job_choice === 'diy') {
      error('profile-job-choice', `Job ${s.screen.job.id} has no tutorial, so the owner can only choose the shop.`, 'job_choice');
    }
    if (s.screen.kind === 'job') tut = s.screen.job.tutorial;
    for (const [name, ch, opt] of s.actions as Array<[string, string, string]>) {
      const offers = name === 'choose' && tut ? c.tutorials.get(tut)?.def.offers?.[ch] : undefined;
      if (offers && !offers.includes(opt)) error('choice-not-offered', `Job ${tut} offers ${ch}: ${offers.join(', ')}, not "${opt}".`, 'choices', ch);
    }
  }
  if (m) return;
  for (const which of ['sees', 'tutorial_sees'] as const) {
    for (const k of Object.keys(j[which] ?? {})) {
      if (!w.used[which].includes(k)) issues.warn(p.file.rel, id, 'profile-unused-entry', `${which}.${k} is never reached on this journey.`, at(which, k));
    }
  }
}

// ---------------------------------------------------------------- rendering

function bikeTable(c: Content, p: any): string[] {
  const facts = Object.entries<Value>(p.facts ?? {}).map(([k, v]) => factLine(c, k, v)).join('<br>') || 'nothing known';
  const answers = Object.entries<Value>(p.answers ?? {}).map(([k, v]) => factLine(c, k, v)).join('<br>') || 'none';
  const tools = (p.tools ?? []).map((t: string) => toolName(c, t)).join('<br>') || 'none';
  return ['| | |', '| --- | --- |', `| Known before the first flow | ${facts} |`, `| Answers when asked | ${answers} |`, `| Tools with them | ${tools} |`, ''];
}

function notCovered(message: string): string[] {
  return [`**Not covered yet:** ${message}`, '', 'Buttons: [Find a shop] [Ask the assistant]', ''];
}

/** The ids of the taps on a step, in order (a block card holds the tries). */
function tapsOf(s: WalkStep): string[] {
  return s.actions.filter((a) => a[0] === 'tap').map((a) => String(a[1]));
}

/** One journey rendered from its walk: a cursor over the steps, section by section. */
class Render {
  L: string[] = [];
  /** what is known about the bike, in the order it became known */
  known = new Map<string, Value>();
  asked: Array<{ stage: string; key: string; value: Value }> = [];
  /** findings that led to a job, for the shop summary */
  findings: string[] = [];
  /** inspection answers of this sitting (inspection id -> state) */
  session = new Map<string, string>();
  i = 0;

  constructor(
    private c: Content,
    private prof: any,
    private j: any,
    private w: Walk,
  ) {
    for (const [k, v] of Object.entries<Value>(prof.facts ?? {})) this.known.set(k, v);
  }

  knownFn: Known = (k) => {
    const v = this.known.get(k);
    return v === undefined || v === UNKNOWN ? undefined : v;
  };

  get step(): WalkStep | undefined {
    return this.w.steps[this.i];
  }

  now(): Screen | undefined {
    return this.step?.screen;
  }

  /** The phase intros the last `questions` call passed (`facts`, `main`). */
  intros: string[] = [];

  /**
   * Reads the questions of a flow's facts phase (and screens the review does not show, the phase intros among them)
   * up to the next screen it does show.
   */
  questions(stage: string): string[] {
    this.intros = [];
    for (let s = this.step; s && ['question', 'tool-question', 'position', 'keep', 'intro'].includes(s.screen.kind); s = this.step) {
      if (s.screen.kind === 'intro') this.intros.push(s.screen.phase);
      for (const [name, key, value] of s.actions as Array<[string, string, Value]>) {
        if (name !== 'answerFact') continue;
        this.known.set(key, value);
        this.asked.push({ stage, key, value });
      }
      this.i++;
    }
    const qs = this.asked.filter((a) => a.stage === stage);
    if (!qs.length) return [];
    const intro = this.intros.includes('facts') ? ['An intro screen comes first: questions about the bike.', ''] : [];
    return [...intro, ...qs.map((a, n) => `${n + 1}. ${questionLine(this.c, a.key, a.value)}`), ''];
  }

  /** The line for the main phase's intro screen, when the last `questions` call (or the tutorial's holding) passed one. */
  mainIntro(what: string): string[] {
    return this.intros.includes('main') ? [`An intro screen comes first: ${what}.`, ''] : [];
  }

  /** A reader of what is known, for the definitions on the cards (the walk already decided the path). */
  reader(choices: Record<string, string> = {}): Reader {
    const look = (key: string): Value => {
      if (key.startsWith('choice.')) return choices[key.slice(7)] ?? UNKNOWN;
      if (key.startsWith('tool.')) return this.hasTool(key.slice(5), choices);
      return this.known.get(key) ?? UNKNOWN;
    };
    return { ask: look, branch: look, peek: look };
  }

  hasTool(tool: string, choices: Record<string, string>): boolean {
    if ((this.prof.tools ?? []).includes(tool)) return true;
    for (const [ch, opt] of Object.entries(choices)) {
      const o = this.c.choices.get(ch)?.def.options.find((x: any) => x.id === opt);
      if (o?.requires_tools?.includes(tool)) return true;
    }
    return false;
  }

  shopSummary(jobId: string, extra: string[] = []): string[] {
    const job = this.c.jobs.get(jobId)?.def;
    const bike = [...this.known.entries()].filter(([, v]) => v !== UNKNOWN).map(([k, v]) => factLine(this.c, k, v)).join('; ') || 'nothing known';
    return [
      '**Shop summary** (to show or tell the mechanic):',
      '',
      `- Bike: ${this.prof.name}. ${bike}`,
      `- Job: ${job?.title ?? jobId}`,
      `- Tell the mechanic: "${job?.shop.tell ?? ''}"`,
      ...this.findings,
      ...extra,
      `- Price: ${priceText(job)}`,
      '',
    ];
  }

  journey(ji: number): string[] {
    const j = this.j;
    this.L.push(`## Journey ${ji + 1}: ${j.title}`, '', `<sub>journey id \`${j.id}\`</sub>`, '');
    if (j.start.diagnosis) this.diagnosis(this.c.diagnoses.get(j.start.diagnosis)!);
    else if (j.start.tutorial) this.tutorial(j.start.tutorial);
    else if (j.start.check) this.routine(j.start.check);
    this.L.push(`**Journey ends:** ${this.w.ending}. **Time:** ${this.w.journey.minutes} min. **Questions asked:** ${this.asked.length}.`, '', '---', '');
    return this.L;
  }

  // -------------------------------------------------------------- diagnosis

  diagnosis(d: Entry): void {
    const L = this.L;
    const params = this.j.params ?? {};
    const qs = this.questions('diagnosis');
    L.push(`### Symptom: "${d.def.symptom}"`, '');
    L.push(qs.length ? 'Questions the app asks first:' : 'No questions: the app already knows what it needs.', '', ...qs);
    const first = this.now();
    if (first?.kind === 'not-covered') {
      L.push(...notCovered(first.message));
      return;
    }
    if (first?.kind !== 'card') return;
    const run = resolveDiagnosis(this.c, d, this.reader(), params);
    L.push('#### Checks', '', ...this.mainIntro('the checks'));
    let n = 1;
    let hit: Lead | null = null;
    let at = -1;
    for (let s = this.now(); s?.kind === 'card' && s.card.flowKind === 'diagnosis'; s = this.now()) {
      at = run.checks.findIndex((x) => x.id === s.card.id);
      const ch = run.checks[at];
      const state = tapsOf(this.step!)[0];
      this.i++;
      if (state === undefined) return;
      L.push(...renderDiagnosisCheck(this.c, ch, n++, state, this.knownFn, false, 'diagnosis', 5));
      this.session.set(ch.id, state);
      hit = ch.hits[state] ?? null;
      if (hit) {
        const st = ch.def.states.find((x: any) => x.id === state);
        this.findings.push(`- Found: ${st.label} (\`${ch.id}\`: ${state})`);
        L.push(`Finding stored on the bike: \`${ch.id}\` = ${state}.`, '');
        break;
      }
    }
    while (this.now()?.kind === 'keep') this.i++;
    const s = this.now();
    if (s?.kind !== 'job') return;
    if (!hit) L.push('No check found a cause.', '');
    const remaining = hit ? run.checks.slice(at + 1).filter((x) => !x.skipped) : [];
    const urgency = s.urgency;
    L.push(...renderJobScreen(this.c, s.job.id, urgency, s.diy?.minutes ?? null, 3));
    const action = this.step!.actions[0]?.[0];
    this.i++;
    if (!action) return;
    const diy = action === 'jobDiy';
    L.push(`The owner chooses: **${diy ? 'Do it myself' : 'Take it to a shop'}**.`, '');
    const rest = remaining.map((x) => `\`${x.id}\``).join(', ');
    if (!diy) {
      L.push(...this.shopSummary(s.job.id));
      if (remaining.length && urgency !== 'do_not_ride') L.push(`Afterwards, "Did it fix it?" If not, the diagnosis continues with ${rest}.`, '');
      return;
    }
    const ending = this.tutorial(this.c.jobs.get(s.job.id)!.def.tutorial);
    if (ending === 'complete' && remaining.length) L.push(`"Did it fix it?" If not, the diagnosis continues with ${rest}.`, '');
  }

  // -------------------------------------------------------------- tutorial

  tutorial(id: string): 'complete' | 'other' {
    const L = this.L;
    const t = this.c.tutorials.get(id)!;
    const def = t.def;
    const params = this.j.params ?? {};
    const qs = this.questions('tutorial');
    L.push(`### Tutorial: ${this.c.jobs.get(def.job)?.def.title ?? def.id}`, '');
    L.push('#### Before you start', '');
    L.push(qs.length ? 'Questions:' : 'No questions: everything needed is already known.', '', ...qs);
    const first = this.now();
    if (first?.kind === 'not-covered') {
      L.push(...notCovered(first.message));
      return 'other';
    }
    if (first?.kind === 'exit') {
      L.push(...exitScreen(first.exitKind, first.message, false));
      if (first.exitKind === 'shop_only') L.push(...this.shopSummary(def.job));
      return 'other';
    }
    // tools and parts, then the run choices (holding), then the main phase's intro
    const tools = this.now();
    if (tools?.kind !== 'tools') return 'other';
    const ticked = new Set(tools.ticked);
    for (const [name, tool] of this.step!.actions as Array<[string, string]>) if (name === 'toggleTool') ticked.has(tool) ? ticked.delete(tool) : ticked.add(tool);
    this.i++;
    const mark = (x: string) => (ticked.has(x) ? ' ✓' : '');
    L.push(`Tools and parts. ${toolTiers(this.c, { required: tools.required, one_of: tools.oneOf, helpful: tools.helpful }, mark)}. (✓ = ticked)`, '');
    if (tools.parts.length) L.push(`Parts: ${tools.parts.map((p: any) => p.name ?? p.id).join('; ')}.`, '');
    const choices: Record<string, string> = {};
    const shown = new Map<string, string[]>();
    this.intros = [];
    for (let s = this.step; s && ['choice', 'tool-question', 'keep', 'intro'].includes(s.screen.kind); s = this.step) {
      if (s.screen.kind === 'choice') shown.set(s.screen.choice.id, s.screen.choice.options.map((o: any) => o.id));
      if (s.screen.kind === 'intro') this.intros.push(s.screen.phase);
      for (const [name, ch, opt] of s.actions as Array<[string, string, string]>) if (name === 'choose') choices[ch] = opt;
      this.i++;
    }
    for (const ch of def.choices ?? []) {
      const by = tools.holdBy.find((h) => h.choice === ch && ticked.has(h.tool));
      if (by) {
        choices[ch] = by.option;
        L.push(`**${this.c.choices.get(ch)?.def.question}** Not asked: ${toolName(this.c, by.tool)} is ticked, so "${by.label}".${by.warning ? ` ⚠ ${by.warning}` : ''}`, '');
      } else if (shown.has(ch)) L.push(...choiceBlock(this.c, ch, choices[ch], shown.get(ch)));
      else L.push(`**${this.c.choices.get(ch)?.def.question}** Not asked: the steps for this bike do not depend on it.`, '');
    }
    L.push(...this.mainIntro('the steps'));
    const time = tutorialTimeRange(this.c, t, Object.fromEntries(this.known), params);
    L.push(`Time shown for this bike: ${time ?? '?'} (depends on how the bike is held).`, '');

    L.push('#### Steps', '');
    const run = resolveTutorial(this.c, t, this.reader(choices), params);
    const all = combined(run);
    let minutes = 0;
    let n = 1;
    let last = -1;
    let finishShown = false;
    let jumped = false;
    /** the index of the card whose stop the owner left with "Show me how to put it back" */
    let jumpFrom = -2;
    let stopFound = '';
    let labels = new Set<string>();
    let workStarted = false;
    const skipIds = new Map<string, string>();
    /** The items the app passed without a card, from `last` up to `to` (not included). */
    const passed = (to: number) => {
      for (let k = last + 1; k < to; k++) {
        const it = all[k];
        if (it.list === 'finish' && !finishShown) {
          if (jumped) return;
          L.push('##### Finish', '');
          finishShown = true;
        }
        if (skipIds.has(it.id)) L.push(`##### – ${it.def.title} · \`${it.id}\` · skipped: the owner answered "${skipIds.get(it.id)}" earlier`, '');
        else if (it.kind === 'inspect' && !workStarted && this.session.has(it.id)) {
          const label = it.def.states.find((s: any) => s.id === this.session.get(it.id))?.label ?? this.session.get(it.id);
          L.push(`##### – ${it.def.title} · \`${it.id}\` · not shown again: answered earlier in this session ("${label}")`, '');
        } else if (!jumped) L.push(`##### – ${it.def.title} · \`${it.id}\` · not shown in the app`, '');
      }
    };
    for (let s = this.now(); s?.kind === 'card' && s.card.flowKind === 'tutorial'; s = this.now()) {
      const card = s.card;
      const idx = all.findIndex((x, k) => k > last && x.id === card.id);
      const it: PathItem = all[idx];
      if (jumpFrom === last) {
        L.push(`The owner taps "Show me how to put it back". **Jumped ahead** in the same tutorial to \`${it.id}\`; ${idx - last - 1} step(s) skipped. The progress bar moves forward once.`, '');
      } else passed(idx);
      if (it.list === 'finish' && !finishShown) {
        L.push('##### Finish', '');
        finishShown = true;
      }
      last = idx;
      if (it.kind === 'step') workStarted = true;
      const tapped = tapsOf(this.step!);
      let chosen: string | undefined = card.chosen ?? tapped[0];
      if (chosen === undefined && it.kind === 'inspect' && it.def.default !== undefined) chosen = it.def.default;
      labels = new Set(card.stage.labels);
      L.push(...renderCard(this.c, it, { number: n++, known: this.knownFn, chosen, before: new Set(card.stage.labelsBefore), after: labels, level: 5, onPath: true }));
      minutes += it.def.minutes;
      if (it.kind === 'inspect' && chosen !== undefined) this.session.set(it.id, chosen);
      const b = it.kind === 'step' ? it.buttons.find((x: any) => x.id === chosen) : undefined;
      for (const id of b?.skips ?? []) skipIds.set(id, b.label);
      const outcome = it.kind === 'inspect' ? it.outcomes?.[chosen ?? ''] : b;
      this.i++;
      if (outcome && typeof outcome === 'object' && outcome.block) {
        // After the fix the walker taps the state that lets Next go on, if Next stays locked.
        const good = tapped.length > 1 ? card.buttons.find((x) => x.id === tapped[tapped.length - 1])?.label : undefined;
        if (good === undefined) {
          if (it.kind === 'inspect') this.session.set(it.id, it.def.default);
          L.push('The owner fixes it and taps Next (Next is never locked on a card with a question).', '');
        } else L.push(`Next stays disabled. After the fix, the owner taps "${good}" and goes on.`, '');
        continue;
      }
      const ex = this.now();
      if (ex?.kind !== 'exit') continue;
      // A stop: the exit screen, then the owner's choice on it
      const label = it.kind === 'inspect' ? it.def.states.find((x: any) => x.id === chosen)?.label : b?.label;
      const apart = ex.labels;
      L.push(...exitScreen(ex.exitKind, ex.message, ex.canJump));
      const action = this.step!.actions[0]?.[0];
      this.i++;
      if (!ex.canJump && ex.exitKind === 'not_needed' && !apart.length) {
        L.push('The repair is not needed. Nothing is left apart.', '');
        return 'other';
      }
      if (!ex.canJump) {
        L.push(...this.shopSummary(def.job, [`- Stopped at: \`${it.id}\`, "${chosen}"`, ...(apart.length ? [`- **Still set: ${apart.join(', ')}**`] : [])]));
        return 'other';
      }
      if (action !== 'exitShowHow') {
        if (this.j.after_stop === 'find_shop') {
          L.push('The owner taps "Find a shop".', '', ...this.shopSummary(def.job, [`- Stopped at: \`${it.id}\`, "${chosen}"`, `- **Still set: ${apart.join(', ')}**`]));
        }
        return 'other';
      }
      stopFound = `- Found during the tutorial: "${label}" (\`${it.id}\`)`;
      jumped = true;
      jumpFrom = idx;
    }
    const end = this.now();
    if (end?.kind === 'done') passed(all.length);
    const tutorialTime = `Tutorial time: ${minutes} min.`;
    if (jumped && end?.kind === 'shop') {
      L.push('#### End', '', ...this.shopSummary(def.job, [stopFound, `- Already done: tutorial \`${def.id}\` up to the stop; the bike is back on its wheels`]), tutorialTime, '');
      return 'other';
    }
    if (end?.kind !== 'done') return 'other';
    L.push('#### End', '', `Done. Nothing is left apart.${labels.size ? ` **Still set: ${[...labels].join(', ')}**` : ''} ${tutorialTime}`, '');
    return 'complete';
  }

  // -------------------------------------------------------------- routine check

  routine(id: string): void {
    const L = this.L;
    const ch = this.c.checks.get(id)!.def;
    const qs = this.questions('check');
    L.push(`### ${ch.title}`, '');
    if (qs.length) L.push('Questions the app asks first:', '', ...qs);
    L.push(...this.mainIntro('the checks'));
    let n = 1;
    for (const item of ch.inspections) {
      const insp = this.c.inspections.get(item.inspect)!;
      for (const pos of item.pos ?? [null]) {
        const key = pos ? `${item.inspect}.${pos}` : item.inspect;
        const s = this.now();
        if (s?.kind !== 'card' || s.card.id !== key) {
          // the app passes an inspection that does not apply to this bike without a card
          if (s?.kind === 'card' || s?.kind === 'todo') L.push(`### – \`${key}\` · skipped (does not apply to this bike)`, '');
          continue;
        }
        const state = tapsOf(this.step!)[0];
        this.i++;
        if (state === undefined) return;
        L.push(...renderDiagnosisCheck(this.c, { id: key, def: insp.def, hits: leadsOf(item, insp.def), skipped: false, src: { file: insp.file, path: insp.path } }, n++, state, this.knownFn, false, 'check', 5));
      }
    }
    while (this.now()?.kind === 'keep') this.i++;
    const end = this.now();
    if (end?.kind !== 'todo') return;
    const todo = end.items.map((f) => {
      const job = this.c.jobs.get(f.job!)?.def;
      const key = f.pos ? `${f.inspection}.${f.pos}` : f.inspection;
      return `- [ ] ${job?.title ?? f.job} (${f.urgency}) · from \`${key}\` = ${f.state} · opens ${job?.tutorial ? `tutorial \`${job.tutorial}\`` : 'the job screen (shop only, no guide yet)'}`;
    });
    L.push('#### To-do list on the bike', '', ...(todo.length ? todo : ['Nothing to do.']), '');
  }
}
