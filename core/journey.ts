// One journey through the app: a diagnosis, the routine check, a to-do item or a tutorial,
// from the first question to the shop summary or the finished repair.
//
// The journey never plans or reorders steps. The shared resolver (core/resolve.ts) turns the
// bundle into the list of steps for this bike; the journey only walks that list, evaluates the
// outcomes the content names, and remembers what the user tapped.
//
// It is plain TypeScript without DOM access, so the journey test can drive it like a user.

import { conditionKeys, evaluate, substCondition, substNames, substParams, UNKNOWN, type Value } from './conditions.js';
import {
  combined, enumerate, factsAhead, findJumpTarget, knownCoverageExit, leadsOf, minutesOf, NeedKey, neverAsked, nextQuestion, readRoutine, resolveCards, resolveDiagnosis, resolveTutorial, skippedBy,
  type DiagnosisRun, type Lead, type PathItem, type Reader, type ToolList, type ToolSetUse, type TutorialRun, mergeTools,
} from './resolve.js';
import type { Bundle, Content, Scene } from './content.js';
import { findPart, textOf, type Answer, type Evidence } from './find-part.js';
import { addFinding, clearJob, todos, type Bike, type Finding, type GarageResult, type Told } from './garage.js';
import { amountText, count, cureOf, directionOf, forget, noTurns, open, pastLimit, press, STEP, undoOf, type Direction, type Helper, type Next, type TurnKey, type Turns } from './turns.js';
import { componentFacts, disagreement, knownBike, lostParts, sourceLine, SPROCKETS_FACT, type CatalogData, type FamilyEntry, type Known, type SourceNames } from './known.js';

// ---------------------------------------------------------------- session

/** One sitting. Inspection answers are kept so no check is shown twice (content-model.md: never the same check twice). */
export class Session {
  /** inspection id (with position) -> state id */
  answers: Record<string, string> = {};
  /** facts answered with "I'll check later" in this sitting; asked again next time */
  unknown: string[] = [];
}

/**
 * Everything a journey starts from, as plain JSON. The journey copies it and never changes the original;
 * what the flow did to the copy is read back with `Journey.garage()`.
 */
export interface World {
  /** the garage bike chosen for the flow; null for an unknown bike */
  bike: Bike | null;
  /** ids of the tools the user owns */
  tools: string[];
  session: Session;
  /** today, YYYY-MM-DD: the date of findings and finished jobs */
  date: string;
  /** facts given before the flow (the complete-bike form); they count as learned */
  preset?: Record<string, Value>;
  /** the catalog model of an unknown bike, named before the flow; a garage bike has its own `spec` */
  spec?: Bike['spec'];
}

/**
 * Every method the UI (or the driver of a test) calls to act on a journey. The constructor wraps each
 * once: it is logged, then the screen is read to settle. A new action goes into this list.
 */
export const ACTIONS = [
  'answerPosition', 'answerFact', 'answerTool', 'choose', 'toggleTool', 'startTutorial', 'tap', 'untap', 'next', 'back',
  'backCard', 'exitShowHow', 'exitFindShop', 'jobDiy', 'jobShop', 'notFixed', 'markDone', 'openTodo', 'keepSave', 'keepSkip', 'close',
  'startFlow', 'stopCheck', 'finishCheck', 'acceptMadeFor', 'reaskFact', 'markNotSure', 'leaveParts',
  'setPart', 'acceptPart', 'rejectPart', 'noSuchPart', 'turn', 'chainOff',
] as const;

/**
 * A time as the app says it: rough, never under 5 minutes, in steps of 5; one value as "~20 min",
 * a range as "20–30 min" (the shortest rounded down, the longest up), never "at most".
 */
export function roughMinutes(lo: number, hi: number): string {
  if (lo === hi) return `~${Math.max(5, Math.round(lo / 5) * 5)} min`;
  const a = Math.max(5, Math.floor(lo / 5) * 5);
  const b = Math.max(5, Math.ceil(hi / 5) * 5);
  return a === b ? `~${a} min` : `${a}–${b} min`;
}

/** A journey as a link holds it: where it started and the actions since, `[name, ...args]` as plain JSON. */
export interface Recording {
  world: World;
  start: Start;
  log: Array<[string, ...any[]]>;
}

// ---------------------------------------------------------------- screens

export type ExitKind = 'unsafe' | 'not_covered' | 'not_needed' | 'shop_only';

export interface CardButton {
  id: string;
  label: string;
}

export interface Card {
  flow: string;
  flowKind: 'diagnosis' | 'routine' | 'tutorial';
  itemKind: 'step' | 'inspect';
  id: string;
  /** the card's id as notes store it, e.g. card:step:check-high-limit */
  unit: string;
  kindLabel: string;
  /** a kind: safety_check card: the UI shows a red tag next to the title */
  safety?: boolean;
  title: string;
  text: string;
  details: string[];
  /** the step's or check's help texts (why it is done, how to tell or do it), for the card's Help */
  help: { why: string; how: string };
  needs: string[];
  question?: string;
  buttons: CardButton[];
  chosen?: string;
  /** what the tapped button or state says */
  chosenText?: string;
  chosenTone?: 'good' | 'bad' | 'info';
  /** a check's tapped state that leads to a job: the to-do it makes once the user goes on (R2Finding) */
  chosenLead?: { job: string; urgency: string };
  solution?: any[];
  /** Answers are the exception: Next without an answer means the goal is met, and Next is never locked */
  nextAnswers?: boolean;
  nextEnabled: boolean;
  nextLabel: string;
  canBack: boolean;
  /** 0..1; going on never lowers it, Back takes it back to what that card showed */
  progress: number;
  /** "3 of 9" over the user's own path; in the routine check `bad` lists the `n` of the earlier checks answered with a problem */
  position?: { n: number; of: number; bad?: number[] };
  warnings: string[];
  /** session state labels (what is apart or not ready to ride) after this card; the assistant's context */
  labels: string[];
  jumped: boolean;
  /** the chosen answer asks a small question; its buttons' ids are `<answer>/<button>` */
  ask?: { question: string; buttons: CardButton[]; chosen?: string };
  /** the chosen answer's turn helper is open (`turn`); the card waits for it */
  turn?: TurnView;
  /** a card that counts turns (`turn` with turned and undo). taps: made here; left: still to give back */
  count?: { control: string; direction?: Direction; effect?: string; seen: string; amount: string; taps: number; /** what was turned on this card so far */ done?: string; left?: number };
  /** the chain moves on this card: what to offer when it came off (`chainOff`) */
  chainOff?: { label: string; question: string; buttons: CardButton[] };
  /** how often this card came before on the way, when it did: a detour can bring it back */
  again?: number;
  /** a card an answer led to, off the guide's straight list; `position` stays at the step it belongs to */
  detour?: boolean;
  /** what the 3D stage shows; `scene` is what the set state labels change after this card, `sceneBefore` before it (a step that sets or clears one shows the change) */
  stage: { focus: string[]; show?: string[]; view?: string; animation?: any; scene: Scene; sceneBefore: Scene };
}

/** The open turn helper. `turn`: turn now, the wheel stands still; `test`: repeat the test, then judge. */
export interface TurnView {
  phase: 'turn' | 'test';
  control: string;
  /** missing where no side makes it clear (an adjuster in the middle of the cable): say `effect` only */
  direction?: Direction;
  amount: string;
  seen: string;
  effect?: string;
  /** the test to repeat */
  test: string;
  /** what the last tap meant, when it changed the plan */
  said?: Helper['said'];
  /** the extra button's label, while the control turns the way the answer asked */
  stop?: string;
  /** help after "Same" */
  hint?: string;
}

/** An ending the job wrote (`endings`), with the riding advice this run leads to. */
export interface EndingView {
  id: string;
  title: string;
  ride: string[];
}

export interface ShopSummary {
  title: string;
  bike: string;
  facts: string[];
  tell?: string;
  findings: string[];
  extra: string[];
  stillSet: string[];
  price?: string;
}

/**
 * A tool on the tools list that answers a run choice: ticked, the option is taken and its question is skipped
 * (the work stand and hold_bike: stand). The UI shows the option's warning, which still applies.
 */
export interface HoldBy {
  tool: string;
  choice: string;
  option: string;
  label: string;
  warning?: string;
}

export type Screen =
  | { kind: 'position'; param: string; values: string[]; canBack: boolean }
  /**
   * stage: the fact's optional 3D; such a question comes after every plain one. disagree: the bike's sources
   * disagree on this fact (`Known.open`): one line saying what each says (`disagreement`).
   */
  | { kind: 'question'; key: string; fact: any; n: number; canBack: boolean; stage?: { focus: string[]; show?: string[]; view?: string; animation?: any }; disagree?: string }
  /**
   * "Made for your bike": a tutorial's values that decide its steps and tools on this bike, each with its answer text
   * and where it came from (`sourceLine`, or "You told us just now"). After the questions and the keep screen, before
   * the tools; only when at least one of them was not answered in this run. bike: its name, null when it has none.
   */
  | { kind: 'made-for'; bike: string | null; lines: MadeForLine[]; canBack: boolean }
  /** After an answer that went against parts that disagreed on it: offer to mark those parts as not sure. */
  | { kind: 'parts-fix'; key: string; parts: Array<{ slot: string; name: string }>; text: string; canBack: boolean }
  | { kind: 'tool-question'; tool: string; canBack: boolean }
  | { kind: 'choice'; choice: any; chosen?: string; canBack: boolean }
  /**
   * Tools and parts, one screen before the holding question: the tools every offered way of holding the bike
   * uses (never the tools a holding option needs), plus `holdBy` (the work stand) under helpful.
   */
  | { kind: 'tools'; required: string[]; oneOf: ToolSetUse[]; helpful: string[]; ticked: string[]; parts: any[]; holdBy: HoldBy[]; canBack: boolean }
  /**
   * The start of a flow, before its questions: its kind and title, a rough time, how many checks
   * (diagnosis, routine check: the most it can show) or steps (tutorial: the most on this bike's ways), how many of
   * them are test rides, a tutorial's difficulty, and `from`: the kind of the flow that handed over to it.
   */
  | { kind: 'intro'; flowKind: Card['flowKind']; flow: string; title: string; minutes: string | null; count: number; rides: number; /** how many parts a tutorial with a part covers */ parts?: number; difficulty?: number; from?: Card['flowKind']; canBack: boolean }
  /** A tutorial with a part (`job.part`, a slot), before its questions: what the user told so far and what the finder makes of it. */
  | { kind: 'find-part'; slot: string; ev: Evidence; answer: Answer; canBack: boolean }
  /**
   * The part found, to compare with the bike. names: the parts it can be (all take the same steps). saved: where the
   * bike's part came from, when it was known before; its value is then `ev.text`. remember: offer to keep it on the
   * garage bike (the save question of this flow). lines: the other known values the guide uses, as on "Made for your bike".
   */
  | { kind: 'part-look'; slot: string; ev: Evidence; sure: boolean; family: FamilyEntry; names: string[]; saved?: string; remember: boolean; bike: string | null; lines: MadeForLine[]; canBack: boolean }
  /**
   * The guide does not fit. other: the bike's gears are of another kind (message: the job's text); not-covered: the
   * part is known (names) or is no such part, message: the reason, '' when none is given; unknown: nobody can tell the part.
   */
  | { kind: 'part-stop'; slot: string; why: 'other' | 'not-covered' | 'unknown'; message: string; ev: Evidence; names: string[]; canBack: boolean }
  | { kind: 'card'; card: Card }
  | { kind: 'exit'; exitKind: ExitKind; message: string; canJump: boolean; putBack: string[]; /** state labels still set, and what they change in 3D: the stage shows the bike as it is held */ labels: string[]; scene: Scene; canBack: boolean; /** one of the job's endings: its title and riding advice; putBack then holds the turns to undo too */ ending?: EndingView }
  /**
   * wrongBike: a tutorial started on its own (the tutorials list or a garage to-do) does not fit this
   * bike's facts; the UI offers to change the bike. message is the job's not_covered text, '' when none matches.
   */
  | { kind: 'not-covered'; message: string; wrongBike?: boolean; canBack: boolean }
  /**
   * What can be done about a job. `cause`: the end of a diagnosis at its first answer that points to a cause:
   * that answer's meaning and its label (what the user saw); absent after all fine or a to-do.
   */
  | { kind: 'job'; job: any; urgency?: string; cause?: { text: string; saw: string }; diy?: { minutes: string | null; difficulty?: number }; tell: string; findings: string[]; price: string; canBack: boolean }
  | { kind: 'shop'; summary: ShopSummary; canBack: boolean }
  /** job: the job the guide did, if any; marked: the user said it is done (`markDone`) */
  | { kind: 'done'; title: string; minutes: number; askFixed: boolean; job?: string; marked: boolean; canBack: boolean }
  /** The routine check's result. `unchecked`: the titles of the checks not looked at when it ended early (`stopCheck`); `finishCheck` goes on with them. */
  | { kind: 'todo'; items: Finding[]; title: string; looked: number; unchecked: string[]; canBack: boolean }
  /** Offer to keep what this flow learned: on the garage bike in use, or as a new garage bike. */
  | { kind: 'keep'; learned: Array<[string, Value]>; bike: string | null; findings: number; canBack: boolean }
  | { kind: 'closed' };

/** One value on the "Made for your bike" screen. */
export interface MadeForLine {
  key: string;
  /** the fact's label */
  label: string;
  /** the value's answer text */
  answer: string;
  /** where it came from, in words */
  from: string;
  /** the fact has a question, so "Not right?" can ask it again (`reaskFact`) */
  ask: boolean;
}

export type Start =
  | { diagnosis: string; params?: Record<string, string> }
  | { tutorial: string; params?: Record<string, string> }
  | { check: string }
  | { job: string; urgency?: string; params?: Record<string, string> };

// ---------------------------------------------------------------- state (serialisable, for back)

/** The part phase of a tutorial whose job has a `part`. */
interface FindState {
  ev: Evidence;
  step: 'find' | 'look' | 'stop' | 'done';
  /** look and done: what the family says about the bike. It lies over the bike's facts for this run and is never told. */
  facts?: Record<string, Value>;
  /** stop: why, when the finder's own answer does not say it */
  why?: 'other' | 'unknown';
  message?: string;
  /** the bike knew its part before this run */
  saved?: boolean;
  /** "My bike has no part like this": the fact asked, until answered */
  asking?: string;
}

/** A card an answer led to: shown once more on the way, or waiting. */
interface Visit {
  id: string;
  /** the same card of the guide's straight list, by its index there: the list goes on behind it */
  main?: number;
  /** the card the user left, come back to (`here`) */
  here?: boolean;
}

interface TutState {
  id: string;
  params: Record<string, string>;
  choices: Record<string, string>;
  /** confirmed tool selection; null until the tool picker is done */
  tools: string[] | null;
  ticked: string[];
  toolAnswers: Record<string, boolean>;
  started: boolean;
  /** visited item indexes into the list of `itemsOf` (the combined list, then `extra`), in order */
  path: number[];
  /** the visits answers led to, in order; each has its own place behind the combined list, so a card can come twice */
  extra?: Visit[];
  /** the cards an answer still leads to, before the straight list goes on */
  ahead?: Visit[];
  /** turns made in this run; absent until the first */
  turns?: Turns;
  /** the turn helper under the current card's answer */
  helper?: Helper;
  /** the `count` of the current card: turns tapped here */
  taps_here?: number;
  /** state labels an answer set (the chain is off), until a card that clears them is passed without a problem */
  marks?: string[];
  /** an ending of the job is showing */
  end?: string;
  /** tapped button or state id per item index */
  taps: Record<string, string>;
  jumped: boolean;
  /** an exit screen is showing for the item at this index */
  exitAt?: number;
  ended?: boolean;
  /** the progress reached by going on; part of the state, so Back takes it back */
  progress?: number;
  /** the "Made for your bike" screen was passed (`acceptMadeFor`) */
  madeFor?: boolean;
  /** a value of that screen asked again ("Not right?"), until answered */
  reask?: string;
  /** values asked again there: told just now, yet they keep the screen showing */
  reasked?: string[];
  /** set when the tutorial opens, only for a job with a `part` */
  find?: FindState;
}

type Stage =
  | { k: 'diag'; id: string; params: Record<string, string>; i: number; tap?: string; started: boolean }
  /** bad: the `n` of each check gone past with a problem answer (part of the state, so Back takes it back) */
  | { k: 'routine'; id: string; i: number; tap?: string; made: number; looked?: number; bad?: number[] }
  /** hit: the check and state of a diagnosis that found the cause */
  | { k: 'job'; job: string; urgency?: string; params: Record<string, string>; hit?: { inspection: string; state: string } }
  | { k: 'tut'; t: TutState }
  | { k: 'shop'; summary: ShopSummary }
  | { k: 'not-covered'; message: string; job?: string }
  | { k: 'done'; title: string; minutes: number; askFixed: boolean; job?: string; marked: boolean }
  /** rest: the routine check as it was when it ended early, to finish it */
  | { k: 'todo'; title: string; looked: number; rest?: Extract<Stage, { k: 'routine' }> }
  | { k: 'exit'; kind: ExitKind; message: string; job?: string }
  | { k: 'closed' };

interface State {
  stage: Stage;
  /** the diagnosis this journey came from, to continue after "Did it fix it? No" */
  diag?: { id: string; params: Record<string, string>; next: number };
  /** labels of findings made in this journey, for the shop summary */
  found: string[];
  minutes: number;
  /** the kind of the flow open now, or of the last one (a screen between flows keeps it); see `Journey.kind` */
  kind?: Card['flowKind'];
  /** the flows whose intro the user has passed (`startFlow`), as `diag:<id>`, `routine:<id>`, `tut:<id>` */
  intro?: string[];
  /** a fact just answered against parts that disagreed on it: the offer to mark them as not sure shows (`parts-fix`) */
  fix?: string;
}

interface Snapshot {
  st: string;
  facts: string;
  findings: string;
  done: string;
  session: string;
  tools: string;
}

/** How a screen without a card is named in notes. */
const SCREEN_TITLE: Record<string, string> = {
  intro: 'Intro', tools: 'Tools and parts', exit: 'End of the guide', 'not-covered': 'Not covered yet', job: 'What now?',
  shop: 'For the shop', done: 'Done', todo: 'To-do result', keep: 'Keep what was learned', position: 'Which one?', 'tool-question': 'Do you have this tool?',
  'made-for': 'Made for your bike', 'parts-fix': 'Parts that disagree',
  'find-part': 'Find the part', 'part-look': 'Compare the part', 'part-stop': 'The part does not fit',
};

// ---------------------------------------------------------------- journey

/** What a move would lead to (`Journey.peek`): the screen, its title, and the bike's facts there (for the 3D view). */
export interface Peek {
  screen: Screen;
  title?: string;
  facts: Record<string, Value>;
}

/** Whether what the flow learns goes onto a garage bike. Asked once per flow (the keep screen). */
type Offer = 'ask' | 'saved' | 'skipped';

export class Journey {
  private st: State;
  /** the bike the flow works on: a copy, so answers reach the garage only when the user keeps them */
  private bike: Bike;
  /** the garage bike of the world, as it was at the start (never changed); null for an unknown bike */
  private readonly base: Bike | null;
  /** the user's tools: part of the journey, so Back takes back what the tools screen ticked */
  private tools: string[];
  private session: Session;
  private readonly date: string;
  private offer: Offer = 'ask';
  /** the name given on the keep screen for an unknown bike; undefined until then */
  private newBike: string | undefined;
  /**
   * Facts the user saved on the keep screen, and later ones while the offer stays "saved". Not in the
   * snapshot: Back undoes an answer for the flow, not what was saved.
   */
  private kept: Record<string, Value> = {};
  /** where each fact in `kept` that the garage did not hold yet was told: this flow, today */
  private keptFrom: Record<string, Told> = {};
  /** the tutorial this journey was started as (not one reached from a diagnosis or a job screen) */
  private readonly ownTutorial: string | undefined;
  private history: Snapshot[] = [];
  /** ids of the cards shown, in order, for feedback notes and the assistant */
  shownPath: string[] = [];
  /** the actions taken, `[name, ...args]` (see `ACTIONS`); with `world` and `start` it is the whole journey, to replay */
  log: Array<[string, ...any[]]> = [];
  /** the world as it was given, never changed */
  private readonly origin: World;
  private readonly startedAs: Start;
  /** what is known about the bike at the start, and from where (`knownBike`); nothing reads it yet */
  readonly known: Known;
  /** the known values nobody told (from the bike's catalog model and its components): never asked, never saved */
  private readonly fromSpec: Record<string, Value>;
  /** the facts known before this run (the garage bike's and the catalog's, not the preset): the rest was told in this run */
  private readonly atStart: Record<string, Value>;
  /** how deep inside an action the code is: only the outermost call is logged and settles */
  private depth = 0;

  /** The journey works on a deep copy of `world`; the original is never touched. */
  constructor(
    private c: Content,
    world: World,
    start: Start,
  ) {
    this.origin = clone(world);
    this.startedAs = clone(start);
    const w = clone(world);
    this.base = w.bike;
    this.tools = w.tools;
    this.session = w.session;
    this.date = w.date;
    const told = { ...(w.bike?.facts ?? {}), ...(w.preset ?? {}) };
    this.known = knownBike(c.bundle as Bundle & CatalogData, { facts: told, from: w.bike?.from, spec: w.bike?.spec ?? w.spec });
    this.fromSpec = Object.fromEntries(Object.entries(this.known.values).filter(([k]) => !this.known.from[k]?.some((s) => s.kind === 'told')));
    const facts = { ...this.fromSpec, ...told };
    this.atStart = { ...this.fromSpec, ...(w.bike?.facts ?? {}) };
    this.ownTutorial = 'tutorial' in start ? start.tutorial : undefined;
    this.bike = w.bike
      ? { ...w.bike, facts, findings: clone(w.bike.findings), done: clone(w.bike.done) }
      : { id: 'unknown', name: 'Unknown bike', facts, findings: [], added: '', done: {} };
    this.st = { stage: { k: 'closed' }, found: [], minutes: 0 };
    if ('diagnosis' in start) this.st.stage = { k: 'diag', id: start.diagnosis, params: start.params ?? {}, i: 0, started: false };
    else if ('tutorial' in start) this.st.stage = { k: 'tut', t: this.newTut(start.tutorial, start.params ?? {}) };
    else if ('check' in start) this.st.stage = { k: 'routine', id: start.check, i: 0, made: 0 };
    else this.st.stage = { k: 'job', job: start.job, urgency: start.urgency, params: start.params ?? {} };
    for (const name of ACTIONS) {
      const run = (this as any)[name] as (...args: any[]) => void;
      (this as any)[name] = (...args: any[]) => {
        // A call from inside another action (`backCard` calls `back`) is part of that action.
        if (this.depth > 0) return run.apply(this, args);
        this.log.push(clone([name, ...args]));
        this.depth++;
        try {
          run.apply(this, args);
        } finally {
          this.depth--;
        }
        // Reading the screen changes state (a diagnosis starts, answers come from the sitting): live, the UI
        // renders after each action, so a replay must read it at the same points.
        this.screen();
      };
    }
    this.screen();
  }

  /** The journey as a link holds it: what it started from and what was done since. Replay it with `Journey.replay`. */
  recording(): Recording {
    return { world: clone(this.origin), start: clone(this.startedAs), log: clone(this.log) };
  }

  /**
   * A new journey that does the recorded actions in order. An action that fails (a link made with other
   * content: a button or step that is not there) stops it: `journey` is the state before that action, `error` says which.
   */
  static replay(c: Content, rec: Recording): { journey: Journey; error?: string } {
    const journey = new Journey(c, rec.world, rec.start);
    for (const [i, [name, ...args]] of rec.log.entries()) {
      try {
        if (!(ACTIONS as readonly string[]).includes(name)) throw new Error('no such action');
        const wrong = misfit(journey.screen(), name, args);
        if (wrong) throw new Error(wrong);
        (journey as any)[name](...args);
      } catch (e) {
        const good = new Journey(c, rec.world, rec.start);
        for (const [n, ...a] of rec.log.slice(0, i)) (good as any)[n](...a);
        return { journey: good, error: `action ${i + 1} (${name}) failed: ${e instanceof Error ? e.message : String(e)}` };
      }
    }
    return { journey };
  }

  get bikeName(): string {
    return this.bike.name;
  }

  /** What this flow knows about the bike (garage facts plus answers so far). */
  get bikeFacts(): Record<string, Value> {
    return { ...this.bike.facts, ...this.partFacts() };
  }

  /** What the part found in the tutorial open now says about the bike (`FindState.facts`). */
  private partFacts(): Record<string, Value> {
    const s = this.st.stage;
    return (s.k === 'tut' && s.t.find?.facts) || {};
  }

  /** What the garage holds for this bike: its facts at the start plus what was saved (all of it, for a new bike). */
  private saved(): Record<string, Value> {
    return { ...(this.base?.facts ?? {}), ...this.kept };
  }

  /** The facts this flow knows that the user told: all but the values the catalog model and its components give. */
  private toldFacts(): Array<[string, Value]> {
    return Object.entries(this.bike.facts).filter(([k, v]) => !(k in this.fromSpec && String(this.fromSpec[k]) === String(v)));
  }

  /**
   * Facts this flow knows that the garage does not (all told ones for an unknown bike not saved). "unknown" only
   * where it replaces a known value (a part marked as not sure, `markNotSure`).
   */
  learned(): Array<[string, Value]> {
    const saved = this.saved();
    const replaces = (k: string) => k in this.fromSpec || (k in saved && String(saved[k]) !== UNKNOWN);
    return this.toldFacts().filter(([k, v]) => (String(v) !== UNKNOWN || replaces(k)) && String(saved[k]) !== String(v));
  }

  /**
   * What the garage should hold after the flow so far: the one place that says it. Findings and finished
   * jobs are the flow's own (a finding taken back by Back is gone); facts are the bike's own plus what
   * was saved on the keep screen, never a value from the catalog model; `from` dates what was saved.
   * `Store.apply` writes this; nothing else in the journey touches the garage.
   */
  garage(): GarageResult {
    const bike = this.base || this.newBike !== undefined
      ? {
          facts: this.saved(), from: { ...this.base?.from, ...this.keptFrom }, findings: clone(this.bike.findings), done: clone(this.bike.done),
          ...(!this.base && this.origin.spec ? { spec: clone(this.origin.spec) } : {}),
        }
      : null;
    return { bike, ...(this.newBike !== undefined ? { newBike: this.newBike } : {}), tools: [...this.tools], session: clone(this.session) };
  }

  /** While the offer is "saved", every told fact the flow knows goes to the garage, also after a Back. */
  private keepFacts(): void {
    if (this.offer !== 'saved') return;
    const saved = this.saved();
    const s = this.st.stage;
    const flow = s.k === 'diag' || s.k === 'routine' ? s.id : s.k === 'tut' ? s.t.id : s.k === 'job' ? s.job : undefined;
    for (const [k, v] of this.toldFacts()) {
      if (k in saved && String(saved[k]) === String(v)) continue;
      this.kept[k] = v;
      this.keptFrom[k] = { date: this.date, ...(flow ? { flow } : {}) };
    }
  }

  /** Keep screen: save what was learned. An unknown bike becomes a garage bike and needs a name. */
  keepSave(name?: string): void {
    if (!this.base && this.newBike === undefined) {
      if (!name?.trim()) return;
      this.newBike = name.trim();
      this.bike.name = this.newBike;
    }
    this.offer = 'saved';
    this.keepFacts();
  }

  /** Keep screen: go on without saving. Answers still count for this flow. */
  keepSkip(): void {
    this.offer = 'skipped';
  }

  /** What the assistant and feedback notes receive. */
  context(): { flow?: string; item?: string; unit?: string; title?: string; facts: Record<string, Value>; state: string[]; path: string[] } {
    const s = this.st.stage;
    const out = { facts: this.bikeFacts, state: [] as string[], path: [...this.shownPath] } as ReturnType<Journey['context']>;
    if (s.k === 'diag' || s.k === 'routine') out.flow = s.id;
    if (s.k === 'tut') out.flow = s.t.id;
    const scr = this.screen();
    if (scr.kind === 'card') {
      out.item = scr.card.id;
      out.unit = scr.card.unit;
      out.title = scr.card.title;
      out.state = scr.card.labels;
    } else if (scr.kind === 'question') {
      out.item = scr.key;
      out.unit = `card:fact:${scr.key}`;
      out.title = this.c.t(scr.fact?.question) || scr.key;
    } else if (scr.kind === 'choice') {
      out.item = scr.choice.id;
      out.unit = `card:choice:${scr.choice.id}`;
      out.title = scr.choice.question;
    } else if (scr.kind !== 'closed') {
      out.title = SCREEN_TITLE[scr.kind] ?? scr.kind;
    }
    return out;
  }

  // ------------------------------------------------------------ history

  private snapshot(): void {
    this.history.push({
      st: JSON.stringify(this.st),
      facts: JSON.stringify(this.bike.facts),
      findings: JSON.stringify(this.bike.findings),
      done: JSON.stringify(this.bike.done),
      session: JSON.stringify(this.session),
      tools: JSON.stringify(this.tools),
    });
  }

  /** Back by hand. Restores the journey, the facts learned, the findings made, the session and the tools since. */
  back(): void {
    const s = this.history.pop();
    if (!s) return;
    this.st = JSON.parse(s.st);
    this.bike.facts = JSON.parse(s.facts);
    this.bike.findings = JSON.parse(s.findings);
    this.bike.done = JSON.parse(s.done);
    this.session = JSON.parse(s.session);
    this.tools = JSON.parse(s.tools);
    this.keepFacts();
  }

  get canBack(): boolean {
    return this.history.length > 0;
  }

  /**
   * Back as the user means it (the Back button, a swipe down, the edge swipe): undoes the card's answer and
   * goes on to the previous screen. On the flow's first card it only undoes the answer. In a diagnosis or the
   * routine check it also undoes the answer of the check it goes back to.
   */
  backCard(): void {
    const id = () => {
      const s = this.screen();
      return s.kind === 'card' ? visitKey(s.card) : null;
    };
    const now = this.screen();
    // Inside the turn helper Back takes back one tap, a turn counted by mistake with it.
    if (now.kind === 'card' && now.card.turn) return this.back();
    const turned = this.st.stage.k === 'tut' ? clone(this.st.stage.t.turns) : undefined;
    const from = id();
    this.back();
    while (from !== null && this.canBack && id() === from) this.back();
    const to = id();
    const answered = () => {
      const s = this.st.stage;
      return (s.k === 'diag' || s.k === 'routine') && s.tap !== undefined;
    };
    while (to !== null && to !== from && this.canBack && answered() && id() === to) this.back();
    // A turn that was made stays made: an ending must name it, also after going back past its card.
    if (turned && this.st.stage.k === 'tut') this.st.stage.t.turns = turned;
  }

  // ------------------------------------------------------------ peeking

  /**
   * What `fn` leads to, without doing it: runs it, reads the screen, its title and the bike's facts, then puts
   * every field a move changes back as it was. The card column (`ui/flow.ts`) draws the cards around the
   * current one from this, so they are the very cards Next and Back lead to.
   */
  peek(fn: (j: Journey) => void): Peek {
    const keep = {
      st: JSON.stringify(this.st),
      bike: JSON.stringify(this.bike),
      offer: this.offer,
      newBike: this.newBike,
      kept: JSON.stringify(this.kept),
      keptFrom: JSON.stringify(this.keptFrom),
      history: this.history.slice(),
      log: this.log.slice(),
      shownPath: this.shownPath.slice(),
      session: JSON.stringify(this.session),
      tools: JSON.stringify(this.tools),
    };
    try {
      fn(this);
      return this.here();
    } finally {
      this.st = JSON.parse(keep.st);
      this.bike = JSON.parse(keep.bike);
      this.offer = keep.offer;
      this.newBike = keep.newBike;
      this.kept = JSON.parse(keep.kept);
      this.keptFrom = JSON.parse(keep.keptFrom);
      this.history = keep.history;
      this.log = keep.log;
      this.shownPath = keep.shownPath;
      this.session = JSON.parse(keep.session);
      this.tools = JSON.parse(keep.tools);
    }
  }

  /** What is on screen now, as a peek gives it. */
  private here(): Peek {
    return { screen: this.screen(), title: this.context().title, facts: this.bikeFacts };
  }

  /**
   * Up to `n` screens Back leads to from this card, one after another, nearest first: the cards before it, and the
   * screen before the first card. Empty when there is none or Back stays on this card.
   */
  peekBack(n = 1): Peek[] {
    const out: Peek[] = [];
    const s = this.screen();
    if (s.kind !== 'card' || s.card.turn) return out;
    this.peek((j) => {
      for (let id = visitKey(s.card); out.length < n && j.canBack;) {
        j.backCard();
        const t = j.screen();
        if (t.kind === 'card' && visitKey(t.card) === id) break;
        out.push(j.here());
        if (t.kind !== 'card') break;
        id = visitKey(t.card);
      }
    });
    return out;
  }

  /**
   * Up to `n` screens Next leads to from this card, one after another, nearest first. It stops after a screen that
   * is no card or a card that waits for its answer. `open`: Next leads there now. A card that still waits for an
   * answer gives only the card the answers that go on lead to (`open` false), when they all lead to the same one;
   * when they lead to different cards (a diagnosis) it gives none.
   */
  peekNext(n = 1): (Peek & { open: boolean })[] {
    const s = this.screen();
    if (s.kind !== 'card' || s.card.turn || s.card.ask) return [];
    const card = s.card;
    if (card.nextEnabled) {
      const out: (Peek & { open: boolean })[] = [];
      this.peek((j) => {
        for (let t = j.screen(); out.length < n && t.kind === 'card' && t.card.nextEnabled;) {
          j.next();
          const to = j.screen();
          if (to.kind === 'card' && visitKey(to.card) === visitKey(t.card)) break;
          out.push({ ...j.here(), open: true });
          t = to;
        }
      });
      return out;
    }
    const found = new Map<string, Peek>();
    for (const b of card.buttons) {
      const p = this.peek((j) => {
        j.tap(b.id);
        const t = j.screen();
        if (t.kind === 'card' && t.card.id === card.id && t.card.nextEnabled) j.next();
      });
      if (p.screen.kind === 'card' && p.screen.card.id !== card.id) found.set(p.screen.card.id, p);
    }
    return found.size === 1 ? [{ ...[...found.values()][0], open: false }] : [];
  }

  // ------------------------------------------------------------ facts and the reader

  private factValue = (k: string): Value | undefined => {
    const part = this.partFacts();
    if (k in part) return part[k];
    if (k in this.bike.facts) return this.bike.facts[k];
    if (this.session.unknown.includes(k)) return UNKNOWN;
    return undefined;
  };

  /** assumed: keys taken as answered, to look at the paths ahead (`factsScreen`, `toolsScreen`) */
  private reader(t?: TutState, assumed: Record<string, Value> = {}): Reader {
    const ask = (key: string): Value => {
      if (key in assumed) return assumed[key];
      if (key.startsWith('choice.')) {
        const v = t?.choices[key.slice(7)];
        if (v === undefined) throw new NeedKey(key);
        return v;
      }
      if (key.startsWith('tool.')) return this.toolValue(key.slice(5), t, true);
      const v = this.factValue(key);
      if (v !== undefined) return v;
      if (neverAsked(this.c.ix, key)) return UNKNOWN;
      throw new NeedKey(key);
    };
    const look = (key: string): Value => {
      if (key in assumed) return assumed[key];
      if (key.startsWith('choice.')) return t?.choices[key.slice(7)] ?? UNKNOWN;
      if (key.startsWith('tool.')) return this.toolValue(key.slice(5), t, false);
      return this.factValue(key) ?? UNKNOWN;
    };
    return { ask, branch: look, peek: look };
  }

  private toolValue(tool: string, t: TutState | undefined, asking: boolean): boolean {
    if (!t) return this.tools.includes(tool);
    if (this.impliedTools(t).includes(tool)) return true;
    if (t.tools) return t.tools.includes(tool);
    if (tool in t.toolAnswers) return t.toolAnswers[tool];
    if (asking) throw new NeedKey(`tool.${tool}`);
    return false;
  }

  private impliedTools(t: TutState): string[] {
    const out: string[] = [];
    for (const [id, opt] of Object.entries(t.choices)) {
      const o = this.c.ix.choices.get(id)?.options.find((x: any) => x.id === opt);
      for (const tool of o?.requires_tools ?? []) out.push(tool);
    }
    return out;
  }

  /** Runs a resolver; a missing key becomes the question to ask. */
  private tryResolve<T>(fn: () => T): { ok: T } | { need: string } {
    try {
      return { ok: fn() };
    } catch (e) {
      if (e instanceof NeedKey) return { need: e.key };
      throw e;
    }
  }

  private questionScreen(key: string, params: Record<string, string> = {}): Screen {
    if (key.startsWith('tool.')) return { kind: 'tool-question', tool: key.slice(5), canBack: this.canBack };
    const asked = Object.keys(this.bike.facts).length;
    const f = this.c.fact(key);
    const stage = this.with3d(key) ? stage3d(f, params) : undefined;
    const open = this.known.open[key];
    const disagree = open ? disagreement(open, this.names(), (v) => this.c.valueText(key, v)) : undefined;
    return { kind: 'question', key, fact: f, n: asked + 1, canBack: this.canBack, ...(stage ? { stage } : {}), ...(disagree ? { disagree } : {}) };
  }

  /** The names the wording of sources needs (`sourceLine`, `disagreement`); the garage uses the same. */
  private names(): SourceNames {
    return this.c.sourceNames();
  }

  /** A fact asked with the 3D view: it has any of focus, show, view, animation. */
  private with3d(key: string): boolean {
    const f = key.startsWith('choice.') || key.startsWith('tool.') ? undefined : this.c.fact(key);
    return !!f && ['focus', 'show', 'view', 'animation'].some((k) => f[k] !== undefined);
  }

  /**
   * The facts phase: the fact to ask next, in the order the flow's author wrote (`questions`).
   * A fact is asked only while a path still ahead reads it (`factsAhead` tries every open choice and answer).
   */
  private nextFact(order: string[] | undefined, run: (r: Reader) => unknown, t: TutState | undefined, params: Record<string, string>): string | undefined {
    return nextQuestion(order, factsAhead(this.c.ix, run, (assumed) => this.reader(t, assumed)), params);
  }

  /** Answer to a fact question; "unknown" is "I'll check later" and is kept for this sitting only. */
  answerFact(key: string, v: Value): void {
    this.snapshot();
    const s = this.st.stage;
    const again = s.k === 'tut' && s.t.reask === key;
    if (s.k === 'tut' && s.t.find?.asking === key) this.otherKind(s.t, key, v);
    if (String(v) === UNKNOWN) {
      if (!this.session.unknown.includes(key)) this.session.unknown.push(key);
      // asked again on "Made for your bike": the value known before no longer counts in this run
      if (again) delete this.bike.facts[key];
    } else {
      this.bike.facts[key] = v;
    }
    if (again) {
      s.t.reask = undefined;
      s.t.reasked = [...(s.t.reasked ?? []), key];
    }
    if (this.lostParts(key).length) this.st.fix = key;
    this.keepFacts();
  }

  /** The parts that said something else than the answer to `key`, where the bike's sources disagreed on it, and not marked yet. */
  private lostParts(key: string): Array<{ slot: string; name: string }> {
    const open = this.known.open[key];
    const v = this.bike.facts[key];
    if (!open || v === undefined) return [];
    const names = this.names();
    return lostParts(open, v)
      .filter((p) => String(this.bike.facts[p.slot]) !== UNKNOWN)
      .map((p) => ({ slot: p.slot, name: names.component(p.component) }));
  }

  /** The offer after an answer against parts (`State.fix`). */
  private fixScreen(key: string): Screen {
    const parts = this.lostParts(key);
    const slot = (k: string) => this.names().slot(k);
    const text = parts.length === 1
      ? `Then the ${slot(parts[0].slot)} on your list (${parts[0].name}) is probably not the one on your bike. Mark it as not sure?`
      : `Then these parts on your list are probably not the ones on your bike: ${parts.map((p) => `${slot(p.slot)} (${p.name})`).join(', ')}. Mark them as not sure?`;
    return { kind: 'parts-fix', key, parts, text, canBack: this.canBack };
  }

  /** The offer after an answer against parts: mark them as not sure. Saved like an answer (the keep screen's rules). */
  markNotSure(): void {
    const key = this.st.fix;
    if (!key) return;
    this.snapshot();
    for (const p of this.lostParts(key)) this.bike.facts[p.slot] = UNKNOWN;
    this.st.fix = undefined;
    this.keepFacts();
  }

  /** The offer after an answer against parts: leave them as they are. */
  leaveParts(): void {
    if (!this.st.fix) return;
    this.snapshot();
    this.st.fix = undefined;
  }

  answerTool(tool: string, has: boolean): void {
    const s = this.st.stage;
    if (s.k !== 'tut') return;
    this.snapshot();
    s.t.toolAnswers[tool] = has;
    this.beginIfReady(s.t);
  }

  answerPosition(param: string, value: string): void {
    this.snapshot();
    const s = this.st.stage;
    if (s.k === 'tut') s.t.params[param] = value;
    if (s.k === 'diag' || s.k === 'job') s.params[param] = value;
  }

  // ------------------------------------------------------------ screen

  screen(): Screen {
    // Right after the answer that went against parts, before anything else.
    if (this.st.fix) return this.fixScreen(this.st.fix);
    const s = this.flowScreen();
    if (this.offer !== 'ask' || s.kind === 'closed' || s.kind === 'intro' || s.kind === 'question' || s.kind === 'tool-question' || s.kind === 'position') return s;
    // The comparison has its own switch; a part still looked for has taught nothing.
    if (s.kind === 'find-part' || s.kind === 'part-look' || (s.kind === 'part-stop' && s.why !== 'other')) return s;
    // Once per flow, on the screen after the questions; for an unknown bike also at the end when
    // the flow made findings (to-do items need a garage bike).
    const learned = this.learned();
    const end = s.kind === 'done' || s.kind === 'todo' || s.kind === 'shop';
    const findings = this.base ? 0 : this.bike.findings.length;
    if (learned.length || (end && findings)) return { kind: 'keep', learned, bike: this.base?.name ?? null, findings, canBack: this.canBack };
    return s;
  }

  /**
   * The kind of the flow open now (each kind has its own colour in the app). A screen between flows (what now?,
   * the shop, a stop, the end) keeps the kind of the flow it came from; undefined before any flow (a job opened
   * from a to-do).
   */
  get kind(): Card['flowKind'] | undefined {
    return this.st.kind;
  }

  private flowScreen(): Screen {
    const s = this.st.stage;
    const kind = s.k === 'diag' ? 'diagnosis' : s.k === 'routine' || s.k === 'todo' ? 'routine' : s.k === 'tut' ? 'tutorial' : undefined;
    if (kind) this.st.kind = kind;
    if (s.k === 'tut') this.ensureFind(s.t);
    const intro = this.introScreen();
    if (intro) return intro;
    this.ensureDiagStarted();
    switch (s.k) {
      case 'closed':
        return { kind: 'closed' };
      case 'diag':
        return this.diagScreen(s);
      case 'routine':
        return this.routineScreen(s);
      case 'job':
        return this.jobScreen(s);
      case 'tut':
        return this.tutScreen(s.t);
      case 'shop':
        return { kind: 'shop', summary: s.summary, canBack: this.canBack };
      case 'not-covered':
        return { kind: 'not-covered', message: s.message, canBack: this.canBack };
      case 'done':
        return { kind: 'done', title: s.title, minutes: s.minutes, askFixed: s.askFixed, job: s.job, marked: s.marked, canBack: this.canBack };
      case 'todo':
        return { kind: 'todo', title: s.title, items: todos(this.bike), looked: s.looked, unchecked: s.rest ? this.routineLeft(s.rest) : [], canBack: this.canBack };
      case 'exit':
        return { kind: 'exit', exitKind: s.kind, message: s.message, canJump: false, putBack: [], labels: [], scene: { hides: [] }, canBack: this.canBack };
    }
  }

  close(): void {
    this.st.stage = { k: 'closed' };
  }

  /** Minutes of the cards shown so far. */
  get minutes(): number {
    return this.st.minutes;
  }

  /** Which flow the current screen belongs to. */
  get stageKind(): string {
    return this.st.stage.k;
  }

  /** The id of the flow being run (diagnosis, routine check or tutorial). */
  get flowId(): string | undefined {
    const s = this.st.stage;
    return s.k === 'diag' || s.k === 'routine' ? s.id : s.k === 'tut' ? s.t.id : undefined;
  }

  // ------------------------------------------------------------ intro

  /** The intro this stage still owes, by key (`State.intro`); undefined once its flow has begun. */
  private introKey(): string | undefined {
    const s = this.st.stage;
    if (s.k === 'diag') return s.started ? undefined : `diag:${s.id}`;
    if (s.k === 'routine') return `routine:${s.id}`;
    if (s.k === 'tut') return s.t.started ? undefined : `tut:${s.t.id}`;
    return undefined;
  }

  /** The flow's intro, or null when it was passed (or the flow cannot run: its own screen says why). */
  private introScreen(): Extract<Screen, { kind: 'intro' }> | null {
    const key = this.introKey();
    if (!key || this.st.intro?.includes(key)) return null;
    const s = this.st.stage;
    const st = this.startedAs;
    const startKind: Card['flowKind'] | undefined = 'diagnosis' in st ? 'diagnosis' : 'check' in st ? 'routine' : 'tutorial' in st ? 'tutorial' : undefined;
    const base = { kind: 'intro' as const, canBack: this.canBack };
    /** checks: what they take and how many are rides */
    const ofChecks = (defs: any[]) => ({
      count: defs.length,
      rides: defs.filter((d) => d?.ride).length,
      minutes: defs.length ? roughMinutes(defs.reduce((a, d) => a + (d?.minutes ?? 0), 0), defs.reduce((a, d) => a + (d?.minutes ?? 0), 0)) : null,
    });
    if (s.k === 'diag') {
      const d = this.c.ix.diagnoses.get(s.id);
      if (!d) return null;
      // a bike the diagnosis does not cover hears so at once
      const res = this.diagRun(s);
      if ('ok' in res && res.ok.exit) return null;
      const from = startKind === 'diagnosis' ? undefined : startKind;
      return { ...base, flowKind: 'diagnosis', flow: s.id, title: d.symptom, from, ...ofChecks((d.checks ?? []).map((x: any) => this.c.inspection(x.inspect))) };
    }
    if (s.k === 'routine') {
      const ch = this.c.ix.checks.get(s.id);
      if (!ch) return null;
      return { ...base, flowKind: 'routine', flow: s.id, title: ch.title, ...ofChecks(this.routineItems(s.id).map((x) => x.def)) };
    }
    if (s.k !== 'tut') return null;
    const def = this.c.ix.tutorials.get(s.t.id);
    if (!def || this.wrongBike(s.t, def) || s.t.find?.step === 'stop') return null;
    // Every way this bike can still take: the most steps, the shortest and longest time.
    const ways = this.waysOf(def, s.t.params);
    const parts = this.c.coveredParts(def.job).length;
    const mins = ways.map((w) => minutesOf(w));
    return {
      ...base, flowKind: 'tutorial', flow: s.t.id, title: this.c.jobTitle(def.job ?? def.id),
      minutes: mins.length ? roughMinutes(Math.min(...mins), Math.max(...mins)) : null,
      count: Math.max(0, ...ways.map((w) => w.length)),
      rides: 0,
      ...(parts ? { parts } : {}),
      difficulty: def.difficulty,
      from: startKind === 'tutorial' ? undefined : startKind,
    };
  }

  /** Intro: begin the flow. */
  startFlow(): void {
    const key = this.introKey();
    if (!key || this.st.intro?.includes(key)) return;
    this.snapshot();
    this.st.intro = [...(this.st.intro ?? []), key];
  }

  // ------------------------------------------------------------ cards

  private positionOf(params: Record<string, Record<string, any>> | undefined, have: Record<string, string>): Screen | null {
    for (const [name, p] of Object.entries(params ?? {})) {
      if (!(name in have)) return { kind: 'position', param: name, values: p.values, canBack: this.canBack };
    }
    return null;
  }

  /** A check's card; `leads` (the flow item's, per state) makes a tapped state read bad or good. */
  private inspectionCard(flowKind: Card['flowKind'], flow: string, insp: any, id: string, params: Record<string, string>, tap: string | undefined, leads: Record<string, Lead | null>, extra: Partial<Card>): Card {
    const st = insp.states.find((x: any) => x.id === tap);
    return {
      flow, flowKind, itemKind: 'inspect', id, unit: `card:inspection:${insp.id}`,
      kindLabel: 'Check',
      title: insp.title,
      text: this.c.fill(insp.text, this.factValue, params),
      details: this.c.details(insp, this.factValue, params),
      help: { why: this.c.fill(insp.why, this.factValue, params), how: this.c.fill(insp.how, this.factValue, params) },
      needs: (insp.tools?.required ?? []).map((x: any) => this.c.toolName(typeof x === 'string' ? x : x.id)),
      question: 'What do you see on your bike?',
      buttons: insp.states.map((x: any) => ({ id: x.id, label: x.label })),
      chosen: tap,
      chosenText: st?.meaning,
      chosenTone: st ? (leads[st.id] ? 'bad' : 'good') : undefined,
      chosenLead: st && leads[st.id]?.job ? { job: leads[st.id]!.job!, urgency: leads[st.id]!.urgency } : undefined,
      nextEnabled: !!tap,
      nextLabel: 'Next',
      canBack: this.canBack,
      progress: 0,
      warnings: [],
      labels: [],
      jumped: false,
      stage: { ...stage3d(insp, params), scene: { hides: [] }, sceneBefore: { hides: [] } },
      ...extra,
    };
  }

  /** Taps a button on the current card (a step's button id or an inspection's state id). */
  tap(id: string): void {
    const s = this.st.stage;
    this.snapshot();
    if (s.k === 'diag' || s.k === 'routine') s.tap = id;
    else if (s.k === 'tut') this.tutTap(s.t, id);
  }

  /** Clears the tap on the current card ("choose again"). */
  untap(): void {
    const s = this.st.stage;
    this.snapshot();
    if (s.k === 'diag' || s.k === 'routine') s.tap = undefined;
    else if (s.k === 'tut') {
      const idx = s.t.path[s.t.path.length - 1];
      delete s.t.taps[String(idx)];
      s.t.exitAt = undefined;
      s.t.helper = undefined;
    }
  }

  next(): void {
    const s = this.st.stage;
    const scr = this.screen();
    if (scr.kind === 'card' && !scr.card.nextEnabled) return;
    this.snapshot();
    if (s.k === 'diag') this.diagNext(s);
    else if (s.k === 'routine') this.routineNext(s);
    else if (s.k === 'tut') {
      if (s.t.started) this.tutNext(s.t);
    }
  }

  private recordFinding(inspection: string, state: string, pos: string | undefined, hit: Lead | null, source: string): void {
    const insp = this.c.inspection(inspection);
    const st = insp?.states.find((x: any) => x.id === state);
    addFinding(this.bike, { inspection, pos, state, job: hit?.job, urgency: hit?.urgency, source, date: this.date });
    if (hit && st) this.st.found.push(st.label);
  }

  // ------------------------------------------------------------ diagnosis

  private diagRun(s: Extract<Stage, { k: 'diag' }>): { ok: DiagnosisRun } | { need: string } {
    const d = this.c.ix.diagnoses.get(s.id);
    return this.tryResolve(() => resolveDiagnosis(this.c.ix, d, this.reader(), s.params));
  }

  private diagScreen(s: Extract<Stage, { k: 'diag' }>): Screen {
    const d = this.c.ix.diagnoses.get(s.id);
    if (!d) return { kind: 'not-covered', message: 'This symptom is not covered yet.', canBack: this.canBack };
    const pos = this.positionOf(d.params, s.params);
    if (pos) return pos;
    const q = this.nextFact(d.questions, (r) => resolveDiagnosis(this.c.ix, d, r, s.params), undefined, s.params);
    if (q) return this.questionScreen(q, s.params);
    const res = this.diagRun(s);
    if ('need' in res) return this.questionScreen(res.need, s.params);
    const run = res.ok;
    if (run.exit) return { kind: 'not-covered', message: run.exit.message, canBack: this.canBack };
    const ch = run.checks[s.i];
    if (!ch) return { kind: 'closed' };
    const visible = run.checks.filter((x) => !x.skipped);
    const n = visible.indexOf(ch) + 1;
    return {
      kind: 'card',
      card: this.inspectionCard('diagnosis', s.id, ch.def, ch.id, s.params, s.tap, ch.hits, {
        progress: (n - 1) / visible.length,
        position: { n, of: visible.length },
      }),
    };
  }

  /** Moves the diagnosis to the next check that is shown, answering repeated ones from the session. */
  private diagAdvance(s: Extract<Stage, { k: 'diag' }>, run: DiagnosisRun): void {
    while (s.i < run.checks.length) {
      const ch = run.checks[s.i];
      if (ch.skipped) {
        s.i++;
        continue;
      }
      const earlier = this.session.answers[ch.id];
      if (earlier === undefined) return;
      // Never the same check twice in a session: the earlier answer decides.
      if (this.diagDecide(s, run, earlier)) return;
    }
    if (s.i >= run.checks.length) {
      const d = this.c.ix.diagnoses.get(s.id);
      this.st.diag = undefined;
      // All fine: its job, as before; its text and urgency are for the screens to show (part D2b).
      this.st.stage = { k: 'job', job: d.all_fine.leads_to.job, params: s.params };
    }
  }

  /** Applies a state at check s.i. Returns true when the diagnosis ended with a hit. */
  private diagDecide(s: Extract<Stage, { k: 'diag' }>, run: DiagnosisRun, state: string): boolean {
    const ch = run.checks[s.i];
    this.session.answers[ch.id] = state;
    const hit = ch.hits[state] ?? null;
    this.recordFinding(ch.id, state, s.params.pos, hit, s.id);
    s.i++;
    s.tap = undefined;
    if (hit) {
      this.st.diag = { id: s.id, params: s.params, next: s.i };
      this.st.stage = { k: 'job', job: hit.job!, urgency: hit.urgency, params: s.params, hit: { inspection: ch.id, state } };
      return true;
    }
    return false;
  }

  private diagNext(s: Extract<Stage, { k: 'diag' }>): void {
    const res = this.diagRun(s);
    if (!('ok' in res) || res.ok.exit) return;
    if (!s.started) {
      s.started = true;
      this.diagAdvance(s, res.ok);
      return;
    }
    const ch = res.ok.checks[s.i];
    if (!ch || s.tap === undefined) return;
    this.shownPath.push(ch.id);
    this.st.minutes += ch.def.minutes ?? 0;
    if (this.diagDecide(s, res.ok, s.tap)) return;
    this.diagAdvance(s, res.ok);
  }

  /** The diagnosis starts on its first check once its questions are answered. */
  private ensureDiagStarted(): void {
    const s = this.st.stage;
    if (s.k !== 'diag' || s.started) return;
    const res = this.diagRun(s);
    if (!('ok' in res) || res.ok.exit) return;
    s.started = true;
    this.diagAdvance(s, res.ok);
  }

  // ------------------------------------------------------------ routine check

  private routineItems(id: string): Array<{ inspect: string; key: string; pos?: string; def: any; leads: Record<string, Lead | null> }> {
    const ch = this.c.ix.checks.get(id);
    const out: Array<{ inspect: string; key: string; pos?: string; def: any; leads: Record<string, Lead | null> }> = [];
    for (const item of ch?.inspections ?? []) {
      const def = this.c.inspection(item.inspect);
      if (!def) continue;
      const leads = leadsOf(item, def);
      for (const pos of item.pos ?? [undefined]) out.push({ inspect: item.inspect, key: pos ? `${item.inspect}.${pos}` : item.inspect, pos, def, leads });
    }
    return out;
  }

  /** Whether a check of the routine check applies to this bike (its `applies_when`), or the fact still needed to tell. */
  private routineApplies(it: { pos?: string; def: any }): { ok: boolean } | { need: string } {
    const params: Record<string, string> = it.pos ? { pos: it.pos } : {};
    return this.tryResolve(() => !it.def.applies_when || evaluate(substCondition(it.def.applies_when, params), this.reader().ask));
  }

  /** The titles of the checks still ahead that apply to this bike (one whose answer needs a fact not known yet counts). */
  private routineLeft(s: Extract<Stage, { k: 'routine' }>): string[] {
    return this.routineItems(s.id).slice(s.i).filter((it) => {
      const res = this.routineApplies(it);
      return 'need' in res || res.ok;
    }).map((it) => it.def.title);
  }

  private routineScreen(s: Extract<Stage, { k: 'routine' }>): Screen {
    const items = this.routineItems(s.id);
    // The facts phase first, in the author's order; then skip what does not apply to this bike.
    const check = this.c.ix.checks.get(s.id);
    const q = this.nextFact(check?.questions, (r) => readRoutine(this.c.ix, check, r), undefined, {});
    if (q) return this.questionScreen(q);
    while (s.i < items.length) {
      const it = items[s.i];
      const res = this.routineApplies(it);
      if ('need' in res) return this.questionScreen(res.need, it.pos ? { pos: it.pos } : {});
      if (res.ok) break;
      s.i++;
    }
    if (s.i >= items.length) {
      this.st.stage = { k: 'todo', title: this.c.ix.checks.get(s.id)?.title ?? 'Routine check', looked: s.looked ?? 0 };
      return this.screen();
    }
    const it = items[s.i];
    const shown = items.length;
    return {
      kind: 'card',
      card: this.inspectionCard('routine', s.id, it.def, it.key, (it.pos ? { pos: it.pos } : {}) as Record<string, string>, s.tap, it.leads, {
        progress: s.i / shown,
        position: { n: s.i + 1, of: shown, bad: s.bad ?? [] },
      }),
    };
  }

  private routineNext(s: Extract<Stage, { k: 'routine' }>): void {
    const items = this.routineItems(s.id);
    const it = items[s.i];
    if (!it || s.tap === undefined) return;
    // A lead to a diagnosis is content only so far: its to-do (opening the diagnosis) comes with part D2b.
    const lead = it.leads[s.tap]?.job ? it.leads[s.tap] : null;
    this.shownPath.push(it.key);
    this.st.minutes += it.def.minutes ?? 0;
    this.recordFinding(it.inspect, s.tap, it.pos, lead, s.id);
    if (!it.pos) this.session.answers[it.key] = s.tap;
    if (lead) s.made++;
    // the same test as the card's chosenTone 'bad', so a segment that showed red stays red
    if (it.leads[s.tap]) s.bad = [...(s.bad ?? []), s.i + 1];
    s.looked = (s.looked ?? 0) + 1;
    s.i++;
    s.tap = undefined;
  }

  /**
   * After a problem answer the routine check can end early (Next, going on, is recommended):
   * the answer counts as with Next, then the result shows what was found so far and what is left unchecked.
   */
  stopCheck(): void {
    const s = this.st.stage;
    if (s.k !== 'routine' || s.tap === undefined || !this.routineItems(s.id)[s.i]?.leads[s.tap]) return;
    this.snapshot();
    this.routineNext(s);
    const title = this.c.ix.checks.get(s.id)?.title ?? 'Routine check';
    this.st.stage = { k: 'todo', title, looked: s.looked ?? 0, ...(this.routineLeft(s).length ? { rest: s } : {}) };
  }

  /** The result of a routine check that ended early: go on with the checks left. */
  finishCheck(): void {
    const s = this.st.stage;
    if (s.k !== 'todo' || !s.rest) return;
    this.snapshot();
    this.st.stage = s.rest;
  }

  // ------------------------------------------------------------ job screen

  /** The complete paths of a tutorial for this bike, over the choices still open; before its part is known, over the families it covers. */
  private waysOf(def: any, params: Record<string, string>): PathItem[][] {
    const known: Record<string, Value> = { ...this.bikeFacts };
    for (const k of this.session.unknown) known[k] ??= UNKNOWN;
    const families = Object.keys(this.partFacts()).length ? [] : this.c.coveredFamilies(def.job);
    return (families.length ? families.map((f) => ({ ...known, ...f.facts })) : [known]).flatMap((facts) =>
      enumerate(this.c.ix, (r) => resolveTutorial(this.c.ix, def, r, params), facts).filter((x) => !x.result.exit).map((x) => combined(x.result)));
  }

  /** Time of the complete paths of a tutorial for this bike, over the choices still open. */
  tutorialTime(tutorialId: string, params: Record<string, string> = {}): string | null {
    const t = this.c.ix.tutorials.get(tutorialId);
    if (!t) return null;
    const mins = this.waysOf(t, params).map((w) => minutesOf(w));
    if (!mins.length) return null;
    return roughMinutes(Math.min(...mins), Math.max(...mins));
  }

  private findingLabels(job?: string): string[] {
    const out = new Set(this.st.found);
    for (const f of todos(this.bike)) {
      if (job && f.job !== job) continue;
      const st = this.c.inspection(f.inspection)?.states.find((x: any) => x.id === f.state);
      if (st) out.add(st.label);
    }
    return [...out];
  }

  private jobScreen(s: Extract<Stage, { k: 'job' }>): Screen {
    const job = this.c.job(s.job);
    if (!job) return { kind: 'not-covered', message: 'This repair is not covered yet.', canBack: this.canBack };
    const t = this.c.tutorialForJob(s.job);
    const st = s.hit && this.c.inspection(s.hit.inspection)?.states.find((x: any) => x.id === s.hit!.state);
    return {
      kind: 'job',
      job,
      urgency: s.urgency,
      ...(st ? { cause: { text: this.c.fill(st.meaning, this.factValue, s.params), saw: this.c.fill(st.label, this.factValue, s.params) } } : {}),
      diy: t ? { minutes: this.tutorialTime(t.id, s.params), difficulty: t.difficulty } : undefined,
      tell: job.shop?.tell ?? '',
      findings: this.findingLabels(s.job),
      price: this.c.priceText(s.job),
      canBack: this.canBack,
    };
  }

  jobDiy(): void {
    const s = this.st.stage;
    if (s.k !== 'job') return;
    const t = this.c.tutorialForJob(s.job);
    if (!t) return;
    this.snapshot();
    this.st.stage = { k: 'tut', t: this.newTut(t.id, { ...s.params }) };
  }

  jobShop(): void {
    const s = this.st.stage;
    if (s.k !== 'job') return;
    this.snapshot();
    this.st.stage = { k: 'shop', summary: this.shopSummary(s.job, []) };
  }

  shopSummary(jobId: string | undefined, extra: string[], stillSet: string[] = []): ShopSummary {
    const job = jobId ? this.c.job(jobId) : undefined;
    const facts = Object.entries(this.bikeFacts)
      .filter((e) => !(e[0] in this.partFacts() && neverAsked(this.c.ix, e[0])))
      .filter(([, v]) => String(v) !== UNKNOWN)
      .map(([k, v]) => `${this.c.fact(k)?.question ? this.c.t(this.c.fact(k).question) : k}: ${this.c.valueText(k, v)}`);
    return {
      title: job?.title ?? 'Shop summary',
      bike: this.bike.name,
      facts,
      tell: job?.shop?.tell,
      findings: this.findingLabels(jobId),
      extra,
      stillSet,
      price: jobId ? this.c.priceText(jobId) : undefined,
    };
  }

  // ------------------------------------------------------------ tutorial

  private newTut(id: string, params: Record<string, string>): TutState {
    return {
      id, params, choices: {}, tools: null, ticked: [...this.tools], toolAnswers: {},
      started: false, path: [], taps: {}, jumped: false,
    };
  }

  private tutRun(t: TutState): { ok: TutorialRun } | { need: string } {
    const def = this.c.ix.tutorials.get(t.id);
    return this.tryResolve(() => resolveTutorial(this.c.ix, def, this.reader(t), t.params));
  }

  private labelsAt(t: TutState, all: PathItem[], upTo: number): Set<string> {
    const state = new Set<string>();
    for (const idx of t.path.slice(0, upTo + 1)) {
      const it = all[idx];
      if (it.kind !== 'step') continue;
      for (const l of it.def.clears ?? []) state.delete(substParams(l, t.params));
      for (const l of it.def.sets ?? []) state.add(substParams(l, t.params));
    }
    return state;
  }

  private skippedSet(t: TutState, all: PathItem[]): Set<number> {
    const out = new Set<number>();
    for (const idx of t.path) {
      const tap = t.taps[String(idx)];
      if (tap === undefined) continue;
      const b = all[idx].buttons.find((x) => x.id === tap);
      for (const i of skippedBy(all, idx, b)) out.add(i);
    }
    return out;
  }

  /** Outcome of a tap on an item: continue, block or exit. */
  private outcomeOf(it: PathItem, tap: string | undefined): { kind: 'continue' | 'block' | 'exit' | 'none'; exit?: any; text?: string; good?: boolean } {
    if (tap === undefined) return { kind: 'none' };
    if (it.kind === 'inspect') {
      const o = it.outcomes?.[tap];
      const st = it.def.states.find((x: any) => x.id === tap);
      if (o && typeof o === 'object' && o.block) return { kind: 'block', text: o.block };
      if (o && typeof o === 'object' && o.exit) return { kind: 'exit', exit: o.exit, text: st?.meaning };
      return { kind: 'continue', text: st?.meaning, good: true };
    }
    const b = buttonOf(it, tap);
    if (!b) return { kind: 'none' };
    if (b.block) return { kind: 'block', text: b.block };
    if (b.exit) return { kind: 'exit', exit: b.exit, text: b.text };
    return { kind: 'continue', text: b.text, good: true };
  }

  /**
   * Answers are the exception (content/CLAUDE.md): on a step with a question, and on an
   * inspection with a default in a tutorial, Next means the goal is met and is never locked.
   */
  private nextAnswers(it: PathItem): boolean {
    return it.kind === 'inspect' ? it.def.default !== undefined : !!it.def.question;
  }

  /** Must the user tap before Next? Inspections always; steps that can block or exit. Not where Next answers. */
  private needsTap(it: PathItem): boolean {
    if (this.nextAnswers(it)) return false;
    if (it.kind === 'inspect') return true;
    return it.buttons.some((b) => b.block || b.exit);
  }

  /**
   * The next item index after `from` on this path: not skipped by a button, within the sequence
   * after a jump (finish is skipped), and not an inspection already answered in this session
   * before the work started (content-model.md: never the same check twice). Returns the index and the auto-answered items passed on the way.
   */
  private nextIndex(t: TutState, all: PathItem[], run: TutorialRun, from: number = this.mainAt(t, run)): { idx?: number; auto: Array<{ idx: number; state: string }> } {
    const skipped = this.skippedSet(t, all);
    const limit = run.sequence.length + (t.jumped ? 0 : run.finish.length);
    let workStarted = t.path.some((i) => all[i].kind === 'step');
    const auto: Array<{ idx: number; state: string }> = [];
    for (let i = from + 1; i < limit; i++) {
      const it = all[i];
      if (skipped.has(i) || this.nothingBack(t, it)) continue;
      if (it.kind === 'inspect' && !workStarted) {
        const earlier = this.session.answers[it.id];
        if (earlier !== undefined) {
          const o = this.outcomeOf(it, earlier);
          if (o.kind === 'continue') {
            auto.push({ idx: i, state: earlier });
            continue;
          }
          // An earlier answer that blocks or exits is shown, already tapped.
          auto.push({ idx: i, state: earlier });
          return { idx: i, auto };
        }
      }
      if (it.kind === 'step') workStarted = true;
      return { idx: i, auto };
    }
    return { auto };
  }

  private tutScreen(t: TutState): Screen {
    const def = this.c.ix.tutorials.get(t.id);
    if (!def) return { kind: 'not-covered', message: 'This guide is not available.', canBack: this.canBack };
    if (!t.started) return this.preScreen(t, def);
    const res = this.tutRun(t);
    if (!('ok' in res)) return this.questionScreen(res.need, t.params);
    const run = res.ok;
    const all = this.itemsOf(t, run);
    const p = t.path.length - 1;
    const idx = t.path[p];
    const it = all[idx];
    const labels = this.labelsAt(t, all, p);
    for (const l of this.marksNow(t, it)) labels.add(l);
    if (t.end) return this.endScreen(t, def, all, labels);
    if (t.exitAt !== undefined && t.exitAt === idx) {
      const o = this.outcomeOf(it, t.taps[String(idx)]);
      const ex = o.exit;
      const target = ex.show_how_from ? findJumpTarget(run, idx, ex.show_how_from) : undefined;
      return {
        kind: 'exit',
        exitKind: ex.kind,
        message: ex.text,
        canJump: labels.size > 0 && target !== undefined,
        putBack: [...labels].map((l) => this.c.stateLabel(l)?.put_back).filter(Boolean),
        labels: [...labels],
        scene: this.c.scene(labels),
        canBack: this.canBack,
      };
    }
    // The default state (taken by Next) has no button: the card shows it as not answered.
    const tap = it.kind === 'inspect' && t.taps[String(idx)] === it.def.default ? undefined : t.taps[String(idx)];
    const o = this.outcomeOf(it, tap);
    const chosen = tap === undefined ? undefined : it.buttons.find((b) => b.id === tap.split('/')[0]);
    const sub = chosen && tap!.includes('/') ? buttonOf(it, tap!) : undefined;
    const nxt = this.nextIndex(t, all, run);
    const remaining = this.countRemaining(t, all, run);
    // After a detour the steps are counted on the straight list, where the user can also be sent back.
    const n = t.extra?.length ? this.stepsDone(t, run) : t.path.length;
    const progress = t.extra?.length ? (n - 1) / (n + remaining) : Math.max(t.progress ?? 0, (n - 1) / (n + remaining));
    const helper = this.turnView(t, sub ?? chosen, stage3d(it.def, t.params));
    const asks = chosen?.buttons && !helper ? { question: chosen.question as string, buttons: this.fitting(t, chosen.buttons).map((b) => ({ id: `${chosen.id}/${b.id}`, label: b.label as string })), ...(sub ? { chosen: tap } : {}) } : undefined;
    const before = t.path.slice(0, -1).filter((i) => all[i]?.id === it.id).length;
    const card: Card = {
      flow: t.id, flowKind: 'tutorial', itemKind: it.kind, id: it.id,
      unit: `card:${it.kind === 'inspect' ? 'inspection' : 'step'}:${it.def.id}`,
      kindLabel: it.kind === 'inspect' ? 'Check' : it.def.kind === 'safety_check' ? 'Safety check' : it.def.kind === 'check' ? 'Check' : 'Step',
      safety: it.kind !== 'inspect' && it.def.kind === 'safety_check',
      title: it.def.title,
      text: this.c.fill(it.generic ? it.def.generic_text : it.def.text, this.factValue, t.params),
      details: this.c.details(it.def, this.factValue, t.params, this.reader(t).peek),
      help: { why: this.c.fill(it.def.why, this.factValue, t.params), how: this.c.fill(it.def.how, this.factValue, t.params) },
      needs: [...it.tools.required.map((x) => this.c.toolName(x)), ...it.tools.one_of.map((u) => u.options.map((x) => this.c.toolName(x)).join(' or '))],
      question: it.def.question ?? (it.kind === 'inspect' || it.buttons.length ? 'What do you see on your bike?' : undefined),
      buttons: it.kind === 'inspect'
        ? it.def.states.filter((x: any) => x.id !== it.def.default).map((x: any) => ({ id: x.id, label: x.label }))
        : it.buttons.map((b) => ({ id: b.id, label: b.label })),
      chosen: tap?.split('/')[0],
      chosenText: o.text === undefined ? undefined : this.c.fill(o.text, this.factValue, t.params),
      chosenTone: o.kind === 'block' || o.kind === 'exit' ? 'bad' : o.kind === 'continue' ? (it.kind === 'inspect' ? 'good' : 'info') : undefined,
      solution: helper ? helper.solution : (it.kind === 'step' && tap !== undefined ? substNames(buttonOf(it, tap)?.solution, t.params) : undefined),
      ...(asks ? { ask: asks } : {}),
      ...(helper ? { turn: helper.view } : {}),
      ...(it.def.turn ? { count: this.countView(t, it) } : {}),
      ...(it.def.chain_moves && def.chain_off ? { chainOff: { label: def.chain_off.label, question: def.chain_off.question, buttons: def.chain_off.buttons.map((b: any) => ({ id: b.id, label: b.label })) } } : {}),
      ...(before ? { again: before } : {}),
      ...(this.detourAt(t, run) ? { detour: true } : {}),
      nextAnswers: this.nextAnswers(it),
      nextEnabled: !helper && !(asks && !sub) && (this.nextAnswers(it) || o.kind === 'continue' || (o.kind === 'none' && !this.needsTap(it))),
      nextLabel: nxt.idx === undefined && !t.ahead?.length && !buttonOf(it, tap ?? '')?.go ? 'Finish' : 'Next',
      canBack: this.canBack,
      progress,
      position: { n, of: n + remaining },
      warnings: [...labels].map((l) => this.c.stateLabel(l)?.warning).filter(Boolean),
      labels: [...labels],
      jumped: t.jumped,
      stage: { ...stage3d(it.def, t.params), scene: this.c.scene(labels), sceneBefore: this.c.scene(this.labelsAt(t, all, p - 1)), ...helper?.stage },
    };
    return { kind: 'card', card };
  }

  /** Cards still ahead after `idx` on the straight path (without taps that are not made yet). */
  private countRemaining(t: TutState, all: PathItem[], run: TutorialRun, idx: number = this.mainAt(t, run)): number {
    let n = 0;
    let at = idx;
    const probe: TutState = { ...t, path: [...t.path] };
    for (;;) {
      const nx = this.nextIndex(probe, all, run, at);
      if (nx.idx === undefined) return n;
      n++;
      probe.path.push(nx.idx);
      at = nx.idx;
    }
  }

  // ------------------------------------------------------------ detours, turns, endings

  /** The cards of this run by the indexes of `path`: the straight list, then every visit an answer led to. */
  private itemsOf(t: TutState, run: TutorialRun): PathItem[] {
    const main = combined(run);
    return [...main, ...(t.extra ?? []).map((v) => (v.main !== undefined ? main[v.main] : this.cardsFor(t, [v.id])[0]))];
  }

  private cardsFor(t: TutState, go: any[]): PathItem[] {
    const look = this.reader(t).branch;
    return resolveCards(this.c.ix, go, { ask: look, branch: look, peek: look }, t.params);
  }

  /** The straight list's card the user is on, or was on before the detour; -1 before the first. */
  private mainAt(t: TutState, run: TutorialRun): number {
    const len = run.sequence.length + run.finish.length;
    for (let p = t.path.length - 1; p >= 0; p--) {
      const i = t.path[p];
      const main = i < len ? i : t.extra![i - len].main;
      if (main !== undefined) return main;
    }
    return -1;
  }

  private detourAt(t: TutState, run: TutorialRun): boolean {
    const i = t.path[t.path.length - 1] - run.sequence.length - run.finish.length;
    return i >= 0 && t.extra![i].main === undefined;
  }

  /** How many steps of the straight list are behind the user, with the one they are on. */
  private stepsDone(t: TutState, run: TutorialRun): number {
    const len = run.sequence.length + run.finish.length;
    const at = this.mainAt(t, run);
    return Math.max(1, new Set(t.path.map((i) => (i < len ? i : t.extra![i - len].main)).filter((i) => i !== undefined && i <= at)).size);
  }

  /** A card that gives back counted turns has nothing to do while none are counted. */
  private nothingBack(t: TutState, it: PathItem): boolean {
    return !!it.def.turn?.back && !t.turns?.counted[cureOf(this.c.controls(), it.def.fixes)?.control.node ?? ''];
  }

  /** The labels answers set, with the current answer's. */
  private marksNow(t: TutState, it: PathItem): string[] {
    const b = it.kind === 'step' ? buttonOf(it, t.taps[String(t.path[t.path.length - 1])] ?? '') : undefined;
    return [...new Set([...(t.marks ?? []), ...(b?.sets ?? [])])];
  }

  private fitting(t: TutState, buttons: any[]): any[] {
    return buttons.filter((b) => evaluate(substCondition(b.when, t.params), this.reader(t).peek));
  }

  /** The user went on from this card. clean: without a problem, so a label it clears is right again. */
  private passed(t: TutState, it: PathItem, clean: boolean): void {
    for (const l of it.def.clears ?? []) if (t.turns) forget(t.turns, l);
    if (clean) t.marks = t.marks?.filter((l) => !(it.def.clears ?? []).includes(l));
    t.taps_here = undefined;
  }

  /** Puts an answer's cards in front of what waits (schema: go), and goes to the first. */
  private goTo(t: TutState, run: TutorialRun, from: PathItem, go: any[]): void {
    const main = combined(run);
    const visit = (id: string): Visit => {
      const i = main.findIndex((x) => x.id === id);
      return i < 0 ? { id } : { id, main: i };
    };
    const list = go.flatMap((g): Visit[] => (g === 'here' ? [{ ...visit(from.id), here: true }] : this.cardsFor(t, [g]).map((x) => visit(x.id))))
      .filter((v, i, all) => !(v.here && all[i - 1]?.id === v.id));
    const last = list[list.length - 1];
    const waiting = t.ahead ?? [];
    const at = last && !last.here ? waiting.findIndex((v) => v.id === last.id) : -1;
    // The last card decides what still waits: behind it where it waits already, nothing where the straight list takes over.
    const left = at >= 0 ? waiting.slice(at + 1) : last?.main !== undefined && !last.here ? [] : waiting;
    t.ahead = [...list, ...left];
    t.helper = undefined;
    t.taps_here = undefined;
    if (!this.toAhead(t, run)) this.tutNext(t);
  }

  /** To the next card that waits; false when none does. */
  private toAhead(t: TutState, run: TutorialRun): boolean {
    while (t.ahead?.length) {
      const v = t.ahead.shift()!;
      const it = v.main !== undefined ? combined(run)[v.main] : this.cardsFor(t, [v.id])[0];
      if (!it || this.nothingBack(t, it)) continue;
      const all = this.itemsOf(t, run);
      const len = run.sequence.length + run.finish.length;
      if (it.def.twice && !v.here && t.path.some((i) => all[i].id === it.id && !t.extra?.[i - len]?.here)) {
        t.end = it.def.twice;
        return true;
      }
      t.extra = [...(t.extra ?? []), v];
      const idx = len + t.extra.length - 1;
      t.path.push(idx);
      t.progress = undefined;
      this.onArrive(t, this.itemsOf(t, run), idx);
      return true;
    }
    return false;
  }

  /** The chain came off on this card: one of the job's `chain_off` answers, which leads to its cards at once. */
  chainOff(id: string): void {
    const s = this.st.stage;
    const scr = this.screen();
    if (s.k !== 'tut' || scr.kind !== 'card' || !scr.card.chainOff?.buttons.some((b) => b.id === id)) return;
    const t = s.t;
    const res = this.tutRun(t);
    if (!('ok' in res)) return;
    this.snapshot();
    const b = this.c.ix.tutorials.get(t.id).chain_off.buttons.find((x: any) => x.id === id);
    const idx = t.path[t.path.length - 1];
    const it = this.itemsOf(t, res.ok)[idx];
    delete t.taps[String(idx)];
    t.marks = [...new Set([...(t.marks ?? []), ...(b.sets ?? [])])];
    this.goTo(t, res.ok, it, b.go);
  }

  private openHelper(t: TutState, it: PathItem, b: any): void {
    const cure = cureOf(this.c.controls(), b.fixes);
    if (!cure) return;
    t.turns ??= noTurns();
    this.helped(t, it, b, open(cure.control, cure.dir, b.turn.step, t.turns, it.id, this.reader(t).peek));
  }

  private helped(t: TutState, it: PathItem, b: any, next: Next): void {
    t.helper = 'helper' in next ? next.helper : undefined;
    if ('end' in next) {
      t.marks = this.marksNow(t, it);
      t.end = next.end === 'too_far' ? b.turn.too_far ?? b.turn.end : b.turn.end;
    }
    if (!('good' in next)) return;
    const idx = t.path[t.path.length - 1];
    t.marks = this.marksNow(t, it);
    delete t.taps[String(idx)];
    const res = b.go ? this.tutRun(t) : undefined;
    if (res && 'ok' in res) this.goTo(t, res.ok, it, b.go);
  }

  /** A tap in the turn helper, or on a card that counts turns ("turned", "undo"). */
  turn(key: TurnKey | 'undo'): void {
    const s = this.st.stage;
    const scr = this.screen();
    if (s.k !== 'tut' || scr.kind !== 'card' || !fitsTurn(scr.card, key)) return;
    const t = s.t;
    const res = this.tutRun(t);
    if (!('ok' in res)) return;
    this.snapshot();
    const idx = t.path[t.path.length - 1];
    const it = this.itemsOf(t, res.ok)[idx];
    if (!scr.card.turn) return this.countTurn(t, it, key === 'undo' ? -1 : 1);
    const b = buttonOf(it, t.taps[String(idx)]);
    if (key === 'stop') {
      t.marks = this.marksNow(t, it);
      if (b.turn.stop.end) t.end = b.turn.stop.end;
      else {
        delete t.taps[String(idx)];
        this.goTo(t, res.ok, it, b.turn.stop.go);
      }
      return;
    }
    const control = this.c.controls().find((c) => c.node === t.helper!.node)!;
    this.helped(t, it, b, press(t.helper!, key as Exclude<TurnKey, 'stop'>, control, t.turns!, it.id, this.reader(t).peek));
  }

  /** One turn more or less on a card that only counts. */
  private countTurn(t: TutState, it: PathItem, sign: 1 | -1): void {
    const { control, dir } = cureOf(this.c.controls(), it.def.fixes)!;
    const by = sign * dir * STEP[it.def.turn.step as 'quarter' | 'half'];
    t.turns ??= noTurns();
    if (sign > 0 && it.def.turn.end && pastLimit(control, t.turns, by, this.reader(t).peek)) {
      t.end = it.def.turn.end;
      return;
    }
    count(t.turns, control.node, by, it.id);
    t.turns.counted[control.node] = (t.turns.counted[control.node] ?? 0) + by;
    t.taps_here = (t.taps_here ?? 0) + sign;
  }

  /** How the open helper reads, with the turn to play in 3D. */
  private turnView(t: TutState, b: any, { focus, show }: Pick<Card['stage'], 'focus' | 'show'>): { view: TurnView; solution?: any[]; stage?: Partial<Card['stage']> } | undefined {
    const h = t.helper;
    const c = h && this.c.controls().find((x) => x.node === h.node);
    if (!h || !c || !b?.turn) return undefined;
    const words = this.wordsOf(t, c, h.dir, h.amount);
    return {
      view: {
        phase: h.phase, ...words, test: b.turn.test,
        ...(h.said ? { said: h.said } : {}),
        ...(b.turn.stop && h.phase === 'turn' && h.dir === h.first ? { stop: b.turn.stop.label } : {}),
        ...(h.said === 'same' && c.hint ? { hint: c.hint } : {}),
      },
      // While the user tests, nothing on screen asks to turn, and the card's own picture is back.
      ...(h.phase === 'test' ? {} : { stage: { focus: [c.node], show: show && [...new Set([...focus, ...show])].filter((n) => n !== c.node), view: c.view, animation: undefined } }),
      solution: h.phase === 'test' ? undefined : [{ target: c.node, motion: 'rotate', direction: directionOf(h.dir), amount: words.amount, caption: `${c.name}: ${words.amount}${words.direction ? ` ${words.direction}` : ''}` }],
    };
  }

  private wordsOf(t: TutState, c: ReturnType<Content['controls']>[number], dir: number, amount: number): { control: string; direction?: Direction; seen: string; effect?: string; amount: string } {
    const direction = directionOf(dir);
    const clock = !(c.no_clock && evaluate(c.no_clock, this.reader(t).peek));
    return { control: c.name, direction: clock ? direction : undefined, seen: clock ? c.seen : '', effect: c.effect?.[direction], amount: amountText(amount) };
  }

  private countView(t: TutState, it: PathItem): Card['count'] {
    const { control, dir } = cureOf(this.c.controls(), it.def.fixes)!;
    const step = STEP[it.def.turn.step as 'quarter' | 'half'];
    return {
      ...this.wordsOf(t, control, dir, step), taps: t.taps_here ?? 0, ...(t.taps_here ? { done: amountText(t.taps_here * step) } : {}),
      left: it.def.turn.back ? Math.max(0, Math.round((-dir * (t.turns?.counted[control.node] ?? 0)) / step)) : undefined,
    };
  }

  /** One of the job's endings: what to put back (counted turns, then state labels in their order), then the riding advice. */
  private endScreen(t: TutState, def: any, all: PathItem[], labels: Set<string>): Screen {
    const e = def.endings?.list.find((x: any) => x.id === t.end);
    const defs = this.c.bundle.states.filter((l: any) => labels.has(l.id));
    const no = defs.find((l: any) => l.no_riding);
    const ever = new Set(t.path.flatMap((i) => all[i].def.sets ?? []));
    const ride = no ? [no.no_riding]
      : e.kind === 'unsafe' ? []
        : [e.ride ?? def.endings.ride, ...this.c.bundle.states.filter((l: any) => ever.has(l.id) && l.before_riding).map((l: any) => l.before_riding)];
    return {
      kind: 'exit', exitKind: no ? 'unsafe' : e.kind, message: e.text, canJump: false,
      putBack: [...(t.turns ? undoOf(this.c.controls(), t.turns, this.reader(t).peek).undo : []), ...defs.map((l: any) => l.put_back).filter(Boolean)],
      labels: [...labels], scene: this.c.scene(labels), canBack: this.canBack,
      ending: { id: e.id, title: no && !/^do not ride/i.test(e.title) ? `Do not ride: ${e.title}` : e.title, ride },
    };
  }

  /** The ending's message for the shop. */
  private endTell(t: TutState, def: any, all: PathItem[]): string {
    const e = def.endings.list.find((x: any) => x.id === t.end);
    const slot = this.slotOf(def);
    const part = slot && this.bike.facts[slot] !== undefined && String(this.bike.facts[slot]) !== UNKNOWN ? String(this.bike.facts[slot]) : t.find?.ev.text || 'not known';
    const left = t.turns ? undoOf(this.c.controls(), t.turns, this.reader(t).peek).left : [];
    const marks = this.marksNow(t, all[t.path[t.path.length - 1]]);
    const told = this.c.bundle.states.filter((l: any) => marks.includes(l.id) && l.tell).map((l: any) => l.tell);
    return [e.tell.replace('{part}', part).replace('{turned}', left.join(', ') || 'nothing'), ...told].join(' ');
  }

  // ------------------------------------------------------------ tutorial pre-steps

  /**
   * A tutorial started on its own that does not fit the bike: the job's not_covered text for it.
   * Decided from the known facts alone, so a fact that cannot change the outcome is never asked
   * first; the resolver asks the facts still needed, and then this screen follows from the answer.
   */
  private wrongBike(t: TutState, def: any): Screen | null {
    if (this.ownTutorial !== t.id || !def.job || t.find) return null;
    const known = (k: string): Value | undefined => {
      if (k.startsWith('choice.')) return t.choices[k.slice(7)];
      if (k.startsWith('tool.')) return undefined;
      return this.factValue(k) ?? (neverAsked(this.c.ix, k) ? UNKNOWN : undefined);
    };
    const ex = knownCoverageExit(this.c.ix, def.job, known, t.params);
    return ex ? { kind: 'not-covered', message: ex.message, wrongBike: true, canBack: this.canBack } : null;
  }

  private preScreen(t: TutState, def: any): Screen {
    if (t.reask) return this.questionScreen(t.reask, t.params);
    const early = this.wrongBike(t, def);
    if (early) return early;
    const pos = this.positionOf(def.params, t.params);
    if (pos) return pos;
    const part = this.partScreen(t, def);
    if (part) return part;
    // The phases in order (content-model.md): facts (the save offer follows from `screen()`), tools and parts,
    // holding, then the first card.
    const q = this.nextFact(def.questions, (r) => resolveTutorial(this.c.ix, def, r, t.params), t, t.params);
    if (q) return this.questionScreen(q, t.params);
    const res = this.tutRun(t);
    if ('ok' in res && res.ok.exit) {
      const ex = res.ok.exit;
      if (ex.kind === 'not_covered' || ex.kind === 'uncovered') return { kind: 'not-covered', message: ex.message, canBack: this.canBack };
      return { kind: 'exit', exitKind: ex.kind, message: ex.message, canJump: false, putBack: [], labels: [], scene: { hides: [] }, canBack: this.canBack };
    }
    if (!t.tools && !t.madeFor && !t.find) {
      const made = this.madeForScreen(t, def);
      if (made) return made;
    }
    if (!t.tools) return this.toolsScreen(t, def);
    if ('need' in res) {
      // A run choice is asked only when the flow reads it for this bike and more than one option is left
      // (`autoChoose` takes a single one).
      if (!res.need.startsWith('choice.')) return this.questionScreen(res.need, t.params);
      const id = res.need.slice(7);
      const ch = this.c.ix.choices.get(id);
      const options = this.choiceOptions(def, id);
      if (!ch || !(def.choices ?? []).includes(id) || !options.length) return { kind: 'not-covered', message: 'This guide is not available for this choice.', canBack: this.canBack };
      return { kind: 'choice', choice: { ...ch, options }, canBack: this.canBack };
    }
    return { kind: 'closed' };
  }

  // ------------------------------------------------------------ the part

  /** The slot a tutorial's job asks for; undefined for a tutorial without a part. */
  private slotOf(def: any): string | undefined {
    return def?.job ? this.c.job(def.job)?.part : undefined;
  }

  /** Whether the finder's evidence names a covered part, one that is not, or neither; read-only, for the answer shown while typing. */
  partAnswer(ev: Evidence): Answer {
    const s = this.st.stage;
    const def = s.k === 'tut' ? this.c.ix.tutorials.get(s.t.id) : undefined;
    const slot = this.slotOf(def);
    if (!slot) return { kind: 'unknown', parts: [], read: [], skipped: [] };
    return findPart(this.c.partData(slot), this.c.coverage(def.job), ev);
  }

  /** A tutorial with a part opens where the bike leaves it: at the part it has, at a stop, or at the finder. */
  private ensureFind(t: TutState): void {
    const def = this.c.ix.tutorials.get(t.id);
    const slot = this.slotOf(def);
    if (!slot || t.find) return;
    t.find = { ev: {}, step: 'find' };
    const name = this.bike.facts[slot];
    if (name !== undefined && String(name) !== UNKNOWN) {
      t.find.ev = { text: String(name) };
      const a = this.partAnswer(t.find.ev);
      if (a.kind === 'fits' || a.kind === 'not-covered') this.goToPart(t, t.find.ev);
      t.find.saved = a.kind === 'fits';
      return;
    }
    const known = (k: string) => (String(this.bike.facts[k]) === UNKNOWN ? undefined : this.bike.facts[k]);
    const exit = knownCoverageExit(this.c.ix, def.job, known, t.params);
    if (exit) t.find = { ev: {}, step: 'stop', why: 'other', message: exit.message };
  }

  /** Where this evidence leads: the comparison, a stop, or on with the finder. */
  private goToPart(t: TutState, ev: Evidence): void {
    const a = this.partAnswer(ev);
    const text = ev.text !== undefined && ev.text === t.find?.ev.text && t.find.saved;
    t.find = { ev, step: a.kind === 'fits' ? 'look' : a.kind === 'not-covered' || a.kind === 'unknown' || ev.nothing ? 'stop' : 'find', ...(text ? { saved: true } : {}) };
    if (a.kind !== 'fits') return;
    const parts = this.c.partData(this.slotOf(this.c.ix.tutorials.get(t.id))!).parts.filter((p) => a.parts.includes(p.id));
    t.find.facts = {
      ...this.c.family(a.family)!.facts,
      ...(parts.length === 1 ? componentFacts(parts[0]!, [this.c.family(a.family)!]) : {}),
      ...(ev.count ? { [SPROCKETS_FACT]: ev.count } : {}),
    };
  }

  private partScreen(t: TutState, def: any): Screen | null {
    const f = t.find;
    if (!f || f.step === 'done') return null;
    if (f.asking) return this.questionScreen(f.asking, t.params);
    const answer = this.partAnswer(f.ev);
    const slot = this.slotOf(def)!;
    const base = { slot, ev: f.ev, canBack: this.canBack };
    const names = this.c.partData(slot).parts.filter((p) => answer.parts.includes(p.id)).map((p) => p.name);
    if (f.step === 'look' && answer.kind === 'fits') {
      const from = f.saved ? sourceLine(this.known.from[slot] ?? [], this.names(), this.date) || 'You told us earlier' : undefined;
      return {
        ...base, kind: 'part-look', sure: answer.sure, family: this.c.family(answer.family)!, names, ...(from ? { saved: from } : {}),
        remember: !!this.base && !f.saved && answer.sure && this.offer === 'ask' && this.partText(f.ev, answer, def) !== null,
        bike: this.ownName(), lines: this.madeForLines(t, this.usedFacts(t, def).filter((k) => k !== slot)),
      };
    }
    if (f.step === 'stop') {
      const why = f.why ?? (answer.kind === 'not-covered' ? 'not-covered' : 'unknown');
      return { ...base, kind: 'part-stop', why, message: f.message ?? (answer.kind === 'not-covered' ? answer.why : ''), names: why === 'not-covered' ? names : [] };
    }
    return { ...base, kind: 'find-part', answer };
  }

  private partText(ev: Evidence, a: Answer, def: any): string | null {
    return textOf(this.c.partData(this.slotOf(def)!), this.c.coverage(def.job), ev, a);
  }

  /**
   * A clue tapped (or the typed text sent): all the evidence so far, replacing the old. {} looks from the start.
   * What was typed is part of the screen before, so Back takes back only the tap.
   */
  setPart(ev: Evidence): void {
    const s = this.st.stage;
    if (s.k !== 'tut' || !s.t.find || s.t.started) return;
    if (s.t.find.step === 'find' && ev.text !== undefined && ev.text !== s.t.find.ev.text) s.t.find.ev = { ...s.t.find.ev, text: ev.text };
    this.snapshot();
    this.goToPart(s.t, clone(ev));
  }

  /**
   * The part looks like the user's: its family's facts hold for this run. A part found in this run is told (its name or a text
   * that finds the same parts again, and the count), unless no name was read; `save` answers this flow's save question.
   */
  acceptPart(save: boolean): void {
    const s = this.st.stage;
    const scr = this.screen();
    if (s.k !== 'tut' || !s.t.find || scr.kind !== 'part-look') return;
    this.snapshot();
    const f = s.t.find;
    const def = this.c.ix.tutorials.get(s.t.id)!;
    f.step = 'done';
    const text = f.saved ? null : this.partText(f.ev, this.partAnswer(f.ev), def);
    if (text !== null && scr.sure) {
      this.bike.facts[this.slotOf(def)!] = text;
      if (f.ev.count) this.bike.facts[SPROCKETS_FACT] = f.ev.count;
      for (const [k, v] of Object.entries(f.facts ?? {})) if (k in this.bike.facts && String(this.bike.facts[k]) !== String(v)) this.bike.facts[k] = v;
    }
    if (scr.remember) this.offer = save ? 'saved' : 'skipped';
    this.keepFacts();
  }

  /** The part looks different from the user's. */
  rejectPart(): void {
    const s = this.st.stage;
    if (s.k !== 'tut' || this.screen().kind !== 'part-look') return;
    this.snapshot();
    s.t.find = { ev: s.t.find!.ev, step: 'stop', why: 'unknown' };
  }

  /** "My bike has no part like this": asks the fact that says which bikes have this slot (the slot's `when`). */
  noSuchPart(): void {
    const s = this.st.stage;
    if (s.k !== 'tut' || this.screen().kind !== 'find-part') return;
    const part = this.slotOf(this.c.ix.tutorials.get(s.t.id))!;
    const slot = (this.c.bundle.systems ?? []).flatMap((x: any) => x.parts ?? []).find((p: any) => p.fact === part);
    const key = Object.keys(slot?.when ?? {})[0];
    if (!key) return;
    this.snapshot();
    s.t.find!.asking = key;
  }

  /** The answer to that question: another kind of gears stops with the job's text, the covered kind goes back to the finder. */
  private otherKind(t: TutState, key: string, v: Value): void {
    const exit = knownCoverageExit(this.c.ix, this.c.ix.tutorials.get(t.id)!.job, (k) => (k === key ? v : undefined), t.params);
    t.find = exit ? { ev: {}, step: 'stop', why: 'other', message: exit.message } : { ev: t.find!.ev, step: 'find' };
  }

  /**
   * The facts the tutorial reads on this bike, over every run choice and tool still open: what picks its way and
   * cards (asked or branched on), its tools (peeked) and its cards' detail texts. Only those with a value.
   * The guide's own questions first, in their order, then the rest as read.
   */
  private usedFacts(t: TutState, def: any): string[] {
    const read: string[] = [];
    const note = (k: string) => {
      if (!k.startsWith('choice.') && !k.startsWith('tool.') && !read.includes(k)) read.push(k);
    };
    let runs = 0;
    const tryAll = (assumed: Record<string, Value>): void => {
      if (++runs > 2000) throw new Error('The facts a tutorial uses exceeded 2000 combinations. Split the flow.');
      const r = this.reader(t, assumed);
      const rec = (f: (k: string) => Value) => (k: string): Value => {
        const v = f(k);
        if (!(k in assumed)) note(k);
        return v;
      };
      const res = this.tryResolve(() => resolveTutorial(this.c.ix, def, { ask: rec(r.ask), branch: rec(r.branch), peek: rec(r.peek) }, t.params));
      if ('ok' in res) {
        if (!res.ok.exit) for (const it of combined(res.ok)) for (const d of it.def.details ?? []) for (const k of [...(d.needs ?? []), ...conditionKeys(d.when)]) note(k);
      } else if (res.need.startsWith('choice.')) {
        for (const o of this.offered(def, res.need.slice(7))) tryAll({ ...assumed, [res.need]: o });
      } else if (res.need.startsWith('tool.')) {
        for (const v of [true, false]) tryAll({ ...assumed, [res.need]: v });
      }
    };
    tryAll({});
    const order: string[] = (def.questions ?? []).map((k: string) => substParams(k, t.params));
    const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
    return read
      .filter((k) => k in this.bike.facts && String(this.bike.facts[k]) !== UNKNOWN && !(k in this.partFacts()))
      .sort((a, b) => rank(a) - rank(b));
  }

  /**
   * "Made for your bike", or null when every value the tutorial uses was told in this run (asked, or given before the
   * flow). A value asked again there ("Not right?") is told just now, but keeps the screen showing.
   */
  private madeForScreen(t: TutState, def: any): Screen | null {
    const keys = this.usedFacts(t, def);
    const again = t.reasked ?? [];
    if (!keys.some((k) => !this.toldNow(t, k) || again.includes(k))) return null;
    return { kind: 'made-for', bike: this.ownName(), lines: this.madeForLines(t, keys), canBack: this.canBack };
  }

  private toldNow(t: TutState, k: string): boolean {
    return !!t.reasked?.includes(k) || !(k in this.atStart) || String(this.atStart[k]) !== String(this.bike.facts[k]);
  }

  private madeForLines(t: TutState, keys: string[]): MadeForLine[] {
    const names = this.names();
    return keys.map((k): MadeForLine => ({
      key: k,
      label: this.c.t(this.c.fact(k)?.label) || k,
      answer: this.c.valueText(k, this.bike.facts[k]),
      from: this.toldNow(t, k) ? 'You told us just now' : sourceLine(this.known.from[k] ?? [], names, this.date) || 'You told us earlier',
      ask: !!this.c.fact(k)?.question && !neverAsked(this.c.ix, k),
    }));
  }

  /** The bike's name: the garage's, the one given on the keep screen, or brand, model and version when known. */
  private ownName(): string | null {
    if (this.base) return this.base.name;
    if (this.newBike !== undefined) return this.newBike;
    const f = this.bike.facts;
    const name = ['bike.brand', 'bike.model', 'bike.version'].map((k) => f[k]).filter((v) => v !== undefined && String(v) !== UNKNOWN).join(' ');
    return name || null;
  }

  /** "Made for your bike": go on to the tools. */
  acceptMadeFor(): void {
    const s = this.st.stage;
    if (s.k !== 'tut' || this.screen().kind !== 'made-for') return;
    this.snapshot();
    s.t.madeFor = true;
  }

  /** "Made for your bike": "Not right?" on a value asks its question again; the answer is told in this run. */
  reaskFact(key: string): void {
    const s = this.st.stage;
    const scr = this.screen();
    if (s.k !== 'tut' || (scr.kind !== 'made-for' && scr.kind !== 'part-look') || !scr.lines.some((l) => l.key === key && l.ask)) return;
    this.snapshot();
    s.t.reask = key;
  }

  /**
   * The options of a run choice the screen offers: the ones the job offers, without an option a tool on the
   * list answers (the work stand), since that tool was left unticked.
   */
  private choiceOptions(def: any, id: string): any[] {
    const byTool = this.holdBy(def, [id]).map((x) => x.option);
    return (this.c.ix.choices.get(id)?.options ?? []).filter((o: any) => this.offered(def, id).includes(o.id) && !byTool.includes(o.id));
  }

  /** A run choice the flow reads with one option left is not asked: that option is taken. */
  private autoChoose(t: TutState): void {
    const def = this.c.ix.tutorials.get(t.id);
    for (let n = 0; n < 10; n++) {
      const res = this.tutRun(t);
      if (!('need' in res) || !res.need.startsWith('choice.')) return;
      const id = res.need.slice(7);
      const options = this.choiceOptions(def, id);
      if (!(def.choices ?? []).includes(id) || options.length !== 1) return;
      t.choices[id] = options[0].id;
    }
  }

  /** The options of a run choice this tutorial's job offers (all of them when it names none). */
  private offered(def: any, choice: string): string[] {
    return def.offers?.[choice] ?? (this.c.ix.choices.get(choice)?.options ?? []).map((o: any) => o.id);
  }

  /**
   * The tools that answer a run choice: the recommended offered option's required tools (the work stand for
   * hold_bike). Only for the choices the flow reads; the other options' tools (the hook) are never listed.
   */
  private holdBy(def: any, choices: string[]): HoldBy[] {
    const out: HoldBy[] = [];
    for (const id of choices) {
      const o = this.c.ix.choices.get(id)?.options.find((x: any) => x.recommended && this.offered(def, id).includes(x.id));
      for (const tool of o?.requires_tools ?? []) out.push({ tool, choice: id, option: o.id, label: o.label, ...(o.warning ? { warning: o.warning } : {}) });
    }
    return out;
  }

  /**
   * Tools and parts, before the holding question. Lists the tools every way the run choices
   * still allow uses (a way's own aid, the mat for upside down, shows only on its card), never a tool a
   * choice's option needs, and the work stand (`holdBy`) as helpful.
   */
  private toolsScreen(t: TutState, def: any): Screen {
    const lists: ToolList[] = [];
    const read = new Set<string>();
    let runs = 0;
    const tryAll = (assumed: Record<string, Value>): void => {
      if (++runs > 2000) throw new Error('The tools list exceeded 2000 combinations. Split the flow.');
      const res = this.tryResolve(() => resolveTutorial(this.c.ix, def, this.reader(t, assumed), t.params));
      if ('ok' in res) {
        if (!res.ok.exit) lists.push(mergeTools(combined(res.ok).map((it) => it.tools)));
      } else if (res.need.startsWith('choice.')) {
        read.add(res.need.slice(7));
        for (const o of this.offered(def, res.need.slice(7))) tryAll({ ...assumed, [res.need]: o });
      } else if (res.need.startsWith('tool.')) {
        for (const v of [true, false]) tryAll({ ...assumed, [res.need]: v });
      }
    };
    tryAll({});
    const holdBy = this.holdBy(def, [...read]);
    const optionTools = new Set([...read].flatMap((id) => (this.c.ix.choices.get(id)?.options ?? []).flatMap((o: any) => o.requires_tools ?? [])));
    const names = (l: ToolList) => [...l.required, ...l.helpful, ...l.one_of.flatMap((u) => u.options)];
    const everyWay = (x: string) => lists.every((l) => names(l).includes(x)) && !optionTools.has(x);
    const all = mergeTools(lists);
    const required = all.required.filter(everyWay);
    const oneOf = all.one_of.filter((u) => lists.every((l) => l.one_of.some((v) => v.set === u.set)));
    const helpful = [...new Set([...all.helpful.filter(everyWay), ...holdBy.map((h) => h.tool).filter((x) => !required.includes(x))])];
    const listed = [...required, ...oneOf.flatMap((u) => u.options), ...helpful];
    const ticked = [...new Set([...t.ticked, ...this.impliedTools(t)])].filter((x) => listed.includes(x));
    const parts = (def.parts ?? []).map((id: string) => this.c.part(id) ?? { id, name: id });
    return { kind: 'tools', required, oneOf, helpful, ticked, parts, holdBy, canBack: this.canBack };
  }

  choose(choiceId: string, option: string): void {
    const s = this.st.stage;
    if (s.k !== 'tut') return;
    this.snapshot();
    s.t.choices[choiceId] = option;
    this.beginIfReady(s.t);
  }

  toggleTool(id: string): void {
    const s = this.st.stage;
    if (s.k !== 'tut') return;
    const t = s.t;
    t.ticked = t.ticked.includes(id) ? t.ticked.filter((x) => x !== id) : [...t.ticked, id];
  }

  /**
   * Confirms the tools and parts screen (the name is older than the phases; links keep it). A ticked tool that
   * answers a run choice takes its option (the work stand: the holding question is skipped).
   */
  startTutorial(): void {
    const s = this.st.stage;
    if (s.k !== 'tut') return;
    const t = s.t;
    const scr = this.preScreen(t, this.c.ix.tutorials.get(t.id));
    if (scr.kind !== 'tools') return;
    this.snapshot();
    t.tools = [...new Set([...t.ticked, ...this.impliedTools(t)])];
    // Remember the user's tools for the next run.
    const listed = [...scr.required, ...scr.oneOf.flatMap((u) => u.options), ...scr.helpful];
    this.tools = [...new Set([...this.tools.filter((x) => !listed.includes(x)), ...t.ticked])];
    for (const h of scr.holdBy) if (t.tools.includes(h.tool) && !(h.choice in t.choices)) t.choices[h.choice] = h.option;
    this.beginIfReady(t);
  }

  /** Takes a run choice with one option left, then opens the first card when nothing is left before the work. */
  private beginIfReady(t: TutState): void {
    if (t.started) return;
    this.autoChoose(t);
    if (this.preScreen(t, this.c.ix.tutorials.get(t.id)).kind === 'closed') this.begin(t);
  }

  /** The main phase begins: the first card. */
  private begin(t: TutState): void {
    const res = this.tutRun(t);
    if (!('ok' in res)) return;
    t.started = true;
    const all = combined(res.ok);
    const first = this.nextIndex(t, all, res.ok, -1);
    this.applyAuto(t, first.auto);
    if (first.idx === undefined) {
      this.finishTutorial(t, res.ok);
      return;
    }
    t.path = [first.idx];
    this.onArrive(t, all, first.idx);
  }

  private applyAuto(t: TutState, auto: Array<{ idx: number; state: string }>): void {
    for (const a of auto) t.taps[String(a.idx)] = a.state;
  }

  private onArrive(t: TutState, all: PathItem[], idx: number): void {
    const it = all[idx];
    const tap = t.taps[String(idx)];
    // An inspection answered earlier in this session is not counted again; if it exits, the exit shows right away.
    if (tap !== undefined) {
      if (this.outcomeOf(it, tap).kind === 'exit') t.exitAt = idx;
      return;
    }
    this.shownPath.push(it.id);
    this.st.minutes += it.def.minutes ?? 0;
  }

  private tutTap(t: TutState, id: string): void {
    if (!t.started) return;
    const res = this.tutRun(t);
    if (!('ok' in res)) return;
    const all = this.itemsOf(t, res.ok);
    const idx = t.path[t.path.length - 1];
    const it = all[idx];
    t.taps[String(idx)] = id;
    t.helper = undefined;
    const o = this.outcomeOf(it, id);
    const b = it.kind === 'step' ? buttonOf(it, id) : undefined;
    if (b?.end) {
      t.marks = this.marksNow(t, it);
      t.end = b.end;
      return;
    }
    if (b?.turn) return this.openHelper(t, it, b);
    // An answer with nothing to read acts at once: it leads to its cards, or (under a small question) goes on.
    if (b && !b.text && !b.block && !b.exit && !b.buttons && (b.go || id.includes('/'))) return this.tutNext(t);
    // A tutorial learns no facts about the bike: an answer is kept for this session only.
    if (it.kind === 'inspect') this.session.answers[it.id] = id;
    t.exitAt = o.kind === 'exit' ? idx : undefined;
    // An inspection without a default (all its states are buttons): an answer that goes on moves on at once.
    if (it.kind === 'inspect' && it.def.default === undefined && o.kind === 'continue') this.tutNext(t);
  }

  private tutNext(t: TutState): void {
    const res = this.tutRun(t);
    if (!('ok' in res)) return;
    const run = res.ok;
    const all = this.itemsOf(t, run);
    const idx = t.path[t.path.length - 1];
    const it = all[idx];
    const answer = it.kind === 'step' ? buttonOf(it, t.taps[String(idx)] ?? '') : undefined;
    t.marks = this.marksNow(t, it);
    if (answer?.go) return this.goTo(t, run, it, answer.go);
    this.passed(t, it, !answer?.text);
    if (this.toAhead(t, run)) return;
    // Next on an inspection with a default: no answer, or a block now fixed, means the default state.
    if (it.kind === 'inspect' && it.def.default !== undefined) {
      const tap = t.taps[String(idx)];
      if (tap === undefined || this.outcomeOf(it, tap).kind === 'block') {
        t.taps[String(idx)] = it.def.default;
        this.session.answers[it.id] = it.def.default;
      }
    }
    const nx = this.nextIndex(t, all, run);
    this.applyAuto(t, nx.auto);
    const n = t.path.length;
    t.progress = t.extra?.length ? undefined : Math.max(t.progress ?? 0, n / (n + this.countRemaining(t, all, run)));
    if (nx.idx === undefined) {
      this.finishTutorial(t, run);
      return;
    }
    if (t.path.includes(nx.idx)) {
      // Sent back, the straight list comes by its cards again: a new visit, without the answers of the first.
      t.ahead = [{ id: all[nx.idx].id, main: nx.idx }];
      this.toAhead(t, run);
      return;
    }
    t.path.push(nx.idx);
    this.onArrive(t, all, nx.idx);
  }

  /** "Show me how to put it back": jump ahead in the same tutorial to the exit's show_how_from. */
  exitShowHow(): void {
    const s = this.st.stage;
    if (s.k !== 'tut' || s.t.exitAt === undefined) return;
    const t = s.t;
    const res = this.tutRun(t);
    if (!('ok' in res)) return;
    const all = this.itemsOf(t, res.ok);
    const idx = t.exitAt!;
    const ex = this.outcomeOf(all[idx], t.taps[String(idx)]).exit;
    const j = ex?.show_how_from ? findJumpTarget(res.ok, idx, ex.show_how_from) : undefined;
    if (j === undefined) return;
    this.snapshot();
    const n = t.path.length;
    t.jumped = true;
    t.exitAt = undefined;
    t.path.push(j);
    t.progress = Math.max(t.progress ?? 0, n / (n + 1 + this.countRemaining(t, all, res.ok, j)));
    this.onArrive(t, all, j);
  }

  /** "Find a shop" on an exit screen. */
  exitFindShop(): void {
    const s = this.st.stage;
    this.snapshot();
    if (s.k === 'tut') {
      const t = s.t;
      const def = this.c.ix.tutorials.get(t.id);
      const res = this.tutRun(t);
      const extra: string[] = [];
      let still: string[] = [];
      let tell: string | undefined;
      if ('ok' in res && t.end) {
        const scr = this.screen();
        const all = this.itemsOf(t, res.ok);
        extra.push(`Stopped at: ${all[t.path[t.path.length - 1]].def.title}`);
        if (scr.kind === 'exit') still = scr.putBack;
        tell = this.endTell(t, def, all);
      } else if ('ok' in res && t.exitAt !== undefined) {
        const all = this.itemsOf(t, res.ok);
        const it = all[t.exitAt];
        const tap = t.taps[String(t.exitAt)];
        const label = it.kind === 'inspect' ? it.def.states.find((x: any) => x.id === tap)?.label : it.buttons.find((b) => b.id === tap)?.label;
        extra.push(`Stopped at: ${it.def.title}: "${label}"`);
        still = [...this.labelsAt(t, all, t.path.length - 1)].map((l) => this.c.stateLabel(l)?.put_back ?? l);
      }
      const read = t.find?.step === 'stop' ? t.find.ev.text || t.find.ev.word : undefined;
      if (read) extra.push(`Written on the ${this.names().slot(this.slotOf(def)!)}: "${read}"`);
      this.st.stage = { k: 'shop', summary: { ...this.shopSummary(def?.job, extra, still), ...(tell ? { tell } : {}) } };
    } else if (s.k === 'exit' || s.k === 'not-covered') {
      this.st.stage = { k: 'shop', summary: this.shopSummary(s.job, []) };
    } else if (s.k === 'diag') {
      this.st.stage = { k: 'shop', summary: this.shopSummary(undefined, [`Symptom: ${this.c.ix.diagnoses.get(s.id)?.symptom ?? s.id}`]) };
    }
  }

  private finishTutorial(t: TutState, run: TutorialRun): void {
    const def = this.c.ix.tutorials.get(t.id);
    t.ended = true;
    if (t.jumped) {
      const all = this.itemsOf(t, run);
      const stop = t.path.find((i) => {
        const o = this.outcomeOf(all[i], t.taps[String(i)]);
        return o.kind === 'exit';
      });
      const extra: string[] = [];
      if (stop !== undefined) {
        const it = all[stop];
        const tap = t.taps[String(stop)];
        const label = it.kind === 'inspect' ? it.def.states.find((x: any) => x.id === tap)?.label : it.buttons.find((b) => b.id === tap)?.label;
        extra.push(`Found during the guide: ${it.def.title}: "${label}"`);
      }
      extra.push('Already done: the guide up to that point. The bike is put back.');
      const still = [...this.labelsAt(t, all, t.path.length - 1)].map((l) => this.c.stateLabel(l)?.put_back ?? l);
      this.st.stage = { k: 'shop', summary: this.shopSummary(def?.job, extra, still) };
      return;
    }
    // The job is not marked done here: the app asks first (`markDone`).
    const askFixed = !!this.st.diag && this.st.diag.next < (this.c.ix.diagnoses.get(this.st.diag.id)?.checks.length ?? 0);
    this.st.stage = { k: 'done', title: this.c.jobTitle(def?.job ?? t.id), minutes: this.st.minutes, askFixed, job: this.c.job(def?.job)?.old_version_of ?? def?.job, marked: false };
  }

  /** The user says the job is done: its to-do is cleared and the day written, once. Back undoes it. */
  markDone(): void {
    const s = this.st.stage;
    if (s.k !== 'done' || !s.job || s.marked) return;
    this.snapshot();
    clearJob(this.bike, s.job, this.date);
    s.marked = true;
  }

  /** "Did it fix it?" No: the diagnosis goes on with the checks after the hit. */
  notFixed(): void {
    const d = this.st.diag;
    if (!d) return;
    this.snapshot();
    this.st.stage = { k: 'diag', id: d.id, params: d.params, i: d.next, started: true };
    this.st.diag = undefined;
    const s = this.st.stage;
    const res = this.diagRun(s);
    if ('ok' in res && !res.ok.exit) this.diagAdvance(s, res.ok);
  }

  /** Opens the job screen for a to-do item from the list at the end of the routine check. */
  openTodo(f: Finding): void {
    this.snapshot();
    this.st.stage = { k: 'job', job: f.job!, urgency: f.urgency, params: f.pos ? { pos: f.pos } : {} };
  }

}

/** Where a journey is, as a few lines for a feedback note: flow, cards on the way, facts. The note keeps the screen and the bike itself. */
export function describeJourney(j: Journey): string[] {
  const ctx = j.context();
  const facts = Object.entries(ctx.facts).map(([k, v]) => `${k}=${v}`).join(', ');
  return [`Flow: ${ctx.flow ?? '(none)'}`, `Cards on the way: ${ctx.path.join(' > ') || '(none yet)'}`, `Facts: ${facts || 'none'}`];
}

/**
 * Why an answer does not fit the screen it would be given on (a link made with other content), or null.
 * The engine ignores such a call; a replay must not, or it would go on from the wrong state.
 */
/** A card's, check's or question's 3D fields for the 3D view, with the run's position filled into `<pos>` names. */
function stage3d(def: any, params: Record<string, string>): { focus: string[]; show?: string[]; view?: string; animation?: any } {
  return substNames({ focus: def.focus ?? [], show: def.show, view: def.view, animation: def.animation }, params);
}

/** A card's place on the way: its id, and which time it is. */
export const visitKey = (c: Card): string => `${c.id}${c.again ? `#${c.again}` : ''}`;

/** A step's button by its tap: its id, or `<answer>/<button>` for one under the answer's small question. */
function buttonOf(it: PathItem, tap: string): any | undefined {
  const [id, sub] = tap.split('/');
  const b = it.buttons.find((x) => x.id === id);
  return sub === undefined ? b : b?.buttons?.find((x: any) => x.id === sub);
}

function misfit(s: Screen, name: string, args: any[]): string | null {
  const [id] = args;
  if (name === 'turn' && !(s.kind === 'card' && fitsTurn(s.card, id))) return 'there is nothing to turn here';
  if (name === 'chainOff' && !(s.kind === 'card' && s.card.chainOff?.buttons.some((b) => b.id === id))) return 'the chain does not move here';
  if (name === 'tap' && !(s.kind === 'card' && [...s.card.buttons, ...(s.card.ask?.buttons ?? [])].some((b) => b.id === id))) return `no button ${id} on this screen`;
  if (name === 'answerFact' && !(s.kind === 'question' && s.key === id)) return `fact ${id} is not asked here`;
  if (name === 'answerPosition' && !(s.kind === 'position' && s.param === id)) return `position ${id} is not asked here`;
  if (name === 'answerTool' && !(s.kind === 'tool-question' && s.tool === id)) return `tool ${id} is not asked here`;
  if (name === 'choose' && !(s.kind === 'choice' && s.choice.id === id)) return `choice ${id} is not asked here`;
  if (name === 'markDone' && !(s.kind === 'done' && s.job)) return 'there is no job to mark done here';
  if (name === 'startFlow' && s.kind !== 'intro') return 'there is no intro here';
  if (name === 'stopCheck' && !(s.kind === 'card' && s.card.flowKind === 'routine' && s.card.chosenTone === 'bad')) return 'there is no problem answer of the routine check here';
  if (name === 'finishCheck' && !(s.kind === 'todo' && s.unchecked.length)) return 'there is no routine check to finish here';
  if (name === 'acceptMadeFor' && s.kind !== 'made-for') return 'there is no "Made for your bike" here';
  if (name === 'reaskFact' && !((s.kind === 'made-for' || s.kind === 'part-look') && s.lines.some((l) => l.key === id && l.ask))) return `fact ${id} is not on "Made for your bike" here`;
  if ((name === 'markNotSure' || name === 'leaveParts') && s.kind !== 'parts-fix') return 'there are no parts to mark here';
  if (name === 'setPart' && !['find-part', 'part-look', 'part-stop'].includes(s.kind)) return 'no part is looked for here';
  if ((name === 'acceptPart' || name === 'rejectPart') && s.kind !== 'part-look') return 'there is no part to accept here';
  if (name === 'noSuchPart' && s.kind !== 'find-part') return 'no part is looked for here';
  return null;
}

/** Whether a tap of the turn helper, or of a counting card, is offered on this card. */
function fitsTurn(card: Card, key: string): boolean {
  if (card.count && !card.turn) return key === 'turned' ? card.count.left !== 0 : key === 'undo' && card.count.taps > 0;
  if (!card.turn) return false;
  return card.turn.phase === 'test' ? ['good', 'better', 'same', 'worse'].includes(key) : key === 'turned' || (key === 'stop' && !!card.turn.stop);
}

function clone<T>(x: T): T {
  return x === undefined ? x : JSON.parse(JSON.stringify(x));
}
