// A made-up job that asks for its part, with families, parts and a manual of its own, for the tests of the rules that
// keep the mechanics right. It is apart from the real job, so rewriting that one breaks no test here.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { textMark } from '../lib/coverage.js';
import { Sandbox, step } from './helpers.js';

export const PART_JOB = 'content/jobs/test-turns.yaml';

const turn = (target: string, direction: string, caption: string) => [{ target, motion: 'rotate', direction, amount: 'a quarter turn', caption }];
const help = { why: 'The reason.', how: 'More about it.', minutes: 1 };

/** Three cards that turn all four controls the right way, and a last check without a turn. */
const goodJob = () => ({
  job: {
    id: 'test-turns', title: 'Test turns', difficulty: 1, area: 'Gears and chain', part: 'drive.rear_derailleur_model',
    shop: { tell: 'x', price_eur: '<range>', price_source: '<source, date>' },
  },
  flow: { work: ['set-h', 'turn-b', 'set-barrel', 'last-look'] },
  cards: [
    {
      id: 'set-h', kind: 'check', title: 'Set the outer stop', ...help, text: 'The wheels should be in line.', question: 'Not in line?', focus: ['h_screw'],
      buttons: [
        { id: 'out', label: 'Too far out', text: 'Turn the screw marked H clockwise a quarter turn. Worse? Turn it back the same amount.', fixes: 'too-far-out-at-smallest', solution: turn('h_screw', 'clockwise', 'Turn it clockwise') },
        { id: 'in', label: 'Too far in', text: 'Turn the screw marked H counterclockwise a quarter turn.', fixes: 'too-far-in-at-smallest', solution: turn('h_screw', 'counterclockwise', 'Turn it counterclockwise') },
      ],
    },
    { id: 'turn-b', kind: 'action', title: 'Make room', ...help, text: 'Turn the third screw clockwise a little.', fixes: 'gap-too-small', animation: turn('b_screw', 'clockwise', 'Turn it clockwise')[0] },
    {
      id: 'set-barrel', kind: 'check', title: 'Set the cable', ...help, text: 'Shift through all gears.', question: 'Slow?', focus: ['chain'],
      buttons: [{ id: 'slow', label: 'Slow to larger sprockets', text: 'Look from the side where the cable goes in and turn the ring counterclockwise.', fixes: 'slow-to-larger', solution: turn('barrel_adjuster', 'counterclockwise', 'Turn it counterclockwise') }],
    },
    { id: 'last-look', kind: 'safety_check', title: 'Look again', ...help, text: 'All is tight.', question: 'Loose?', focus: ['chain'], buttons: [{ id: 'loose', label: 'Yes', block: 'Do not ride. Tighten it.' }] },
  ],
});

const COVERAGE = 'content/coverage/test-turns.yaml';
const CARDS = ['set-h', 'turn-b', 'set-barrel', 'last-look'];

/** The real content plus the made-up job, changed by `change`. It covers nothing yet: see `coveredBox`. */
export function partBox(change: (job: any) => void = () => {}): Sandbox {
  const box = new Sandbox();
  const j: any = goodJob();
  change(j);
  writeFileSync(join(box.root, PART_JOB), YAML.stringify(j, { version: '1.2' }));
  writeFileSync(join(box.root, COVERAGE), YAML.stringify({ coverage: [] }));
  return box;
}

/**
 * The same, covering the family Velmar: parts V1 and V2 in two chapters of one PDF, part V3 in a web manual, and every
 * card compared with all three. `change` breaks the coverage file.
 */
export function coveredBox(change: (coverage: any) => void = () => {}, changeJob: (job: any) => void = () => {}): Sandbox {
  const box = partBox(changeJob);
  const part = (n: number, manual: string, chapter: string) => ({
    id: `velmar-v${n}`, slot: 'drive.rear_derailleur_model', name: `Velmar V${n}`, brand: 'Velmar', words: [`Vel${n}`], codes: [`RD-V${n}`], family: 'velmar', manual, chapter,
  });
  box.edit('content/components.yaml', (d) => d.components.push(part(1, 'velmar-pdf', 'city'), part(2, 'velmar-pdf', 'road'), part(3, 'velmar-web', 'all')));
  box.edit('content/families.yaml', (d) => d.families.push({
    id: 'velmar', name: 'Velmar', facts: { 'drive.gear_type': 'derailleur', 'drive.shifting': 'mechanical' }, drawing: { body: 'plain', cable: 'rear', mount: 'hanger' },
    look: [{ at: 'cable', text: 'A green cable' }, { at: 'body', text: 'A round body' }],
  }));
  const manual = (id: string, url: string, chapters: any[]) => ({ id, title: 'Velmar', version: '1', opened: '2027-01-01', url, chapters });
  box.edit('content/manuals.yaml', (d) => d.manuals.push(
    manual('velmar-pdf', 'https://example.com/v.pdf', [{ id: 'city', title: 'City', first: 10, last: 12 }, { id: 'road', title: 'Road', first: 20, last: 25 }]),
    manual('velmar-web', 'https://example.com/v', [{ id: 'all' }]),
  ));
  const job = YAML.parse(readFileSync(join(box.root, PART_JOB), 'utf8'));
  const mark = (id: string) => textMark(step(job, id));
  const all = (page: number | string) => Object.fromEntries(CARDS.map((id) => [id, { page, text: mark(id) }]));
  const cov: any = {
    coverage: [{ family: 'velmar' }],
    chapters: [
      { manual: 'velmar-pdf', chapter: 'city', checked: '2027-01-02', cards: all(11) },
      { manual: 'velmar-pdf', chapter: 'road', checked: '2027-01-04', cards: all(20) },
      { manual: 'velmar-web', chapter: 'all', checked: '2027-01-03', cards: all('Setting the gears') },
    ],
  };
  change(cov);
  writeFileSync(join(box.root, COVERAGE), YAML.stringify(cov));
  return box;
}
