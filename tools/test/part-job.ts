// A made-up job that asks for its part, with families, parts and a manual of its own, for the tests of the rules that
// keep the mechanics right. It is apart from the real job, so rewriting that one breaks no test here.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { Sandbox } from './helpers.js';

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

/** The real content plus the made-up job, changed by `change`. */
export function partBox(change: (job: any) => void = () => {}): Sandbox {
  const box = new Sandbox();
  const j: any = goodJob();
  change(j);
  writeFileSync(join(box.root, PART_JOB), YAML.stringify(j, { version: '1.2' }));
  writeFileSync(join(box.root, 'content/coverage/test-turns.yaml'), YAML.stringify({ coverage: [] }));
  return box;
}
