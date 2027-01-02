// Rule turn-direction: in a job that asks for its part, every turn goes the way content/controls.yaml says. Each test
// breaks one thing on purpose.

import { afterEach, describe, expect, it } from 'vitest';
import { errorsOf, type Sandbox, show, step } from './helpers.js';
import { PART_JOB, partBox } from './part-job.js';

describe('which way a control is turned', () => {
  let box: Sandbox;
  afterEach(() => box?.dispose());

  /** The messages of the rule for the made-up job with `change`, one string per error. */
  const broken = (change: (job: any) => void) => {
    box = partBox(change);
    const r = box.run();
    const e = errorsOf(r, 'turn-direction');
    expect(e.length, `no error of rule turn-direction. All errors:\n${show(r)}`).toBeGreaterThan(0);
    return e.map((x) => `${x.file} ${x.id}: ${x.message}`);
  };
  const button = (job: any, card: string, i = 0) => step(job, card).buttons[i];

  it('the right directions pass', () => {
    box = partBox();
    const r = box.run();
    expect(errorsOf(r), show(r)).toEqual([]);
  });

  it('swapped in the text', () => {
    const e = broken((d) => (button(d, 'set-h').text = 'Turn the screw marked H counterclockwise a quarter turn.'));
    expect(e).toHaveLength(1);
    expect(e[0]).toContain(`${PART_JOB} step set-h: The text of button "out" says counterclockwise; too-far-out-at-smallest needs h_screw turned clockwise`);
  });

  it('swapped in a caption', () => {
    expect(broken((d) => (button(d, 'set-h', 1).solution[0].caption = 'Turn it clockwise'))[0]).toContain('caption');
  });

  it('swapped in an animation', () => {
    expect(broken((d) => (step(d, 'turn-b').animation.direction = 'counterclockwise'))[0]).toContain('animation');
  });

  it('swapped everywhere at once, so only the fault tells', () => {
    const e = broken((d) => {
      const b = button(d, 'set-barrel');
      b.text = b.text.replace('counterclockwise', 'clockwise');
      b.solution[0].direction = 'clockwise';
      b.solution[0].caption = 'Turn it clockwise';
    });
    expect(e).toHaveLength(3);
  });

  it('a text without a direction, or with both', () => {
    expect(broken((d) => (button(d, 'set-h').text = 'Turn the screw marked H a quarter turn.'))[0]).toContain('names no direction');
    box.dispose();
    expect(broken((d) => (button(d, 'set-h').text += ' Worse? Turn it counterclockwise.'))[0]).toContain('names both directions');
  });

  it('the animation turns another control, or another name of the same one', () => {
    expect(broken((d) => (button(d, 'set-h').solution[0].target = 'l_screw'))[0]).toContain('turns l_screw');
    box.dispose();
    expect(broken((d) => (button(d, 'set-barrel').solution[0].target = 'rear_barrel'))[0]).toContain('turns rear_barrel');
  });

  it('a text that does not name the control, or the side to look from', () => {
    expect(broken((d) => (button(d, 'set-h').text = 'Turn the screw marked L clockwise.'))[0]).toContain('"marked H"');
    box.dispose();
    expect(broken((d) => (button(d, 'set-barrel').text = 'Turn the ring counterclockwise.'))[0]).toContain('"from the side where the cable goes in"');
  });

  it('a turn without a fault, and a fault nobody knows', () => {
    const e = broken((d) => delete button(d, 'set-h').fixes);
    expect(e.join('\n')).toContain('fixes');
    box.dispose();
    expect(broken((d) => (button(d, 'set-h').fixes = 'too-far-out'))[0]).toContain('"too-far-out" is not a fault');
  });

  it('a direction word anywhere else on a card, in every spelling', () => {
    for (const [field, text] of [['how', 'Clockwise moves it in.'], ['why', 'Anti-clockwise loosens it.'], ['title', 'Turn it counter clockwise']]) {
      expect(broken((d) => (step(d, 'last-look')[field] = text))[0]).toContain(`last-look: The ${field} says`);
      box.dispose();
    }
    expect(broken((d) => (button(d, 'last-look').label = 'It turns clockwise'))[0]).toContain('last-look');
  });

  it('a clip that turns a control, named without a direction', () => {
    expect(broken((d) => (step(d, 'last-look').animation = { clip: 'b-gap-adjust', caption: 'Look' }))[0]).toContain('b-gap-adjust');
  });

  it('a shared card of the job is held to it too', () => {
    box = partBox((d) => d.flow.work.unshift('clamp-in-stand')).edit('content/steps/holding.yaml', (d) => (step(d, 'clamp-in-stand').how = 'Turn the lever clockwise.'));
    const r = box.run();
    expect(errorsOf(r, 'turn-direction').map((e) => e.id), show(r)).toEqual(['step clamp-in-stand']);
  });

  it('a fault listed twice in the table', () => {
    box = partBox().edit('content/controls.yaml', (d) => (d.controls[1].clockwise['gap-too-big'] = 'x'));
    const r = box.run();
    expect(errorsOf(r, 'control-table').map((e) => e.id), show(r)).toEqual(['control b_screw']);
  });
});
