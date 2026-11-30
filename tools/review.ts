// npm run review: see what needs review, and sign review units.
//
//   npm run review -- status [--role mechanic|agent] [--all]
//       units not yet signed off for the role (or every unit with --all)
//   npm run review -- sign <unit-or-pattern>... --role <role> --by "<name>" [--verdict ...] [--note "..."]
//       appends one entry per unit to reviews/ledger.yaml, with the unit's current hash.
//       Patterns may use *, for example flow:* or sheet:tool:*.
//
// Only a mechanic (a person) approves: verdict approved | changes_requested. An agent signs only as
// agent: verdict read | changes_requested, never counted as approved. Inside Claude Code
// (CLAUDECODE is set) --role mechanic is refused.

import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { formatIssue } from './lib/issues.js';
import { isApproved, localDate, roleRefusal, ROLES, VERDICTS, type Role } from './lib/review.js';
import { runCheck } from './lib/run.js';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const v = args[i + 1];
  args.splice(i, v !== undefined && !v.startsWith('--') ? 2 : 1);
  return v !== undefined && !v.startsWith('--') ? v : '';
};
const role = flag('--role') as Role | undefined;
const by = flag('--by');
const verdictFlag = flag('--verdict');
const note = flag('--note');
const showAll = flag('--all') !== undefined;
const root = resolve(flag('--root') || '.');
const [command, ...rest] = args;

if (!command || command === 'help' || command === '--help') {
  console.log(`npm run review -- status [--role mechanic|agent] [--all]
npm run review -- sign <unit-or-pattern>... --role mechanic|agent --by "<name>" [--verdict ...] [--note "..."]

Verdicts: mechanic approved (default) | changes_requested; agent read (default) | changes_requested.
Only a mechanic's approval counts. Agents sign only as agent.
Units: flow:<kind>:<id> (reviews/flows/<id>.md), sheet:<kind>:<id> (reviews/sheet.md), journey:<profile>/<journey>. See reviews/index.md.`);
  process.exit(0);
}

const r = runCheck(root, { write: false });
if (!r.flows) {
  for (const i of r.issues.errors) console.error(formatIssue(i));
  console.error('The content does not pass npm run check. Fix it before reviewing.');
  process.exit(1);
}

if (command === 'status') {
  let shown = 0;
  for (const s of r.review) {
    const done = (rl: string, st: string) => (rl === 'agent' ? st === 'read' : st === 'approved');
    const roles = Object.entries(s.byRole).filter(([rl, x]) => (!role || rl === role) && (showAll || !done(rl, x.status)));
    if (!roles.length) continue;
    shown++;
    console.log(`${s.unit.id}  [${s.unit.hash}]  ${roles.map(([rl, x]) => `${rl}: ${x.status}`).join(', ')}  ${s.unit.file}`);
  }
  const total = r.review.length;
  console.log(`\n${shown} of ${total} units listed${showAll ? '' : ' (not yet signed off)'}${role ? ` for ${role}` : ''}. ${r.review.filter(isApproved).length} of ${total} approved by a mechanic.`);
  process.exit(0);
}

if (command === 'sign') {
  if (!role || !ROLES.includes(role)) fail(`--role must be one of ${ROLES.join(', ')}.`);
  const refusal = roleRefusal(role!, process.env);
  if (refusal) fail(refusal);
  if (!by) fail('--by "<name or agent run id>" is required.');
  const verdict = verdictFlag || VERDICTS[role!][0];
  if (!VERDICTS[role!].includes(verdict as any)) fail(`--verdict for ${role} must be ${VERDICTS[role!].join(' or ')}.`);
  if (!rest.length) fail('Name at least one unit or pattern.');
  const toRegex = (p: string) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  const picked = r.review.filter((s) => rest.some((p) => toRegex(p).test(s.unit.id)));
  if (!picked.length) fail(`No unit matches ${rest.join(', ')}. See npm run review -- status --all.`);
  const skipped = picked.filter((s) => !s.unit.roles.includes(role!));
  const signing = picked.filter((s) => s.unit.roles.includes(role!));
  const file = join(root, 'reviews/ledger.yaml');
  const date = localDate(new Date());
  const q = (s: string) => JSON.stringify(s);
  const lines = signing.map((s) =>
    [`  - unit: ${q(s.unit.id)}`, `    hash: "${s.unit.hash}"`, `    role: ${role}`, `    by: ${q(by!)}`, `    date: "${date}"`, `    verdict: ${verdict}`, ...(note ? [`    note: ${q(note)}`] : [])].join('\n'),
  );
  if (lines.length && !existsSync(file)) {
    mkdirSync(join(root, 'reviews'), { recursive: true });
    writeFileSync(file, '# Sign-offs of review units. Append only: write entries with npm run review -- sign.\n# A sign-off counts while the unit keeps the same hash. See reviews/index.md.\n\nreviews:\n');
  }
  if (lines.length) appendFileSync(file, `${lines.join('\n')}\n`);
  console.log(`Signed ${signing.length} unit(s) as ${verdict} for ${role}.`);
  if (skipped.length) console.log(`Skipped ${skipped.length} unit(s) that do not need ${role}: ${skipped.map((s) => s.unit.id).join(', ')}`);
  process.exit(0);
}

fail(`Unknown command "${command}". See npm run review -- help.`);

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}
