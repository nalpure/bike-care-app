// `npm run read` (tools/read.ts): one reading file per flow in build/read/, each card in full where it first appears.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REPO, Sandbox } from './helpers.js';

const FLOWS = ['adjust-rear-gears', 'adjust-rear-shifting', 'gears-shift-badly', 'routine-check'];
let box: Sandbox;
let out: string;
let run: { status: number | null; stderr: string };

const file = (id: string) => readFileSync(join(out, `${id}.md`), 'utf8');

beforeAll(() => {
  box = new Sandbox();
  out = join(box.root, 'build/read');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'stale.md'), 'left over from an earlier run');
  const tsx = join(REPO, 'node_modules/tsx/dist/cli.mjs');
  const r = spawnSync(process.execPath, [tsx, join(REPO, 'tools/read.ts'), '--root', box.root], { encoding: 'utf8' });
  run = { status: r.status, stderr: r.stderr };
});
afterAll(() => box.dispose());

describe('npm run read', () => {
  it('writes one file per tutorial, diagnosis and routine check, and removes what an earlier run left', () => {
    expect(run.stderr).toBe('');
    expect(existsSync(join(out, 'adjust-rear-shifting.md')), 'tools/read.ts writes build/read/<flow>.md').toBe(true);
    expect(readdirSync(out).sort()).toEqual(FLOWS.map((f) => `${f}.md`));
    expect(run.status).toBe(0);
  });

  it('a card in full where it first appears: text, buttons, 3D line; later appearances name it; no review parts', () => {
    const md = file('adjust-rear-shifting');
    const at = md.indexOf('`check-b-gap`');
    expect(at).toBeGreaterThan(0);
    const block = md.slice(at, md.indexOf('\n#', at));
    expect(block).toContain('Keep the chain on the largest sprocket.');
    expect(block).toContain('**The wheel touches the sprocket, or almost** <sub>`touching`</sub>');
    expect(block).toContain('3D: focus upper_pulley');
    expect(md.split('Keep the chain on the largest sprocket.')).toHaveLength(2);
    for (const id of FLOWS) {
      expect(file(id)).not.toMatch(/Reached by|Open in the app|localhost|hash|Unit `/);
    }
  });

  it('every card and check shows its help texts, and a check that needs riding says so', () => {
    for (const id of FLOWS) {
      const cards = file(id).split('\n### ').slice(1).filter((b) => /<sub>(action|check|safety check|inspection) · /.test(b));
      expect(cards.length, id).toBeGreaterThan(0);
      for (const b of cards) {
        expect(b, `${id}: ${b.split('\n')[0]}`).toMatch(/^> \*\*Why:\*\* \S/m);
        expect(b, `${id}: ${b.split('\n')[0]}`).toMatch(/^> \*\*How:\*\* \S/m);
      }
    }
    const diag = file('gears-shift-badly');
    const ride = diag.slice(diag.indexOf('`shift-test-ride`'));
    expect(ride.slice(0, ride.indexOf('\n### '))).toContain('<sub>Needs riding.</sub>');
  });

  it("a diagnosis ends with its all-fine text and to-do; a flow lists its questions and run choice", () => {
    const end = file('gears-shift-badly');
    expect(end.slice(end.indexOf('## All fine'))).toMatch(/^## All fine\n\n\S.+\n\n→ to-do \*\*Have the rear gears checked\*\* \((soon|do_not_ride)\)/);
    const md = file('adjust-rear-shifting');
    expect(md).toContain('`drive.barrel_adjuster`');
    expect(md).toContain('How will you hold the bike while you work?');
  });
});
