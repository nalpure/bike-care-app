// Rules turn-direction and control-table: in a job that asks for its part (job.part), every turn of a control goes the
// way content/controls.yaml says. A card, or a button of it, names the fault it cures (`fixes`); the table gives the
// control and the direction; its text, its captions and its animations must all agree, and a direction word may stand
// nowhere else on the card. Whether a label describes its fault, and whether a text that names no direction, has no
// `fixes` and no animation still tells to turn something, only a reader can tell.

import type { Content, Entry } from './content.js';
import type { Issues } from './issues.js';
import { lineAt, type YPath } from './yamlfile.js';

type Direction = 'clockwise' | 'counterclockwise';
interface Turn {
  control: any;
  direction: Direction;
}

/** The direction words of a text, matched whole, in every spelling. */
function directions(text: string): Direction[] {
  return [...text.matchAll(/\b(anti|counter)?[- ]?clockwise\b/gi)].map((m) => (m[1] ? 'counterclockwise' : 'clockwise'));
}

/** Keys of a card that hold names, not texts. */
const NAMES = new Set(['id', 'kind', 'fixes', 'direction', 'target', 'motion', 'clip', 'view', 'focus', 'show', 'when', 'tools', 'parts', 'sets', 'clears', 'forbidden_while', 'skips', 'needs', 'show_how_from', 'go', 'end', 'too_far', 'twice', 'step']);

/** Every text of a card with its path in it. */
function textsOf(def: any, path: YPath = []): Array<{ path: YPath; text: string }> {
  if (typeof def === 'string') return [{ path, text: def }];
  if (!def || typeof def !== 'object') return [];
  return Object.entries(def).flatMap(([k, v]) => (NAMES.has(k) ? [] : textsOf(v, [...path, Array.isArray(def) ? Number(k) : k])));
}

/** The answers of a card (or of chain_off), with the answers of their small questions. */
export const allButtons = (def: any): any[] => (def?.buttons ?? []).flatMap((b: any) => [b, ...allButtons(b)]);
/** The items the answers of a card lead to ("here" left out): card ids and { procedure }. */
export const leadsTo = (def: any): any[] => allButtons(def).flatMap((b) => [...(b.go ?? []), ...(b.turn?.stop?.go ?? [])]).filter((x) => x !== 'here');

/** The cards and checks a job's user can meet: its own, and the shared ones its flow uses or an answer leads to. */
export function cardsOf(c: Content, job: string): Entry[] {
  const out = new Set<Entry>([...c.steps.values()].filter((e) => e.job === job));
  const add = (it: any): void => {
    const e = typeof it === 'string' || it.step ? c.steps.get(it.step ?? it) : it.inspect ? c.inspections.get(it.inspect) : undefined;
    if (e && !out.has(e)) {
      out.add(e);
      leadsTo(e.def).forEach(add);
    }
    if (it.procedure) for (const x of c.procedures.get(it.procedure)?.def.implementations ?? []) x.steps.forEach(add);
  };
  for (const way of c.tutorials.get(job)?.cases.values() ?? []) [...way.data.sequence, ...(way.data.finish ?? [])].forEach(add);
  for (const e of [...out]) leadsTo(e.def).forEach(add);
  leadsTo(c.jobs.get(job)?.file.data.chain_off).forEach(add);
  return [...out];
}

export function checkTurns(c: Content, issues: Issues): void {
  const faults = new Map<string, Turn>();
  for (const e of c.controls.values()) {
    const bad = (sub: YPath, message: string) => issues.error(e.file.rel, `control ${e.def.node}`, 'control-table', message, lineAt(e.file, [...e.path, ...sub]));
    for (const n of [e.def.node, ...(e.def.also ?? [])]) if (!c.catalog.nodes.has(n)) bad([], `"${n}" is not a node of the 3D catalog (${c.catalog.source}).`);
    if (!c.catalog.clips.has(e.def.clip)) bad(['clip'], `"${e.def.clip}" is not a clip of the 3D catalog (${c.catalog.source}).`);
    for (const direction of ['clockwise', 'counterclockwise'] as const) {
      for (const fault of Object.keys(e.def[direction])) {
        if (faults.has(fault)) bad([direction, fault], `The fault "${fault}" is in the table twice, so a card that names it does not say what to turn.`);
        else faults.set(fault, { control: e.def, direction });
      }
    }
  }

  // A card outside these jobs that names a fault is held to it too.
  const cards = new Set<Entry>([...c.steps.values()].filter((e) => e.def.fixes || allButtons(e.def).some((b) => b.fixes)));
  for (const j of c.jobs.values()) {
    if (!j.def.part) continue;
    for (const e of cardsOf(c, j.def.id)) cards.add(e);
    // what the job says outside its cards is read like a card of that name
    for (const k of ['chain_off', 'endings']) if (j.file.data[k]) cards.add({ def: { ...j.file.data[k], id: k }, file: j.file, path: [k] });
  }
  for (const e of cards) checkCard(c, e, faults, issues);
}

function checkCard(c: Content, e: Entry, faults: Map<string, Turn>, issues: Issues): void {
  const card = e.def;
  const bad = (path: YPath, message: string) => issues.error(e.file.rel, `${card.states ? 'inspection' : 'step'} ${card.id}`, 'turn-direction', message, lineAt(e.file, [...e.path, ...path]));
  const controls = [...c.controls.values()].map((x) => x.def);
  /** the texts that tell to turn something: path -> the direction they must name (quiet: or leave out); every other text names none */
  const told = new Map<string, Turn & { fault: string; what: string; say: boolean; quiet?: boolean }>();

  const holders: Array<{ def: any; at: YPath; of: string; texts: string[]; anims: Array<{ a: any; at: YPath }> }> = [
    { def: card, at: [], of: 'the card', texts: ['text', 'generic_text'], anims: card.animation ? [{ a: card.animation, at: ['animation'] }] : [] },
  ];
  const addButtons = (def: any, at: YPath) =>
    (def.buttons ?? []).forEach((b: any, i: number) => {
      const here: YPath = [...at, 'buttons', i];
      holders.push({ def: b, at: here, of: `button "${b.id}"`, texts: ['text', 'block'], anims: (b.solution ?? []).map((a: any, k: number) => ({ a, at: [...here, 'solution', k] })) });
      addButtons(b, here);
    });
  addButtons(card, []);
  for (const h of holders) {
    const fault: string | undefined = h.def.fixes;
    const turn = fault === undefined ? undefined : faults.get(fault);
    if (fault !== undefined && !turn) {
      bad([...h.at, 'fixes'], `"${fault}" is not a fault of content/controls.yaml. Its faults: ${[...faults.keys()].join(', ')}.`);
      continue;
    }
    if (turn) {
      const texts = h.texts.filter((k) => h.def[k]);
      if (!texts.length) bad([...h.at, 'fixes'], `${h.of} cures ${fault} but has no text that says what to turn.`);
      for (const k of texts) told.set([...h.at, k].join('.'), { ...turn, fault: fault!, what: `The ${k} of ${h.of}`, say: true, quiet: h.def.turn?.back });
      (h.def.details ?? []).forEach((_: any, i: number) => told.set([...h.at, 'details', i, 'text'].join('.'), { ...turn, fault: fault!, what: `The details of ${h.of}`, say: false, quiet: true }));
    }
    for (const { a, at } of h.anims) {
      const clip = controls.find((x) => x.clip === a.clip);
      if (clip) bad(at, `The clip ${a.clip} turns a control, but a clip names no direction. Write { target: ${clip.node}, motion: rotate, direction: ... }.`);
      if (a.motion !== 'rotate') continue;
      if (!turn) {
        if (controls.some((x) => x.node === a.target || x.also?.includes(a.target))) bad(at, `The animation of ${h.of} turns ${a.target}, but no fixes says which fault that cures (content/controls.yaml).`);
        continue;
      }
      if (a.target !== turn.control.node) bad(at, `The animation of ${h.of} turns ${a.target}; ${fault} needs ${turn.control.node}.`);
      else if (a.direction !== turn.direction) bad(at, `The animation of ${h.of} turns ${a.direction ?? 'without a direction'}; ${fault} needs ${a.target} turned ${turn.direction}.`);
      told.set([...at, 'caption'].join('.'), { ...turn, fault: fault!, what: `The caption of ${h.of}`, say: false });
    }
  }

  for (const { path, text } of textsOf(card)) {
    const t = told.get(path.join('.'));
    const found = directions(text);
    if (!t) {
      if (found.length) bad(path, `The ${path.join('.')} says ${found[0]}, but a direction stands only where a fault is cured (fixes), in its text and its captions. To undo a turn write "turn it back the same amount".`);
      continue;
    }
    const needs = `${t.fault} needs ${t.control.node} turned ${t.direction}`;
    if (!found.length && t.quiet) continue;
    if (!found.length) bad(path, `${t.what} names no direction; ${needs}.`);
    else if (new Set(found).size > 1) bad(path, `${t.what} names both directions; ${needs}. To undo a turn write "turn it back the same amount".`);
    else if (found[0] !== t.direction) bad(path, `${t.what} says ${found[0]}; ${needs}.`);
    else if (found.length > 1) bad(path, `${t.what} names the direction ${found.length} times; once is enough.`);
    if (t.say && t.control.say && !text.includes(t.control.say)) bad(path, `${t.what} turns ${t.control.node}, so it must hold the words "${t.control.say}".`);
  }
}
