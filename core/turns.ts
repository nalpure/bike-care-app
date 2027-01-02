// Turning a control: what the turn helper asks next, and what the counted turns mean at an ending. Pure functions;
// `Journey` keeps the state. Every control, its words and its limits are content (content/controls.yaml).
//
// Turns are counted in eighths of a turn, clockwise positive, and only once the user has tapped that they turned.

import { evaluate, type Condition, type Value } from './conditions.js';

export type Direction = 'clockwise' | 'counterclockwise';

/** One control of content/controls.yaml, as far as the app reads it. */
export interface Control {
  node: string;
  /** the 3D view that shows it well */
  view: string;
  name: string;
  seen: string;
  effect?: Record<Direction, string>;
  /** clock words are left out while this holds: from no side is it clear which way is clockwise */
  no_clock?: Condition;
  /** the most quarter turns one way from where the control stood; the first entry that matches */
  limit?: Array<{ when?: Condition; quarters: number }>;
  /** can be turned back in half steps and tried the other way */
  halves?: boolean;
  /** after turns this way it stays as it is at an ending, with this line */
  leave?: Partial<Record<Direction, string>>;
  /** turned this way and worse: not turned back, the guide ends */
  worse_stays?: Direction[];
  /** shown after "Same" */
  hint?: string;
  clockwise: Record<string, string>;
  counterclockwise: Record<string, string>;
}

export const STEP = { quarter: 2, half: 4 } as const;
/** tries without any gain, and tries that went too far, before the cable adjuster is given up */
const MAX_SAME = 4;
const MAX_FAR = 3;

export type TurnKey = 'turned' | 'good' | 'better' | 'same' | 'worse' | 'stop';

/** The open helper. `turn`: the user is asked to turn; `test`: to repeat the test and judge. */
export interface Helper {
  node: string;
  dir: 1 | -1;
  /** the way the answer asked for */
  first: 1 | -1;
  step: number;
  /** what to turn now */
  amount: number;
  phase: 'turn' | 'test';
  /** results tapped since the last change of plan */
  results: number;
  flipped?: boolean;
  /** this turn only puts the last one back, then the guide ends */
  last?: boolean;
  said?: 'better' | 'same' | 'wrong-way' | 'too-far' | 'turn-back';
}

/** What is remembered per card, so that coming back to it does not start the tries again. */
export interface Tries {
  same: number;
  far: number;
}

/** What is counted over the whole guide. */
export interface Turns {
  /** net turns per control */
  net: Record<string, number>;
  /** the last turn of a control, and on which card */
  last: Record<string, { by: number; card: string }>;
  /** turns made on a card that only counts, until a card gives them back */
  counted: Record<string, number>;
  tries: Record<string, Tries>;
}

export const noTurns = (): Turns => ({ net: {}, last: {}, counted: {}, tries: {} });

/** The control and the way that cure a fault. */
export function cureOf(controls: Control[], fault: string | undefined): { control: Control; dir: 1 | -1 } | undefined {
  for (const control of controls) {
    if (fault && fault in control.clockwise) return { control, dir: 1 };
    if (fault && fault in control.counterclockwise) return { control, dir: -1 };
  }
  return undefined;
}

export const directionOf = (dir: number): Direction => (dir > 0 ? 'clockwise' : 'counterclockwise');

/** An amount in words: "a quarter turn", "3 quarter turns", "1 full turn". */
export function amountText(eighths: number): string {
  const n = Math.abs(eighths);
  if (n === 1) return 'half of a quarter turn';
  if (n % 2) return `${amountText(n - 1)} and a little more`;
  if (n === 2) return 'a quarter turn';
  if (n === 4) return 'half a turn';
  if (n === 8) return '1 full turn';
  return n % 8 === 0 ? `${n / 8} full turns` : `${n / 2} quarter turns`;
}

/** Whether `by` more eighths would pass the control's limit. */
export function pastLimit(c: Control, turns: Turns, by: number, read: (k: string) => Value): boolean {
  const limit = c.limit?.find((l) => evaluate(l.when, read))?.quarters;
  return limit !== undefined && ((turns.net[c.node] ?? 0) + by) * Math.sign(by) > limit * 2;
}

/** Counts a turn the user made. */
export function count(turns: Turns, node: string, by: number, card: string): void {
  turns.net[node] = (turns.net[node] ?? 0) + by;
  turns.last[node] = { by, card };
}

/** A control whose turns no longer matter (the cable was clamped again). */
export function forget(turns: Turns, node: string): void {
  delete turns.net[node];
  delete turns.last[node];
  delete turns.counted[node];
}

/** What follows a tap: the helper goes on, the card is good, or an ending (`too_far`: after too many reversals). */
export type Next = { helper: Helper } | { good: true } | { end: 'end' | 'too_far' };

/** Opens the helper under an answer: a turn against the last one is half as big, and on the same card one try too far. */
export function open(c: Control, dir: 1 | -1, step: 'quarter' | 'half', turns: Turns, card: string, read: (k: string) => Value): Next {
  const tries = (turns.tries[card] ??= { same: 0, far: 0 });
  let size: number = STEP[step];
  const last = turns.last[c.node];
  if (c.halves && step === 'quarter' && last && Math.sign(last.by) !== dir) {
    size = Math.min(size, Math.max(1, Math.floor(Math.abs(last.by) / 2)));
    if (last.card === card && ++tries.far >= MAX_FAR) return { end: 'too_far' };
  }
  return ask({ node: c.node, dir, first: dir, step: size, amount: size, phase: 'turn', results: 0 }, c, turns, read);
}

function ask(h: Helper, c: Control, turns: Turns, read: (k: string) => Value): Next {
  return pastLimit(c, turns, h.dir * h.amount, read) ? { end: 'end' } : { helper: h };
}

/** One tap in the open helper. `turned` counts the turn in `turns`. */
export function press(h: Helper, key: Exclude<TurnKey, 'stop'>, c: Control, turns: Turns, card: string, read: (k: string) => Value): Next {
  const tries = (turns.tries[card] ??= { same: 0, far: 0 });
  if (key === 'turned') {
    count(turns, c.node, h.dir * h.amount, card);
    return h.last ? { end: 'end' } : { helper: { ...h, phase: 'test' } };
  }
  const again = { ...h, phase: 'turn' as const, amount: h.step, results: h.results + 1, flipped: false, said: undefined };
  if (key === 'good') {
    tries.same = 0;
    return { good: true };
  }
  if (key === 'better') {
    tries.same = 0;
    return ask({ ...again, said: 'better' }, c, turns, read);
  }
  if (key === 'same') {
    if (c.halves && h.step <= STEP.quarter && ++tries.same >= MAX_SAME) return { end: 'end' };
    return ask({ ...again, flipped: h.flipped, said: 'same' }, c, turns, read);
  }
  const back = { ...again, dir: -h.dir as 1 | -1 };
  if (!c.halves) {
    if (c.worse_stays?.includes(directionOf(h.dir))) return { end: 'end' };
    return { helper: { ...back, amount: h.amount, last: true, said: 'turn-back' } };
  }
  if (h.flipped) return { end: 'end' };
  // The very first turn made it worse: back, and one step the other way, in one go.
  if (h.results === 0) return { helper: { ...back, amount: h.amount + h.step, flipped: true, said: 'wrong-way' } };
  if (++tries.far >= MAX_FAR) return { end: 'too_far' };
  const step = Math.max(1, Math.floor(h.step / 2));
  return { helper: { ...back, step, amount: step, said: 'too-far' } };
}

/** "Cable adjuster: half a turn clockwise, seen from ...: it gets shorter." */
function sentence(c: Control, by: number, read: (k: string) => Value): string {
  const d = directionOf(by);
  const effect = c.effect?.[d];
  if (c.no_clock && evaluate(c.no_clock, read)) return `${c.name}: ${amountText(by)}, so that ${effect}.`;
  return `${c.name}: ${amountText(by)} ${d}, ${c.seen}${effect ? `: ${effect}` : ''}.`;
}

/**
 * The counted turns at an ending: `undo` the lines to read there (turn back, or leave it and why), `left` what then
 * stays turned, for the shop.
 */
export function undoOf(controls: Control[], turns: Turns, read: (k: string) => Value): { undo: string[]; left: string[] } {
  const undo: string[] = [];
  const left: string[] = [];
  for (const c of controls) {
    const n = turns.net[c.node] ?? 0;
    if (!n) continue;
    const stays = c.leave?.[directionOf(n)];
    undo.push(stays ?? sentence(c, -n, read));
    if (stays) left.push(`${c.name} ${amountText(n)} ${directionOf(n)}`);
  }
  return { undo, left };
}
