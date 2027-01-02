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
  /** job id -> the days it was done (YYYY-MM-DD), oldest first, each once; a job never done has no entry */
  done: Record<string, string[]>;
  /** rough km per month from a day on, oldest first; the first one also counts for all time before it (`player/src/engine/rides.ts`) */
  pace?: Array<{ from: string; km: number }>;
  /** YYYY-MM -> a month the user corrected: km ridden from its first day through `to` (its last day, or the day it was typed in the running month) */
  months?: Record<string, { km: number; to: string }>;
  /** the user answered when the bike was last serviced, also with "not sure": not asked again */
  serviceAsked?: true;
}

/**
 * What the garage should hold after a flow so far (`Journey.garage()`); `Store.apply` writes it.
 * bike: facts (what the user told), where they came from, findings and finished jobs of the garage bike, null
 * for an unknown bike not saved yet.
 * newBike: the name given on the keep screen; apply creates the bike once, with bike.spec (the catalog model the
 * unknown bike was named by, `World.spec`). A garage bike's spec is never in it: a flow does not change it.
 */
export interface GarageResult {
  bike: { facts: Record<string, Value>; from: Record<string, Told>; findings: Finding[]; done: Bike['done']; spec?: Bike['spec'] } | null;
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

/** The job was done on this day: the day is kept, and the to-do items found up to then are cleared. */
export function clearJob(bike: Bike, job: string, day: string): void {
  for (const f of bike.findings) if (f.job === job && !f.cleared && f.date <= day) f.cleared = day;
  bike.done = { ...bike.done, [job]: [...new Set([...(bike.done[job] ?? []), day])].sort() };
}

/**
 * The job was not done on this day after all: the day goes, and the to-do items it cleared are open again. Not one
 * a later check of the same place replaced, nor one found before another day the job was done: that day clears it.
 */
export function undoJob(bike: Bike, job: string, day: string): void {
  const days = (bike.done[job] ?? []).filter((d) => d !== day);
  const { [job]: _, ...others } = bike.done;
  bike.done = days.length ? { ...others, [job]: days } : others;
  bike.findings.forEach((f, i) => {
    if (f.job !== job || f.cleared !== day) return;
    if (bike.findings.slice(i + 1).some((g) => g.inspection === f.inspection && g.pos === f.pos)) return;
    // A day equal to the finding's own may lie before it: then the item is open again.
    const other = days.find((d) => d > f.date);
    if (other) f.cleared = other;
    else delete f.cleared;
  });
}

/** A bike saved before a job got its new version: the days and the findings of the old id (`renamed`: old -> new) go to the new one. */
export function moveJobs(bike: Bike, renamed: Record<string, string>): void {
  for (const [old, job] of Object.entries(renamed)) {
    const { [old]: days, ...others } = bike.done;
    if (days) bike.done = { ...others, [job]: [...new Set([...(others[job] ?? []), ...days])].sort() };
    for (const f of bike.findings) if (f.job === old) f.job = job;
  }
}

/** The day the job was last done; undefined when never. */
export function lastDone(bike: Bike, job: string): string | undefined {
  return bike.done[job]?.at(-1);
}

/** `done` as it was kept before a job could have several days (one day per job), brought into today's shape. */
export function doneDays(done: Record<string, string | string[]> | undefined): Bike['done'] {
  return Object.fromEntries(Object.entries(done ?? {}).map(([job, days]) => [job, typeof days === 'string' ? [days] : days]));
}

/** The job was done on another day than the one kept: the to-do items follow, as with `undoJob` and `clearJob`. */
export function moveDay(bike: Bike, job: string, from: string, to: string): void {
  if (from === to) return;
  undoJob(bike, job, from);
  clearJob(bike, job, to);
}

/**
 * The answer to "When was it last serviced?" for these jobs; no day: "Not sure". A job that has a day keeps it. A job
 * with a to-do item found up to that day gets none: a rough answer about the whole bike must not clear what a check found.
 */
export function answerServiced(bike: Bike, jobs: string[], day?: string): void {
  bike.serviceAsked = true;
  if (day === undefined) return;
  for (const job of jobs) {
    if (lastDone(bike, job) || bike.findings.some((f) => f.job === job && !f.cleared && f.date <= day)) continue;
    clearJob(bike, job, day);
  }
}
