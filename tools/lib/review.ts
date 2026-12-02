// Review units: what humans and agents review, each exactly once, with a content hash.
//
//   flow:<kind>:<id>    one flow (tutorial, diagnosis, routine check), read in its file reviews/flows/<id>.md:
//                       order, branches, exits, and everything read inside it (cards, questions, run choices,
//                       tool names); the file renders in flow-file.ts
//   sheet:<kind>:<id>   what no flow shows, in reviews/sheet.md: bike sheet groups (fact-group), job and shop
//                       texts (job), state labels (state), 3D part names (node), tools and tool sets (tool, tool-set)
//   journey:<p>/<j>     one profile journey, end to end, as the user experiences it
//
// A sign-off in reviews/ledger.yaml names a unit, its hash at review time, a role and a verdict.
// A unit counts as reviewed for a role only while its hash is unchanged.
//
// Roles (owner, 2026-11-29): a mechanic is a person and the only one who approves; every unit needs one.
// An agent signs only as agent, reading a unit as a beginner would; its verdict is "read" or
// "changes_requested" and never counts as approved. Every unit needs both roles.

import { createHash } from 'node:crypto';
import type { Content } from './content.js';
import type { Flows } from './flows.js';
import { checkFile, cond, diagnosisFile, tutorialFile, type FlowExtras } from './flow-file.js';
import type { JourneyResult } from './journey-file.js';
import { NOTICE, toolName } from './render.js';
import type { FlowVariants } from './variants.js';
import { lineAt } from './yamlfile.js';
import type { Issues } from './issues.js';

export type Role = 'mechanic' | 'agent';
export const ROLES: Role[] = ['mechanic', 'agent'];
/** The verdicts each role may give; the first is the default of npm run review -- sign. */
export const VERDICTS: Record<Role, Verdict[]> = { mechanic: ['approved', 'changes_requested'], agent: ['read', 'changes_requested'] };
export type Verdict = 'approved' | 'changes_requested' | 'read';

/** Why this process may not sign with the role, or null. Claude Code sets CLAUDECODE in the shells it runs. */
export function roleRefusal(role: Role, env: Record<string, string | undefined>): string | null {
  if (role === 'mechanic' && env.CLAUDECODE) return 'An agent signs only with --role agent. A mechanic signs from their own terminal.';
  return null;
}

/** YYYY-MM-DD of the day where the signer is (owner, 2026-11-29: a sign-off carries the local date, not UTC's). */
export function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A unit is approved when the mechanic approved its current hash. The agent's read does not count. */
export function isApproved(s: UnitStatus): boolean {
  return s.byRole.mechanic?.status === 'approved';
}

export type UnitKind = 'flow' | 'sheet' | 'journey';
export const UNIT_KINDS: UnitKind[] = ['flow', 'sheet', 'journey'];

export interface Unit {
  id: string;
  kind: UnitKind;
  title: string;
  hash: string;
  /** roles that must sign this unit */
  roles: Role[];
  /** the file in reviews/ that shows it */
  file: string;
  lines: string[];
}

export type Status = Verdict | 'changed' | 'unreviewed';

export interface UnitStatus {
  unit: Unit;
  byRole: Record<string, { status: Status; by?: string; date?: string }>;
}

const BOTH: Role[] = ['mechanic', 'agent'];

// ---------------------------------------------------------------- hashing

function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) out[k] = stable((v as any)[k]);
    return out;
  }
  return v;
}

export function hashOf(v: unknown): string {
  return createHash('sha256').update(JSON.stringify(stable(v))).digest('hex').slice(0, 12);
}

// ---------------------------------------------------------------- flows

/** `<flow>/<card>` -> the profile journeys whose walk shows that card. */
function reachedBy(profiles: Map<string, { results: JourneyResult[] }>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [pid, p] of profiles) {
    for (const r of p.results) {
      for (const card of r.cards) out.set(card, [...(out.get(card) ?? []), `${pid}/${r.journey}`]);
    }
  }
  return out;
}

export function flowUnits(c: Content, flows: Flows, profiles: Map<string, { results: JourneyResult[] }>, variants: Map<string, FlowVariants>): Unit[] {
  const reached = reachedBy(profiles);
  const extras = (id: string): FlowExtras => ({ reached, variants: variants.get(id) });
  const units: Unit[] = [];
  const add = (kind: string, id: string, title: string, r: { lines: string[]; structure: unknown }) =>
    units.push({ id: `flow:${kind}:${id}`, kind: 'flow', title, hash: hashOf(r.structure), roles: BOTH, file: `reviews/flows/${id}.md`, lines: r.lines });
  for (const f of flows.tutorials) add('tutorial', f.id, `Tutorial: ${c.jobs.get(f.entry.def.job)?.def.title ?? f.id}`, tutorialFile(c, f, extras(f.id)));
  for (const d of flows.diagnoses) add('diagnosis', d.id, `Diagnosis: ${d.entry.def.symptom}`, diagnosisFile(c, d.entry.def, extras(d.id)));
  for (const [id, ch] of c.checks) add('check', id, ch.def.title, checkFile(c, ch.def, extras(id)));
  return units;
}

// ---------------------------------------------------------------- the sheet: what no flow shows

/** How a state label's `scene` reads in the sheet: "3D: held in a work stand; not drawn: front_wheel". */
const POSE_WORDS: Record<string, string> = { stand: 'held in a work stand', hung: 'hung up', upside_down: 'turned upside down' };
function sceneLine(scene: { pose?: string; hides?: string[] }): string {
  const parts = [scene.pose ? (POSE_WORDS[scene.pose] ?? scene.pose) : '', scene.hides?.length ? `not drawn: ${scene.hides.join(', ')}` : ''].filter(Boolean);
  return `3D: ${parts.join('; ') || 'no change'}`;
}

export function sheetUnits(c: Content): Unit[] {
  const units: Unit[] = [];
  const file = 'reviews/sheet.md';
  const add = (kind: string, id: string, title: string, def: unknown, body: string[]) =>
    units.push({ id: `sheet:${kind}:${id}`, kind: 'sheet', title, hash: hashOf(def), roles: BOTH, file, lines: body });
  const tr = (t: any) => `${t?.en ?? ''}${t?.de ? ` / ${t.de}` : ''}`;

  // A question no flow asks (the bike page asks it) is read here, with its group.
  const asked = new Set<string>();
  for (const e of [...c.tutorials.values(), ...c.diagnoses.values(), ...c.checks.values()]) for (const k of e.def.questions ?? []) asked.add(k);
  for (const [id, g] of c.factGroups) {
    const facts = [...c.facts.values()].map((e) => e.def).filter((f) => String(f.key).split('.')[0] === id);
    const body = [`<sub>The bike sheet's group "${tr(g.def.label)}", icon \`${g.def.icon}\`. One line per fact: its label, then what the user can enter.</sub>`, ''];
    for (const f of facts) {
      const range = f.min !== undefined || f.max !== undefined ? `, ${f.min ?? '…'} to ${f.max ?? '…'}` : '';
      const kind = f.type === 'number' ? `number${f.unit ? ` in ${f.unit}` : ''}${range}` : f.type;
      const how = f.question ? (asked.has(f.key) ? 'asked when needed (its question is in the flows that ask it)' : 'asked when needed') : f.ask === 'never' ? 'never asked, from the bike\'s data' : 'never asked';
      body.push(`- **${tr(f.label)}** <sub>\`${f.key}\`, ${kind}, ${how}</sub>`);
      if (f.question && !asked.has(f.key)) body.push(`  - Question: "${tr(f.question)}"${f.help ? ` Help behind "?": ${tr(f.help)}` : ''}`);
      if (!f.question || !asked.has(f.key)) for (const [v, a] of Object.entries<any>(f.answers ?? {})) body.push(`  - \`${v}\`: ${tr(a)}`);
    }
    const def = {
      group: g.def,
      facts: facts.map((f) => ({
        key: f.key, label: f.label, type: f.type, unit: f.unit, min: f.min, max: f.max, values: f.values,
        answers: f.question && asked.has(f.key) ? undefined : f.answers,
        question: f.question && !asked.has(f.key) ? f.question : undefined,
        help: f.question && !asked.has(f.key) ? f.help : undefined,
      })),
    };
    add('fact-group', id, `Bike sheet: ${tr(g.def.label)}`, def, body);
  }
  for (const [id, e] of c.jobs) {
    add('job', id, e.def.title, e.def, [
      `Shop text: "${e.def.shop.tell}"`, '', `Price: ${e.def.shop.price_eur} (${e.def.shop.price_source})`, '',
      ...(e.def.service ? [`Service: every ${e.def.service.interval_km} km (${e.def.service.source})`, ''] : []),
      `Tutorial: ${e.def.tutorial ? `\`${e.def.tutorial}\`` : 'none (shop only)'}`,
    ]);
  }
  for (const [id, e] of c.states) {
    add('state', id, `State: ${id}`, e.def, [
      e.def.description, '', `Put back: "${e.def.put_back}"`, ...(e.def.scene ? ['', sceneLine(e.def.scene)] : []), ...(e.def.warning ? ['', `Standing warning: "${e.def.warning}"`] : []),
      ...(e.def.safety_checks?.length ? ['', `Safety checks after it is cleared: ${e.def.safety_checks.map((s: string) => `\`${s}\``).join(', ')}`] : []),
    ]);
  }
  for (const [id, e] of c.nodeTexts) {
    const n = e.def;
    const body = [`<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>`, ''];
    for (const [field, what] of [['label', 'Tag on the part'], ['name', 'Name'], ['aliases', 'Other names'], ['about', 'What it does']] as const) {
      body.push(`- ${what}: "${n[field].en}" / "${n[field].de}"`);
    }
    add('node', id, n.name.en, n, body);
  }
  for (const [id, e] of c.tools) {
    const body = [`Name: "${e.def.name}" (${e.def.kind})`];
    if (e.def.mentions?.length) body.push(`<sub>Step texts may call it: ${e.def.mentions.map((m: string) => `"${m}"`).join(', ')}</sub>`);
    for (const s of e.def.substitutes ?? []) body.push(`- Instead you can use: ${s.name}${s.note ? ` (${s.note})` : ''}`);
    add('tool', id, e.def.name, e.def, body);
  }
  for (const [id, e] of c.toolSets) {
    const body = [`Name: "${e.def.name}" (one of these, depending on your part)`, '', `How to tell: "${e.def.tell_apart}"`, ''];
    for (const o of e.def.options) body.push(`- ${toolName(c, o.tool)}${o.when ? ` <sub>shown alone when ${cond(o.when)}</sub>` : ''}`);
    add('tool-set', id, e.def.name, e.def, body);
  }
  return units;
}

// ---------------------------------------------------------------- journeys

export function journeyUnits(profiles: Map<string, { results: JourneyResult[] }>): Unit[] {
  const units: Unit[] = [];
  for (const [pid, p] of profiles) {
    for (const r of p.results) {
      units.push({ id: `journey:${pid}/${r.journey}`, kind: 'journey', title: r.title, hash: hashOf(r.markdown), roles: BOTH, file: `reviews/journeys/${pid}.md`, lines: [] });
    }
  }
  return units;
}

// ---------------------------------------------------------------- ledger

export interface LedgerEntry {
  unit: string;
  hash: string;
  role: Role;
  by: string;
  date: string;
  verdict: Verdict;
  note?: string;
}

export function statusOf(units: Unit[], ledger: LedgerEntry[]): UnitStatus[] {
  return units.map((unit) => {
    const byRole: UnitStatus['byRole'] = {};
    for (const role of unit.roles) {
      const entries = ledger.filter((e) => e.unit === unit.id && e.role === role);
      const last = entries[entries.length - 1];
      if (!last) byRole[role] = { status: 'unreviewed' };
      else if (last.hash !== unit.hash) byRole[role] = { status: 'changed', by: last.by, date: last.date };
      else byRole[role] = { status: last.verdict, by: last.by, date: last.date };
    }
    return { unit, byRole };
  });
}

export function checkLedger(c: Content, units: Unit[], issues: Issues): LedgerEntry[] {
  if (!c.ledger) return [];
  const ids = new Set(units.map((u) => u.id));
  const entries: LedgerEntry[] = c.ledger.data.reviews ?? [];
  entries.forEach((e, i) => {
    if (!ids.has(e.unit)) issues.warn(c.ledger!.rel, e.unit, 'ledger-unknown-unit', `The ledger signs "${e.unit}", which no longer exists. Leave it as history or remove it.`, lineAt(c.ledger!, ['reviews', i]));
  });
  return entries;
}

// ---------------------------------------------------------------- files

const MARK: Record<Status, string> = { approved: '✅ approved', read: '👁 read by agent', changes_requested: '✏️ changes requested', changed: '🔄 changed since review', unreviewed: '⬜ not reviewed' };

function statusLine(s: UnitStatus): string {
  const roles = Object.entries(s.byRole).map(([r, x]) => `${r}: ${MARK[x.status]}${x.by ? ` (${x.by}, ${x.date})` : ''}`);
  return `<sub>Unit \`${s.unit.id}\` · hash \`${s.unit.hash}\` · ${roles.join(' · ')}</sub>`;
}

export function reviewFiles(statuses: UnitStatus[], journeyMarkdown: Map<string, string>): Map<string, string> {
  const files = new Map<string, string>();
  const head = (title: string, intro: string[]) => [`# ${title}`, '', `> ${NOTICE}`, '', ...intro, ''];

  // one file per flow
  for (const s of statuses.filter((x) => x.unit.kind === 'flow')) {
    const F = head(s.unit.title, [
      statusLine(s),
      '',
      'Everything read in this flow, in its order: questions, run choices, each branch, every card in full where it first appears (later by name), and the exits.',
      'Under each card: the profile journeys that show it, and a link that opens it in the dev app (`npm run dev`). Neither counts in the hash.',
    ]);
    files.set(s.unit.file, [...F, ...s.unit.lines].join('\n'));
  }

  // sheet.md
  const groups: Array<[string, string]> = [
    ['fact-group', 'Bike sheet'], ['job', 'Jobs and shop texts'], ['state', 'State labels'], ['node', '3D part names'], ['tool', 'Tools'], ['tool-set', 'Tool sets (one of these)'],
  ];
  const S = head('Sheet', [
    'What the user reads outside the flows: the bike sheet, job and shop texts, state labels, 3D part names, tools. Everything read inside a flow is in its file in [flows/](flows/).',
    'A mechanic reviews the mechanics and approves; an agent reads the wording as a beginner would, which never counts as approval.',
  ]);
  for (const [kind, title] of groups) {
    const list = statuses.filter((s) => s.unit.id.startsWith(`sheet:${kind}:`));
    if (!list.length) continue;
    S.push(`## ${title}`, '');
    for (const s of list) S.push(`### ${s.unit.title}`, '', statusLine(s), '', ...s.unit.lines, '');
  }
  files.set('reviews/sheet.md', S.join('\n'));

  // journeys
  for (const [file, md] of journeyMarkdown) files.set(file, md);

  // index
  const I = head('Review status', [
    'One line per review unit. A sign-off counts only while the unit is unchanged (same hash).',
    'A unit is approved only when a mechanic approved it. An agent\'s read is shown but never counts as approval.',
    'Sign with `npm run review -- sign <unit> --role mechanic|agent --by "<name>"`. See `npm run review -- help`.',
  ]);
  const counts = (kind: string) => {
    const list = statuses.filter((s) => s.unit.kind === kind);
    return `${list.filter(isApproved).length} of ${list.length} approved by a mechanic`;
  };
  I.push(`- Flows: ${counts('flow')}`, `- Sheet: ${counts('sheet')}`, `- Journeys: ${counts('journey')}`, '');
  I.push('| Unit | Title | Mechanic | Agent | File |', '| --- | --- | --- | --- | --- |');
  for (const s of statuses) {
    const cell = (r: string) => (s.byRole[r] ? MARK[s.byRole[r].status] : '—');
    I.push(`| \`${s.unit.id}\` | ${s.unit.title.replace(/\|/g, '\|')} | ${cell('mechanic')} | ${cell('agent')} | [${s.unit.file.replace('reviews/', '')}](${s.unit.file.replace('reviews/', '')}) |`);
  }
  files.set('reviews/index.md', [...I, ''].join('\n'));
  return files;
}
