// npm run read: write one reading file per flow (the whole flow once, each card in full, with its branches)
// to build/read/<flow>.md. Git-ignored; each run replaces the folder. `--root <dir>` reads another repo root (tests).

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { flowFiles } from './lib/flow-file.js';
import { formatIssue } from './lib/issues.js';
import { runCheck } from './lib/run.js';

const args = process.argv.slice(2);
const at = args.indexOf('--root');
const root = resolve(at >= 0 ? args[at + 1] : '.');

const r = runCheck(root, { write: false });
if (!r.flows || !r.content) {
  for (const i of r.issues.errors) console.error(formatIssue(i));
  console.error('The content does not pass npm run check, so the flows cannot be written.');
  process.exit(1);
}

const out = join(root, 'build/read');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const files = flowFiles(r.content, r.flows);
for (const [name, text] of files) writeFileSync(join(out, name), `${text}\n`);
console.log(`Wrote ${files.size} flows to build/read/ (not committed).`);
