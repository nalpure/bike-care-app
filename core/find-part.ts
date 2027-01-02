// From scraps (a word, a code, a count, a bike's name) to the part in a slot, and whether a job covers it. Pure: the
// journey keeps the evidence, the screens draw the answer. It reads only the lists it is given.
//
// Two promises: it never says `fits` while a part of another family is left, and it never rules a part out in silence
// (a part whose sprocket count is not known stays in for every count).

import type { ComponentEntry, FamilyEntry, ModelEntry } from './known.js';

/** What the rider has told so far. Plain JSON; a tap adds a field, typing replaces the text. */
export interface Evidence {
  /** typed */
  text?: string;
  /** a word tapped */
  word?: string;
  /** a component tapped, by id */
  part?: string;
  /** a bike tapped, by model id: its part's name is a clue, never proof */
  model?: string;
  /** rear sprockets counted */
  count?: number;
  shifting?: 'mechanical' | 'electronic';
  /** the family tapped in a comparison */
  look?: string;
  /** nothing more can be read or told: what does not fit by now ends the search */
  nothing?: boolean;
}

/** What a question of the finder asks: for shifting, its two values; else counts, words, family ids or codes. */
export type Ask = 'count' | 'shifting' | 'word' | 'compare' | 'code';

/**
 * parts: the component ids left. read: the words understood, as written in the data. skipped: the words not understood.
 * fits: every part left is in one covered family; `sure` is false when no name was read. not-covered: `why` is the
 * content's reason, '' when it gives none. wrong: `is` is the sentence of content/part-words.yaml, `tryWord` the word
 * the right part probably carries too.
 */
export type Answer = { parts: string[]; read: string[]; skipped: string[] } & (
  | { kind: 'start' | 'unknown' }
  | { kind: 'typing'; codes: string[] }
  | { kind: 'fits'; family: string; sure: boolean }
  | { kind: 'ask'; what: Ask; options: string[] }
  | { kind: 'bike'; models: string[] }
  | { kind: 'near'; codes: string[] }
  | { kind: 'clash'; counts: number[] }
  | { kind: 'wrong'; is: string; tryWord?: string }
  | { kind: 'not-covered'; why: string });

/** A kind of part a rider may name by mistake (content/part-words.yaml). */
export interface PartWords {
  id: string;
  title: string;
  prefixes?: string[];
  words?: string[];
  teeth?: boolean;
  not_covered?: string;
}

export interface PartData {
  /** the slot's components that have codes */
  parts: ComponentEntry[];
  families: FamilyEntry[];
  kinds: PartWords[];
  complete: Array<{ brand: string; sprockets: number }>;
  models: ModelEntry[];
  /** every component of the slot by id, to name the part a bike model was sold with */
  slot: string;
  all: ComponentEntry[];
}

/** One job's families (content/coverage/<job>.yaml); a family without an entry is not covered. */
export type Coverage = Array<{ family: string; not_covered?: string; checked?: string; cards?: Record<string, unknown> }>;

/** Typed gear counts that name front times back: the sprocket counts they may mean. */
const TIMES: Record<number, number[]> = { 14: [7], 15: [5], 16: [8], 18: [6, 9], 20: [10], 21: [7], 22: [11], 24: [8, 12], 27: [9], 30: [10], 33: [11] };
const SHIFTING: Record<string, Evidence['shifting']> = { cable: 'mechanical', mechanical: 'mechanical', electronic: 'electronic', battery: 'electronic', wireless: 'electronic' };
/** words that say nothing by themselves */
const FILLER = new Set(['speed', 'speeds', 'gear', 'gears', 'sprocket', 'sprockets', 'rear', 'derailleur', 'mech', 'rd', 'x', 'sgs', 'gs', 'ss', 'the', 'a', 'my', 'is', 'it', 'says', 'with', 'and']);

const words = (s: string) => s.split(/[\s,;:()"/]+/).filter(Boolean);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const unique = <T>(list: T[]) => [...new Set(list)];

/** A code without what a rider leaves out or misreads: RD, hyphens, the cage letters at its end, O for 0. */
function codeKey(s: string): string {
  let k = s.toUpperCase().replace(/^RD[- ]?/, '').replace(/[^A-Z0-9]/g, '');
  for (let before = ''; before !== k; ) { before = k; k = k.replace(/(\d)O/g, '$10').replace(/O(?=\d)/g, '0'); }
  return k.replace(/(\d)(SGS|GS|SS)$/, '$1');
}

/** How many letters are wrong, missing, extra or swapped with their neighbour. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i && j ? 0 : i + j)));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
  }
  return d[a.length]![b.length]!;
}

/** The single words a part answers to: of its name words, its aliases and its brand. */
const vocabulary = (p: ComponentEntry) => [...(p.brand ? [p.brand] : []), ...(p.words ?? []).flatMap(words), ...(p.aliases ?? []).flatMap(words)];

interface Scrap {
  parts: ComponentEntry[];
  read: string[];
  skipped: string[];
  counts?: number[];
  shifting?: Evidence['shifting'];
  /** a name was read, not only a brand, a count or how it shifts */
  named: boolean;
  typing?: string[];
  near?: string[];
  kind?: { kind: PartWords; rest: string };
}

function readText(data: PartData, text: string): Scrap {
  const s: Scrap = { parts: data.parts, read: [], skipped: [], named: false };
  const keep = (test: (p: ComponentEntry) => boolean) => { s.parts = s.parts.filter(test); };
  const prefixes = data.kinds.flatMap((kind) => (kind.prefixes ?? []).map((prefix) => ({ kind, prefix })));
  // "RD M6100" and "SL M6100" are one code
  const tokens: string[] = [];
  for (const w of words(text)) {
    const before = tokens[tokens.length - 1]?.toUpperCase();
    if (/\d/.test(w) && before && (before === 'RD' || prefixes.some((x) => x.prefix === before))) tokens[tokens.length - 1] += `-${w}`;
    else tokens.push(w);
  }
  const all = unique(data.parts.flatMap(vocabulary));
  const takeWords = (found: string[]) => {
    s.read.push(found[0]!);
    keep((p) => vocabulary(p).some((w) => found.some((f) => same(w, f))));
    s.named ||= !found.every((f) => data.parts.some((p) => p.brand && same(p.brand, f)));
  };
  const takeKind = (w: string) => {
    const kind = data.kinds.find((k) => k.words?.some((x) => same(x, w)));
    if (kind) s.kind ??= { kind, rest: '' };
    return !!kind;
  };

  tokens.forEach((token, at) => {
    const digits = /\d/.test(token);
    const key = codeKey(token);
    const codes = (test: (k: string) => boolean) => unique(data.parts.flatMap((p) => p.codes!.filter((c) => test(codeKey(c)))));
    const exact = digits ? codes((k) => k === key) : [];
    if (exact.length) {
      s.read.push(exact[0]!);
      s.named = true;
      return keep((p) => p.codes!.some((c) => exact.includes(c)));
    }
    const word = all.find((w) => same(w, token));
    if (word) return takeWords([word]);
    if (takeKind(token)) return;
    const shifting = SHIFTING[token.toLowerCase()];
    if (shifting) { s.shifting = shifting; s.read.push(token); return; }
    if (FILLER.has(token.toLowerCase())) return;

    const teeth = /^\d{2}-\d{2}t?$/i.test(token) && data.kinds.find((k) => k.teeth);
    if (teeth) { s.kind ??= { kind: teeth, rest: '' }; return; }
    const number = /^(?:\dx)?(\d{1,2})(?:-?(?:speeds?|s|x))?$/i.exec(token);
    const counts = number && (TIMES[Number(number[1])] ?? (Number(number[1]) >= 5 && Number(number[1]) <= 13 ? [Number(number[1])] : undefined));
    if (counts) { s.counts = counts; s.read.push(token); return; }
    const other = digits && prefixes.find((x) => new RegExp(`^${x.prefix}-?[a-z]*-?\\d`, 'i').test(token));
    if (other) { s.kind ??= { kind: other.kind, rest: codeKey(token.slice(other.prefix.length)) }; return; }

    const last = at === tokens.length - 1;
    if (digits && key.length > 1) {
      if (last) s.typing = codes((k) => k.startsWith(key));
      if (s.typing?.length) return;
      s.near = codes((k) => k.length > 3 && distance(k, key) === 1);
      if (s.near.length) return;
    } else {
      const wrong = token.length < 4 ? 0 : token.length < 6 ? 1 : 2;
      const near = [...all, ...data.kinds.flatMap((k) => k.words ?? [])].map((w) => ({ w, d: distance(w.toLowerCase(), token.toLowerCase()) })).filter((x) => x.d <= wrong && x.w.length > 3);
      const best = unique(near.filter((x) => x.d === Math.min(...near.map((n) => n.d))).map((x) => x.w));
      const known = best.filter((w) => all.includes(w));
      if (known.length) return takeWords(known);
      if (best.length && takeKind(best[0]!)) return;
      const begun = last ? all.filter((w) => w.toLowerCase().startsWith(token.toLowerCase())) : [];
      if (begun.length) return takeWords(begun);
    }
    s.skipped.push(token);
  });
  return s;
}

/** The bikes the unread words name: every word belongs to the bike and one of them to its model. */
function bikesNamed(data: PartData, text: string): string[] {
  const typed = words(text);
  return data.models.filter((m) => {
    const model = words(m.model);
    const any = [...words(m.brand), ...model, ...words(m.version ?? ''), ...m.years.map(String)];
    return typed.some((t) => model.some((w) => same(w, t))) && typed.every((t) => any.some((w) => same(w, t)));
  }).map((m) => m.id);
}

export function findPart(data: PartData, coverage: Coverage, ev: Evidence): Answer {
  const sold = ev.model && data.models.find((m) => m.id === ev.model)?.components?.[data.slot];
  const text = [ev.text, sold && data.all.find((c) => c.id === sold)?.name].filter(Boolean).join(' ').trim();
  if (!text && !ev.word && !ev.part && !ev.count && !ev.shifting && !ev.nothing) return { kind: 'start', parts: [], read: [], skipped: [] };
  const s = readText(data, text);
  if (ev.word) {
    const w = readText(data, ev.word);
    s.parts = s.parts.filter((p) => w.parts.includes(p));
    s.named ||= w.named;
    s.read.push(ev.word);
  }
  if (ev.part) {
    s.parts = data.parts.filter((p) => p.id === ev.part);
    s.named = true;
  }
  const end = (a: { kind: 'unknown' } | { kind: 'typing'; codes: string[] } | { kind: 'near'; codes: string[] } | { kind: 'bike'; models: string[] } | { kind: 'wrong'; is: string; tryWord?: string } | { kind: 'not-covered'; why: string } | { kind: 'clash'; counts: number[] } | { kind: 'fits'; family: string; sure: boolean } | { kind: 'ask'; what: Ask; options: string[] }): Answer =>
    ({ ...a, parts: s.parts.map((p) => p.id), read: s.read, skipped: s.skipped });

  if (s.kind) {
    const { kind, rest } = s.kind;
    s.parts = [];
    if (kind.not_covered) return end({ kind: 'not-covered', why: kind.not_covered });
    const tryWord = rest && data.parts.find((p) => p.codes!.some((c) => codeKey(c) === rest))?.words?.[0];
    return end({ kind: 'wrong', is: kind.title, ...(tryWord ? { tryWord } : {}) });
  }
  if (!ev.part && !ev.model && s.skipped.length && ev.text) {
    const models = bikesNamed(data, ev.text);
    if (models.length) return end({ kind: 'bike', models });
  }
  if (s.typing?.length) return end({ kind: 'typing', codes: s.typing });
  if (s.near?.length) return end({ kind: 'near', codes: s.near });
  if (s.skipped.some((t) => /\d/.test(t))) return end({ kind: 'unknown' });
  if (text && !s.read.length && !ev.part) return end({ kind: 'unknown' });

  const family = (p: ComponentEntry) => data.families.find((f) => f.id === p.family);
  const shifts = (p: ComponentEntry) => family(p)?.facts?.['drive.shifting'] as Evidence['shifting'];
  const fitsCount = (counts: number[]) => (p: ComponentEntry) => !p.sprockets || p.sprockets.some((n) => counts.includes(n));
  const shifting = ev.shifting ?? s.shifting;
  const counts = ev.count ? [ev.count] : s.counts;
  const partner = (a: string | undefined, b: string | undefined) => !!a && !!b && [[a, b], [b, a]].some(([x, y]) => data.families.some((f) => f.id === x && f.confused_with?.some((c) => c.family === y)));

  if (shifting) s.parts = s.parts.filter((p) => (shifts(p) ?? shifting) === shifting);
  if (ev.look) s.parts = s.parts.filter((p) => !partner(p.family, ev.look));
  if (counts) {
    const left = s.parts.filter(fitsCount(counts));
    if (!left.length && s.parts.length && s.named) return end({ kind: 'clash', counts: unique(s.parts.flatMap((p) => p.sprockets ?? [])).sort((a, b) => a - b) });
    s.parts = left;
  }
  if (!s.parts.length) return end({ kind: 'unknown' });

  const entry = (p: ComponentEntry) => coverage.find((c) => c.family === p.family);
  const covered = (p: ComponentEntry) => !!entry(p) && !entry(p)!.not_covered;
  const left = unique(s.parts.map((p) => p.family));
  if (s.named && !s.parts.some(covered)) {
    const why = unique(s.parts.map((p) => entry(p)?.not_covered ?? ''));
    return end({ kind: 'not-covered', why: why.length === 1 ? why[0]! : '' });
  }
  const one = left.length === 1 && covered(s.parts[0]!) ? left[0]! : undefined;
  if (one && s.named) return end({ kind: 'fits', family: one, sure: true });
  if (ev.nothing && !s.named) {
    const listed = counts?.every((n) => unique(s.parts.map((p) => p.brand)).every((b) => data.complete.some((c) => c.brand === b && c.sprockets === n)));
    return end(one && listed ? { kind: 'fits', family: one, sure: false } : { kind: 'unknown' });
  }

  // a question is asked only when one of its answers leaves fewer families
  const splits = <T>(options: T[], stays: (o: T, p: ComponentEntry) => boolean) =>
    options.some((o) => unique(s.parts.filter((p) => stays(o, p)).map((p) => p.family)).length < left.length);
  if (!shifting && splits(['mechanical', 'electronic'] as const as unknown as string[], (o, p) => (shifts(p) ?? o) === o) && unique(s.parts.map(shifts).filter(Boolean)).length > 1) {
    return end({ kind: 'ask', what: 'shifting', options: ['mechanical', 'electronic'] });
  }
  const sprockets = unique(s.parts.flatMap((p) => p.sprockets ?? [])).sort((a, b) => a - b);
  if (!counts && sprockets.length > 1 && splits(sprockets, (n, p) => fitsCount([n])(p))) return end({ kind: 'ask', what: 'count', options: sprockets.map(String) });
  const alike = ev.look ? undefined : left.find((a) => left.some((b) => partner(a, b)));
  if (alike) return end({ kind: 'ask', what: 'compare', options: [alike, left.find((b) => partner(alike, b))!].sort() });
  const names = unique(s.parts.map((p) => p.words?.[0]).filter((w): w is string => !!w));
  if (!ev.word && names.length && (!s.named || names.length > 1)) return end({ kind: 'ask', what: 'word', options: names });
  return end({ kind: 'ask', what: 'code', options: unique(s.parts.map((p) => p.codes![0]!)) });
}

/** A name for the parts left that finds the same parts again when it is read, or null when no words do. */
export function textOf(data: PartData, coverage: Coverage, ev: Evidence, a: Answer): string | null {
  const parts = data.parts.filter((p) => a.parts.includes(p.id));
  const first = parts[0];
  if (!first) return null;
  const shared = (first.words ?? []).filter((w) => parts.every((p) => p.brand === first.brand && vocabulary(p).some((v) => same(v, words(w)[0]!))));
  const names = parts.length === 1 ? [first.name] : shared.map((w) => `${first.brand} ${w}`);
  const count = ev.count ? [`${ev.count} sprockets`] : (first.sprockets ?? []).filter((n) => parts.every((p) => p.sprockets?.includes(n))).map((n) => `${n} sprockets`);
  const shifting = ev.shifting === 'electronic' ? 'battery' : 'cable';
  for (const name of names) for (const more of [[], ...count.map((c) => [c]), [shifting], ...count.map((c) => [c, shifting])]) {
    const text = [name, ...more].join(', ');
    const again = findPart(data, coverage, { text });
    if (again.kind === a.kind && again.parts.length === parts.length && again.parts.every((id) => a.parts.includes(id))) return text;
  }
  return null;
}
