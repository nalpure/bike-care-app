// A digest of every screen the app shows on every walk, to prove a refactor of core/ or of content changes
// nothing the user sees, and to say where it does. It walks with core/walk.ts, as the check does: every profile
// journey (`profile:<profile>/<journey>`) and every variant of every flow with default taps
// (`flow:<flow>/<variant>`, from `lib/variants.ts`). Per walk: each step's whole Screen (card text, buttons,
// tone, progress, 3D stage, everything) and the actions done on it, then the ending, minutes and what was missing.
// It is the cross-check for a change to core: the check no longer writes the journeys to files.
//
//   npx tsx tools/journey-digest.ts scratch/digest-before.json
//   (change code or content)
//   npx tsx tools/journey-digest.ts scratch/digest-after.json
//   npx tsx tools/journey-digest.ts --diff scratch/digest-before.json scratch/digest-after.json
//
// The diff prints "identical", or per walk that differs its first differing step and up to 20 JSON paths
// (`path: old -> new`), and exits with 1.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Content } from '../core/content.js';
import { fromProfile, walk, type Walk } from '../core/walk.js';
import { runCheck } from './lib/run.js';
import { buildVariants } from './lib/variants.js';

/** walk id -> its steps (screen and actions, plain sorted JSON), ending, minutes, missing */
export type Digest = Record<string, { ending: string; minutes: number; missing: unknown; steps: unknown[] }>;

/** Plain JSON with sorted keys: functions and undefined left out, so equal screens give equal text. */
function plain(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => (x === undefined || typeof x === 'function' ? null : plain(x)));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) {
      const x = (v as any)[k];
      if (x !== undefined && typeof x !== 'function') out[k] = plain(x);
    }
    return out;
  }
  return v;
}

const entry = (w: Walk): Digest[string] => ({
  ending: w.ending,
  minutes: w.minutes,
  missing: plain(w.missing ?? null),
  steps: w.steps.map((s) => plain({ screen: s.screen, actions: s.actions })),
});

/** The digest of the content, profiles and schema under `root` (the check runs in memory, writing nothing). */
export function journeyDigest(root: string): Digest {
  const r = runCheck(root, { write: false });
  if (!r.bundle || !r.content) throw new Error(`the check failed:\n${r.issues.errors.map((e) => e.message).join('\n')}`);
  const bundle = JSON.parse(r.bundle);
  const core = new Content(bundle);
  const out: Digest = {};
  for (const p of [...r.content.profiles.values()].map((x) => x.def).sort((a, b) => a.id.localeCompare(b.id))) {
    for (const j of p.journeys ?? []) {
      const { variant, start, taps } = fromProfile(p, j);
      out[`profile:${p.id}/${j.id}`] = entry(walk(core, variant, start, taps));
    }
  }
  for (const [flow, fv] of [...buildVariants(r.content, core)].sort(([a], [b]) => (a < b ? -1 : 1))) {
    for (const v of fv.set.variants) out[`flow:${flow}/${v.id}`] = entry(walk(core, v, fv.set.start, { defaults: true }));
  }
  return out;
}

/** The JSON paths where a and b differ, `path: old -> new`. */
function paths(a: unknown, b: unknown, at: string, out: string[]): void {
  if (JSON.stringify(a) === JSON.stringify(b)) return;
  const obj = (x: unknown) => x !== null && typeof x === 'object';
  if (obj(a) && obj(b) && Array.isArray(a) === Array.isArray(b)) {
    const keys = [...new Set([...Object.keys(a as object), ...Object.keys(b as object)])];
    for (const k of keys) paths((a as any)[k], (b as any)[k], at ? `${at}.${k}` : k, out);
    return;
  }
  const show = (x: unknown) => (x === undefined ? '(none)' : JSON.stringify(x).slice(0, 120));
  out.push(`${at}: ${show(a)} -> ${show(b)}`);
}

/** One block of lines per walk that differs; [] when a and b are the same. */
export function diffDigests(a: Digest, b: Digest): string[] {
  const L: string[] = [];
  for (const id of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = a[id];
    const y = b[id];
    if (!x || !y) {
      L.push(`${id}: only in ${x ? 'the first' : 'the second'} digest`);
      continue;
    }
    if (JSON.stringify(x) === JSON.stringify(y)) continue;
    const n = Math.max(x.steps.length, y.steps.length);
    let i = 0;
    while (i < n && JSON.stringify(x.steps[i]) === JSON.stringify(y.steps[i])) i++;
    const diffs: string[] = [];
    if (i < n) paths(x.steps[i], y.steps[i], '', diffs);
    else paths({ ending: x.ending, minutes: x.minutes, missing: x.missing }, { ending: y.ending, minutes: y.minutes, missing: y.missing }, '', diffs);
    L.push(`${id}: ${i < n ? `step ${i}` : 'the end'}`, ...diffs.slice(0, 20).map((d) => `  ${d}`), ...(diffs.length > 20 ? [`  … ${diffs.length - 20} more`] : []));
  }
  return L;
}

// ---------------------------------------------------------------- command line

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args[0] === '--diff' && args.length === 3) {
    const read = (f: string): Digest => JSON.parse(readFileSync(f, 'utf8'));
    const lines = diffDigests(read(args[1]), read(args[2]));
    console.log(lines.length ? lines.join('\n') : 'identical');
    process.exit(lines.length ? 1 : 0);
  } else if (args.length === 1) {
    const d = journeyDigest(resolve(import.meta.dirname, '..'));
    const text = JSON.stringify(d);
    writeFileSync(args[0], text);
    const steps = Object.values(d).reduce((s, w) => s + w.steps.length, 0);
    console.log(`${Object.keys(d).length} walks, ${steps} screens, hash ${createHash('sha1').update(text).digest('hex').slice(0, 12)} -> ${args[0]}`);
  } else {
    console.error('usage: npx tsx tools/journey-digest.ts <out.json> | --diff <a.json> <b.json>');
    process.exit(2);
  }
}
