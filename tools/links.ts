// npm run links: asks every maker's manual in content/manuals.yaml once whether it is still there (lib/links.ts). Online
// and slow on purpose, so it is no part of npm run check. Exits with 1 when a document is gone.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import YAML from 'yaml';
import { checkLinks } from './lib/links.js';

const PAUSE_MS = 2000;
const root = resolve(import.meta.dirname, '..');
const { manuals } = YAML.parse(readFileSync(join(root, 'content/manuals.yaml'), 'utf8'));
const results = await checkLinks(manuals, fetch, () => new Promise((r) => setTimeout(r, PAUSE_MS)));
for (const r of results) if (r.state !== 'ok' || r.note) console.log(`${r.state.toUpperCase()} ${r.manuals.join(', ')} | ${r.url} | ${r.note}`);
const count = (s: string) => results.filter((r) => r.state === s).length;
console.log(`${results.length} documents: ${count('ok')} answer, ${count('gone')} gone, ${count('could not check')} could not be checked.`);
process.exitCode = count('gone') ? 1 : 0;
