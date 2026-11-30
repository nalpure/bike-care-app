// Drives a profile journey through the player's engine, the way the owner in the profile would tap.
// Shared by the logic test (journeys.test.ts) and kept free of DOM code.
//
// The profile says what the owner knows, answers, has, sees and taps. The driver answers
// exactly that; any screen the profile does not answer fails the journey.

import { Content } from '../src/engine/content.js';
import { Journey, Session, type Screen, type Start, type World } from '../src/engine/journey.js';
import type { Bike } from '../src/engine/store.js';

export interface Driven {
  ending: string;
  minutes: number;
  screens: string[];
  blocks: number;
  error?: string;
  /** the journey after the drive, to read `garage()` from */
  journey: Journey;
}

/** The date every test world has. */
export const DATE = '2026-01-15';

/** A world with one garage bike (or none: `null`, an unknown bike), the way the app builds it from the store. */
export function worldWith(bike: Partial<Bike> | null, over: Partial<World> = {}): World {
  return {
    bike: bike && { id: 'b1', name: 'Test bike', facts: {}, findings: [], added: DATE, done: {}, ...bike },
    tools: [],
    session: new Session(),
    date: DATE,
    ...over,
  };
}

/** The world of a profile: its bike with its facts and tools. */
export function worldOf(profile: any): World {
  return worldWith({ id: profile.id, name: profile.name, facts: { ...(profile.facts ?? {}) } }, { tools: [...(profile.tools ?? [])] });
}

export function startOf(j: any): Start {
  if (j.start.diagnosis) return { diagnosis: j.start.diagnosis, params: j.params };
  if (j.start.tutorial) return { tutorial: j.start.tutorial, params: j.params };
  return { check: j.start.check };
}

/**
 * onScreen: called on every screen before the owner acts (the peek test looks around there).
 * world: where the journey starts (default: the profile's).
 * onAction: called after each action the owner takes (one screen can hold several: a tap, then Next).
 */
export function drive(
  c: Content, profile: any, j: any, onScreen?: (journey: Journey) => void, world: World = worldOf(profile),
  onAction?: (journey: Journey, name: string, args: any[]) => void,
): Driven {
  const journey = new Journey(c, world, startOf(j));
  const out: Driven = { ending: '', minutes: 0, screens: [], blocks: 0, journey };
  const act = (name: string, ...args: any[]) => {
    (journey as any)[name](...args);
    onAction?.(journey, name, args);
  };
  const fail = (msg: string) => {
    out.error = msg;
    out.ending = 'incomplete profile';
    return out;
  };
  let lastCard = '';
  let jumped = false;
  let fromJob = '';
  for (let guard = 0; guard < 400; guard++) {
    onScreen?.(journey);
    const s: Screen = journey.screen();
    out.screens.push(s.kind === 'card' ? `card ${s.card.id}` : s.kind);
    switch (s.kind) {
      case 'position': {
        const v = j.params?.[s.param];
        if (!v) return fail(`no params.${s.param}`);
        act('answerPosition', s.param, v);
        break;
      }
      case 'question': {
        const answers = profile.answers ?? {};
        if (!(s.key in answers)) return fail(`question ${s.key} has no answer`);
        act('answerFact', s.key, answers[s.key]);
        break;
      }
      case 'tool-question':
        act('answerTool', s.tool, (profile.tools ?? []).includes(s.tool));
        break;
      case 'choice': {
        const v = j.choices?.[s.choice.id];
        if (!v) return fail(`run choice ${s.choice.id} has no answer`);
        act('choose', s.choice.id, v);
        break;
      }
      case 'keep':
        // The owner goes on without saving; the answers still count for this flow.
        act('keepSkip');
        break;
      case 'parts':
        act('partsOk');
        break;
      case 'tools':
        act('startTutorial');
        break;
      case 'card': {
        const card = s.card;
        lastCard = card.id;
        const sees = card.flowKind === 'tutorial' ? j.tutorial_sees ?? {} : j.sees ?? {};
        const want = sees[card.id];
        if (card.chosen === undefined) {
          if (want !== undefined) {
            if (!card.buttons.some((b) => b.id === want)) return fail(`card ${card.id} has no button ${want}`);
            act('tap', want);
          } else if (!card.nextEnabled) {
            return fail(`card ${card.id} needs a tap, but the journey names none`);
          }
        }
        let now = journey.screen();
        // A tap that goes on moves to the next card by itself (an inspection without a default).
        if (now.kind === 'card' && now.card.position.n !== card.position.n) break;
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
          if (!good) return fail(`card ${card.id} blocks and has no good state`);
          now = journey.screen();
        }
        if (now.kind === 'card') act('next');
        break;
      }
      case 'exit': {
        if (s.canJump) {
          if (j.after_stop === 'show_how') {
            jumped = true;
            act('exitShowHow');
            break;
          }
          if (j.after_stop === 'find_shop') {
            out.ending = `stop at ${lastCard}`;
            out.minutes = journey.minutes;
            return out;
          }
          return fail(`stop at ${lastCard} with a jump, but no after_stop`);
        }
        out.ending = s.exitKind === 'not_needed' ? `not needed at ${lastCard}` : lastCard ? `exit (${s.exitKind}) at ${lastCard}` : `${s.exitKind} before the first step`;
        out.minutes = journey.minutes;
        return out;
      }
      case 'not-covered':
        out.ending = journey.stageKind === 'diag' ? `not covered (${journey.flowId})` : 'not covered';
        out.minutes = journey.minutes;
        return out;
      case 'job': {
        const choice = s.diy ? j.job_choice : 'shop';
        if (!choice) return fail(`job screen ${s.job.id} without job_choice`);
        fromJob = s.job.title;
        act(choice === 'diy' ? 'jobDiy' : 'jobShop');
        break;
      }
      case 'shop':
        out.ending = jumped ? (s.summary.stillSet.length ? 'jump ahead, but something is still set' : 'stop, jump ahead, bike put back, shop') : `shop: ${fromJob || s.summary.title}`;
        out.minutes = journey.minutes;
        return out;
      case 'done':
        // The owner confirms the job is done (the app asks); the garage then holds the finished job.
        if (s.job && !s.marked) act('markDone');
        out.ending = 'tutorial complete';
        out.minutes = journey.minutes;
        return out;
      case 'todo':
        out.ending = s.items.length ? `${s.items.length} to-do item(s)` : 'no to-do items';
        out.minutes = journey.minutes;
        return out;
      case 'closed':
        return fail('the journey closed without an ending');
    }
  }
  return fail('more than 400 screens');
}
