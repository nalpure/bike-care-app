// The one walker: takes a test bike (a `Variant`) through a flow step by step, the way its owner would
// tap, and records every screen and what was done on it. The build raises the profile rules from
// `Walk.missing`; `npm run walk`, `tools/journey-digest.ts` and the player tests walk the same way.
//
// The walker answers exactly what the variant and the taps say; a screen they do not answer stops the
// walk with `missing` (the tools map its kind and key to a rule and a profile line). With `taps.defaults`
// it takes the default instead (`defaultButton`; a job screen or a stop with a jump ends the walk).

import type { Value } from './conditions.js';
import type { Content } from './content.js';
import { Journey, Session, visitKey, type Card, type Screen, type Start, type World } from './journey.js';

/** A test bike as the app would hold it. Plain JSON. */
export interface Variant {
  /** e.g. `road-bike-stand/chain-falls-off-on-test-ride` for a profile journey */
  id: string;
  /** profile id */
  profile: string;
  /** the bike's name */
  name: string;
  /** known before the flow */
  facts: Record<string, Value>;
  /** given when asked */
  answers: Record<string, Value>;
  tools: string[];
  /** run choices, e.g. { hold_bike: 'stand' } */
  choices?: Record<string, string>;
  /** position, e.g. { pos: 'rear' } */
  params?: Record<string, string>;
  /** the component (id) found when a tutorial asks for its part */
  part?: string;
}

/** What the owner taps on the way, beyond the variant: one profile journey's entries. */
export interface Taps {
  sees?: Record<string, string>;
  tutorial_sees?: Record<string, string>;
  job_choice?: 'diy' | 'shop';
  after_stop?: 'show_how' | 'find_shop';
  /**
   * A card that needs a tap the taps do not name gets `defaultButton`; a job screen and a stop with a jump
   * (without job_choice / after_stop) end the walk. Profile journeys never set it: there a missing tap is an error.
   */
  defaults?: boolean;
}

/** One flow's test bikes (`tools/lib/variants.ts`): where the flow starts, then each variant. */
export interface VariantSet {
  start: Start;
  variants: Variant[];
}

/**
 * The button a default walk taps on a card that needs one: the first whose tap reads as good (a state
 * that leads nowhere bad, or a tap that moves on), else the first neutral one, else the first button.
 * Judged by peeking at the tap, so it is the app's own reading of the card.
 */
export function defaultButton(journey: Journey, card: Card): string {
  const rank = (id: string): number => {
    const s = journey.peek((j) => j.tap(id)).screen;
    if (s.kind !== 'card') return 3;
    if (visitKey(s.card) !== visitKey(card) || s.card.position?.n !== card.position?.n) return 0;
    return s.card.chosenTone === 'good' ? 0 : s.card.chosenTone === 'info' ? 1 : s.card.chosenTone === 'bad' ? 3 : 2;
  };
  let best = card.buttons[0]?.id ?? '';
  let bestRank = 4;
  for (const b of card.buttons) {
    const r = rank(b.id);
    if (r < bestRank) [best, bestRank] = [b.id, r];
  }
  return best;
}

/** The screen, then what the owner did on it (a block card holds the tries: tap, back, tap). */
export interface WalkStep {
  screen: Screen;
  actions: Array<[string, ...unknown[]]>;
}

/** What the owner had no answer for; the walk stops there. */
export interface Missing {
  kind: 'answer' | 'sees' | 'tutorial_sees' | 'choice' | 'params' | 'job_choice' | 'after_stop' | 'button' | 'block' | 'closed' | 'too-long' | 'part';
  /** the fact, card, choice, param or job; '' for closed and too-long */
  key: string;
  message: string;
}

export interface Walk {
  steps: WalkStep[];
  ending: string;
  minutes: number;
  blocks: number;
  missing?: Missing;
  /** the sees and tutorial_sees entries the walk read */
  used: { sees: string[]; tutorial_sees: string[] };
  /** the journey at the end (garage(), recording()) */
  journey: Journey;
}

/** The date of a walk's world unless the caller gives one: fixed, so the build's output is deterministic. */
export const WALK_DATE = '2026-01-15';

/** The world of a variant: a garage bike with its facts, the variant's tools. */
export function worldOf(v: Variant, date: string = WALK_DATE, session: Session = new Session()): World {
  return {
    bike: { id: v.profile, name: v.name, facts: { ...v.facts }, findings: [], added: date, done: {} },
    tools: [...v.tools],
    session,
    date,
  };
}

/** A profile journey (plain JSON from `profiles/*.yaml`) as the walker's input. */
export function fromProfile(p: any, j: any): { variant: Variant; start: Start; taps: Taps } {
  const variant: Variant = {
    id: `${p.id}/${j.id}`,
    profile: p.id,
    name: p.name,
    facts: { ...(p.facts ?? {}) },
    answers: { ...(p.answers ?? {}) },
    tools: [...(p.tools ?? [])],
    ...(p.part ? { part: p.part } : {}),
    ...(j.choices ? { choices: { ...j.choices } } : {}),
    ...(j.params ? { params: { ...j.params } } : {}),
  };
  const start: Start = j.start.diagnosis
    ? { diagnosis: j.start.diagnosis, params: j.params }
    : j.start.tutorial
      ? { tutorial: j.start.tutorial, params: j.params }
      : { check: j.start.check };
  const taps: Taps = {};
  for (const k of ['sees', 'tutorial_sees', 'job_choice', 'after_stop'] as const) if (j[k] !== undefined) (taps as any)[k] = j[k];
  return { variant, start, taps };
}

/**
 * Walks `start` for the variant. hooks.onScreen: called on every screen before the owner acts (the peek
 * test looks around there); hooks.onAction: after each action (one screen can hold several: a tap, then Next).
 * world: where the journey starts (default: `worldOf(v)`).
 */
export function walk(
  content: Content, v: Variant, start: Start, taps: Taps = {},
  hooks: { onScreen?(j: Journey): void; onAction?(j: Journey, name: string, args: unknown[]): void } = {},
  world: World = worldOf(v),
): Walk {
  const journey = new Journey(content, world, start);
  const out: Walk = { steps: [], ending: '', minutes: 0, blocks: 0, used: { sees: [], tutorial_sees: [] }, journey };
  let step: WalkStep;
  const act = (name: string, ...args: unknown[]) => {
    step.actions.push([name, ...args]);
    (journey as any)[name](...args);
    hooks.onAction?.(journey, name, args);
  };
  const end = (ending: string) => {
    out.ending = ending;
    out.minutes = journey.minutes;
    return out;
  };
  const fail = (kind: Missing['kind'], key: string, message: string) => {
    out.missing = { kind, key, message };
    out.ending = 'incomplete profile';
    return out;
  };
  let lastCard = '';
  let jumped = false;
  let fromJob = '';
  for (let guard = 0; guard < 400; guard++) {
    hooks.onScreen?.(journey);
    const s: Screen = journey.screen();
    step = { screen: s, actions: [] };
    out.steps.push(step);
    switch (s.kind) {
      case 'intro':
        act('startFlow');
        break;
      case 'position': {
        const value = v.params?.[s.param];
        if (!value) return fail('params', s.param, `no params.${s.param}`);
        act('answerPosition', s.param, value);
        break;
      }
      case 'question': {
        if (!(s.key in v.answers)) return fail('answer', s.key, `question ${s.key} has no answer`);
        act('answerFact', s.key, v.answers[s.key]);
        break;
      }
      case 'tool-question':
        act('answerTool', s.tool, v.tools.includes(s.tool));
        break;
      case 'choice': {
        const value = v.choices?.[s.choice.id];
        if (!value) return fail('choice', s.choice.id, `run choice ${s.choice.id} has no answer`);
        act('choose', s.choice.id, value);
        break;
      }
      case 'keep':
        // The owner goes on without saving; the answers still count for this flow.
        act('keepSkip');
        break;
      case 'made-for':
        act('acceptMadeFor');
        break;
      case 'find-part':
        if (!v.part) return fail('part', s.slot, `the tutorial asks for ${s.slot}, but the bike has no part`);
        act('setPart', { part: v.part });
        break;
      case 'part-look':
        // as on the keep screen: nothing is saved
        act('acceptPart', false);
        break;
      case 'part-stop':
        return end('not covered');
      case 'parts-fix':
        // The owner leaves the parts as they are.
        act('leaveParts');
        break;
      case 'tools':
        // A tool that answers a run choice (the work stand) is ticked exactly when the variant chose its option.
        for (const h of s.holdBy) {
          const want = v.choices?.[h.choice];
          if (want !== undefined && (want === h.option) !== s.ticked.includes(h.tool)) act('toggleTool', h.tool);
        }
        act('startTutorial');
        break;
      case 'card': {
        const card = s.card;
        lastCard = card.id;
        const which = card.flowKind === 'tutorial' ? 'tutorial_sees' : 'sees';
        // A card a detour brings back is fine the second time.
        const want = card.again ? undefined : taps[which]?.[card.id];
        if (card.chosen === undefined) {
          if (want !== undefined) {
            if (!out.used[which].includes(card.id)) out.used[which].push(card.id);
            // `<answer>/<button>`: the answer, then the button under its small question
            const [first, under] = want.split('/');
            if (!card.buttons.some((b) => b.id === first)) return fail('button', card.id, `card ${card.id} has no button ${want}`);
            act('tap', first);
            const asked = journey.screen();
            if (under !== undefined) {
              if (asked.kind !== 'card' || !asked.card.ask?.buttons.some((b) => b.id === want)) return fail('button', card.id, `card ${card.id} has no button ${want}`);
              act('tap', want);
            } else if (asked.kind === 'card' && asked.card.ask) return fail(which, card.id, `card ${card.id} asks "${asked.card.ask.question}" after ${want}: name ${want}/<button>`);
            const turning = journey.screen();
            if (turning.kind === 'card' && turning.card.turn) {
              // one turn is enough
              act('turn', 'turned');
              act('turn', 'good');
            }
          } else if (!card.nextEnabled) {
            if (!taps.defaults) return fail(which, card.id, `card ${card.id} needs a tap, but the journey names none`);
            act('tap', defaultButton(journey, card));
          }
        }
        let now = journey.screen();
        // A tap that goes on moves to the next card by itself (an inspection without a default).
        if (now.kind !== 'card' || visitKey(now.card) !== visitKey(card) || now.card.position?.n !== card.position?.n) break;
        // Where Next answers, a problem the owner tapped is fixed and Next goes on.
        if (now.kind === 'card' && now.card.nextAnswers && now.card.chosenTone === 'bad') out.blocks++;
        if (now.kind === 'card' && !now.card.nextEnabled) {
          // A block: after the fix, the owner taps the good state and goes on.
          out.blocks++;
          const good = now.card.buttons.find((b) => {
            act('tap', b.id);
            const after = journey.screen();
            if (after.kind === 'card' && after.card.nextEnabled) return true;
            act('back');
            return false;
          });
          if (!good) return fail('block', card.id, `card ${card.id} blocks and has no good state`);
          now = journey.screen();
        }
        if (now.kind === 'card') act('next');
        break;
      }
      case 'exit': {
        if (s.canJump) {
          if (taps.after_stop === 'show_how') {
            jumped = true;
            act('exitShowHow');
            break;
          }
          if (taps.after_stop === 'find_shop' || taps.defaults) return end(`stop at ${lastCard}`);
          return fail('after_stop', lastCard, `stop at ${lastCard} with a jump, but no after_stop`);
        }
        return end(s.exitKind === 'not_needed' ? `not needed at ${lastCard}` : lastCard ? `exit (${s.exitKind}) at ${lastCard}` : `${s.exitKind} before the first step`);
      }
      case 'not-covered':
        return end(journey.stageKind === 'diag' ? `not covered (${journey.flowId})` : 'not covered');
      case 'job': {
        const choice = s.diy ? taps.job_choice : 'shop';
        if (taps.defaults && !taps.job_choice) return end(`job ${s.job.id}`);
        if (!choice) return fail('job_choice', s.job.id, `job screen ${s.job.id} without job_choice`);
        fromJob = s.job.title;
        act(choice === 'diy' ? 'jobDiy' : 'jobShop');
        break;
      }
      case 'shop':
        return end(jumped ? (s.summary.stillSet.length ? 'jump ahead, but something is still set' : 'stop, jump ahead, bike put back, shop') : `shop: ${fromJob || s.summary.title}`);
      case 'done':
        // The owner confirms the job is done (the app asks); the garage then holds the finished job.
        if (s.job && !s.marked) act('markDone');
        return end('tutorial complete');
      case 'todo':
        return end(s.items.length ? `${s.items.length} to-do item(s)` : 'no to-do items');
      case 'closed':
        return fail('closed', '', 'the journey closed without an ending');
    }
  }
  return fail('too-long', '', 'more than 400 screens');
}
