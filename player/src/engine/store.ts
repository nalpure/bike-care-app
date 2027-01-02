// Everything the app keeps in the browser: bikes with their facts and findings, the user's tools,
// feedback notes and small settings. Stored in localStorage, wrapped so the app still works
// (for this visit only) when storage is unavailable, full or blocked.

import type { Value } from '../../../core/conditions.js';
import type { Bike, Finding, GarageResult } from '../../../core/garage.js';

export interface Note {
  id: string;
  date: string;
  text: string;
  /** unit id (card:<kind>:<id>) and title of the screen the note was written on */
  unit?: string;
  title?: string;
  /** the link of that screen (`core/link.ts`); a note outside a flow has none */
  link?: string;
  /** where the flow was when the note was saved (`describeJourney` in core); empty outside a flow */
  lines: string[];
  bike: string;
  content_hash: string;
  /** the app's version when the note was saved (`src/version.ts`); notes saved before 2026-12-09 have none */
  version?: string;
}

export interface AppData {
  version: 2;
  /** the garage. No bike is "in use": each flow starts by choosing one. */
  bikes: Bike[];
  tools: string[];
  notes: Note[];
  noticeSeen: boolean;
  textOnly: boolean;
  /** the user has moved between cards once, so the card no longer teaches swiping (ui/flow.ts, `taught`) */
  swiped?: boolean;
  /** the user has turned or zoomed the bike on its page once, so the page no longer tells that this works (ui/bike.ts) */
  turned?: boolean;
  /** where the user put the assistant button: the screen edge it sticks to and its height (0 top, 1 bottom) */
  assistant?: { side: 'left' | 'right'; y: number };
}

/** A test bike from the bundle (demo_bikes). */
export interface DemoBike {
  id: string;
  name: string;
  facts: Record<string, Value>;
}

const KEY = 'bike-app/v2';

/** The user's own day (YYYY-MM-DD), not the UTC one: that is already tomorrow or still yesterday for some hours. */
export function today(): string {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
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

  /**
   * demos: the bundle's test bikes; they fill the garage on first start and after a reset. migrate: brings each
   * stored bike up to this build's content.
   */
  constructor(private kv: KV, private demos: DemoBike[] = [], migrate: (b: Bike) => void = () => {}) {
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
      // A bike saved with one day per job (the day it was last done), and with km per week instead of per month.
      const old = b as { done: Record<string, string | string[]>; kmPerWeek?: number };
      for (const [job, days] of Object.entries(old.done)) if (typeof days === 'string') old.done[job] = [days];
      if (Number.isFinite(old.kmPerWeek)) b.pace ??= [{ from: b.added, km: Math.round((old.kmPerWeek! * 52) / 12 / 5) * 5 }];
      delete old.kmPerWeek;
      migrate(b);
      // A bike saved with bike.line (a series named before the model; the fact no longer exists): its series
      // is the model and its model the version (bike.version, named after the model: "Specialized Allez Elite").
      const f = b.facts ?? {};
      if (f['bike.line'] !== undefined) {
        const model = f['bike.model'];
        f['bike.model'] = f['bike.line'];
        if (model !== undefined) f['bike.version'] = model;
        delete f['bike.line'];
      }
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

  /** `more`: the catalog model the bike is (`spec`) and where its facts came from (`from`). */
  addBike(name: string, facts: Record<string, Value> = {}, findings: Finding[] = [], more: Pick<Bike, 'spec' | 'from'> = {}): Bike {
    const b: Bike = { id: newId(), name: name.trim() || 'My bike', facts: { ...facts }, findings: [...findings], added: today(), done: {} };
    if (more.spec) b.spec = { ...more.spec };
    if (more.from && Object.keys(more.from).length) b.from = { ...more.from };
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

  /** A value typed or chosen in the garage: told today, in no flow. undefined clears it and where it came from. */
  setFact(bike: Bike, key: string, v: Value | undefined): void {
    if (v === undefined) {
      delete bike.facts[key];
      if (bike.from) delete bike.from[key];
    } else {
      bike.facts[key] = v;
      bike.from = { ...bike.from, [key]: { date: today() } };
    }
    this.save();
  }

  /**
   * Writes a flow's garage result (`Journey.garage()`) into the store and saves. `bikeId`: the garage bike
   * the flow works on, null for an unknown bike; `newBike` creates the bike once (the caller passes its id
   * from then on), with its catalog model (`spec`). Facts and their sources (`from`) are merged into the bike's.
   * Returns the garage bike written to, or null.
   */
  apply(g: GarageResult, bikeId: string | null): Bike | null {
    let bike = bikeId ? this.bike(bikeId) ?? null : null;
    if (!bike && g.bike && g.newBike !== undefined) bike = this.addBike(g.newBike, {}, [], { spec: g.bike.spec });
    if (bike && g.bike) {
      Object.assign(bike.facts, g.bike.facts);
      if (Object.keys(g.bike.from).length) bike.from = { ...bike.from, ...g.bike.from };
      bike.findings = JSON.parse(JSON.stringify(g.bike.findings));
      bike.done = JSON.parse(JSON.stringify(g.bike.done));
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
