// What keeps a part out of a guide nobody compared with its manual: the verdicts per chapter and card, the facts and look
// points of a covered family, and the old version of a guide. Each test breaks one thing on purpose.

import { afterEach, describe, expect, it } from 'vitest';
import { errorsOf, type Sandbox, show, step } from './helpers.js';
import { coveredBox, PART_JOB, partBox } from './part-job.js';

let box: Sandbox;
afterEach(() => box?.dispose());

/** The messages of one rule's errors; fails when there are none. */
const errors = (b: Sandbox, rule: string): string[] => {
  box = b;
  const r = b.run();
  const e = errorsOf(r, rule);
  expect(e.length, `no error of rule ${rule}. All errors:\n${show(r)}`).toBeGreaterThan(0);
  return e.map((x) => `${x.id}: ${x.message}`);
};
const warnings = (b: Sandbox, rule: string): string[] => {
  box = b;
  const r = b.run();
  expect(errorsOf(r), show(r)).toEqual([]);
  return r.issues.warnings.filter((w) => w.rule === rule && w.id.includes('test-turns')).map((w) => w.message);
};
/** The day the app shows for the family, read from the bundle. */
const checkedOn = () => JSON.parse(box.run().bundle!).coverage.find((x: any) => x.job === 'test-turns').families[0].checked;

describe('a family is covered only by cards compared with its manuals', () => {
  it('every chapter compared: no complaint, and the family is checked since the oldest comparison', () => {
    expect(warnings(coveredBox(), 'coverage-matrix')).toEqual([]);
    expect(checkedOn()).toBe('2027-01-02');
  });

  it('no verdict at all yet: one warning, and the family is not checked', () => {
    expect(warnings(coveredBox((c) => (c.chapters = [])), 'coverage-matrix')).toHaveLength(1);
    expect(checkedOn()).toBeUndefined();
  });

  it('a card without a verdict in one chapter', () => {
    const e = errors(coveredBox((c) => delete c.chapters[1].cards['turn-b']), 'coverage-matrix');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatch(/velmar-pdf, road.*turn-b \(text: [0-9a-f]{4}\)/);
  });

  it('a chapter a covered part points at, without an entry', () => {
    expect(errors(coveredBox((c) => c.chapters.pop()), 'coverage-matrix')[0]).toMatch(/velmar-web, all.*RD-V3/);
  });

  it('a covered part without a manual', () => {
    const b = coveredBox().edit('content/components.yaml', (d) => {
      const p = d.components.find((x: any) => x.id === 'velmar-v3');
      delete p.manual;
      delete p.chapter;
    });
    expect(errors(b, 'coverage-matrix')[0]).toContain('RD-V3');
  });

  it('a part whose chapter we cannot tell: a warning, and the family is not checked', () => {
    const b = coveredBox().edit('content/components.yaml', (d) => delete d.components.find((x: any) => x.id === 'velmar-v2').chapter);
    expect(warnings(b, 'coverage-matrix').join()).toContain('RD-V2');
    expect(checkedOn()).toBeUndefined();
  });

  it('a silent chapter needs what the step rests on instead', () => {
    const silent = (c: any) => {
      delete c.chapters[0].cards['last-look'];
      c.chapters[0].silent = ['last-look'];
    };
    expect(errors(coveredBox(silent), 'coverage-matrix')[0]).toContain('not_described');
    box.dispose();
    const mark = (c: any) => c.chapters[1].cards['last-look'].text;
    expect(warnings(coveredBox((c) => { silent(c); c.not_described = { 'last-look': { rests_on: 'Two guides', text: mark(c) } }; }), 'coverage-matrix')).toEqual([]);
  });

  it('a card whose text changed after the comparison: a warning, and the family is not checked any more', () => {
    const b = coveredBox().edit(PART_JOB, (d) => (step(d, 'last-look').text = 'All is tight and clean.'));
    const w = warnings(b, 'verdict-stale');
    expect(w).toHaveLength(3);
    expect(w[0]).toMatch(/last-look.*text: [0-9a-f]{4}/);
    expect(checkedOn()).toBeUndefined();
  });

  it('a changed camera or picture makes no verdict stale', () => {
    const b = coveredBox().edit(PART_JOB, (d) => (step(d, 'last-look').view = 'drive_side'));
    expect(warnings(b, 'verdict-stale')).toEqual([]);
  });

  it('a page outside its chapter, and a page number in a web manual', () => {
    expect(errors(coveredBox((c) => (c.chapters[0].cards['set-h'].page = 20)), 'manual-page')[0]).toContain('pages 10 to 12');
    box.dispose();
    expect(errors(coveredBox((c) => (c.chapters[2].cards['set-h'].page = 3)), 'manual-page')[0]).toContain('heading');
  });

  it('pages by code name every covered part of the chapter, and only those', () => {
    const by = (codes: string[]) => (c: any) => {
      const x = c.chapters[0].cards['set-h'];
      delete x.page;
      x.by_code = [{ codes, page: 11, find: 'RD-V1' }];
    };
    expect(warnings(coveredBox(by(['RD-V1'])), 'coverage-matrix')).toEqual([]);
    box.dispose();
    const e = errors(coveredBox(by(['RD-V2'])), 'manual-page');
    expect(e.join('\n')).toMatch(/RD-V2[\s\S]*RD-V1/);
  });

  it('a manual, a chapter and a card that do not exist, and a chapter entered twice', () => {
    const e = errors(coveredBox((c) => {
      c.chapters[0].manual = 'velmar-pfd';
      c.chapters[1].chapter = 'raod';
      c.chapters[2].cards['set-x'] = { page: 'x', text: '0000' };
      c.chapters.push(c.chapters[2]);
    }), 'part-refs').join('\n');
    for (const x of ['velmar-pfd', 'raod', 'set-x', 'twice']) expect(e).toContain(x);
  });

  it("a derailleur's chapter that its manual does not have", () => {
    const b = coveredBox().edit('content/components.yaml', (d) => (d.components.find((x: any) => x.id === 'velmar-v1').chapter = 'sea'));
    expect(errors(b, 'part-refs')[0]).toContain('component velmar-v1');
  });

  it('a card only an answer leads to needs a verdict too, unless it is not for this family', () => {
    const detour = (when?: object) => (j: any) => {
      step(j, 'set-h').buttons[0].go = ['side-card', 'here'];
      j.cards.push({ id: 'side-card', kind: 'action', title: 'Aside', text: 'Look aside.', why: 'The reason.', how: 'More.', minutes: 1, ...when });
    };
    expect(errors(coveredBox(() => {}, detour()), 'coverage-matrix')[0]).toContain('side-card (text:');
    box.dispose();
    expect(warnings(coveredBox(() => {}, detour({ when: { 'drive.shifting': ['electronic'] }, if_unknown: 'skip' })), 'coverage-matrix')).toEqual([]);
    box.dispose();
    expect(errors(coveredBox(() => {}, detour({ when: { 'drive.clutch_switch': [true] }, if_unknown: 'skip' })), 'family-facts')[0]).toContain('drive.clutch_switch');
  });

  it('a family not covered needs no verdict', () => {
    expect(warnings(coveredBox((c) => { c.coverage[0].not_covered = 'Not yet.'; c.chapters = []; }), 'coverage-matrix')).toEqual([]);
  });
});

describe('a covered family can be told and planned for', () => {
  it('sets every fact its cards read that the app never asks', () => {
    const b = coveredBox((c) => (c.chapters = []), (j) => Object.assign(step(j, 'turn-b'), { when: { 'drive.clutch_switch': [true] }, if_unknown: 'skip' }));
    expect(errors(b, 'family-facts')[0]).toMatch(/velmar.*drive\.clutch_switch/);
  });

  it('is a bike the job covers', () => {
    const b = coveredBox(() => {}, (j) => (j.job.covers = { when: { 'drive.shifting': ['electronic'] }, not_covered: [{ when: { 'drive.shifting': ['mechanical', 'unknown'] }, text: 'No.' }] }));
    expect(errors(b, 'family-facts').join()).toContain('velmar');
  });

  it('has look points', () => {
    const b = coveredBox().edit('content/families.yaml', (d) => delete d.families.find((f: any) => f.id === 'velmar').look);
    expect(errors(b, 'family-look')[0]).toContain('velmar');
  });

  it('does not look like another family', () => {
    const b = coveredBox().edit('content/families.yaml', (d) => {
      const f = d.families.find((x: any) => x.id === 'velmar');
      d.families.push({ ...f, id: 'velmar-old', name: 'Velmar old', look: [...f.look].reverse() });
    });
    expect(errors(b, 'family-twin')[0]).toMatch(/velmar.*velmar-old/);
  });

  it('a word on the wall that no part carries', () => {
    const b = partBox().edit('content/families.yaml', (d) => (d.wall[0] = 'Velmarix'));
    expect(errors(b, 'wall-word')[0]).toContain('Velmarix');
  });
});

describe('the old version of a guide', () => {
  const OLD = 'adjust-rear-shifting';
  it('nothing leads to it: no diagnosis, no routine check', () => {
    const b = partBox()
      .edit('content/diagnoses/gears-shift-badly.yaml', (d) => (d.diagnosis.all_fine.leads_to.job = OLD))
      .edit('content/checks/routine.yaml', (d) => (Object.values<any>(d.check.inspections[0].leads_to)[0].job = OLD));
    const e = errors(b, 'old-version');
    expect(e).toHaveLength(2);
    for (const x of e) expect(x).toContain('adjust-rear-gears');
  });

  it('it is replaced by a guide that is not old itself', () => {
    const b = partBox().edit('content/jobs/adjust-rear-gears.yaml', (d) => (d.job.old_version_of = OLD));
    expect(errors(b, 'old-version').length).toBeGreaterThan(0);
  });
});
