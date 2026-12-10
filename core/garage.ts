// The garage as the flow logic sees it: a bike's facts, findings and finished jobs, and the pure
// functions on them. Storage is not here (`player/src/engine/store.ts` keeps the bikes in the browser).

import type { Value } from './conditions.js';

export interface Finding {
  inspection: string;
  /** position for positional inspections (front, rear) */
  pos?: string;
  state: string;
  /** job and urgency this state calls for; none = not a to-do */
  job?: string;
  urgency?: string;
  /** where it was found: diagnosis id, routine check id, or tutorial id */
  source: string;
  date: string;
  /** set when the job was done or a later check reported this inspection as fine */
  cleared?: string;
}

/** When and where the user told a fact. flow: the flow it was answered in; none = typed in the garage. */
export interface Told {
  date: string;
  flow?: string;
}

export interface Bike {
  id: string;
  name: string;
  /** what the user told: answers, typed values, typed part names; never a value from the model or a component */
  facts: Record<string, Value>;
  /** where each fact in `facts` came from; a fact without an entry was stored before sources were kept */
  from?: Record<string, Told>;
  /** the catalog model the bike was added as (content/models.yaml); its values are recomputed (`knownBike`), never copied into facts */
  spec?: { model: string; year?: number; size?: string };
  findings: Finding[];
  /** day the bike came into the garage (YYYY-MM-DD) */
  added: string;
  /** job id -> day it was last done (a finished tutorial) */
  done: Record<string, string>;
  /** rough distance ridden per week, for the service estimate */
  kmPerWeek?: number;
}

/**
 * What the garage should hold after a flow so far (`Journey.garage()`); `Store.apply` writes it.
 * bike: facts (what the user told), where they came from, findings and finished jobs of the garage bike, null
 * for an unknown bike not saved yet.
 * newBike: the name given on the keep screen; apply creates the bike once, with bike.spec (the catalog model the
 * unknown bike was named by, `World.spec`). A garage bike's spec is never in it: a flow does not change it.
 */
export interface GarageResult {
  bike: { facts: Record<string, Value>; from: Record<string, Told>; findings: Finding[]; done: Record<string, string>; spec?: Bike['spec'] } | null;
  newBike?: string;
  tools: string[];
  session: { answers: Record<string, string>; unknown: string[] };
}

/** Stores a finding. A later finding for the same inspection replaces the open one. */
export function addFinding(bike: Bike, f: Finding): void {
  for (const old of bike.findings) {
    if (!old.cleared && old.inspection === f.inspection && old.pos === f.pos) old.cleared = f.date;
  }
  bike.findings.push(f);
}

/** Open to-do items: findings with a job that are not cleared. */
export function todos(bike: Bike): Finding[] {
  return bike.findings.filter((f) => f.job && !f.cleared);
}

/** The job was done: its to-do items are cleared and the day is kept for the service estimate. */
export function clearJob(bike: Bike, job: string, date: string): void {
  for (const f of bike.findings) if (f.job === job && !f.cleared) f.cleared = date;
  bike.done = { ...(bike.done ?? {}), [job]: date };
}
