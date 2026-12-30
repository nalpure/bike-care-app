// The bundle the player tests run on: the check runs once per test file, in memory (nothing is read from disk).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { runCheck } from '../../tools/lib/run.js';
import { REPO } from '../../tools/test/helpers.js';
import { Content } from '../../core/content.js';

export const check = runCheck(REPO, { write: false });
if (!check.bundle) throw new Error('the check built no bundle; run npm run check');

/** The bundle as the check writes it. Parse it again for a copy you want to change. */
export const bundleText: string = check.bundle;
export const bundle = JSON.parse(bundleText);
export const content = new Content(bundle);

const sample = (name: 'models' | 'components') => YAML.parse(readFileSync(join(REPO, 'tools/test/catalog', `${name}.yaml`), 'utf8'))[name];
/** The bundle with the made-up bikes and components of tools/test/catalog instead of the real ones. */
export const sampleBundle = { ...JSON.parse(bundleText), models: sample('models'), components: sample('components') };
