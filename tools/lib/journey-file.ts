// Profile journeys: each test bike's journeys walked through core (`core/walk.ts`, the app's own logic), and the
// profile rules raised from the walks. Nothing is written; `npm run walk` and `tools/journey-digest.ts` show the screens.

import type { Content as CoreContent } from '../../core/content.js';
import { fromProfile, walk, type Walk } from '../../core/walk.js';
import type { Content, Entry } from './content.js';
import type { Issues } from './issues.js';
import { lineAt } from './yamlfile.js';

export interface JourneyResult {
  profile: string;
  journey: string;
  title: string;
  ending: string;
  minutes: number;
  questions: number;
}

/** Walks every journey of a profile and raises the profile rules. */
export function runProfile(c: Content, core: CoreContent, p: Entry, issues: Issues): { results: JourneyResult[] } {
  const results: JourneyResult[] = [];
  p.def.journeys.forEach((j: any, ji: number) => {
    const { variant, start, taps } = fromProfile(p.def, j);
    const w = walk(core, variant, start, taps);
    profileRules(c, p, j, ji, w, issues);
    const questions = w.steps.flatMap((s) => s.actions).filter((a) => a[0] === 'answerFact').length;
    results.push({ profile: p.def.id, journey: j.id, title: j.title, ending: w.ending, minutes: w.journey.minutes, questions });
  });
  return { results };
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
      case 'part':
        error('profile-missing-answer', `The journey asks for the part ${m.key}, but the profile names none. Add part: <component id>.`, 'start');
        break;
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
