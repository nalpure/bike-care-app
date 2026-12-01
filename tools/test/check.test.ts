// Tests of the build tool: the real content passes, review units and the ledger, job files. The
// rules broken on purpose are in rules.test.ts.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatIssue } from '../lib/issues.js';
import { isApproved, localDate, roleRefusal } from '../lib/review.js';
import { runCheck } from '../lib/run.js';
import { ERROR_LINE, errorsOf, JOB, REPO, Sandbox, show, step } from './helpers.js';

let box: Sandbox | undefined;
const sandbox = () => (box = new Sandbox());

describe('npm run check', () => {
afterEach(() => {
  box?.dispose();
  box = undefined;
});

describe('the real content', () => {
  it('the report lists, per flow, how many questions the worst test bike gets', () => {
    const r = runCheck(REPO, { write: false });
    const rows = r.report!.split('\n').filter((l) => l.startsWith('| ['));
    const cell = (flow: string) => {
      const header = r.report!.split('\n').find((l) => l.startsWith('| Flow |'))!.split('|').map((x) => x.trim());
      const row = rows.find((l) => l.startsWith(`| [${flow}]`))!.split('|').map((x) => x.trim());
      return row[header.indexOf('Questions (worst test bike)')];
    };
    // The unknown bike knows nothing: the guide asks the gears, the shifting and the barrel adjuster.
    expect(cell('adjust-rear-shifting')).toBe('3 (unknown-bike)');
    expect(cell('gears-shift-badly')).toBe('2 (unknown-bike)');
    expect(cell('routine-check')).toBe('1 (unknown-bike)');
  });

  it('passes, with the expected paths and journeys', () => {
    const r = runCheck(REPO, { write: false });
    expect(show(r)).toBe('');
    const t = r.flows!.tutorials.find((f) => f.id === 'adjust-rear-shifting')!;
    // The barrel's place is asked (the cable-tension cards read it), so each way has one path per place: the same cards, another barrel in 3D.
    expect(t.paths).toHaveLength(36);
    const holds = ['stand', 'hang', 'upside-down', 'ground'];
    expect(t.paths.filter((p) => p.variant.ending === 'complete').map((p) => p.id)).toEqual(
      holds.flatMap((h) => ['derailleur', 'shifter', 'inline'].map((b) => `derailleur.mechanical.${b}.${h}`)),
    );
    // A tutorial runs no checks (2026-11-27): every path starts with the work.
    for (const p of t.paths) expect(p.variant.items[0].kind, p.id).toBe('step');
    // no stop is reached while the bike is held (2026-11-26), so no path jumps ahead
    expect(t.paths.filter((p) => p.variant.ending === 'jump')).toHaveLength(0);
    expect(t.exits.map((e) => e.exit.kind)).toEqual(Array(6).fill('not_covered'));
    const d = r.flows!.diagnoses.find((f) => f.id === 'gears-shift-badly')!;
    expect(d.paths).toHaveLength(6);
    expect(d.exits).toHaveLength(6);

    const endings = Object.fromEntries([...r.profiles.values()].flatMap((p) => p.results.map((x) => [`${x.profile}/${x.journey}`, x.ending])));
    expect(endings).toEqual({
      'city-derailleur-no-stand/slow-shifting-upside-down': 'tutorial complete',
      'city-derailleur-no-stand/bent-derailleur': 'shop: Have the rear gears checked',
      'city-derailleur-no-stand/routine-check-slow-shifting': '1 to-do item(s)',
      'e-trekking-hub-gear/hub-gear-not-covered': 'not covered (gears-shift-badly)',
      'road-bike-stand/chain-falls-off-on-test-ride': 'exit (unsafe) at test-ride-gears',
      'road-bike-stand/routine-check-dirty-chain': '1 to-do item(s)',
      'unknown-bike/test-rides': 'tutorial complete',
    });
  });

  it('never asks a fact marked ask: never, and does not double the paths for it', () => {
    const r = runCheck(REPO, { write: false });
    // No content branches on an ask: never fact today, so add one: the job does not cover hex screws.
    const r2 = sandbox()
      .edit(JOB, (d) => {
        const cv = d.job.covers;
        cv.when['drive.rear_derailleur_screws'] = ['cross', 'unknown'];
        cv.not_covered.push({ when: { 'drive.rear_derailleur_screws': ['hex'] }, text: 'Not covered.' });
      })
      .run();
    expect(r2.issues.errors.map(formatIssue)).toEqual([]);
    const unknown = r2.profiles.get('unknown-bike')!;
    expect(unknown.markdown).not.toContain('rear_derailleur_screws');
    expect(unknown.results[0].questions).toBe(3);
    const t = r2.flows!.tutorials[0];
    const stand = t.paths.find((p) => p.id === 'derailleur.mechanical.derailleur.stand')!;
    expect(stand.combo.alt['drive.rear_derailleur_screws']).toEqual(['cross', 'unknown']);
    expect(r.profiles.get('unknown-bike')!.results[0].questions).toBe(3);
  });

  it('reads the 3D names from catalog/3d.ts (a copy without build/ passes), and an unknown node still fails', () => {
    const ok = sandbox().run();
    expect(show(ok)).toBe('');

    const bad = sandbox().edit(JOB, (d) => { step(d, 'check-high-limit').focus = ['no_such_part']; }).run();
    expect(errorsOf(bad, 'unknown-node').map((e) => e.message)).toEqual([expect.stringContaining('"no_such_part" is not a 3D node in catalog/3d.ts')]);
  });

  it('checks show nodes like focus nodes, rejects one listed in both, and carries show into the bundle', () => {
    const ok = sandbox()
      .edit(JOB, (d) => { step(d, 'check-high-limit').show = ['frame', 'chain']; })
      .edit('content/inspections.yaml', (d) => { d.inspections[0].show = ['frame']; })
      .run();
    expect(show(ok)).toBe('');
    const b = JSON.parse(ok.bundle!);
    expect(b.steps.find((s: any) => s.id === 'check-high-limit').show).toEqual(['frame', 'chain']);
    expect(b.inspections[0].show).toEqual(['frame']);

    const unknown = sandbox()
      .edit(JOB, (d) => { step(d, 'check-high-limit').show = ['frame', 'no_such_part']; })
      .run();
    const [e] = errorsOf(unknown, 'unknown-node');
    expect(unknown.issues.errors).toHaveLength(1);
    expect(formatIssue(e)).toMatch(ERROR_LINE);
    expect(formatIssue(e)).toContain('Show node "no_such_part"');

    const both = sandbox()
      .edit(JOB, (d) => { step(d, 'check-high-limit').show = ['upper_pulley']; })
      .run();
    expect(both.issues.errors).toHaveLength(1);
    expect(formatIssue(errorsOf(both, 'show-and-focus')[0])).toContain('list it once, in focus');
  });

  it('does not repeat an inspection answered earlier in the session, but re-checks after the work', () => {
    // No tutorial calls an inspection any more (2026-11-27), so the test puts one first in the work and one in the finish.
    const r = sandbox()
      // A tutorial calls only an inspection with a default (rule tutorial-swipe).
      .edit('content/inspections.yaml', (d) => Object.assign(d.inspections.find((x: any) => x.id === 'derailleur-alignment'), { default: 'straight', question: 'Looks bent?' }))
      .edit(JOB, (d) => {
        d.flow.work.unshift({ inspect: 'derailleur-alignment', outcomes: { straight: 'continue', crooked: { exit: { kind: 'unsafe', text: 'Do not ride. Take the bike to a shop.' } } } });
        const inspect = { inspect: 'shift-test-ride', outcomes: { fine: 'continue', 'slow-to-bigger': 'continue', 'slow-to-smaller': 'continue' } };
        d.flow.finish.unshift({ branch: { 'wheel-free': [inspect], 'test-rides': [] } });
      })
      .run();
    expect(show(r)).toBe('');
    const md = r.profiles.get('city-derailleur-no-stand')!.markdown;
    expect(md).toContain('`derailleur-alignment` · not shown again');
    // The finish test ride comes after the work, so it is shown again although the diagnosis asked it.
    expect(md).toMatch(/##### \d+\. Test ride the gears · `shift-test-ride`/);
  });

  it('writes the bundle, the report and the review files, but no single paths', () => {
    const b = sandbox();
    const r = b.run(true);
    expect(show(r)).toBe('');
    for (const rel of [
      'build/bundle.json',
      'build/report.md',
      'reviews/index.md',
      'reviews/sheet.md',
      'reviews/flows/adjust-rear-shifting.md',
      'reviews/flows/gears-shift-badly.md',
      'reviews/flows/routine-check.md',
      'reviews/journeys/unknown-bike.md',
    ]) {
      expect(existsSync(join(b.root, rel)), rel).toBe(true);
    }
    expect(existsSync(join(b.root, 'build/walkthroughs'))).toBe(false);
    expect(existsSync(join(b.root, 'build/review'))).toBe(false);
    const bundle = JSON.parse(r.bundle!);
    expect(bundle.unverified).toBe(true);
    expect(bundle.tutorials[0].cases[0].case.sequence.length).toBeGreaterThan(5);
  });

  it('writing the review files replaces what the check owns in reviews/ and keeps the ledger', () => {
    const b = sandbox();
    const ledger = join(b.root, 'reviews/ledger.yaml');
    const text = '# Sign-offs\nreviews:\n  - { unit: "flow:tutorial:adjust-rear-shifting", hash: "abcdefabcdef", role: mechanic, by: "test", date: "2026-11-29", verdict: approved }\n';
    mkdirSync(join(b.root, 'reviews/flows'), { recursive: true });
    writeFileSync(ledger, text);
    writeFileSync(join(b.root, 'reviews/flows/gone-flow.md'), 'left over from a flow that no longer exists');
    const r = b.run(true);
    expect(show(r)).toBe('');
    expect(readFileSync(ledger, 'utf8')).toBe(text);
    expect(existsSync(join(b.root, 'reviews/index.md'))).toBe(true);
    expect(existsSync(join(b.root, 'reviews/flows/gone-flow.md'))).toBe(false);
  });

  it('the committed review files equal a fresh render (a diff there is a change for the user)', () => {
    const r = runCheck(REPO, { write: false });
    const want = r.outputs!.files;
    const onDisk = (dir: string): string[] =>
      readdirSync(join(REPO, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? onDisk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const committed = onDisk('reviews').filter((rel) => rel !== 'reviews/ledger.yaml');
    expect(committed.sort(), 'run npm run check and commit reviews/').toEqual([...want.keys()].sort());
    for (const [rel, text] of want) {
      const disk = readFileSync(join(REPO, rel), 'utf8').replace(/\r\n/g, '\n');
      expect(disk, `${rel}: run npm run check and commit reviews/`).toBe(text.endsWith('\n') ? text : `${text}\n`);
    }
  });

  it('is deterministic', () => {
    const a = runCheck(REPO, { write: false });
    const b = runCheck(REPO, { write: false });
    expect(a.report).toBe(b.report);
    expect(a.bundle).toBe(b.bundle);
  });
});

describe('review units and the ledger', () => {
  const unit = (r: ReturnType<typeof runCheck>, id: string) => r.review.find((s) => s.unit.id === id)!;
  const sign = (b: Sandbox, id: string, hash: string, role: string) =>
    writeFileSync(join(b.root, 'reviews/ledger.yaml'), `reviews:\n  - { unit: "${id}", hash: "${hash}", role: ${role}, by: "test", date: "2026-11-17", verdict: approved }\n`);

  it('a sign-off holds while the unit is unchanged', () => {
    const b = sandbox();
    mkdirSync(join(b.root, 'reviews'));
    const before = b.run();
    const card = unit(before, 'flow:tutorial:adjust-rear-shifting');
    sign(b, card.unit.id, card.unit.hash, 'mechanic');
    const after = b.run();
    expect(show(after)).toBe('');
    expect(unit(after, 'flow:tutorial:adjust-rear-shifting').byRole.mechanic.status).toBe('approved');
    expect(unit(after, 'flow:tutorial:adjust-rear-shifting').byRole.agent.status).toBe('unreviewed');
    expect(isApproved(unit(after, 'flow:tutorial:adjust-rear-shifting'))).toBe(true);
  });

  it('an agent sign-off is a read, never an approval; every unit needs the mechanic', () => {
    const b = sandbox();
    mkdirSync(join(b.root, 'reviews'));
    const before = b.run();
    for (const s of before.review) expect(s.unit.roles, s.unit.id).toContain('mechanic');
    const j = unit(before, 'journey:road-bike-stand/chain-falls-off-on-test-ride').unit;
    writeFileSync(join(b.root, 'reviews/ledger.yaml'), `reviews:\n  - { unit: "${j.id}", hash: "${j.hash}", role: agent, by: "run-1", date: "2026-11-29", verdict: read }\n`);
    const after = b.run();
    expect(show(after)).toBe('');
    expect(unit(after, j.id).byRole.agent.status).toBe('read');
    expect(unit(after, j.id).byRole.mechanic.status).toBe('unreviewed');
    expect(isApproved(unit(after, j.id))).toBe(false);
  });

  it('the ledger refuses an agent approval and the old beginner role', () => {
    for (const [role, verdict] of [['agent', 'approved'], ['beginner', 'approved'], ['mechanic', 'read']]) {
      const b = sandbox();
      mkdirSync(join(b.root, 'reviews'));
      writeFileSync(join(b.root, 'reviews/ledger.yaml'), `reviews:\n  - { unit: "flow:tutorial:adjust-rear-shifting", hash: "abcdefabcdef", role: ${role}, by: "x", date: "2026-11-29", verdict: ${verdict} }\n`);
      expect(b.run().issues.errors.length, `${role} ${verdict}`).toBeGreaterThan(0);
      b.dispose();
    }
  });

  it('a sign-off is dated with the local day', () => {
    // Late evening and just after midnight: a UTC date would be off by one on one of them in any time zone but UTC.
    expect(localDate(new Date(2026, 10, 29, 23, 30))).toBe('2026-11-29');
    expect(localDate(new Date(2026, 10, 29, 0, 30))).toBe('2026-11-29');
    expect(localDate(new Date(2026, 0, 5, 12))).toBe('2026-01-05');
  });

  it('an agent may sign only as agent', () => {
    expect(roleRefusal('mechanic', { CLAUDECODE: '1' })).toMatch(/agent/);
    expect(roleRefusal('agent', { CLAUDECODE: '1' })).toBeNull();
    expect(roleRefusal('mechanic', {})).toBeNull();
  });

  it('rewording a step invalidates the flow and the journeys that show it, not another flow', () => {
    const b = sandbox();
    mkdirSync(join(b.root, 'reviews'));
    const before = b.run();
    const card = unit(before, 'flow:tutorial:adjust-rear-shifting').unit;
    const tree = unit(before, 'flow:diagnosis:gears-shift-badly').unit;
    writeFileSync(join(b.root, 'reviews/ledger.yaml'), `reviews:
  - { unit: "${card.id}", hash: "${card.hash}", role: mechanic, by: "test", date: "2026-11-17", verdict: approved }
  - { unit: "${tree.id}", hash: "${tree.hash}", role: mechanic, by: "test", date: "2026-11-17", verdict: approved }
`);
    b.edit(JOB, (d) => (step(d, 'check-b-gap').text = 'Look from the side at the small gap between the upper toothed wheel and the largest sprocket. Keep the screwdriver at hand.'));
    const after = b.run();
    expect(unit(after, card.id).byRole.mechanic.status).toBe('changed');
    expect(unit(after, tree.id).byRole.mechanic.status).toBe('approved');
    expect(unit(after, 'journey:road-bike-stand/chain-falls-off-on-test-ride').unit.hash).not.toBe(unit(before, 'journey:road-bike-stand/chain-falls-off-on-test-ride').unit.hash);
  });

  it('reordering steps invalidates the flow', () => {
    const b = sandbox();
    const before = b.run();
    b.edit(JOB, (d) => {
      const i = d.flow.work.indexOf('check-b-gap');
      const [item] = d.flow.work.splice(i, 1);
      d.flow.work.splice(i + 1, 0, item);
    });
    const after = b.run();
    expect(unit(after, 'flow:tutorial:adjust-rear-shifting').unit.hash).not.toBe(unit(before, 'flow:tutorial:adjust-rear-shifting').unit.hash);
  });

  it('warns about a ledger entry for a unit that no longer exists', () => {
    const b = sandbox();
    mkdirSync(join(b.root, 'reviews'));
    sign(b, 'flow:tutorial:gone', 'abcdefabcdef', 'mechanic');
    const r = b.run();
    expect(r.issues.warnings.some((w) => w.rule === 'ledger-unknown-unit')).toBe(true);
  });
});

describe('job files', () => {
  /** A second job with a flow of one way, written as a file in the sandbox. */
  const second = (b: Sandbox, name: string, body: string) =>
    writeFileSync(join(b.root, `content/jobs/${name}.yaml`), `job:\n  id: ${name}\n  title: "Test job"\n  difficulty: 1\n  shop: { tell: "Test.", price_eur: "<range>", price_source: "<source, date>" }\n${body}`);

  it('expands each way into its case and points issues in a branch at the line of the item', () => {
    const r = sandbox()
      .edit(JOB, (d) => (d.flow.work[0].branch['test-rides'][1] = 'no-such-card'))
      .run();
    const [e] = errorsOf(r, 'unknown-step');
    expect(e, show(r)).toBeDefined();
    expect(e.file).toBe(JOB);
    // the sandbox wrote the file back without comments, so the line is found by its text
    const lines = readFileSync(join(box!.root, JOB), 'utf8').split('\n');
    expect(lines[e.line! - 1]).toContain('no-such-card');
  });

  it('a branch names every way, and only ways', () => {
    const unknown = sandbox()
      .edit(JOB, (d) => {
        const b = d.flow.work[0].branch;
        b.ground = b['test-rides'];
        delete b['test-rides'];
      })
      .run();
    const [e] = errorsOf(unknown, 'branch-ways');
    expect(formatIssue(e), show(unknown)).toMatch(ERROR_LINE);
    expect(e.message).toContain('names ground, which is not a way and misses test-rides');
    box!.dispose();
    const none = sandbox()
      .edit(JOB, (d) => delete d.flow.ways)
      .run();
    expect(errorsOf(none, 'branch-ways')[0]?.message, show(none)).toContain('needs the ways');
  });

  it('a job with a flow of one way, and a job with only a header', () => {
    const b = sandbox();
    second(b, 'one-way', 'flow:\n  work: [only-card]\ncards:\n  - { id: only-card, kind: action, title: "Do it", minutes: 1, text: "Do it.", why: "It needs doing.", how: "Carefully." }\n');
    writeFileSync(join(b.root, 'content/jobs/header-only.yaml'), 'job:\n  id: header-only\n  title: "Shop only"\n  shop: { tell: "Test.", price_eur: "<range>", price_source: "<source, date>" }\n');
    const r = b.run();
    expect(show(r)).toBe('');
    const bundle = JSON.parse(r.bundle!);
    const t = bundle.tutorials.find((x: any) => x.id === 'one-way');
    expect(t.cases).toEqual([{ case: { name: 'main', sequence: [{ step: 'only-card' }], finish: [] } }]);
    expect(bundle.jobs.find((j: any) => j.id === 'one-way')).toMatchObject({ tutorial: 'one-way' });
    expect(bundle.jobs.find((j: any) => j.id === 'header-only').tutorial).toBeUndefined();
    expect(bundle.tutorials.some((x: any) => x.id === 'header-only')).toBe(false);
  });

  it('a flow needs a difficulty, and the file is named after its job', () => {
    const b = sandbox();
    writeFileSync(join(b.root, 'content/jobs/no-level.yaml'), 'job:\n  id: no-level\n  title: "x"\n  shop: { tell: "Test.", price_eur: "<range>", price_source: "<source, date>" }\nflow:\n  work: [check-b-gap]\n');
    writeFileSync(join(b.root, 'content/jobs/wrong-name.yaml'), 'job:\n  id: other-name\n  title: "x"\n  shop: { tell: "Test.", price_eur: "<range>", price_source: "<source, date>" }\n');
    const r = b.run();
    expect(errorsOf(r, 'missing-key').some((e) => e.file === 'content/jobs/no-level.yaml' && e.message.includes('difficulty')), show(r)).toBe(true);
    expect(errorsOf(r, 'job-file-name')[0]?.file).toBe('content/jobs/wrong-name.yaml');
  });

  it('card ids are unique across cards, inspections and procedures', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        d.cards.push({ ...step(d, 'check-b-gap'), id: 'derailleur-alignment' });
        d.cards.push({ ...step(d, 'check-b-gap'), id: 'park-bike' });
      })
      .run();
    const e = errorsOf(r, 'duplicate-id');
    expect(e.map((x) => x.message).join(' '), show(r)).toContain('step "park-bike" is already defined in content/steps/holding.yaml');
    box!.dispose();
    const r2 = sandbox()
      .edit(JOB, (d) => d.cards.push({ ...step(d, 'check-b-gap'), id: 'derailleur-alignment' }))
      .run();
    expect(errorsOf(r2, 'duplicate-id')[0]?.message, show(r2)).toContain('has the id of an inspection');
  });

  it("a job's own card is used only by its own flow", () => {
    const b = sandbox();
    second(b, 'borrows', 'flow:\n  work: [check-b-gap]\n');
    const r = b.run();
    const [e] = errorsOf(r, 'card-outside-job');
    expect(e?.file, show(r)).toBe('content/jobs/borrows.yaml');
    expect(e.message).toContain('goes in content/steps/');
  });

  it('warns when the cards are not in the order the flow first uses them', () => {
    const r = sandbox()
      .edit(JOB, (d) => d.cards.push(d.cards.shift()))
      .run();
    expect(show(r)).toBe('');
    const w = r.issues.warnings.filter((x) => x.rule === 'card-order');
    expect(w).toHaveLength(1);
    expect(w[0].message).toContain('Card shift-to-smallest-sprocket should come before card ride-to-smallest-sprocket');
  });
});
});
