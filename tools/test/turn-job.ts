// A made-up job that uses what an answer can do beyond a text: lead to cards (go), turn a control, ask a small question,
// end the guide; and the chain coming off. For the tests of core/journey.ts and the browser test of the turn helper.
// Its mechanics mean nothing.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { Sandbox } from './helpers.js';

export const TURN_JOB = 'content/jobs/test-detours.yaml';

const help = { why: 'The reason.', how: 'More about it.', minutes: 1 };
const see = { focus: ['rear_derailleur'], show: ['cassette', 'chain', 'derailleur_hanger'], view: 'derailleur_from_behind' };
const card = (id: string, title: string, text: string, more: object = {}) => ({ id, kind: 'check', title, ...help, ...see, text, ...more });
const act = (id: string, title: string, text: string, more: object = {}) => card(id, title, text, { kind: 'action', ...more });
const SIDE = 'seen from the side where the cable goes in';
const shorter = `The cable is too tight. Turn the cable adjuster clockwise, ${SIDE}.`;
const longer = `The cable is too loose. Turn the cable adjuster counterclockwise, ${SIDE}.`;
const clamp = ['bolt-find', 'bolt-close', 'smallest'];

export const turnJob = () => ({
  job: {
    id: 'test-detours', title: 'Test detours', difficulty: 1, area: 'Gears and chain',
    shop: { tell: 'x', price_eur: '<range>', price_source: '<source, date>' },
  },
  flow: {
    questions: ['drive.barrel_adjuster'],
    work: ['lift-it', 'loosen', 'align', 'give-back', 'smallest', 'push-by-thumb', 'climb', 'hold-it', 'put-down'],
    finish: ['ride-it'],
  },
  cards: [
    act('lift-it', 'Lift the bike', 'Hang the back wheel up.', { sets: ['test_lifted'] }),
    act('loosen', 'Make the cable loose', `Turn the cable adjuster clockwise until it stops, ${SIDE}.`, { when: { 'drive.barrel_adjuster': ['derailleur', 'shifter', 'inline'] }, if_unknown: 'ask', fixes: 'slow-to-smaller', turn: { step: 'half' } }),
    card('align', 'Set the outer stop', 'The guide wheel stands at the smallest sprocket.', {
      question: 'Not in line?',
      buttons: [
        { id: 'in', label: 'Too close to the spokes', text: 'Facing the screw marked H, turn it counterclockwise.', fixes: 'too-far-in-at-smallest', turn: { step: 'quarter', test: 'Look from behind again.', end: 'outer-stop' } },
        { id: 'out', label: 'Too close to the frame', text: 'Facing the screw marked H, turn it clockwise.', fixes: 'too-far-out-at-smallest', turn: { step: 'quarter', test: 'Look from behind again.', end: 'outer-stop' } },
      ],
    }),
    act('give-back', 'Turn the cable adjuster back', `Turn the cable adjuster counterclockwise, ${SIDE}.`, { fixes: 'slow-to-larger', turn: { step: 'half', back: true } }),
    card('smallest', 'Go to the smallest sprocket', 'The chain runs on the smallest sprocket.', {
      chain_moves: true, clears: ['test_chain_off_frame'], question: 'Not on the smallest?',
      buttons: [{
        id: 'stays', label: 'The chain stays on a larger sprocket', text: 'Press the bare cable with one finger.', question: 'Is it tight or loose?',
        buttons: [
          { id: 'tight', label: 'Tight', text: shorter, fixes: 'slow-to-smaller', turn: { step: 'half', test: 'Click to the smallest sprocket again.', end: 'unclear', stop: { label: 'It goes in no further', go: clamp } } },
          { id: 'loose', label: 'Loose', go: ['align', 'here'] },
        ],
      }],
    }),
    card('push-by-thumb', 'Test the inner stop', 'Push the derailleur with your thumb. It stops in line with the largest sprocket.', {
      question: 'Stops somewhere else?',
      buttons: [{
        id: 'past', label: 'It goes past the largest sprocket', question: 'Are the small wheels clearly crooked?',
        buttons: [
          { id: 'crooked', label: 'Yes', end: 'bent' },
          { id: 'straight', label: 'No', text: 'Facing the screw marked L, turn it clockwise.', fixes: 'too-far-in-at-largest', go: ['climb-slowly'], turn: { step: 'quarter', test: 'Push the derailleur again.', end: 'inner-stop' } },
        ],
      }],
    }),
    card('climb', 'To the larger sprockets', 'Click towards the larger sprockets. The chain follows at once.', {
      chain_moves: true, question: 'Late or noisy?',
      buttons: [
        { id: 'late', label: 'The chain moves late', text: longer, fixes: 'slow-to-larger', turn: { step: 'quarter', test: 'Click once through the sprockets.', end: 'unclear', too_far: 'gears-differ', stop: { label: 'It came out', go: clamp } } },
        { id: 'rattles', label: 'The chain rattles', text: shorter, fixes: 'slow-to-smaller', turn: { step: 'quarter', test: 'Click once through the sprockets.', end: 'unclear', too_far: 'gears-differ' } },
        { id: 'largest', label: 'Only the largest is not reached', text: 'The next card shows why.', go: ['largest', 'here'] },
      ],
    }),
    card('hold-it', 'Does the stop hold?', 'The chain stays on the largest sprocket.', { chain_moves: true, clears: ['test_chain_off_spokes'], question: 'It rumbles?', buttons: [{ id: 'touches', label: 'The wheel touches the sprocket', text: 'Then it needs more space.', go: ['gap', 'here'] }] }),
    act('put-down', 'Put the bike down', 'Put the bike on its wheels.', { clears: ['test_lifted'], details: [{ when: { 'drive.barrel_adjuster': ['shifter'] }, text: 'Only with the adjuster at the shifter.' }] }),
    card('ride-it', 'A short ride', 'Each change comes at once.', { kind: 'safety_check', question: 'Something is wrong?', buttons: [{ id: 'late', label: 'A change is late', text: 'Go back into the workshop.', go: ['lift-it', 'smallest'] }] }),
    act('chain-back', 'Put the chain back on', 'Lift the chain onto the nearest sprocket.'),
    act('turn-in', 'Turn the stop in', 'Facing the screw marked L, turn it clockwise a quarter turn.', { fixes: 'too-far-in-at-largest', turn: { step: 'quarter', end: 'inner-stop' } }),
    card('climb-slowly', 'Test the stop, turning slowly', 'The chain climbs onto the largest sprocket and no further.', { chain_moves: true, clears: ['test_chain_off_spokes'], question: 'Not staying?', buttons: [{ id: 'under', label: 'It does not climb', text: 'Push again by hand.', go: ['push-by-thumb'] }] }),
    card('largest', 'Push it there by hand', 'The guide wheel stops in line with the largest sprocket.', { question: 'Somewhere else?', buttons: [{ id: 'before', label: 'It stops before', text: 'Clamp the cable again.', go: clamp }] }),
    act('bolt-find', 'Find the cable bolt', 'Find the bolt that holds the cable.', { twice: 'clamp-twice' }),
    act('bolt-close', 'Clamp the cable', 'Clamp the cable.', { sets: ['test_clamped'], clears: ['barrel_adjuster'] }),
    card('gap', 'Is the guide wheel free?', 'The guide wheel does not touch the sprocket.', { question: 'It touches?', buttons: [{ id: 'touches', label: 'It touches', text: 'Turn the third screw clockwise.', fixes: 'gap-too-small', turn: { step: 'quarter', test: 'Look again.', end: 'unclear' } }] }),
  ],
  endings: {
    ride: 'You can ride gently.',
    list: [
      { id: 'outer-stop', kind: 'unsafe', title: 'Do not ride: the stop near the frame is not set', text: 'It cannot be set like this.', tell: 'Check the H screw. {part}. Left: {turned}.' },
      { id: 'inner-stop', kind: 'unsafe', title: 'Do not ride: the chain can reach the spokes', text: 'The stop does not hold.', tell: 'Check the L screw. Left: {turned}.' },
      { id: 'bent', kind: 'unsafe', title: 'Do not ride: something is bent', text: 'No screw can fix this.', tell: 'Check the hanger.' },
      { id: 'unclear', kind: 'shop_only', title: 'Turning more does not help', text: 'The cause is somewhere else.', tell: 'The gears stay slow.' },
      { id: 'gears-differ', kind: 'shop_only', title: 'The cable adjuster cannot fix this', text: 'No position is good for all gears.', tell: 'Some gears shift badly.' },
      { id: 'clamp-twice', kind: 'shop_only', title: 'The cable does not keep its length', text: 'It was clamped and is wrong again.', ride: 'Ride only to the shop.', tell: 'Check the cable.' },
    ],
  },
  chain_off: {
    label: 'The chain came off',
    question: 'Where is the chain now?',
    buttons: [
      { id: 'spokes', label: 'Between the sprockets and the spokes', sets: ['test_chain_off_spokes'], go: ['chain-back', 'turn-in', 'climb-slowly', 'here'] },
      { id: 'frame', label: 'Between the sprockets and the frame', sets: ['test_chain_off_frame'], go: ['chain-back', 'loosen', 'align', 'give-back', 'smallest', 'here'] },
      { id: 'pedals', label: 'Off at the pedals', go: ['chain-back', 'here'] },
    ],
  },
});

/** The real content plus the made-up job, changed by `change`, and the state labels it needs. */
export function turnBox(change: (job: any) => void = () => {}): Sandbox {
  const box = new Sandbox();
  const j: any = turnJob();
  change(j);
  writeFileSync(join(box.root, TURN_JOB), YAML.stringify(j, { version: '1.2' }));
  box.edit('content/states.yaml', (d) => d.states.push(
    { id: 'test_lifted', description: 'x', put_back: 'Put the bike on its wheels.', before_riding: 'Pull each brake lever before you ride.' },
    { id: 'test_clamped', description: 'x', put_back: 'Leave the cable clamped as it is now.' },
    { id: 'test_chain_off_frame', description: 'x', no_riding: 'Do not ride. The chain can fall off again. Push the bike.', tell: 'The chain fell off towards the frame during adjusting.' },
    { id: 'test_chain_off_spokes', description: 'x', no_riding: 'Do not ride. The chain can fall off again. Push the bike.', tell: 'The chain fell off towards the spokes during adjusting.' },
  ));
  return box;
}
