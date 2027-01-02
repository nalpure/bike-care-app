// What the makers' manuals say to the cards of a job that asks for its part (content/coverage/<job>.yaml).

import { createHash } from 'node:crypto';

/** Fields of a card that only draw or plan: a change there needs no new look into the manuals. */
const NOT_SAID = new Set(['focus', 'show', 'view', 'clip', 'minutes']);

/** The mark of what a card or check says today. A verdict carries the mark of the text it was made for. */
export function textMark(def: any): string {
  return createHash('sha256').update(JSON.stringify(def, (k, v) => (NOT_SAID.has(k) ? undefined : v))).digest('hex').slice(0, 4);
}
