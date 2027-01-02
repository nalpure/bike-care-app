// The bike page as data: which systems and parts a bike shows, which it could still get, how much of them is known, a system's short summary (for
// adding a bike), the line under the bike's name and how a value is answered (where it came from is `sourceLine` in
// core/known.ts, shared with "Made for your bike"). Pure; the screens (ui/bike*.ts, ui/addbike.ts) draw it. The
// verdict on the bike (`knownBike`, core/known.ts) and the condition check (`decide`, core/conditions.ts) are
// handed in by the screen, as the engine runs no core code itself.

import type { Condition, Value } from '../../../core/conditions.js';
import type { Known } from '../../../core/known.js';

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

/** The systems the user can add to this bike: made for adding, and not shown yet. */
export function addable(systems: any[], known: Known, decide: Decide): any[] {
  const shown = systemsOf(systems, known, decide);
  return systems.filter((s) => s.add && !shown.includes(s));
}

/** What adds a system: the one fact its `when` reads, and the values that show it. Several: the user has to say which. */
export function addChoice(system: any): { fact: string; values: Value[] } {
  const [[fact, values]] = Object.entries<Value[]>(system.when);
  return { fact, values };
}

/** The system that holds the header's facts: what the line under the bike's name opens. */
export const headerSystem = (systems: any[], header: string[]): string | undefined => systems.find((s) => s.values.includes(header[0]))?.id;

/** The system with the row of the bike's measures: where Geometry is opened, and where Back from it leads. */
export const measuresSystem = (systems: any[]): string | undefined => systems.find((s) => s.measures_after)?.id;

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

/** The line under the bike's name: the header's facts as far as they are known, names first ("Specialized Sirrus, 2021"); none known: it asks for them. */
export function aboutLine(header: string[], known: Known, texts: Texts): string {
  const told = header.filter((k) => known.values[k] !== undefined);
  const isName = (k: string) => texts.fact(k)?.type === 'text';
  const names = told.filter(isName).map((k) => String(known.values[k])).join(' ');
  return [names, ...told.filter((k) => !isName(k)).map((k) => shownValue(texts, k, known.values[k]))].filter(Boolean).join(', ') || 'Add brand, model and year';
}

/** How many of these facts are known: a system's ring. */
export function knownShare(keys: string[], known: Known): { known: number; of: number } {
  return { known: keys.filter((k) => known.values[k] !== undefined).length, of: keys.length };
}

/** A share in words, for the row that opens Geometry. */
export const shareText = ({ known, of }: { known: number; of: number }): string => (known === of ? 'All known' : `${known} of ${of} known`);

/** The largest range of whole numbers offered as buttons (the sprockets at the rear). */
const FEW = 15;

/**
 * How the user gives a fact's value: `list` its answers one below the other, `numbers` side by side (every answer is
 * a short number, or the fact is a count with few steps), else a typed number or text.
 */
export function answerWay(fact: any, values: Value[], texts: Texts): { way: 'list' | 'numbers' | 'number' | 'text'; values: Value[] } {
  if (values.length) {
    const short = values.every((v) => /^\d{1,3}$/.test(texts.valueText(fact.key, v)));
    return { way: short ? 'numbers' : 'list', values };
  }
  if (fact?.type !== 'number') return { way: 'text', values: [] };
  const { min, max, unit } = fact;
  if (unit || min === undefined || max === undefined || max - min >= FEW) return { way: 'number', values: [] };
  return { way: 'numbers', values: Array.from({ length: max - min + 1 }, (_, i) => min + i) };
}

/** An answer and its remark in brackets: "27.5 inch, 650B (584 mm)". */
export function answerParts(text: string): [string, string] {
  const m = /^(.+?) \((.+)\)$/.exec(text);
  return m ? [m[1], m[2]] : [text, ''];
}

/**
 * What Geometry says about the numbers and a picture that is not all the user's own frame. `fit`: undefined without a picture;
 * `missing`: how many measures are not known; `outside`: the names of those with a number outside their fact's range.
 */
export function geometryNote(fit: 'typed' | 'closest' | 'contradiction' | undefined, missing: number, outside: string[] = []): string {
  if (outside.length) {
    const [names, are, them] = outside.length > 1 ? [`${outside.slice(0, -1).join(', ')} and ${outside.at(-1)}`, 'are', 'them'] : [outside[0], 'is', 'it'];
    return `${names} ${are} outside what bikes have. Check ${them} for a typo.${fit ? ' The picture shows the closest bike.' : ''}`;
  }
  if (!fit) return '';
  if (fit === 'closest') return 'The app cannot draw this bike exactly. The picture shows the closest one.';
  if (fit === 'contradiction') return 'These numbers do not fit together. Check them for a typo. The picture shows the closest bike.';
  return missing ? `The picture estimates the measure${missing > 1 ? 's' : ''} you have not added.` : '';
}
