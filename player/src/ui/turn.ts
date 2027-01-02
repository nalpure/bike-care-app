// A turn to make, as a card shows it: the turn helper under an answer (`card.turn`) and the counter on a card that
// only counts (`card.count`). Read with dirty hands at arm's length: few big
// words, one big button. What is turned, which way and how far comes from core/turns.ts; here is only how it reads.

import type { Card, TurnView } from '../../../core/journey.js';
import type { App } from './app.js';
import { h, icon } from '../dom.js';

/** Three quarters of a circle with its arrowhead, turning as the user sees the control. */
const ARROW = {
  clockwise: 'M20 12a8 8 0 1 1-2.6-5.9|M20.5 3v5h-5',
  counterclockwise: 'M4 12a8 8 0 1 0 2.6-5.9|M3.5 3v5h5',
};

const SAID: Record<NonNullable<TurnView['said']>, string> = {
  better: 'Better: once more the same way.',
  same: 'No change yet: once more the same way.',
  'wrong-way': 'Worse: now the other way.',
  'too-far': 'That was too far: turn a little back.',
  'turn-back': 'Worse: put it back to where it was.',
};

type Turn = Pick<TurnView, 'control' | 'direction' | 'amount' | 'seen' | 'effect'>;

/** What to turn, how far and which way. Without a direction there is no arrow: it would be wrong from one side. */
function turnLines(t: Turn): HTMLElement {
  return h('div.turnline',
    t.direction ? h('span.turnarrow', { 'data-test': 'turn-arrow', 'data-way': t.direction }, icon(ARROW[t.direction])) : null,
    h('div.tx',
      h('b.what', t.control),
      h('b.much', { 'data-test': 'turn-amount' }, t.amount),
      t.direction ? h('span.way', t.direction) : null,
      h('span', t.direction ? t.seen : '', t.effect ? `${t.direction ? ': ' : 'so that '}${t.effect}` : ''),
    ),
  );
}

/** The open helper takes the card's place: turn now, or repeat the test and judge. */
export function turnBox(app: App, t: TurnView, captions: HTMLElement | null): HTMLElement {
  const press = (key: Parameters<NonNullable<App['journey']>['turn']>[0]) => () => app.act((x) => x.turn(key));
  const other = h('button.link', { 'data-test': 'turn-leave', onclick: () => app.act((x) => x.untap()) }, 'Choose another answer');
  if (t.phase === 'test') {
    return h('div.turnbox',
      h('div.kicker', 'Now test again'),
      h('p.test', t.test),
      h('button.btn.primary.big', { 'data-test': 'turn-good', onclick: press('good') }, 'Good now'),
      h('div.judge', (['better', 'same', 'worse'] as const).map((k) => h('button.btn', { 'data-test': `turn-${k}`, onclick: press(k) }, k[0].toUpperCase() + k.slice(1)))),
      other,
    );
  }
  return h('div.turnbox',
    t.said ? h('p.said', { 'data-test': 'turn-said' }, SAID[t.said]) : null,
    h('div.kicker', 'The wheel stands still.'),
    turnLines(t),
    captions,
    h('button.btn.primary.big', { 'data-test': 'turn-turned', onclick: press('turned') }, 'Turned it'),
    t.stop ? h('button.btn', { 'data-test': 'turn-stop', onclick: press('stop') }, t.stop) : null,
    t.hint ? h('p.detail', t.hint) : null,
    other,
  );
}

/** A card that counts the turns made on it. Inert on a card that is only looked at on its way in. */
export function countBox(app: App, c: NonNullable<Card['count']>, live: boolean): HTMLElement {
  const press = (key: 'turned' | 'undo') => (live ? () => app.act((x) => x.turn(key)) : undefined);
  const status = [c.done ? `Turned: ${c.done}` : 'Nothing turned yet', c.left === undefined ? '' : c.left ? `still to turn back: ${c.left} times` : 'all turned back'].filter(Boolean).join(', ');
  return h('div.countbox',
    turnLines(c),
    h('button.btn.primary.big', { 'data-test': 'count-add', onclick: press('turned') }, `Turned ${c.amount}`),
    h('div.countrow',
      h('span', { role: 'status' }, status),
      c.taps ? h('button.btn', { 'data-test': 'count-less', onclick: press('undo') }, 'One less') : null),
  );
}
