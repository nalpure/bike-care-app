// Speed guard: `npm run check` (runCheck without writing) stays fast on brake-sized content.
//
// Brakes bring a position (front or rear) and several facts per position, which multiply the paths the check
// expands, simulates and walks. This test adds made-up content of that size to a copy of content/ (a temp folder, never
// the real content): a job with a position, its facts, a diagnosis, a test bike with two journeys. It fails when the
// check needs more than CPU_LIMIT_MS, or expands a different number of paths. The names and values below (type_a,
// pad_b, ...) are test data, not facts about brakes. The sizes are the constants right below.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { pathCount } from '../lib/output.js';
import { runCheck } from '../lib/run.js';
import { Sandbox, show } from './helpers.js';

// The size of the generated content. A real brake job will be about this big; change them to try another size.
const POSITIONS = ['front', 'rear'];
/** values of the facts the job reads, each plus "unknown": the first is the brake type, which picks the way (so also the number of ways) */
const FACT_VALUES = [4, 3, 5, 3, 4, 3]; // 6 facts per position
/** cards each way adds before and after the shared card, so 4 per way in all */
const CARDS_PER_WAY_PER_SLOT = 2;
/** of the cards of a way, how many read one of the other facts (`when`, if_unknown: ask) */
const CONDITIONAL_PER_WAY = 3;
/** the options of hold_bike the job offers (the procedure hold-bike reads the choice) */
const HOLD_OPTIONS = ['stand', 'hang', 'upside_down'];

/**
 * The most CPU time (user + system, ms) the second run of the check may take. Measured on the owner's machine
 * five times (3516, 3250, 3157, 3406, 4624 ms, median 3406); the limit is about three times the median, rounded up.
 * Most of it is lib/variants.ts (each test bike walked in every option and position, then once more per button of every card).
 */
const CPU_LIMIT_MS = 11000;
/**
 * The paths the check expands for the real content plus the generated one (exact). A change in the resolver, the
 * expansion or the generated content changes it on purpose: run the test, read the new number, set it here.
 */
const EXPECTED_PATHS = 4570;

const JOB_ID = 'speed-brake-job';
const DIAGNOSIS_ID = 'speed-brake-diagnosis';
const FACT = (n: number) => `brake.${['type', 'pad', 'lever', 'cable', 'mount', 'rotor'][n]}.<pos>`;
const valuesOf = (n: number) => Array.from({ length: FACT_VALUES[n] }, (_, i) => `${['type', 'pad', 'lever', 'cable', 'mount', 'rotor'][n]}_${'abcde'[i]}`);
const WAYS = valuesOf(0).map((_, i) => `way-${'abcde'[i]}`);

/** Adds the generated brake job, its facts, a diagnosis and an inspection to the sandbox. */
function addBrakeContent(box: Sandbox): void {
  box.edit('content/facts.yaml', (d) => {
    d.fact_groups.push({ id: 'brake', label: { en: 'Brakes' }, icon: 'brake' });
    FACT_VALUES.forEach((_, n) =>
      d.facts.push({
        key: FACT(n),
        label: { en: `Test fact ${n} (made up)` },
        type: 'enum',
        values: valuesOf(n),
        safety: false,
        question: { en: `Test question ${n} for the {pos} brake (made up)?` },
        answers: Object.fromEntries(valuesOf(n).map((v) => [v, { en: v }])),
      }),
    );
  });

  // Cards: each way has CARDS_PER_WAY_PER_SLOT before and after the shared card; the first CONDITIONAL_PER_WAY read another fact.
  const cards: any[] = [];
  const card = (id: string, extra: object = {}) => {
    const c = {
      id,
      kind: 'action',
      title: `Made-up card ${id}`,
      minutes: 2,
      text: `Made-up step ${id}. Test data, not brake advice.`,
      why: 'Test data.',
      how: 'Test data.',
      ...extra,
    };
    cards.push(c);
    return id;
  };
  const slot = (part: 'before' | 'after') =>
    Object.fromEntries(
      WAYS.map((way, w) => [
        way,
        Array.from({ length: CARDS_PER_WAY_PER_SLOT }, (_, i) => {
          const index = (part === 'before' ? 0 : CARDS_PER_WAY_PER_SLOT) + i;
          const others = FACT_VALUES.length - 1;
          const when =
            index < CONDITIONAL_PER_WAY
              ? { when: { [FACT(1 + ((w + index) % others))]: valuesOf(1 + ((w + index) % others)).slice(0, 2) }, if_unknown: 'ask' }
              : {};
          return { id: `${way}-card-${index + 1}`, when };
        }),
      ]),
    );
  const before = slot('before');
  const after = slot('after');
  const ids = (s: ReturnType<typeof slot>) => Object.fromEntries(Object.entries(s).map(([w, l]) => [w, l.map((x: any) => x.id)]));
  for (const way of WAYS) for (const x of before[way]) card(x.id, x.when);
  card('speed-brake-shared');
  for (const way of WAYS) for (const x of after[way]) card(x.id, x.when);
  card('speed-brake-test-ride', {
    kind: 'safety_check',
    question: 'Something wrong?',
    forbidden_while: ['bike_in_stand', 'bike_hung', 'bike_upside_down'],
    buttons: [{ id: 'weak', label: 'The brake is weak', exit: { kind: 'shop_only', text: 'Made-up test exit. A shop can look at the brake.' } }],
  });

  const questions = FACT_VALUES.map((_, n) => FACT(n));
  const job = {
    job: {
      id: JOB_ID,
      title: 'Made-up brake job (speed test)',
      difficulty: 2,
      params: { pos: { values: POSITIONS, from: 'entry' } },
      choices: [{ hold_bike: HOLD_OPTIONS }],
      covers: {
        when: { [FACT(0)]: valuesOf(0) },
        not_covered: [{ when: { [FACT(0)]: ['unknown'] }, text: 'Made-up: we need to know the brake type.' }],
      },
      shop: { tell: 'Made-up shop text.', price_eur: '<range>', price_source: '<source, date>' },
    },
    flow: {
      questions,
      ways: Object.fromEntries(WAYS.map((way, w) => [way, { when: { [FACT(0)]: [valuesOf(0)[w]] } }])),
      work: [{ procedure: 'hold-bike' }, { branch: ids(before) }, 'speed-brake-shared', { branch: ids(after) }, { procedure: 'release-bike' }],
      finish: ['speed-brake-test-ride'],
    },
    cards,
  };
  writeFileSync(join(box.root, `content/jobs/${JOB_ID}.yaml`), YAML.stringify(job, { version: '1.2', lineWidth: 0 }));

  // A diagnosis with the same params and the job's covers.
  box.edit('content/inspections.yaml', (d) =>
    d.inspections.push({
      id: 'speed-brake-feel',
      title: 'Made-up look at the brake',
      hands_off: true,
      minutes: 1,
      text: 'Made-up check. Test data, not brake advice.',
      why: 'Test data.',
      how: 'Test data.',
      states: [
        { id: 'fine', label: 'Looks fine', meaning: 'Made up.' },
        { id: 'odd', label: 'Looks odd', meaning: 'Made up.' },
      ],
    }),
  );
  mkdirSync(join(box.root, 'content/diagnoses'), { recursive: true });
  const diagnosis = {
    diagnosis: {
      id: DIAGNOSIS_ID,
      symptom: 'Made-up brake symptom (speed test)',
      params: { pos: { values: POSITIONS, from: 'entry' } },
      covers_like: JOB_ID,
      questions: [FACT(0)],
      checks: [{ inspect: 'speed-brake-feel', leads_to: { odd: { job: JOB_ID, urgency: 'soon' } } }],
      all_fine: { text: 'Made-up ending.', leads_to: { job: JOB_ID, urgency: 'soon' } },
    },
  };
  writeFileSync(join(box.root, `content/diagnoses/${DIAGNOSIS_ID}.yaml`), YAML.stringify(diagnosis, { version: '1.2', lineWidth: 0 }));

  // A test bike whose owner answers every brake question, with one journey per position: the diagnosis, then the job.
  const answers = Object.fromEntries(POSITIONS.flatMap((pos) => FACT_VALUES.map((_, n) => [FACT(n).replace('<pos>', pos), valuesOf(n)[1]])));
  const profile = {
    profile: {
      id: 'speed-brake-bike',
      name: 'Made-up bike for the speed test',
      description: 'Test data.',
      facts: {},
      answers,
      tools: ['bike-stand'],
      journeys: POSITIONS.map((pos) => ({
        id: `brake-${pos}`,
        title: `Made-up journey, ${pos} brake`,
        start: { diagnosis: DIAGNOSIS_ID },
        params: { pos },
        sees: { [`speed-brake-feel`]: 'odd' },
        job_choice: 'diy',
        choices: { hold_bike: 'stand' },
        tutorial_sees: { 'speed-brake-test-ride': 'weak' },
      })),
    },
  };
  writeFileSync(join(box.root, 'profiles/speed-brake-bike.yaml'), YAML.stringify(profile, { version: '1.2', lineWidth: 0 }));
}

/** CPU time (user + system) of one run, in ms. Not wall time: the 3D tests run next to this one and use the cores. */
function cpuMs(run: () => unknown): number {
  const before = process.cpuUsage();
  run();
  const used = process.cpuUsage(before);
  return (used.user + used.system) / 1000;
}

let box: Sandbox | undefined;
afterEach(() => {
  box?.dispose();
  box = undefined;
});

describe('npm run check on brake-sized content', () => {
  it('stays under the CPU limit and expands the expected number of paths', { timeout: 60_000 }, () => {
    box = new Sandbox();
    addBrakeContent(box);
    const first = runCheck(box.root, { write: false });
    expect(show(first), 'the generated content must pass the check, or the test measures nothing').toBe('');
    // The run to time is the second, after the first has warmed up the code.
    let result = first;
    const ms = cpuMs(() => (result = runCheck(box!.root, { write: false })));
    const paths = pathCount(result.flows!);
    console.log(`speed: ${ms.toFixed(0)} ms CPU, ${paths} paths`);
    expect(paths).toBe(EXPECTED_PATHS);
    expect(ms).toBeLessThan(CPU_LIMIT_MS);
  });
});
