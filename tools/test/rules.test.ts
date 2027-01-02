// Tests of the build tool's rules. Each test breaks one rule on purpose in a copy of the real content
// and expects a one-line error that names the file, the id and the rule. (Split from check.test.ts so
// that the two files run in parallel.)

import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import { formatIssue } from '../lib/issues.js';
import { runCheck } from '../lib/run.js';
import { buildVariants } from '../lib/variants.js';
import { ERROR_LINE, errorsOf, JOB, REPO, Sandbox, show, step } from './helpers.js';

let box: Sandbox | undefined;
const sandbox = () => (box = new Sandbox());
const ROAD = 'profiles/road-bike-stand.yaml';
const CITY = 'profiles/city-derailleur-no-stand.yaml';
/** the job the diagnosis leads to */
const GEARS = 'content/jobs/adjust-rear-gears.yaml';
/** The 1-based line of the sandbox's file that contains `text`, at or after line `from`. */
const lineIn = (rel: string, text: string, from = 1): number => {
  const lines = readFileSync(join(box!.root, rel), 'utf8').split('\n');
  const i = lines.findIndex((l, n) => n + 1 >= from && l.includes(text));
  if (i < 0) throw new Error(`"${text}" not in ${rel}`);
  return i + 1;
};
/** An unsafe exit on a safety check done while the bike is held (no content has one since 2026-11-26). */
const heldStop = (showHowFrom?: string) => (d: any) =>
  step(d, 'check-low-limit-by-hand').buttons.push({
    id: 'caught',
    label: 'It catches in the spokes',
    exit: { kind: 'unsafe', text: 'Do not ride. Take it to a shop.', ...(showHowFrom ? { show_how_from: showHowFrom } : {}) },
  });

describe('npm run check', () => {
afterEach(() => {
  box?.dispose();
  box = undefined;
});

describe('rules broken on purpose', () => {
  it('a fourth button', () => {
    const r = sandbox()
      .edit(JOB, (d) => step(d, 'check-cable-tension').buttons.push({ id: 'noise', label: 'It makes a strange noise', text: 'Listen again.' }, { id: 'hum', label: 'It hums', text: 'Listen again.' }))
      .run();
    const e = errorsOf(r, 'max-buttons');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].file).toBe(JOB);
    expect(e[0].id).toBe('step check-cable-tension');
    expect(e[0].message).toContain('at most 3');
  });

  it('an exit reached with the bike held, without show_how_from', () => {
    const r = sandbox()
      .edit(JOB, heldStop())
      .run();
    const e = errorsOf(r, 'exit-needs-show-how-from');
    expect(e.length, show(r)).toBe(3); // stand, hang, upside down
    expect(e[0].file).toBe(JOB);
    expect(e[0].id).toContain('check-low-limit-by-hand');
    expect(e.map((x) => x.message).join(' ')).toMatch(/bike_in_stand/);
  });

  it('an unknown tool', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-high-limit').tools.required = ['sonic-screwdriver']))
      .run();
    const e = errorsOf(r, 'unknown-tool');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].id).toBe('step check-high-limit');
    expect(e[0].message).toContain('sonic-screwdriver');
  });

  it('a tool on the list that the text never names', () => {
    const r = sandbox()
      .edit('content/steps/holding.yaml', (d) => (step(d, 'turn-bike-upright').tools = { helpful: ['work-mat'] }))
      .run();
    const e = errorsOf(r, 'tool-not-mentioned');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].id).toBe('step turn-bike-upright');
    expect(e[0].message).toContain('work-mat');
  });

  it('a tool set option that reads a fact the app would ask', () => {
    const r = sandbox()
      .edit('content/tools.yaml', (d) => (d.tool_sets[0].options[0].when = { 'drive.gear_type': ['derailleur'] }))
      .run();
    const e = errorsOf(r, 'tool-set-when');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].id).toBe('tool set derailleur-screw-tool');
  });

  it('a tool whose icon is not drawn in catalog/icons.ts', () => {
    const r = sandbox()
      .edit('content/tools.yaml', (d) => (d.tools.find((t: any) => t.id === 'work-mat').icon = 'no-such-icon'))
      .run();
    const e = errorsOf(r, 'unknown-icon');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].file).toBe('content/tools.yaml');
    expect(e[0].id).toBe('tool work-mat');
    expect(e[0].message).toContain('"no-such-icon"');
  });

  it('a tool without its description', () => {
    const r = sandbox()
      .edit('content/tools.yaml', (d) => delete d.tools.find((t: any) => t.id === 'work-mat').description)
      .run();
    const e = errorsOf(r, 'missing-key').map((x) => `${x.file}: ${x.message}`);
    expect(e, show(r)).toEqual([expect.stringMatching(/^content\/tools\.yaml: .*missing required key "description"/)]);
  });

  it('a show_how_from that does not lie ahead', () => {
    const r = sandbox()
      .edit(JOB, heldStop('shift-to-smallest-sprocket'))
      .run();
    expect(errorsOf(r, 'show-how-from-not-ahead').length, show(r)).toBeGreaterThan(0);
  });

  it('a path that ends with the bike still upside down', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        for (const it of d.flow.work) if (it.branch) it.branch['wheel-free'] = it.branch['wheel-free'].filter((x: any) => x.procedure !== 'release-bike');
      })
      .run();
    const e = errorsOf(r, 'end-with-state');
    expect(e.length, show(r)).toBe(3);
    expect(e.map((x) => x.message).join(' ')).toContain('bike_upside_down');
  });

  it('a step that runs while a state it forbids holds', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-high-limit').forbidden_while = ['bike_in_stand']))
      .run();
    const e = errorsOf(r, 'forbidden-while');
    expect(e.length, show(r)).toBe(1);
    expect(e[0].message).toContain('bike_in_stand');
  });

  it('a combination with no case and no not_covered', () => {
    const r = sandbox()
      .edit(GEARS, (d) => {
        const cv = d.job.covers;
        cv.not_covered = cv.not_covered.filter((x: any) => !x.when['drive.gear_type']?.includes('gearbox'));
      })
      .run();
    // Reported once for the tutorial and once for the diagnosis that shares the job's covers.
    const e = errorsOf(r, 'coverage');
    expect(e.map((x) => x.id).sort(), show(r)).toEqual(['diagnosis gears-shift-badly', 'tutorial adjust-rear-gears']);
    expect(e[0].message).toContain('drive.gear_type=gearbox');
    expect(e[0].file).toBe(GEARS);
  });

  it('an unsafe exit in a step that is not a safety check', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        const b = step(d, 'check-cable-tension').buttons[0];
        delete b.text;
        delete b.solution;
        b.exit = { kind: 'unsafe', text: 'Do not ride. Take it to a shop.' };
      })
      .run();
    expect(errorsOf(r, 'unsafe-only-in-safety-checks'), show(r)).toHaveLength(1);
  });

  it('a not-needed exit on a plain check is allowed and adds a path', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        step(d, 'check-cable-tension').buttons.push({
          id: 'smooth',
          label: 'Every shift is quick and quiet',
          exit: { kind: 'not_needed', text: 'Your gears are fine. Put the bike back on its wheels.', show_how_from: 'release-bike' },
        });
      })
      .run();
    expect(show(r)).toBe('');
    const ids = r.flows!.tutorials.find((t) => t.id === 'adjust-rear-shifting')!.paths.map((p) => p.id);
    expect(ids).toContain('derailleur.mechanical.derailleur.stand--not-needed-check-cable-tension-smooth--jump');
  });

  it('a step without a title, and a button without an id', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        delete step(d, 'check-b-gap').title;
        delete step(d, 'check-b-gap').buttons[1].id;
      })
      .run();
    const msgs = errorsOf(r, 'missing-key').map((e) => e.message).join('\n');
    expect(msgs).toContain('"title"');
    expect(msgs).toContain('"id"');
  });

  it('two buttons with the same id', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-b-gap').buttons[1].id = 'touching'))
      .run();
    expect(errorsOf(r, 'duplicate-id'), show(r)).toHaveLength(1);
  });

  it('a diagnosis that uses an inspection that is not hands-off', () => {
    const r = sandbox()
      .edit('content/inspections.yaml', (d) => (d.inspections.find((x: any) => x.id === 'chain-condition').hands_off = false))
      .run();
    const e = errorsOf(r, 'hands-off-only');
    expect(e.length, show(r)).toBe(2); // the diagnosis and the routine check
  });

  it('a check or a card without its help texts (why, how)', () => {
    const r = sandbox()
      .edit('content/inspections.yaml', (d) => delete d.inspections.find((x: any) => x.id === 'chain-condition').why)
      .edit(JOB, (d) => delete step(d, 'check-b-gap').how)
      .run();
    const e = errorsOf(r, 'missing-key').map((x) => `${x.file}: ${x.message}`);
    expect(e.sort(), show(r)).toEqual([
      expect.stringMatching(/^content\/inspections\.yaml: .*missing required key "why"/),
      expect.stringMatching(/^content\/jobs\/adjust-rear-shifting\.yaml: .*missing required key "how"/),
    ]);
  });

  it("a diagnosis's leads: only to jobs, only from its states, never from the usual state; all fine names a job", () => {
    const DIAG = 'content/diagnoses/gears-shift-badly.yaml';
    const r = sandbox()
      .edit(DIAG, (d) => {
        const [look, chain, ride] = d.diagnosis.checks;
        (look.leads_to ??= {}).crooked = { diagnosis: 'gears-shift-badly', urgency: 'do_not_ride' };
        (chain.leads_to ??= {}).oily = { job: 'chain-care', urgency: 'soon' };
        (ride.leads_to ??= {}).fine = { job: 'adjust-rear-shifting', urgency: 'soon' };
        (d.diagnosis.all_fine ??= { text: 'All fine.' }).leads_to = { job: 'no-such-job', urgency: 'soon' };
      })
      .run();
    const at = (rule: string) => errorsOf(r, rule).map((x) => `${x.file}:${x.line}`);
    expect(at('lead-not-allowed'), show(r)).toEqual([`${DIAG}:${lineIn(DIAG, 'diagnosis: gears-shift-badly')}`]);
    // A lead's issues point at its first line (in the sandbox, the YAML writer puts it below the state).
    expect(at('unknown-state'), show(r)).toEqual([`${DIAG}:${lineIn(DIAG, 'oily:') + 1}`]);
    expect(at('default-continues'), show(r)).toEqual([`${DIAG}:${lineIn(DIAG, 'fine:') + 1}`]);
    expect(at('unknown-job'), show(r)).toEqual([`${DIAG}:${lineIn(DIAG, 'job: no-such-job')}`]);
    expect(errorsOf(r, 'lead-not-allowed')[0].message).toContain('only to jobs');
  });

  it('a routine lead to a diagnosis: allowed; to an unknown diagnosis, an error', () => {
    const ROUTINE = 'content/checks/routine.yaml';
    const lead = (diagnosis: string) => (d: any) =>
      ((d.check.inspections.find((x: any) => x.inspect === 'shift-test-ride').leads_to ??= {})['slow-to-smaller'] = { diagnosis, urgency: 'soon' });
    const ok = sandbox().edit(ROUTINE, lead('gears-shift-badly')).run();
    expect(show(ok)).toBe('');
    box!.dispose();
    const bad = sandbox().edit(ROUTINE, lead('no-such-diagnosis')).run();
    expect(errorsOf(bad, 'unknown-diagnosis').map((x) => x.line), show(bad)).toEqual([lineIn(ROUTINE, 'diagnosis: no-such-diagnosis')]);
  });

  it('a job offers only the holding options that suit it: no way is needed for the others (R-08)', () => {
    const b = sandbox().edit(JOB, (d) => {
      d.job.choices = [{ hold_bike: ['stand', 'upside_down', 'ground'] }];
      d.flow.ways['wheel-free'].when = { 'choice.hold_bike': ['stand', 'upside_down'] };
    });
    const r = runCheck(b.root, { write: false });
    expect(show(r)).toBe('');
    const ids = buildVariants(r.content!, new Content(JSON.parse(r.bundle!))).get('adjust-rear-shifting')!.set.variants.map((v) => v.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id: string) => id.includes('/hang'))).toEqual([]);
  });

  it('an offered holding option that does not exist, and a profile that picks one the job does not offer', () => {
    const r = sandbox().edit(JOB, (d) => (d.job.choices = [{ hold_bike: ['stand', 'hang', 'upside_down', 'floating'] }])).run();
    expect(errorsOf(r, 'unknown-option').map((x) => `${x.file}:${x.line}`), show(r)).toEqual([`${JOB}:${lineIn(JOB, '- floating')}`]);
    box!.dispose();
    // The profile rules come from the walks, which run only when the references are sound.
    const p = sandbox().edit(GEARS, (d) => (d.job.choices = [{ hold_bike: ['stand', 'hang', 'upside_down'] }])).run();
    expect(errorsOf(p, 'choice-not-offered').map((x) => `${x.file}:${x.line}`), show(p)).toEqual([`profiles/unknown-bike.yaml:${lineIn('profiles/unknown-bike.yaml', 'hold_bike: ground')}`]);
  });

  it('a condition on a fact without a question', () => {
    const r = sandbox()
      .edit('content/facts.yaml', (d) => delete d.facts.find((x: any) => x.key === 'drive.shifting').question)
      .run();
    expect(errorsOf(r, 'fact-needs-question').length, show(r)).toBeGreaterThan(0);
  });

  it('a number outside its range, in the facts and in a profile', () => {
    const r = sandbox()
      .edit('content/facts.yaml', (d) => (d.facts.find((x: any) => x.key === 'geometry.wheel_bsd_mm').max = 600))
      .edit('profiles/road-bike-stand.yaml', (d) => (d.profile.facts['geometry.stack_mm'] = 900))
      .run();
    const e = errorsOf(r, 'fact-range').map((x) => `${x.id} ${x.message}`);
    expect(e, show(r)).toContain('fact geometry.wheel_bsd_mm Fact geometry.wheel_bsd_mm: 622 is outside … to 600.');
    expect(e, show(r)).toContain('profile road-bike-stand Fact geometry.stack_mm: 900 is outside 450 to 720.');
  });

  it('a measure without a scale, without one of its texts, and on a fact that is not a number', () => {
    const measure = { feel: { en: 'How far' }, text: { en: 'From here to there.' }, low: { en: 'Short' }, high: { en: 'Long' } };
    const broken = (key: string, change: (f: any) => void) => {
      box?.dispose();
      const r = sandbox().edit('content/facts.yaml', (d) => {
        const f = d.facts.find((x: any) => x.key === key);
        f.measure = structuredClone(measure);
        change(f);
      }).run();
      return errorsOf(r).map((x) => `${x.file} ${x.rule}`);
    };
    expect(broken('geometry.reach_mm', () => {})).toEqual([]);
    expect(broken('geometry.reach_mm', (f) => delete f.max)).toEqual(['content/facts.yaml schema-dependentRequired']);
    expect(broken('geometry.reach_mm', (f) => delete f.measure.low)).toEqual(['content/facts.yaml missing-key']);
    expect(broken('bike.colour', () => {})).toContain('content/facts.yaml schema-false schema');
  });

  it('a placeholder without fallback wording', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-b-gap').text += ' See the manual for {drive.rear_derailleur_model}.'))
      .run();
    expect(errorsOf(r, 'placeholder-fallback'), show(r)).toHaveLength(1);
  });

  it("an inspection call's outcomes match its states", () => {
    // No tutorial calls an inspection since 2026-11-27, so the test adds a call to the finish.
    const r = sandbox()
      .edit(JOB, (d) => d.flow.finish.unshift({ branch: { 'wheel-free': [{ inspect: 'chain-condition', outcomes: { clean: 'continue', 'dry-or-rusty': 'continue', found: 'continue' } }], 'test-rides': [] } }))
      .run();
    expect(errorsOf(r, 'outcomes-match-states').length, show(r)).toBe(2);
  });

  it("a flow's questions name every fact it can ask, and only those, with 3D last", () => {
    const r = sandbox()
      .edit(JOB, (d) => (d.flow.questions = ['drive.gear_type', 'bike.ebike', 'drive.barrel_adjuster']))
      .edit('content/diagnoses/gears-shift-badly.yaml', (d) => delete d.diagnosis.questions)
      .edit('content/checks/routine.yaml', (d) => (d.check.questions = ['drive.gear_type', 'drive.shifting']))
      .run();
    const e = errorsOf(r, 'questions-list');
    // tutorial: shifting missing, ebike never read; diagnosis: gear type and shifting missing; routine: shifting never read
    expect(e.map((x) => `${x.id}: ${x.message.split(',')[0]}`).sort(), show(r)).toEqual([
      'check routine-check: questions names drive.shifting',
      'diagnosis gears-shift-badly: The flow can ask drive.gear_type',
      'diagnosis gears-shift-badly: The flow can ask drive.shifting',
      'tutorial adjust-rear-shifting: The flow can ask drive.shifting',
      'tutorial adjust-rear-shifting: questions names bike.ebike',
    ]);
    expect(e.find((x) => x.id.startsWith('tutorial'))!.file).toBe(JOB);
    box!.dispose();
    const r2 = sandbox().edit(JOB, (d) => (d.flow.questions = ['drive.gear_type', 'drive.barrel_adjuster', 'drive.shifting'])).run();
    const [late] = errorsOf(r2, 'questions-3d-last');
    expect(late?.message, show(r2)).toContain('drive.shifting is a plain question after drive.barrel_adjuster');
    expect(formatIssue(late)).toMatch(ERROR_LINE);
  });

  it('a fact may carry 3D fields, checked like a card', () => {
    const r = sandbox()
      .edit('content/facts.yaml', (d) => {
        const f = d.facts.find((x: any) => x.key === 'drive.barrel_adjuster');
        f.focus = ['rear_barrel', 'no_such_part'];
        f.show = ['bike', 'rear_barrel'];
        f.view = 'no_such_view';
        f.animation = { clip: 'no-such-clip', caption: 'Where it is' };
      })
      .run();
    expect(errorsOf(r, 'unknown-node').map((e) => e.id), show(r)).toEqual(['fact drive.barrel_adjuster']);
    expect(errorsOf(r, 'show-and-focus'), show(r)).toHaveLength(1);
    expect(errorsOf(r, 'unknown-view'), show(r)).toHaveLength(1);
    expect(errorsOf(r, 'unknown-clip'), show(r)).toHaveLength(1);
    box!.dispose();
    // a fact without a question is never asked, so it never shows 3D
    const r2 = sandbox()
      .edit('content/facts.yaml', (d) => (d.facts.find((x: any) => x.key === 'drive.rear_derailleur_model').focus = ['rear_derailleur']))
      .run();
    expect(errorsOf(r2, 'fact-3d'), show(r2)).toHaveLength(1);
  });

  it('every 3D node has its texts in content/nodes.yaml, and every entry is a node', () => {
    const NODES_FILE = 'content/nodes.yaml';
    const r = sandbox()
      .edit(NODES_FILE, (d) => {
        d.nodes = d.nodes.filter((n: any) => n.id !== 'frame');
        d.nodes.push({ ...d.nodes[0], id: 'no_such_node' });
      })
      .run();
    const e = errorsOf(r, 'node-text');
    expect(e.map((x) => x.id).sort(), show(r)).toEqual(['node frame', 'node no_such_node']);
    expect(e.every((x) => x.file === NODES_FILE)).toBe(true);
    expect(e.find((x) => x.id === 'node no_such_node')!.line).toBe(lineIn(NODES_FILE, 'id: no_such_node'));
    expect(formatIssue(e[0])).toMatch(ERROR_LINE);
  });

  it('a 3D name with <pos> is known when it is for every position', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        const card = d.cards.find((x: any) => x.id === 'check-cable-tension');
        card.focus = ['<pos>_wheel', '<pos>_derailleur'];
        card.show = ['<pos>_barrel'];
      })
      .edit('content/states.yaml', (d) => (d.states[0].scene.hides = ['<pos>_wheel']))
      .run();
    const e = errorsOf(r, 'unknown-node');
    // front_wheel, rear_wheel, front_barrel and rear_barrel exist; rear_derailleur does, front_derailleur does not
    expect(e.map((x) => x.message), show(r)).toEqual([expect.stringContaining('front_derailleur')]);
    expect(e[0].message).not.toContain('rear_derailleur');
  });

  it('a 3D name the view has not built is an error, also as an entry in nodes.yaml: no planned names', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-cable-tension').focus = ['brake_pad']))
      .edit('content/nodes.yaml', (d) => d.nodes.push({ ...d.nodes[0], id: 'brake_pad' }))
      .run();
    expect(errorsOf(r, 'unknown-node').map((e) => e.message), show(r)).toEqual([expect.stringContaining('brake_pad')]);
    expect(errorsOf(r, 'node-text').map((e) => e.message), show(r)).toEqual([expect.stringContaining('brake_pad')]);
  });

  it("a state label's scene names a known pose and known nodes", () => {
    const r = sandbox()
      .edit('content/states.yaml', (d) => {
        d.states[0].scene = { pose: 'on_the_roof', hides: ['front_wheel', 'no_such_node'] };
      })
      .run();
    const pose = errorsOf(r, 'unknown-pose');
    expect(pose.map((e) => e.id), show(r)).toEqual(['state bike_in_stand']);
    expect(pose[0].file).toBe('content/states.yaml');
    expect(pose[0].message).toContain('on_the_roof');
    const node = errorsOf(r, 'unknown-node');
    expect(node.map((e) => e.id), show(r)).toEqual(['state bike_in_stand']);
    expect(node[0].message).toContain('no_such_node');
  });

  it("a fact's answers name only its values", () => {
    const r = sandbox()
      .edit('content/facts.yaml', (d) => (d.facts.find((x: any) => x.key === 'drive.gear_type').answers.chain = { en: 'Chain' }))
      .run();
    const e = errorsOf(r, 'fact-answers');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].message).toContain('"chain"');
  });

  it('the barrel position is asked by the tutorial only, with no unknown answer', () => {
    const r = runCheck(REPO, { write: false });
    const d = r.flows!.diagnoses.find((f) => f.id === 'gears-shift-badly')!;
    for (const p of d.paths) expect(p.combo.asked).not.toContain('drive.barrel_adjuster');
    const t = r.flows!.tutorials.find((f) => f.id === 'adjust-rear-shifting')!;
    // allow_unknown: false: no path and no exit for an unknown barrel
    for (const x of [...t.paths.map((p) => p.combo), ...t.exits.map((e) => e.combo)]) expect(String(x.assign['drive.barrel_adjuster'])).not.toBe('unknown');
    // a condition or a profile may not use unknown for it, and only an enum or boolean fact can do without it
    const r2 = sandbox()
      .edit(JOB, (d) => (step(d, 'check-cable-tension').when['drive.barrel_adjuster'].push('unknown')))
      .edit('profiles/road-bike-stand.yaml', (d) => (d.profile.answers['drive.barrel_adjuster'] = 'unknown'))
      .edit('content/facts.yaml', (d) => (d.facts.find((x: any) => x.key === 'drive.rear_derailleur_model').allow_unknown = false))
      .run();
    expect(errorsOf(r2, 'condition-value').map((e) => e.file).sort(), show(r2)).toEqual([JOB, 'profiles/road-bike-stand.yaml']);
    expect(errorsOf(r2, 'allow-unknown'), show(r2)).toHaveLength(1);
    // the answers no longer word an unknown answer
    box!.dispose();
    const r3 = sandbox()
      .edit('content/facts.yaml', (d) => (d.facts.find((x: any) => x.key === 'drive.barrel_adjuster').answers.unknown = { en: 'I cannot find it' }))
      .run();
    expect(errorsOf(r3, 'fact-answers'), show(r3)).toHaveLength(1);
  });

  it('an unknown key, including on: which YAML 1.2 keeps as a string', () => {
    const r = sandbox()
      .replace(JOB, '  ways:\n', '  on:\n    a: b\n  ways:\n')
      .run();
    const e = errorsOf(r, 'unknown-key');
    expect(e.length, show(r)).toBeGreaterThan(0);
    expect(e[0].message).toContain('unknown key "on"');
  });

  it('two buttons of a step with the same result', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        const s = step(d, 'test-ride-gears');
        s.buttons[1].exit = { ...s.buttons[0].exit };
      })
      .run();
    const e = errorsOf(r, 'same-outcome');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].id).toBe('step test-ride-gears');
    expect(e[0].message).toContain('"The chain jumps or falls off"');
  });

  it('two states of an inspection call that end the same way; several continues are fine', () => {
    const exit = { kind: 'shop_only', text: 'Your gears still do not shift cleanly. A shop can check it.' };
    const r = sandbox()
      .edit(JOB, (d) => {
        const inspect = { inspect: 'shift-test-ride', outcomes: { fine: 'continue', 'slow-to-bigger': { exit }, 'slow-to-smaller': { exit: { ...exit } } } };
        d.flow.finish.unshift({ branch: { 'wheel-free': [inspect], 'test-rides': [] } });
      })
      .run();
    const e = errorsOf(r, 'same-outcome');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].message).toContain('"slow-to-bigger" and "slow-to-smaller"');
  });

  it('a valid skip adds a path without the skipped step', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-b-gap').buttons[0].skips = ['check-cable-tension']))
      .run();
    expect(show(r)).toBe('');
    const skip = r.flows!.tutorials.find((t) => t.id === 'adjust-rear-shifting')!.paths.find((p) => p.id === 'derailleur.mechanical.derailleur.stand--skip-check-b-gap-touching');
    expect(skip, r.flows!.tutorials.find((t) => t.id === 'adjust-rear-shifting')!.paths.map((p) => p.id).join('\n')).toBeDefined();
    expect(skip!.variant.items.map((i) => i.id)).not.toContain('check-cable-tension');
  });

  it('a skip over a safety check', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-high-limit').buttons[0].skips = ['check-low-limit-by-hand']))
      .run();
    const e = errorsOf(r, 'skip-unsafe');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].id).toBe('step check-high-limit');
  });

  it('a skip of a step that is not ahead', () => {
    const r = sandbox()
      .edit(JOB, (d) => (step(d, 'check-b-gap').buttons[0].skips = ['shift-to-smallest-sprocket']))
      .run();
    expect(errorsOf(r, 'skip-not-ahead').length, show(r)).toBeGreaterThan(0);
  });

  it('a profile journey that reaches an unanswered question', () => {
    const r = sandbox()
      .edit('profiles/unknown-bike.yaml', (d) => (d.profile.answers = {}))
      .run();
    const e = errorsOf(r, 'profile-missing-answer');
    expect(e.length, show(r)).toBeGreaterThan(0);
    expect(e[0].file).toBe('profiles/unknown-bike.yaml');
    expect(e[0].message).toContain('drive.gear_type');
  });

  it('a profile journey that reaches a check without saying what the owner taps', () => {
    // A tutorial card never needs a tap (rule tutorial-swipe), so the check of a diagnosis shows it.
    const r = sandbox()
      .edit('profiles/city-derailleur-no-stand.yaml', (d) => delete d.profile.journeys[0].sees['chain-condition'])
      .run();
    const e = errorsOf(r, 'profile-missing-sees');
    expect(e, show(r)).toHaveLength(1);
    expect(e[0].message).toContain('chain-condition');
  });

  it('a tutorial that cannot be swiped: a step that can block or exit without a question, an inspection call without a default', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        delete step(d, 'test-ride-gears').question;
        d.flow.work.unshift({ inspect: 'derailleur-alignment', outcomes: { straight: 'continue', crooked: { exit: { kind: 'unsafe', text: 'Do not ride. Take the bike to a shop.' } } } });
      })
      .run();
    const e = errorsOf(r, 'tutorial-swipe');
    expect(e, show(r)).toHaveLength(2);
    expect(e.some((x) => x.file === JOB && x.message.includes('question'))).toBe(true);
    expect(e.some((x) => x.message.includes('derailleur-alignment') && x.message.includes('default'))).toBe(true);
  });

  it('a profile journey that reaches a run choice it does not choose', () => {
    // The city bike: without a work stand the holding question is asked (with one it is skipped).
    const r = sandbox().replace(CITY, '      choices: { hold_bike: upside_down }\n', '      choices: {}\n').run();
    const e = errorsOf(r, 'profile-missing-choice');
    expect(e, show(r)).toHaveLength(1);
    expect([e[0].file, e[0].line]).toEqual([CITY, lineIn(CITY, '      choices: {}')]);
    expect(e[0].message).toContain('hold_bike');
  });

  it('a profile journey that reaches a job screen without a job choice', () => {
    const r = sandbox().replace(CITY, '      job_choice: diy\n', '').run();
    const e = errorsOf(r, 'profile-missing-job-choice');
    expect(e, show(r)).toHaveLength(1);
    // no job_choice line: the message points at the journey
    expect([e[0].file, e[0].line]).toEqual([CITY, lineIn(CITY, '- id: slow-shifting-upside-down')]);
  });

  it('a profile journey that chooses to do a job itself that has no tutorial', () => {
    const r = sandbox().replace(CITY, '        derailleur-alignment: crooked\n', '        derailleur-alignment: crooked\n      job_choice: diy\n').run();
    const e = errorsOf(r, 'profile-job-choice');
    expect(e, show(r)).toHaveLength(1);
    expect([e[0].file, e[0].line]).toEqual([CITY, lineIn(CITY, '      job_choice: diy', lineIn(CITY, 'id: bent-derailleur'))]);
  });

  it('a profile journey that reaches a stop with a jump button without saying what the owner taps', () => {
    const r = sandbox()
      .edit(JOB, heldStop('release-bike'))
      .replace(ROAD, '        check-high-limit: too-far-out\n', '        check-high-limit: too-far-out\n        check-low-limit-by-hand: caught\n')
      .run();
    const e = errorsOf(r, 'profile-missing-after-stop');
    expect(e, show(r)).toHaveLength(1);
    expect([e[0].file, e[0].line]).toEqual([ROAD, lineIn(ROAD, '- id: chain-falls-off-on-test-ride')]);
  });

  it('a profile that lacks the tool its chosen option needs', () => {
    const r = sandbox().replace(ROAD, '  tools: [bike-stand]\n', '  tools: []\n').run();
    const e = errorsOf(r, 'profile-missing-tool');
    expect(e, show(r)).toHaveLength(1);
    expect([e[0].file, e[0].line]).toEqual([ROAD, lineIn(ROAD, '      choices: { hold_bike: stand }')]);
  });

  it('warns about a profile entry the journey never reaches', () => {
    const r = sandbox().replace(CITY, '        derailleur-alignment: crooked\n', '        derailleur-alignment: crooked\n        chain-condition: clean\n').run();
    expect(show(r)).toBe('');
    const w = r.issues.warnings.filter((i) => i.rule === 'profile-unused-entry');
    expect(w).toHaveLength(1);
    expect([w[0].file, w[0].line]).toEqual([CITY, lineIn(CITY, '        chain-condition: clean', lineIn(CITY, 'id: bent-derailleur'))]);
    expect(w[0].message).toContain('sees.chain-condition');
  });

  it('a step with a question needs no answer in a journey: Next means the goal is met', () => {
    const r = sandbox()
      .edit('profiles/city-derailleur-no-stand.yaml', (d) => delete d.profile.journeys[0].tutorial_sees['check-low-limit'])
      .run();
    expect(show(r)).toBe('');
    const res = [...r.profiles.values()].flatMap((p) => p.results).find((x) => x.journey === 'slow-shifting-upside-down')!;
    expect(res.ending).toBe('tutorial complete');
  });

  it('a step with a question has 1 to 3 problem answers, and needs at least one', () => {
    const one = sandbox()
      .edit(JOB, (d) => step(d, 'check-high-limit').buttons.splice(1))
      .run();
    expect(errorsOf(one, 'check-needs-buttons'), show(one)).toHaveLength(0);
    box!.dispose();
    const none = sandbox()
      .edit(JOB, (d) => (step(d, 'check-b-gap').question = 'Not right?'))
      .edit(JOB, (d) => step(d, 'check-b-gap').buttons.splice(0))
      .run();
    expect(errorsOf(none).length, show(none)).toBeGreaterThan(0);
  });

  it("an inspection's default must continue in every tutorial call, and a journey may not tap it", () => {
    // No tutorial calls an inspection since 2026-11-27, so the test adds a call to the flow.
    const exit = { kind: 'unsafe', text: 'Do not ride. Take the bike to a shop.' };
    const withCall = (b: Sandbox) => b.edit(JOB, (d) => d.flow.work.unshift({ inspect: 'derailleur-alignment', outcomes: { straight: { exit }, crooked: 'continue' } }));
    const r = withCall(sandbox())
      .edit('content/inspections.yaml', (d) => {
        const i = d.inspections.find((x: any) => x.id === 'derailleur-alignment');
        i.default = 'straight';
        i.question = 'Looks bent?';
      })
      .run();
    expect(errorsOf(r, 'default-continues').length, show(r)).toBeGreaterThan(0);
    box!.dispose();
    const r2 = withCall(sandbox())
      .edit(JOB, (d) => (d.flow.work[0].outcomes = { straight: 'continue', crooked: { exit } }))
      .edit('content/inspections.yaml', (d) => {
        const i = d.inspections.find((x: any) => x.id === 'derailleur-alignment');
        i.default = 'straight';
        i.question = 'Looks bent?';
      })
      .edit('profiles/road-bike-stand.yaml', (d) => (d.profile.journeys.find((j: any) => j.id === 'chain-falls-off-on-test-ride').tutorial_sees['derailleur-alignment'] = 'straight'))
      .run();
    // the journey names "straight" in tutorial_sees; Next means it now
    const e = errorsOf(r2, 'unknown-button');
    expect(e.length, show(r2)).toBeGreaterThan(0);
    expect(e[0].message).toContain('Leave tutorial_sees.derailleur-alignment out');
  });

  it('writes no bundle when there are errors', () => {
    const b = sandbox().edit(JOB, (d) => (step(d, 'check-high-limit').tools.required = ['sonic-screwdriver']));
    const r = b.run(true);
    expect(r.issues.errors.length).toBeGreaterThan(0);
    expect(existsSync(join(b.root, 'build/bundle.json'))).toBe(false);
  });

  it('prints every error on one line with file, id and rule', () => {
    const r = sandbox()
      .edit(JOB, (d) => {
        step(d, 'check-cable-tension').buttons.push({ id: 'fourth', label: 'Fourth', text: 'x' });
        step(d, 'check-high-limit').tools.required = ['sonic-screwdriver'];
      })
      .run();
    expect(r.issues.errors.length).toBeGreaterThan(0);
    for (const i of r.issues.errors) expect(formatIssue(i)).toMatch(ERROR_LINE);
  });
});

describe("the bike's systems, models and components, broken on purpose", () => {
  const FACTS = 'content/facts.yaml';
  const MODELS = 'content/models.yaml';
  const COMPONENTS = 'content/components.yaml';
  /** The made-up catalog, so that the rules do not depend on the real one. */
  const sandbox = () => {
    box = new Sandbox();
    for (const f of ['models', 'components']) cpSync(join(REPO, 'tools/test/catalog', `${f}.yaml`), join(box.root, 'content', `${f}.yaml`));
    return box;
  };
  const sys = (d: any, id: string) => d.systems.find((s: any) => s.id === id);
  const model = (d: any, id: string) => d.models.find((m: any) => m.id === id);
  const comp = (d: any, id: string) => d.components.find((c: any) => c.id === id);
  const ids = (r: ReturnType<typeof runCheck>, rule: string) => errorsOf(r, rule).map((x) => x.id).sort();

  it('a fact that does not exist, in a system, the header, a model and a component', () => {
    const r = sandbox()
      .edit(FACTS, (d) => {
        sys(d, 'gears').values.push('drive.front_speeds');
        d.header.push('bike.nickname');
      })
      .edit(MODELS, (d) => (model(d, 'corvana-terra-2').facts['frame.material'] = 'steel'))
      .edit(COMPONENTS, (d) => (comp(d, 'velmar-r11-rd').facts['drive.pulley_teeth'] = 11))
      .run();
    expect(ids(r, 'unknown-fact'), show(r)).toEqual(['component velmar-r11-rd', 'header', 'model corvana-terra-2', 'system gears']);
  });

  it("a system's part that is not a text fact", () => {
    const r = sandbox().edit(FACTS, (d) => sys(d, 'gears').parts.push({ fact: 'drive.rear_derailleur_screws' })).run();
    const e = errorsOf(r, 'system-part');
    expect(e.map((x) => x.id), show(r)).toEqual(['system gears']);
    expect(e[0].message).toContain('drive.rear_derailleur_screws');
  });

  it('a fact in two systems', () => {
    const r = sandbox()
      .edit(FACTS, (d) => {
        sys(d, 'brakes').values.push('drive.gear_type');
        sys(d, 'cockpit').values.push('bike.year');
      })
      .run();
    expect(ids(r, 'system-once'), show(r)).toEqual(['system brakes', 'system cockpit']);
  });

  it('a fact in two systems is fine only when no bike can show both, also while the value is not known', () => {
    // the fork: with the frame, or with the suspension on a bike that has one
    const places = (edit: (frame: any, suspension: any) => void) => ids(sandbox().edit(FACTS, (d) => edit(sys(d, 'frame'), sys(d, 'suspension'))).run(), 'system-once');
    expect(places(() => {})).toEqual([]);
    const twice = ['system suspension'];
    expect(places((frame) => delete frame.parts[0].when), 'the frame always shows it').toEqual(twice);
    expect(places((frame) => (frame.parts[0].when = { 'frame.suspension': ['rigid', 'front'] })), 'both on a bike with a suspension fork').toEqual(twice);
    expect(places((frame) => (frame.parts[0].when = { 'bike.ebike': [false] })), 'another fact').toEqual(twice);
    // a part whose value is not known is shown: two parts with opposite conditions would both be
    expect(places((_, suspension) => {
      suspension.parts[0].when = { 'frame.suspension': ['front', 'full'] };
      suspension.when = { 'bike.ebike': [true] };
    }), 'both while it is not known').toEqual(twice);
  });

  it('a system that can be added, without one fact that adds it, or without a value that takes it away', () => {
    const broken = (edit: (s: any) => void) => errorsOf(sandbox().edit(FACTS, (d) => edit(sys(d, 'suspension'))).run(), 'system-add').map((e) => e.id);
    expect(broken(() => {})).toEqual([]);
    expect(broken((s) => delete s.when), 'no when').toEqual(['system suspension']);
    expect(broken((s) => (s.when = { 'frame.suspension': ['front'], 'bike.ebike': [true] })), 'two facts').toEqual(['system suspension']);
    expect(broken((s) => (s.when = { any_of: [{ 'frame.suspension': ['front'] }, { 'frame.suspension': ['full'] }] })), 'any_of').toEqual(['system suspension']);
    expect(broken((s) => (s.add.without = 'full')), 'removing it would keep it').toEqual(['system suspension']);
    expect(broken((s) => (s.add.without = 'none')), 'no value of the fact').toEqual(['system suspension']);
  });

  it('a header whose facts are not the values of one system every bike shows', () => {
    const broken = (edit: (d: any) => void) => ids(sandbox().edit(FACTS, edit).run(), 'header-system');
    expect(broken(() => {})).toEqual([]);
    expect(broken((d) => d.header.push('bike.version')), 'in no system').toEqual(['header']);
    expect(broken((d) => d.header.push('bike.handlebar')), 'in another system').toEqual(['header']);
    expect(broken((d) => (d.header = ['esystem.motor'])), 'in a system some bikes lack').toEqual(['header']);
  });

  it('the row of the measures: after no value of its system, in two systems, or in none', () => {
    const broken = (edit: (d: any) => void) => ids(sandbox().edit(FACTS, edit).run(), 'system-measures');
    expect(broken(() => {})).toEqual([]);
    expect(broken((d) => (sys(d, 'frame').measures_after = 'bike.handlebar'))).toEqual(['system frame']);
    expect(broken((d) => (sys(d, 'cockpit').measures_after = 'bike.handlebar'))).toEqual(['system cockpit']);
    expect(broken((d) => delete sys(d, 'frame').measures_after)).toEqual(['header']);
  });

  it('values that do not fit their fact: a model, a size, a component and a condition', () => {
    const r = sandbox()
      .edit(FACTS, (d) => (sys(d, 'esystem').when = { 'bike.ebike': ['maybe'] }))
      .edit(MODELS, (d) => {
        model(d, 'corvana-strada-sl5').facts['brakes.kind'] = 'drum';
        model(d, 'brightwater-city-3').facts['bike.ebike'] = 'yes';
        model(d, 'corvana-strada-sl3').sizes['56']['geometry.stack_mm'] = 900;
      })
      .edit(COMPONENTS, (d) => (comp(d, 'velmar-r11-rd').facts['drive.rear_speeds'] = 14))
      .run();
    expect(ids(r, 'catalog-value'), show(r)).toEqual([
      'component velmar-r11-rd', 'model brightwater-city-3', 'model corvana-strada-sl3', 'model corvana-strada-sl5', 'system esystem',
    ]);
  });

  it('a model or component that sets a name, a slot, the year or a safety fact', () => {
    const r = sandbox()
      .edit(FACTS, (d) => d.facts.push({ key: 'brakes.made_up_limit', label: { en: 'Made-up safety fact' }, type: 'number', safety: true }))
      .edit(MODELS, (d) => {
        model(d, 'corvana-terra-2').facts['bike.brand'] = 'Other';
        model(d, 'brightwater-city-8').facts['bike.year'] = 2021;
      })
      .edit(COMPONENTS, (d) => {
        comp(d, 'hollin-chain').facts = { 'drive.chain_model': 'Hollin C2' };
        comp(d, 'brennic-rotor').facts['brakes.made_up_limit'] = 1;
      })
      .run();
    expect(ids(r, 'catalog-fact'), show(r)).toEqual(['component brennic-rotor', 'component hollin-chain', 'model brightwater-city-8', 'model corvana-terra-2']);
  });

  it('two models with the same brand, model and version (case and spaces ignored)', () => {
    const r = sandbox().edit(MODELS, (d) => (model(d, 'corvana-strada-sl5').version = 'sl3')).run();
    const e = errorsOf(r, 'model-name');
    expect(e.map((x) => x.id), show(r)).toEqual(['model corvana-strada-sl5']);
    expect(e[0].message).toContain('corvana-strada-sl3');
  });

  it('a year change for a year the model was not sold, and a year outside the fact range', () => {
    const r = sandbox()
      .edit(MODELS, (d) => {
        model(d, 'corvana-strada-sl3').year_changes[2018] = { facts: { 'wheels.valve': 'presta' } };
        model(d, 'brightwater-city-8').years.push(1960);
      })
      .run();
    expect(ids(r, 'model-year'), show(r)).toEqual(['model brightwater-city-8', 'model corvana-strada-sl3']);
  });

  it('a size with a fact that is not geometry', () => {
    const r = sandbox().edit(MODELS, (d) => (model(d, 'corvana-strada-sl3').sizes['56']['drive.rear_speeds'] = 11)).run();
    expect(ids(r, 'model-size'), show(r)).toEqual(['model corvana-strada-sl3']);
  });

  it("a model's component that does not exist or sits in another slot, also in a year change", () => {
    const r = sandbox()
      .edit(MODELS, (d) => {
        model(d, 'corvana-terra-2').components['drive.rear_derailleur_model'] = 'velmar-g10-shifter';
        model(d, 'brightwater-city-8').components['brakes.rotor_model'] = 'no-such-rotor';
        model(d, 'corvana-strada-sl3').year_changes[2023].components['drive.chain_model'] = 'velmar-r12-cassette';
      })
      .run();
    expect(ids(r, 'model-component'), show(r)).toEqual(['model brightwater-city-8', 'model corvana-strada-sl3', 'model corvana-terra-2']);
  });

  it("a component whose slot is not a system's part", () => {
    const r = sandbox().edit(COMPONENTS, (d) => (comp(d, 'voltaro-pack').slot = 'bike.colour')).run();
    expect(ids(r, 'component-slot'), show(r)).toEqual(['component voltaro-pack']);
  });

  it('two components of a slot with the same name (case, spaces and punctuation ignored)', () => {
    const r = sandbox()
      .edit(COMPONENTS, (d) => d.components.push({ id: 'velmar-r11-rd-copy', slot: 'drive.rear_derailleur_model', name: 'velmar r-11' }))
      .run();
    const e = errorsOf(r, 'component-name');
    expect(e.map((x) => x.id), show(r)).toEqual(['component velmar-r11-rd-copy']);
    expect(e[0].message).toContain('velmar-r11-rd');
  });

  it('a system id twice', () => {
    const r = sandbox().edit(FACTS, (d) => d.systems.push({ id: 'brakes', label: { en: 'Brakes' }, icon: 'brakes', values: [], parts: [] })).run();
    expect(ids(r, 'duplicate-id'), show(r)).toEqual(['system brakes']);
  });
});
});
