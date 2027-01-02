// What the makers' manuals say to the cards of a job that asks for its part (content/coverage/<job>.yaml): every card of
// the job, and every check it shares with others, that a covered family can meet needs a verdict from every chapter a
// part of the family points at. checkCoverage is static (stage 2); checkVerdicts walks the job once per covered family
// (stage 3) and says since when a family is checked, which is what the app shows.

import { createHash } from 'node:crypto';
import { conditionPairs, decide, type Value } from '../../core/conditions.js';
import type { Content, Entry, TutorialEntry } from './content.js';
import { enumerate, resolveTutorial } from './expand.js';
import type { Issues } from './issues.js';
import { cardsOf, leadsTo } from './turns.js';
import { lineAt, type YPath } from './yamlfile.js';

/** Fields of a card that only draw or plan: a change there needs no new look into the manuals. */
const NOT_SAID = new Set(['focus', 'show', 'view', 'clip', 'minutes']);

/** The mark of what a card or check says today. A verdict carries the mark of the text it was made for. */
export function textMark(def: any): string {
  return createHash('sha256').update(JSON.stringify(def, (k, v) => (NOT_SAID.has(k) ? undefined : v))).digest('hex').slice(0, 4);
}

/** Job -> family -> the day of its oldest comparison; only families whose every card is compared and unchanged since. */
export type Checked = Map<string, Map<string, string>>;

const keyOf = (x: { manual: string; chapter: string }) => `${x.manual}, ${x.chapter}`;
/** The parts of a job's slot that the finder can offer. */
const partsOf = (c: Content, job: string): any[] => [...c.components.values()].map((e) => e.def).filter((p) => p.slot === c.jobs.get(job)?.def.part && p.codes);
const coveredBy = (e: Entry): string[] => e.def.families.filter((f: any) => !f.not_covered).map((f: any) => f.family);

export function checkCoverage(c: Content, issues: Issues): void {
  for (const [job, e] of c.coverage) {
    const report = (rule: string, path: YPath, message: string) => issues.error(e.file.rel, `coverage ${job}`, rule, message, lineAt(e.file, path));
    const cards = new Set(cardsOf(c, job).map((x) => x.def.id));
    const covered = coveredBy(e);
    const known = (id: string, path: YPath) => cards.has(id) || report('part-refs', path, `Card "${id}" is not a card of job ${job}.`);
    for (const id of Object.keys(e.def.not_described)) known(id, ['not_described', id]);

    const seen = new Set<string>();
    e.def.chapters.forEach((x: any, i: number) => {
      const at: YPath = ['chapters', i];
      const manual = c.manuals.get(x.manual)?.def;
      const chapter = manual?.chapters.find((y: any) => y.id === x.chapter);
      if (!manual) return report('part-refs', [...at, 'manual'], `Manual "${x.manual}" is not in content/manuals.yaml.`);
      if (!chapter) return report('part-refs', [...at, 'chapter'], `Manual ${x.manual} has no chapter "${x.chapter}". Its chapters: ${manual.chapters.map((y: any) => y.id).join(', ')}.`);
      if (seen.has(keyOf(x))) report('part-refs', at, `The chapter ${keyOf(x)} is entered twice.`);
      seen.add(keyOf(x));

      const parts = partsOf(c, job).filter((p) => p.manual === x.manual && p.chapter === x.chapter && covered.includes(p.family));
      for (const [id, v] of Object.entries<any>(x.cards)) {
        const here: YPath = [...at, 'cards', id];
        known(id, here);
        for (const place of v.by_code ?? [v]) {
          const why = pageProblem(manual, chapter, place.page);
          if (why) report('manual-page', here, `${keyOf(x)}, card ${id}: ${why}`);
        }
        if (!v.by_code) continue;
        const named: string[] = v.by_code.flatMap((y: any) => y.codes);
        for (const code of named) if (!parts.some((p) => p.codes.includes(code))) report('manual-page', here, `${keyOf(x)}, card ${id}: by_code names ${code}, which is no covered part of this chapter.`);
        for (const p of parts) if (!p.codes.some((code: string) => named.includes(code))) report('manual-page', here, `${keyOf(x)}, card ${id}: by_code names no page for ${p.codes[0]}.`);
      }
      for (const id of x.silent ?? []) {
        const here: YPath = [...at, 'silent'];
        known(id, here);
        if (x.cards[id]) report('coverage-matrix', here, `${keyOf(x)}: card ${id} is under cards and under silent. Keep one.`);
        if (!e.def.not_described[id]) report('coverage-matrix', here, `${keyOf(x)} is silent on card ${id}, but not_described does not say what the card rests on instead.`);
      }
    });
  }
}

function pageProblem(manual: any, chapter: any, page: number | string): string | null {
  const pdf = /\.pdf$/i.test(manual.url);
  if (!pdf) return typeof page === 'number' ? 'a web manual has no pages; write the heading of its section.' : null;
  if (typeof page !== 'number') return 'a PDF needs the page number of the file.';
  if (!chapter.first) return `page ${page} cannot be checked: give the chapter its first and last page in content/manuals.yaml.`;
  return page < chapter.first || page > chapter.last ? `page ${page} is outside the chapter, pages ${chapter.first} to ${chapter.last}.` : null;
}

/** The cards and checks a family can meet that need a verdict, by id; the facts it leaves open; whether any path fits it. */
function walkFamily(c: Content, t: TutorialEntry, facts: Record<string, any>) {
  const needed = new Map<string, any>();
  const open = new Set<string>();
  let fits = false;
  const meet = (id: string, def: any) => {
    if (def.states || def.kind !== 'action' || c.steps.get(id)?.job === t.def.job) needed.set(id, def);
  };
  /** a card an answer leads to, which no path of the main line walks: taken unless its `when` rules this family out */
  const seen = new Set<string>();
  const detour = (it: any): void => {
    if (it.procedure) return c.procedures.get(it.procedure)?.def.implementations.forEach((x: any) => x.steps.forEach(detour));
    const def = c.steps.get(it.step ?? it)?.def;
    if (!def || seen.has(def.id)) return;
    seen.add(def.id);
    for (const [k] of conditionPairs(def.when)) if (!(k in facts) && c.facts.get(k)?.def.ask === 'never') open.add(k);
    if (decide(def.when, (k) => facts[k] as Value | undefined) === false) return;
    meet(def.id, def);
    leadsTo(def).forEach(detour);
  };
  for (const x of enumerate(c, (r) => resolveTutorial(c, t, r), facts, t.def.offers)) {
    for (const k of x.read) if (!(k in facts) && c.facts.get(k)?.def.ask === 'never') open.add(k);
    if (x.result.exit) continue;
    fits = true;
    for (const it of [...x.result.sequence, ...x.result.finish]) {
      meet(it.id, it.def);
      leadsTo(it.def).forEach(detour);
    }
  }
  if (fits) leadsTo(c.jobs.get(t.def.job)!.file.data.chain_off).forEach(detour);
  return { needed, open, fits };
}

export function checkVerdicts(c: Content, issues: Issues): Checked {
  const out: Checked = new Map();
  for (const [job, e] of c.coverage) {
    const days = new Map<string, string>();
    out.set(job, days);
    const t = c.tutorials.get(job);
    if (!t) continue;
    const id = `coverage ${job}`;
    const line = (path: YPath) => lineAt(e.file, path);
    const error = (rule: string, path: YPath, message: string) => issues.error(e.file.rel, id, rule, message, line(path));
    const warn = (rule: string, path: YPath, message: string) => issues.warn(e.file.rel, id, rule, message, line(path));
    const covered = coveredBy(e);
    const chapters = new Map<string, any>(e.def.chapters.map((x: any, i: number): [string, any] => [keyOf(x), { ...x, i }]));
    /** chapter -> what its covered parts need: the cards, and the parts' codes */
    const wants = new Map<string, { cards: Map<string, any>; codes: string[] }>();
    const stale = new Set<string>();
    const familyOk = new Map<string, boolean>();

    for (const family of covered) {
      const at: YPath = ['coverage', e.def.families.findIndex((f: any) => f.family === family)];
      const w = walkFamily(c, t, c.families.get(family)!.def.facts);
      if (!w.fits) error('family-facts', at, `Family ${family} is covered, but with its facts the job ends before its first card.`);
      for (const k of w.open) error('family-facts', at, `Family ${family} does not say ${k}, which its cards read and the app never asks. Add it to the family's facts (content/families.yaml).`);
      const parts = partsOf(c, job).filter((p) => p.family === family);
      familyOk.set(family, parts.length > 0);
      for (const p of parts) {
        if (!p.chapter) {
          familyOk.set(family, false);
          if (!chapters.size) continue;
          if (!p.manual) error('coverage-matrix', at, `${p.codes[0]} is in the covered family ${family}, but has no manual, so nobody can have compared the cards with it.`);
          else warn('coverage-matrix', at, `${p.codes[0]} is in the covered family ${family}, but we cannot tell its chapter in ${p.manual}, so no verdict is for it and the family is not shown as checked.`);
          continue;
        }
        const want: { cards: Map<string, any>; codes: string[] } = wants.get(keyOf(p)) ?? { cards: new Map(), codes: [] };
        wants.set(keyOf(p), want);
        want.codes.push(p.codes[0]);
        for (const [card, def] of w.needed) want.cards.set(card, def);
      }
    }

    if (!chapters.size) {
      if (covered.length) warn('coverage-matrix', ['coverage'], `Nobody has compared the cards with a manual yet, so the app says "Not checked yet" for ${covered.join(', ')}. From the first entry under chapters on, every missing verdict is an error.`);
      continue;
    }
    for (const [key, want] of wants) {
      const x = chapters.get(key);
      const todo = [...want.cards].filter(([card]) => !x?.cards[card] && !x?.silent?.includes(card)).map(([card, def]) => `${card} (text: ${textMark(def)})`);
      if (!todo.length) continue;
      const some = want.codes.length > 3 ? `${want.codes.slice(0, 3).join(', ')} and ${want.codes.length - 3} more` : want.codes.join(', ');
      error('coverage-matrix', x ? ['chapters', x.i] : ['chapters'], `${key} (${some}) has no verdict for ${todo.join(', ')}. Compare the card with the chapter: its page under cards, or its name under silent.`);
      stale.add(key);
    }
    for (const [key, x] of chapters) {
      for (const [card, def] of wants.get(key)?.cards ?? []) {
        const v = x.cards[card];
        if (!v || v.text === textMark(def)) continue;
        warn('verdict-stale', ['chapters', x.i, 'cards', card], `Card ${card} changed after it was compared with ${key}. Compare it again, then write text: ${textMark(def)}. Until then its families are not shown as checked.`);
        stale.add(key);
      }
    }
    for (const [card, v] of Object.entries<any>(e.def.not_described)) {
      const def = (c.steps.get(card) ?? c.inspections.get(card))!.def;
      if (v.text === textMark(def)) continue;
      warn('verdict-stale', ['not_described', card], `Card ${card} changed after somebody wrote what it rests on. Look again, then write text: ${textMark(def)}.`);
      for (const [key, x] of chapters) if (x.silent?.includes(card)) stale.add(key);
    }

    for (const family of covered) {
      const keys = partsOf(c, job).filter((p) => p.family === family && p.chapter).map(keyOf);
      if (familyOk.get(family) && keys.every((k) => chapters.has(k) && !stale.has(k))) days.set(family, keys.map((k) => chapters.get(k).checked).sort()[0]);
    }
  }
  return out;
}
