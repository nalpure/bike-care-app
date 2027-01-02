// From scraps (a word, a code, a count, a bike's name) to the part in a slot, and whether a job covers it. Pure: the
// journey keeps the evidence, the screens draw the answer. It reads only the lists it is given.
//
// Two promises: it never says `fits` while a part of another family is left, and it never rules a part out in silence
// (a part whose sprocket count is not known stays in for every count).

import { componentFacts, type ComponentEntry, type FamilyEntry, type ModelEntry } from './known.js';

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

/** Typed gear counts that name front times back, or an old bike's two times back: the sprocket counts they may mean. */
const TIMES: Record<number, number[]> = { 10: [10, 5], 12: [12, 6], 14: [7], 15: [5], 16: [8], 18: [6, 9], 20: [10], 21: [7], 22: [11], 24: [8, 12], 27: [9], 30: [10], 33: [11], 36: [12] };
const SHIFTING: Record<string, Evidence['shifting']> = Object.fromEntries([
  ...['cable', 'mechanical', 'mechanisch', 'kabel', 'seilzug', 'bowdenzug'].map((w) => [w, 'mechanical']),
  ...['electronic', 'elektronisch', 'battery', 'batterie', 'akku', 'wireless', 'kabellos', 'di2', 'axs', 'etap', 'eps'].map((w) => [w, 'electronic']),
]);
/** the word for gears or sprockets that riders put next to a number */
const UNIT = 'speeds?|sp|spd|s|x|v|fach|gang|gange|ganger|gears?|vitesses?|velocidades|marce|rapporti|versnellingen';
const SPROCKETS = 'sprockets?|ritzel|pignons|pinones';
/** words that say nothing by themselves */
const FILLER = new Set(['speed', 'speeds', 'gear', 'gears', 'gang', 'fach', 'sprocket', 'sprockets', 'rear', 'derailleur', 'mech', 'schaltwerk', 'schaltung', 'kettenschaltung', 'rd', 'x', 'sgs', 'gs', 'ss', 'road', 'mtb', 'gravel', 'bike', 'the', 'a', 'my', 'is', 'it', 'says', 'with', 'and', '1x', '2x', '3x']);
/** printed on Shimano parts of many series, so it names the maker and nothing more */
const BRAND_MARK: Record<string, string> = { sis: 'Shimano' };

const words = (s: string) => s.split(/[\s,;:()"+|]+/).filter(Boolean);
/** without accents, capitals, hyphens and dots; a number keeps its dot (3.0 is a name, 30 a count) */
const plain = (s: string) => {
  const k = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return /[a-z]/.test(k) ? k.replace(/[^a-z0-9]/g, '') : k;
};
const unique = <T>(list: T[]) => [...new Set(list)];
const isNumber = (s: string) => /^[\d.]+$/.test(s);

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
/** how many slips a word of this length may have */
const slips = (w: string) => (w.length < 4 ? 0 : w.length < 6 ? 1 : 2);
const close = (a: string, b: string) => a === b || (Math.abs(a.length - b.length) <= 2 && distance(a, b) <= slips(a));

/**
 * What a part answers to, plain form -> as written: its brand, and each word of its names. A short number or a letter
 * is no name by itself, only together with the word or maker before it (Rival 22, Advent X), and a number that may be a count
 * is none at all (GX 12).
 */
function vocabulary(p: ComponentEntry): Map<string, string> {
  const v = new Map<string, string>();
  const add = (w: string) => v.has(plain(w)) || v.set(plain(w), w);
  if (p.brand) add(p.brand);
  for (const name of [...(p.words ?? []), ...(p.aliases ?? [])]) {
    const list = words(name);
    list.forEach((w, i) => {
      if (/^\dx\d+$|^\d+-?(speed|s)$/i.test(w) || (i && /^([5-9]|1[0-3])$/.test(w))) return;
      if (w.length > 1 && !isNumber(w) || !i && w.length > 2) add(w);
      else if (i ? !isNumber(list[i - 1]!) : p.brand) add(`${i ? list[i - 1] : p.brand} ${w}`);
    });
  }
  return v;
}

/** The lists of a slot, prepared once. */
interface Index {
  vocab: Map<ComponentEntry, Map<string, string>>;
  /** every word of every part, plain -> as written */
  all: Map<string, string>;
  brands: Set<string>;
  /** plain word of another kind of part -> the kind */
  kinds: Map<string, PartWords>;
  prefixes: Array<{ kind: PartWords; prefix: string }>;
  /** code without its extras -> the codes as printed */
  codes: Map<string, string[]>;
}
const indexes = new WeakMap<ComponentEntry, Index>();
function indexOf(data: PartData): Index {
  const at = data.parts[0];
  const had = at && indexes.get(at);
  if (had && had.vocab.size === data.parts.length) return had;
  const vocab = new Map(data.parts.map((p) => [p, vocabulary(p)]));
  const codes = new Map<string, string[]>();
  for (const c of unique(data.parts.flatMap((p) => p.codes!))) codes.set(codeKey(c), [...(codes.get(codeKey(c)) ?? []), c]);
  const x: Index = {
    vocab, codes,
    all: new Map([...vocab.values()].flatMap((v) => [...v])),
    brands: new Set(data.parts.flatMap((p) => (p.brand ? [plain(p.brand)] : []))),
    kinds: new Map(data.kinds.flatMap((k) => (k.words ?? []).map((w) => [plain(w.replace(/ /g, '')), k] as const))),
    prefixes: data.kinds.flatMap((kind) => (kind.prefixes ?? []).map((prefix) => ({ kind, prefix }))),
  };
  if (at) indexes.set(at, x);
  return x;
}

interface Scrap {
  parts: ComponentEntry[];
  read: string[];
  skipped: string[];
  counts?: number[];
  shifting?: Evidence['shifting'];
  /** a name was read, not only a brand, a count or how it shifts */
  named: boolean;
  brand: boolean;
  /** a number that may be a count was read, without the word for gears next to it */
  bare: boolean;
  typing?: string[];
  /** longer codes that begin like the last word: M2 is a name, and the start of M2000 */
  longer?: string[];
  near?: string[];
  kind?: { kind: PartWords; rest: string };
}

function readText(data: PartData, text: string): Scrap {
  const x = indexOf(data);
  const s: Scrap = { parts: data.parts, read: [], skipped: [], named: false, brand: false, bare: false };
  const keep = (test: (p: ComponentEntry) => boolean) => { s.parts = s.parts.filter(test); };
  const takeWords = (found: string[]) => {
    s.read.push(x.all.get(found[0]!) ?? found[0]!);
    keep((p) => found.some((w) => x.vocab.get(p)!.has(w)));
    if (found.every((w) => x.brands.has(w))) s.brand = true;
    else s.named = true;
  };
  const takeKind = (kind: PartWords, rest = '') => { s.kind ??= { kind, rest }; };
  const keys = (test: (k: string) => boolean) => [...x.codes].filter(([k]) => test(k)).flatMap(([, c]) => c);
  /** the codes of the parts the other words leave; all of them when those leave none */
  const among = (codes: string[]) => { const left = codes.filter((c) => s.parts.some((p) => p.codes!.includes(c))); return left.length ? left : codes; };

  /** Reads tokens as one: a name, a code, a count, another part. False: not understood. */
  const take = (token: string, parts = 1): boolean => {
    const w = plain(token);
    if (parts === 1 && FILLER.has(w)) return true;
    if (BRAND_MARK[w]) { takeWords([plain(BRAND_MARK[w])]); return true; }
    if (SHIFTING[w]) { s.shifting = SHIFTING[w]; s.read.push(token); return true; }
    const kind = x.kinds.get(w);
    if (kind) { takeKind(kind); return true; }
    if (/\d/.test(token)) {
      const key = codeKey(token);
      // cage letters a rider left out: M6000 may be the M6000-L of another maker too
      const exact = key.length > 2 ? keys((k) => k === key || (/\d$/.test(key) && k.replace(/[A-Z]+$/, '') === key)) : [];
      if (exact.length) {
        s.read.push(exact[0]!);
        s.named = true;
        keep((p) => p.codes!.some((c) => exact.includes(c)));
        return true;
      }
    }
    if (x.all.has(w)) { takeWords([w]); return true; }
    const number = new RegExp(`^(?:[123]x)?(\\d{1,2})-?(${UNIT}|${SPROCKETS})?$`).exec(token.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
    if (number) {
      const n = Number(number[1]);
      const exact = number[2] && new RegExp(`^(${SPROCKETS})$`).test(number[2]);
      const counts = (!exact && TIMES[n]) || (n >= 5 && n <= 13 ? [n] : undefined);
      if (!counts) return false;
      s.counts = unique([...(s.counts ?? []), ...counts]);
      s.bare ||= !number[2];
      s.read.push(token);
      return true;
    }
    const other = /\d/.test(token) && !x.all.has(/^[a-z]*/.exec(w)![0]) && x.prefixes.find((p) => new RegExp(`^${p.prefix}-?[a-z]*-?\\d`, 'i').test(token));
    if (other) { takeKind(other.kind, codeKey(token.slice(other.prefix.length))); return true; }
    return false;
  };
  /** Cuts a token of glued words: each piece a word, the last one may be digits or a code. */
  const cut = (w: string): string[] | null => {
    if (!w) return [];
    if (/^\d{3,}$/.test(w) || x.codes.has(codeKey(w)) || new RegExp(`^\\d{1,2}(${UNIT})?$`).test(w)) return [w];
    for (let n = w.length; n > 1; n--) {
      const head = w.slice(0, n);
      if (!x.all.has(head) && !x.kinds.has(head) && !SHIFTING[head]) continue;
      const rest = cut(w.slice(n));
      if (rest) return [head, ...rest];
    }
    return null;
  };

  const teeth = data.kinds.find((k) => k.teeth);
  let sawTeeth = false;
  const tokens = words(text
    .replace(/(^|\s)(?:9|1\d)[-\u2013/][2-5]\d ?t?(?=$|[\s,])/gi, (all) => { if (!teeth) return all; sawTeeth = true; return ' '; })
    .replace(/\b([123])\s*[x\u00d7*]\s*(?=\d{1,2}\b)/gi, '$1x')
    .replace(/(\d)\/(?=\d)/g, '$1 '))
    .flatMap((t) => t.split('/')).filter(Boolean);

  for (let at = 0; at < tokens.length; at++) {
    const rest = tokens.slice(at, at + 3);
    const first = plain(rest[0]!);
    let n = first !== 'rd' && first !== 'x' && FILLER.has(first) ? 1 : rest.length;
    // "dura ace", "rd m 6100", "21 gang": the longest run of tokens that is one thing
    while (n > 1 && (rest.slice(1, n).some((t, i) => /^\d/.test(t) && /\d$/.test(rest[i]!)) || !take(rest.slice(0, n).join(''), n))) n--;
    if (n > 1) { at += n - 1; continue; }
    const token = rest[0]!;
    const last = at === tokens.length - 1;
    if (last && !s.brand && !s.named && /^[a-z]\d$/i.test(token)) s.longer = keys((k) => /^[A-Z]\d{3}/.test(k) && k.startsWith(codeKey(token)));
    const digits = /\d/.test(token);
    const key = codeKey(token);
    // M61 is the M61L without its letter, and the start of M6100: more digits may follow
    const open = last && !x.all.has(first) && !x.codes.has(key) && (/^rd-?$/i.test(token) ? !s.read.length : digits && key.length > 2);
    const started = open ? keys((k) => k.startsWith(key)).filter((c) => s.parts.some((p) => p.codes!.includes(c))) : [];
    if (started.some((c) => /\d/.test(codeKey(c)[key.length] ?? ''))) { s.typing = started; continue; }
    if (take(token)) continue;

    if (last && ((digits && key.length > 1) || /^rd/i.test(token) || /^[a-z]{2}$/i.test(token)) && ![...x.all.keys()].some((w) => w.startsWith(first))) {
      s.typing = among(keys((k) => k.startsWith(key)));
      if (s.typing.length) continue;
    }
    const dashed = token.replace(/^rd-/i, '').split('-').filter(Boolean);
    const cuts = dashed.length > 1 && dashed.every((p) => cut(plain(p))) ? dashed : cut(first);
    if (cuts && cuts.length > 1) { tokens.splice(at, 1, ...cuts); at--; continue; }
    if (digits) {
      // a year next to a name says nothing about the part
      if (/^(19|20)\d\d$/.test(token) && (s.named || s.brand || s.skipped.length)) { s.skipped.push(token); continue; }
      s.near = key.length > 2 ? among(keys((k) => k.length > 3 && (distance(k, key) === 1 || (key.startsWith(k) && /^[A-Z]+$/.test(key.slice(k.length))))))
        .sort((a, b) => Math.abs(codeKey(a).length - key.length) - Math.abs(codeKey(b).length - key.length)) : [];
      if (s.near.length) continue;
    } else {
      const near = [...x.all.keys(), ...x.kinds.keys()].filter((w) => w.length > 3 && !/\d/.test(w) && close(first, w)).map((w) => ({ w, d: distance(first, w) }));
      const best = unique(near.filter((n) => n.d === Math.min(...near.map((m) => m.d))).map((n) => n.w));
      const known = best.filter((w) => x.all.has(w));
      if (known.length) { takeWords(known); continue; }
      if (best.length) { takeKind(x.kinds.get(best[0]!)!); continue; }
      const begun = last ? [...x.all.keys()].filter((w) => w.startsWith(first)) : [];
      if (begun.length) {
        // one or two letters are the beginning of a word, not yet a name
        if (first.length > 2) takeWords(begun);
        else if (s.named) s.skipped.push(token);
        else keep((p) => begun.some((w) => x.vocab.get(p)!.has(w)));
        continue;
      }
    }
    s.skipped.push(token);
  }
  if (sawTeeth && !s.named && !s.brand) takeKind(teeth!);
  return s;
}

/** The bikes the unread words name: every word belongs to the bike and one of them to its model. */
function bikesNamed(data: PartData, text: string): string[] {
  const typed = words(text).map(plain);
  return data.models.filter((m) => {
    const model = words(m.model).map(plain);
    const any = [...words(m.brand), ...words(m.version ?? ''), ...m.years.map(String)].map(plain).concat(model);
    return typed.some((t) => model.some((w) => close(t, w))) && typed.every((t) => any.some((w) => close(t, w)));
  }).map((m) => m.id);
}

/** an Answer before the parts and the words read are added */
type End = Answer extends infer A ? (A extends Answer ? Omit<A, 'parts' | 'read' | 'skipped'> : never) : never;
/** more names than this are not offered at once: the maker is asked first */
const MANY = 16;

export function findPart(data: PartData, coverage: Coverage, ev: Evidence): Answer {
  const sold = ev.model && data.models.find((m) => m.id === ev.model)?.components?.[data.slot];
  const text = [ev.text, sold && data.all.find((c) => c.id === sold)?.name].filter(Boolean).join(' ').trim();
  if (!text && !ev.word && !ev.part && !ev.count && !ev.shifting && !ev.nothing) return { kind: 'start', parts: [], read: [], skipped: [] };
  const s = readText(data, text);
  if (ev.word) {
    const w = readText(data, ev.word);
    // a name that says nothing when typed (the T of L-Twoo) still says it when tapped
    const tapped = w.named || w.brand ? w.parts : data.parts.filter((p) => p.words?.includes(ev.word!));
    s.parts = s.parts.filter((p) => tapped.includes(p));
    s.named ||= !w.brand || w.named;
    s.brand ||= w.brand;
    s.shifting ??= w.shifting;
    s.read.push(ev.word);
  }
  if (ev.part) {
    s.parts = data.parts.filter((p) => p.id === ev.part);
    s.named = true;
  }
  const end = (a: End): Answer => ({ ...a, parts: s.parts.map((p) => p.id), read: s.read, skipped: s.skipped });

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
  const made = (b?: string) => data.parts.filter((p) => p.brand === b).length;
  /** of the codes that begin like the typed one: one per part, the biggest maker's first, then the shortest */
  const offer = (codes: string[]) => {
    const found = data.parts.flatMap((p) => { const code = p.codes!.find((c) => codes.includes(c)); return code ? [{ code, n: made(p.brand) }] : []; });
    return unique(found.sort((a, b) => b.n - a.n || a.code.length - b.code.length || a.code.localeCompare(b.code, 'en')).map((x) => x.code));
  };
  if (s.typing?.length) return end({ kind: 'typing', codes: offer(s.typing) });
  if (s.near?.length) return end({ kind: 'near', codes: s.near });
  if (s.skipped.some((t) => /\d/.test(t) && !/^(19|20)\d\d$/.test(t))) return end({ kind: 'unknown' });
  if (text && !ev.part && !ev.word && !s.named && !s.brand && !s.shifting && ((!s.read.length && s.parts.length === data.parts.length) || (s.bare && s.skipped.length))) return end({ kind: 'unknown' });

  const entry = (p: ComponentEntry) => coverage.find((c) => c.family === p.family);
  const covered = (p: ComponentEntry) => !!entry(p) && !entry(p)!.not_covered;
  const shifts = (p: ComponentEntry) => componentFacts(p, data.families)['drive.shifting'] as Evidence['shifting'];
  const fitsCount = (counts: number[]) => (p: ComponentEntry) => !p.sprockets || p.sprockets.some((n) => counts.includes(n));
  const familiesOf = (parts: ComponentEntry[]) => unique(parts.map((p) => p.family));
  const shifting = ev.shifting ?? s.shifting;
  const counts = ev.count ? [ev.count] : s.counts;
  const partner = (a: string | undefined, b: string | undefined) => !!a && !!b && [[a, b], [b, a]].some(([x, y]) => data.families.some((f) => f.id === x && f.confused_with?.some((c) => c.family === y)));

  if (shifting) s.parts = s.parts.filter((p) => (shifts(p) ?? shifting) === shifting);
  // a battery ends it, also for a name of which no battery version is listed
  if (shifting === 'electronic' && !s.parts.some(covered)) {
    return end({ kind: 'not-covered', why: coverage.find((c) => c.not_covered && data.families.some((f) => f.id === c.family && f.facts['drive.shifting'] === 'electronic'))?.not_covered ?? '' });
  }
  if (counts) {
    const left = s.parts.filter(fitsCount(counts));
    if (!left.length && s.parts.length && s.named) return end({ kind: 'clash', counts: unique(s.parts.flatMap((p) => p.sprockets ?? [])).sort((a, b) => a - b) });
    s.parts = left;
  }
  if (!s.parts.length) return end({ kind: 'unknown' });
  if (!s.parts.some(covered)) {
    if (s.longer?.length && !ev.word) return end({ kind: 'typing', codes: offer(s.longer) });
    const why = unique(s.parts.map((p) => entry(p)?.not_covered ?? ''));
    return end({ kind: 'not-covered', why: why.length === 1 ? why[0]! : '' });
  }
  // only a pair is compared, so a tap rules out the one other family it was compared with
  const pair = familiesOf(s.parts);
  const alike = pair.length === 2 && partner(pair[0], pair[1]);
  if (alike && ev.look && pair.includes(ev.look)) {
    s.parts = s.parts.filter((p) => p.family === ev.look);
    if (!covered(s.parts[0]!)) return end({ kind: 'not-covered', why: entry(s.parts[0]!)?.not_covered ?? '' });
  }

  const left = familiesOf(s.parts);
  const one = left.length === 1 && covered(s.parts[0]!) ? left[0]! : undefined;
  if (one && s.named) return end({ kind: 'fits', family: one, sure: true });
  if (ev.nothing && !s.named) {
    const listed = counts?.every((n) => unique(s.parts.map((p) => p.brand)).every((b) => data.complete.some((c) => c.brand === b && c.sprockets === n)));
    return end(one && listed ? { kind: 'fits', family: one, sure: false } : { kind: 'unknown' });
  }

  // the name first: it says more than any question. Names made for the count told come first, each group by the alphabet
  const nameOf = (p: ComponentEntry) => p.words?.[0];
  const names = (parts: ComponentEntry[]) => {
    const sorted = (list: ComponentEntry[]) => unique(list.map(nameOf).filter((w): w is string => !!w && w !== s.parts[0]!.brand)).sort((a, b) => a.localeCompare(b, 'en'));
    return unique([...sorted(parts.filter((p) => !counts || p.sprockets)), ...sorted(parts)]);
  };
  const brands = unique(s.parts.map((p) => p.brand).filter((b): b is string => !!b)).sort((a, b) => made(b) - made(a));
  if (!s.named) {
    const list = names(s.parts);
    if (list.length) return end({ kind: 'ask', what: 'word', options: !s.brand && brands.length > 1 && list.length > MANY ? brands : list });
  }
  // two makers use the same name or code: the maker's name is the biggest word on the part
  if (!ev.word && !s.brand && brands.length > 1) return end({ kind: 'ask', what: 'word', options: brands });
  // a question is asked only when one of its answers leaves fewer families
  const splits = <T>(options: T[], stays: (o: T, p: ComponentEntry) => boolean) =>
    options.some((o) => { const n = familiesOf(s.parts.filter((p) => stays(o, p))).length; return n > 0 && n < left.length; });
  const both: Array<'mechanical' | 'electronic'> = ['mechanical', 'electronic'];
  if (!shifting && both.every((o) => s.parts.some((p) => shifts(p) === o))) return end({ kind: 'ask', what: 'shifting', options: both });
  const sprockets = unique(s.parts.flatMap((p) => p.sprockets ?? [])).filter((n) => !counts || counts.includes(n)).sort((a, b) => a - b);
  if (!ev.count && (!counts || counts.length > 1) && sprockets.length > 1 && splits(sprockets, (n, p) => fitsCount([n])(p))) return end({ kind: 'ask', what: 'count', options: sprockets.map(String) });
  if (alike && s.parts.some((p) => p.family === pair[0]) && s.parts.some((p) => p.family === pair[1])) return end({ kind: 'ask', what: 'compare', options: [...(pair as string[])].sort() });
  const options = names(s.parts);
  const carries = new Map(options.map((w) => [w, new Set(s.parts.filter((p) => p.words?.includes(w) || readText(data, w).parts.includes(p)))]));
  if (!ev.word && splits(options, (w, p) => carries.get(w)!.has(p))) return end({ kind: 'ask', what: 'word', options });
  return end({ kind: 'ask', what: 'code', options: unique(s.parts.map((p) => p.codes![0]!)) });
}

/** A name for the parts left that finds the same parts again when it is read, or null when no words do. */
export function textOf(data: PartData, coverage: Coverage, ev: Evidence, a: Answer): string | null {
  const parts = data.parts.filter((p) => a.parts.includes(p.id));
  const first = parts[0];
  if (!first) return null;
  const shared = (first.words ?? []).filter((w) => parts.every((p) => p.brand === first.brand && words(w).every((x, i, all) => isNumber(x) && i ? vocabulary(p).has(plain(all[i - 1] + x)) : vocabulary(p).has(plain(x)))));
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
