// The bundle the player tests run on: the check runs once per test file, in memory (nothing is read from disk).

import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';
import { Content } from '../../core/content.js';

export const check = runCheck(REPO, { write: false });
if (!check.bundle) throw new Error('the check built no bundle; run npm run check');

/** The bundle as the check writes it. Parse it again for a copy you want to change. */
export const bundleText: string = check.bundle;
export const bundle = JSON.parse(bundleText);
export const content = new Content(bundle);
