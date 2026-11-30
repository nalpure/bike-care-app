// Everything the app keeps in the browser: bikes with their facts and findings, the user's tools,
// feedback notes and small settings. Stored in localStorage, wrapped so the app still works
// (for this visit only) when storage is unavailable, full or blocked.

import type { Value } from '../../../tools/lib/conditions.js';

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

export interface Bike {
  id: string;
  name: string;
  facts: Record<string, Value>;
  findings: Finding[];
  /** day the bike came into the garage (YYYY-MM-DD) */
  added: string;
  /** job id -> day it was last done (a finished tutorial) */
  done: Record<string, string>;
  /** rough distance ridden per week, for the service estimate */
  kmPerWeek?: number;
}

export interface Note {
  id: string;
  date: string;
  text: string;
  /** review unit id and title of the screen the note was written on */
  unit?: string;
  title?: string;
  /** the link of that screen (`engine/link.ts`); a note outside a flow has none */
  link?: string;
  bike: string;
  content_hash: string;
  /** Written by older builds, no longer: they still show and export (`engine/notes.ts`). */
  flow?: string;
  item?: string;
  last?: string[];
  path?: string[];
  facts?: Record<string, Value>;
}

export interface AppData {
  version: 2;
  /** the garage. No bike is "in use": each flow starts by choosing one. */
  bikes: Bike[];
  tools: string[];
  notes: Note[];
  noticeSeen: boolean;
  textOnly: boolean;
  /** where the user put the assistant button: the screen edge it sticks to and its height (0 top, 1 bottom) */
  assistant?: { side: 'left' | 'right'; y: number };
}

/**
 * What the garage should hold after a flow so far (`Journey.garage()`); `Store.apply` writes it.
 * bike: facts, findings and finished jobs of the garage bike, null for an unknown bike not saved yet.
 * newBike: the name given on the keep screen; apply creates the bike once.
 */
export interface GarageResult {
  bike: { facts: Record<string, Value>; findings: Finding[]; done: Record<string, string> } | null;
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

/** A test bike from the bundle (demo_bikes). */
export interface DemoBike {
  id: string;
  name: string;
  facts: Record<string, Value>;
}

const KEY = 'bike-app/v2';

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function newId(): string {
  return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function demoGarage(demos: DemoBike[]): Bike[] {
  return demos.map((d) => ({ id: d.id, name: d.name, facts: { ...d.facts }, findings: [], added: today(), done: {} }));
}

function blank(demos: DemoBike[]): AppData {
  return { version: 2, bikes: demoGarage(demos), tools: [], notes: [], noticeSeen: false, textOnly: false };
}

/** A key-value store that never throws. Falls back to memory. */
export interface KV {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export function browserKV(): KV {
  const memory = new Map<string, string>();
  let ls: Storage | null = null;
  try {
    ls = typeof localStorage !== 'undefined' ? localStorage : null;
    ls?.getItem(KEY);
  } catch {
    ls = null;
  }
  return {
    get(key) {
      try {
        if (ls) return ls.getItem(key);
      } catch {
        /* fall through to memory */
      }
      return memory.get(key) ?? null;
    },
    set(key, value) {
      memory.set(key, value);
      try {
        ls?.setItem(key, value);
      } catch {
        /* memory only */
      }
    },
  };
}

/** Reads what localStorage holds; writes stay in memory and never reach it (a page opened from a link). */
export function readOnlyKV(): KV {
  const real = browserKV();
  const written = new Map<string, string>();
  return { get: (key) => written.get(key) ?? real.get(key), set: (key, value) => void written.set(key, value) };
}

export function memoryKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

export class Store {
  data: AppData;

  /** demos: the bundle's test bikes; they fill the garage on first start and after a reset. */
  constructor(private kv: KV, private demos: DemoBike[] = []) {
    this.data = blank(demos);
    try {
      const raw = kv.get(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        // Version 1 (one bike in use, a built-in unknown bike) is not migrated: there were no testers yet.
        if (d?.version === 2 && Array.isArray(d.bikes)) this.data = { ...blank(demos), ...d };
      }
    } catch {
      this.data = blank(demos);
    }
    for (const b of this.data.bikes) {
      b.findings ??= [];
      b.done ??= {};
      b.added ??= today();
    }
  }

  save(): void {
    this.kv.set(KEY, JSON.stringify(this.data));
  }

  bike(id: string): Bike | undefined {
    return this.data.bikes.find((b) => b.id === id);
  }

  /** Bikes in the garage. */
  garage(): Bike[] {
    return this.data.bikes;
  }

  addBike(name: string, facts: Record<string, Value> = {}, findings: Finding[] = []): Bike {
    const b: Bike = { id: newId(), name: name.trim() || 'My bike', facts: { ...facts }, findings: [...findings], added: today(), done: {} };
    this.data.bikes.push(b);
    this.save();
    return b;
  }

  removeBike(id: string): void {
    this.data.bikes = this.data.bikes.filter((b) => b.id !== id);
    this.save();
  }

  /** Back to the test garage: the demo bikes as they come in the bundle. Notes and settings stay. */
  reset(): void {
    this.data.bikes = demoGarage(this.demos);
    this.data.tools = [];
    this.save();
  }

  setFact(bike: Bike, key: string, v: Value | undefined): void {
    if (v === undefined) delete bike.facts[key];
    else bike.facts[key] = v;
    this.save();
  }

  addFinding(bike: Bike, f: Finding): void {
    addFinding(bike, f);
    this.save();
  }

  todos(bike: Bike): Finding[] {
    return todos(bike);
  }

  clearJob(bike: Bike, job: string, date: string): void {
    clearJob(bike, job, date);
    this.save();
  }

  /**
   * Writes a flow's garage result (`Journey.garage()`) into the store and saves. `bikeId`: the garage bike
   * the flow works on, null for an unknown bike; `newBike` creates the bike once (the caller passes its id
   * from then on). Returns the garage bike written to, or null.
   */
  apply(g: GarageResult, bikeId: string | null): Bike | null {
    let bike = bikeId ? this.bike(bikeId) ?? null : null;
    if (!bike && g.bike && g.newBike !== undefined) bike = this.addBike(g.newBike);
    if (bike && g.bike) {
      Object.assign(bike.facts, g.bike.facts);
      bike.findings = JSON.parse(JSON.stringify(g.bike.findings));
      bike.done = { ...g.bike.done };
    }
    this.data.tools = [...g.tools];
    this.save();
    return bike;
  }

  setTools(ids: string[]): void {
    this.data.tools = [...new Set(ids)];
    this.save();
  }

  addNote(n: Note): void {
    this.data.notes.push(n);
    this.save();
  }

  clearNotes(): void {
    this.data.notes = [];
    this.save();
  }
}
