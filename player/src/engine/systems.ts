// The bike page as data: which systems and parts a bike shows, a system's short summary, the bike's header
// line, and the grey line that says where a value came from. Pure; the screen (ui/bike.ts) draws it. The
// verdict on the bike (`knownBike`, core/known.ts) and the condition check (`decide`, core/conditions.ts) are
// handed in by the screen, as the engine runs no core code itself.

import type { Condition, Value } from '../../../core/conditions.js';
import type { Known, Source } from '../../../core/known.js';

export type Decide = (cond: Condition | undefined, known: (key: string) => Value | undefined) => boolean | undefined;

/** What the page reads from the bundle's texts; core/content.ts's `Content` has all of it. */
export interface Texts {
  fact(key: string): any | undefined;
  t(v: any): string;
  valueText(key: string, v: Value): string;
}

export interface SystemView {
  id: string;
  /** the system's values: the known ones first, each part in the system's order */
  values: Array<{ key: string; known: boolean }>;
  /** the slots whose `when` the known values do not rule out */
  parts: Array<{ key: string; known: boolean }>;
  /** the known values and part names, short; '' when nothing is known */
  summary: string;
  /** a known value that is a colour (#rrggbb): drawn as a swatch, not in the summary */
  colour?: string;
}

const isColour = (v: Value) => /^#[0-9a-f]{6}$/i.test(String(v));

/** The systems a bike shows: those whose `when` the known values make true (a value not known hides it). */
export function systemsOf(systems: any[], known: Known, decide: Decide): any[] {
  return systems.filter((s) => decide(s.when, (k) => known.values[k]) === true);
}

/**
 * One system of a bike: its values (known first), the slots its known values do not rule out (a value not known
 * hides none), and the summary its row shows: the known values, then the known part names, joined by " · ".
 * A bare number says what it counts ("Rear speeds 11"). A value or a disagreement not settled is not known.
 */
export function systemView(system: any, known: Known, decide: Decide, texts: Texts): SystemView {
  const has = (k: string) => known.values[k] !== undefined;
  const keys: string[] = system.values ?? [];
  const values = [...keys.filter(has), ...keys.filter((k) => !has(k))].map((key) => ({ key, known: has(key) }));
  const parts = (system.parts ?? [])
    .filter((p: any) => decide(p.when, (k) => known.values[k]) !== false)
    .map((p: any) => ({ key: p.fact as string, known: has(p.fact) }));
  const out: SystemView = { id: system.id, values, parts, summary: '' };
  const pieces: string[] = [];
  for (const { key, known: k } of values) {
    if (!k) continue;
    const v = known.values[key];
    if (isColour(v)) out.colour ??= String(v).toLowerCase();
    else pieces.push(summaryValue(texts, key, v));
  }
  // A groupset names several parts alike (shifter, derailleur, chain: "Velox R11"): each name once.
  for (const p of parts) if (p.known) pieces.push(String(known.values[p.key]));
  out.summary = [...new Set(pieces)].join(' · ');
  return out;
}

/** A value in a summary: as shown, and a bare number with what it counts. */
function summaryValue(texts: Texts, key: string, v: Value): string {
  const f = texts.fact(key);
  const s = shownValue(texts, key, v);
  return f?.type === 'number' && !f.answers && !f.unit ? `${texts.t(f.label) || key} ${s}` : s;
}

/** How a value reads: its answer text, or the value with the fact's unit (° for degrees). */
export function shownValue(texts: Texts, key: string, v: Value): string {
  const f = texts.fact(key);
  const unit = f?.type === 'number' && !f.answers?.[String(v)] ? (f.unit === 'deg' ? '°' : f.unit ? ` ${f.unit}` : '') : '';
  return `${texts.valueText(key, v)}${unit}`;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * Who the bike is, in one line from the header facts that are known: text facts in a row make one name
 * ("Corvana Strada SL 3"), a yes says the fact's label ("E-bike"), a no is left out, the rest read as shown.
 * Pieces are joined by " · "; the name is left out when the bike is called that already. '' when nothing is known.
 */
export function headerLine(header: string[], known: Known, texts: Texts, name = ''): string {
  const pieces: string[] = [];
  let words: string[] = [];
  const flush = () => {
    if (words.length) pieces.push(words.join(' '));
    words = [];
  };
  for (const key of header) {
    const v = known.values[key];
    if (v === undefined) continue;
    const f = texts.fact(key);
    if (f?.type === 'text') {
      words.push(String(v));
      continue;
    }
    flush();
    if (f?.type === 'boolean') {
      if (String(v) === 'true') pieces.push(texts.t(f.label) || key);
      continue;
    }
    pieces.push(shownValue(texts, key, v));
  }
  flush();
  if (pieces.length && name && norm(pieces[0]) === norm(name)) pieces.shift();
  return pieces.join(' · ');
}

/** Names of what a value can come from: a flow's title, a bike model's name, a component's name. */
export interface SourceNames {
  flow(id: string): string | undefined;
  model(id: string): string | undefined;
  component(id: string): string | undefined;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "3 Dec", with the year when it is not this year's ("30 Nov 2025"). */
function day(date: string, today: string): string {
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return date;
  return `${d} ${MONTHS[m - 1]}${String(y) === today.slice(0, 4) ? '' : ` ${y}`}`;
}

/**
 * Where a value came from, as one short line: an answer in a flow ("You said so in "Adjust the rear gears", 3 Dec"),
 * a value set in the garage, typed, tapped or picked ("You set it here"), one stored before sources were kept ("You told us"), the bike
 * model ("From the Corvana Strada SL 3 spec"), or a component ("From your Velox R11"). What the user told comes
 * first, then the model, then a component. '' when there is no source.
 */
export function sourceLine(from: Source[] | undefined, names: SourceNames, today: string): string {
  const told = from?.find((s) => s.kind === 'told');
  if (told?.kind === 'told') {
    const title = told.flow && names.flow(told.flow);
    if (title && told.date) return `You said so in "${title}", ${day(told.date, today)}`;
    if (told.flow) return 'You told us';
    return told.date ? 'You set it here' : 'You told us';
  }
  const model = from?.find((s) => s.kind === 'model');
  if (model?.kind === 'model') return `From the ${names.model(model.model) ?? model.model} spec`;
  const comp = from?.find((s) => s.kind === 'component');
  if (comp?.kind === 'component') return `From your ${names.component(comp.component) ?? comp.component}`;
  return '';
}
