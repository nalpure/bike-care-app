// The review files per flow (reviews/flows/<id>.md), the sheet of what no flow shows (reviews/sheet.md),
// their units, the short card links in them, and the variants the dev bundle carries for the review grid.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Content } from '../../core/content.js';
import { Journey } from '../../core/journey.js';
import { decodeCardLink } from '../../core/link.js';
import { walkToCard } from '../../core/walk.js';
import { runCheck } from '../lib/run.js';
import { REPO, Sandbox, show } from './helpers.js';

let box: Sandbox | undefined;
afterEach(() => {
  box?.dispose();
  box = undefined;
});

const dev = runCheck(REPO, { write: false, dev: true });
const plain = runCheck(REPO, { write: false });
const FLOWS = ['adjust-rear-shifting', 'gears-shift-badly', 'routine-check'];

describe('flow files and the sheet', () => {
  it('the check writes one file per tutorial, diagnosis and routine check, and the sheet; no cards.md or trees/', () => {
    expect(show(plain)).toBe('');
    const files = [...plain.outputs!.files.keys()];
    for (const id of FLOWS) expect(files).toContain(`reviews/flows/${id}.md`);
    expect(files).toContain('reviews/sheet.md');
    expect(files).toContain('reviews/index.md');
    expect(files.filter((f) => f.startsWith('reviews/trees/') || f === 'reviews/cards.md')).toEqual([]);
  });

  it('a state unit in the sheet says what the 3D view does while it is set', () => {
    const md = plain.outputs!.files.get('reviews/sheet.md')!;
    const at = md.indexOf('### State: bike_in_stand');
    expect(at).toBeGreaterThan(0);
    expect(md.slice(at, md.indexOf('\n### ', at + 1))).toContain('3D: held in a work stand');
    const up = md.indexOf('### State: bike_upside_down');
    expect(md.slice(up, md.indexOf('\n### ', up + 1))).toContain('3D: turned upside down');
  });

  it('a card in its flow file: full text, buttons, 3D line, who reaches it and its link', () => {
    const md = plain.outputs!.files.get('reviews/flows/adjust-rear-shifting.md')!;
    const at = md.indexOf('`check-b-gap`');
    expect(at).toBeGreaterThan(0);
    const block = md.slice(at, md.indexOf('\n#', at));
    expect(block).toContain('Keep the chain on the largest sprocket.');
    expect(block).toContain('**The wheel touches the sprocket, or almost** <sub>`touching`</sub>');
    expect(block).toContain('**A big gap, and shifting here was slow** <sub>`wide-gap`</sub>');
    expect(block).toContain('3D: focus upper_pulley');
    expect(block).toMatch(/Reached by: .*`road-bike-stand\/chain-falls-off-on-test-ride`/);
    expect(block).toContain('http://localhost:5173/?dev#card=adjust-rear-shifting/check-b-gap@');
    // a later appearance (the other way) names the card, without its text again
    expect(md.split('Keep the chain on the largest sprocket.')).toHaveLength(2);
  });

  it('every card and check shows its help texts (why, how), and a check that needs riding says so', () => {
    for (const id of FLOWS) {
      const md = plain.outputs!.files.get(`reviews/flows/${id}.md`)!;
      const cards = md.split('\n### ').slice(1).filter((b) => /<sub>(action|check|safety check|inspection) · /.test(b));
      expect(cards.length, id).toBeGreaterThan(0);
      for (const b of cards) {
        expect(b, `${id}: ${b.split('\n')[0]}`).toMatch(/^> \*\*Why:\*\* \S/m);
        expect(b, `${id}: ${b.split('\n')[0]}`).toMatch(/^> \*\*How:\*\* \S/m);
      }
    }
    const diag = plain.outputs!.files.get('reviews/flows/gears-shift-badly.md')!;
    const ride = diag.slice(diag.indexOf('`shift-test-ride`'));
    expect(ride.slice(0, ride.indexOf('\n### '))).toContain('<sub>Needs riding.</sub>');
    const look = diag.slice(diag.indexOf('`derailleur-alignment`'));
    expect(look.slice(0, look.indexOf('\n### '))).not.toContain('Needs riding');
  });

  it("a diagnosis's all-fine ending shows its text, its to-do and its urgency", () => {
    const md = plain.outputs!.files.get('reviews/flows/gears-shift-badly.md')!;
    const end = md.slice(md.indexOf('## All fine'));
    expect(end.length).toBeLessThan(md.length);
    expect(end).toMatch(/^## All fine\n\n\S.+\n\n→ to-do \*\*Have the rear gears checked\*\* \((soon|do_not_ride)\)/);
  });

  it('the flow file lists the questions it asks with their answers, and its run choice', () => {
    const md = plain.outputs!.files.get('reviews/flows/adjust-rear-shifting.md')!;
    expect(md).toContain('`drive.barrel_adjuster`');
    expect(md).toContain('How will you hold the bike while you work?');
    expect(md).toContain('On its wheels, and test with short rides');
  });

  it('every card link in every flow file resolves: the walk lands on that card', () => {
    const content = new Content(JSON.parse(dev.bundle!));
    let links = 0;
    for (const [rel, md] of dev.outputs!.files) {
      if (!rel.startsWith('reviews/flows/')) continue;
      for (const m of md.matchAll(/\(http:\/\/localhost:5173\/\?dev(#card=[^)\s]+)\)/g)) {
        links++;
        const link = decodeCardLink(m[1])!;
        expect(link, m[1]).not.toBeNull();
        const rec = walkToCard(content, content.bundle.variants![link.flow], link.variant, link.card, link.via);
        expect(rec, m[1]).not.toBeNull();
        const { journey, error } = Journey.replay(content, rec!);
        expect(error, m[1]).toBeUndefined();
        const s = journey.screen();
        expect(s.kind === 'card' ? s.card.id : s.kind, m[1]).toBe(link.card);
      }
    }
    expect(links).toBeGreaterThan(20);
  });

  it('the flow hash covers the flow, not who reaches a card or the links', () => {
    box = new Sandbox();
    const before = box.run();
    box.edit('profiles/road-bike-stand.yaml', (d) => (d.profile.journeys[0].id = 'renamed-journey'));
    const after = box.run();
    expect(show(after)).toBe('');
    const unit = (r: typeof before, id: string) => r.review.find((s) => s.unit.id === id)!.unit;
    const id = 'flow:tutorial:adjust-rear-shifting';
    expect(unit(after, id).hash).toBe(unit(before, id).hash);
    const file = (r: typeof before) => r.outputs!.files.get('reviews/flows/adjust-rear-shifting.md')!;
    expect(file(after)).not.toBe(file(before));
    expect(file(after)).toContain('`road-bike-stand/renamed-journey`');
  });

  it('units: one per flow and journey, the sheet for what no flow shows; both roles on flows', () => {
    const ids = plain.review.map((s) => s.unit.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const want of ['flow:tutorial:adjust-rear-shifting', 'flow:diagnosis:gears-shift-badly', 'flow:check:routine-check', 'sheet:fact-group:drive', 'sheet:job:chain-care', 'sheet:state:bike_in_stand', 'sheet:tool:bike-stand', 'sheet:tool-set:derailleur-screw-tool', 'sheet:node:rear_derailleur', 'journey:road-bike-stand/chain-falls-off-on-test-ride']) {
      expect(ids).toContain(want);
    }
    expect(ids.filter((x) => x.startsWith('card:') || x.startsWith('tree:'))).toEqual([]);
    for (const s of plain.review.filter((x) => x.unit.id.startsWith('flow:') || x.unit.id.startsWith('sheet:'))) expect(s.unit.roles, s.unit.id).toEqual(['mechanic', 'agent']);
    const index = plain.outputs!.files.get('reviews/index.md')!;
    expect(index).toContain('`flow:tutorial:adjust-rear-shifting`');
    expect(index).toContain('[flows/adjust-rear-shifting.md](flows/adjust-rear-shifting.md)');
  });

  it('npm run review signs a flow unit', () => {
    box = new Sandbox();
    mkdirSync(join(box.root, 'reviews'));
    const tsx = join(REPO, 'node_modules/tsx/dist/cli.mjs');
    const out = execFileSync(process.execPath, [tsx, join(REPO, 'tools/review.ts'), 'sign', 'flow:tutorial:*', '--role', 'agent', '--by', 'test-run', '--root', box.root], { encoding: 'utf8' });
    expect(out).toContain('Signed 1 unit(s) as read for agent.');
    expect(readFileSync(join(box.root, 'reviews/ledger.yaml'), 'utf8')).toContain('unit: "flow:tutorial:adjust-rear-shifting"');
    const s = box.run().review.find((x) => x.unit.id === 'flow:tutorial:adjust-rear-shifting')!;
    expect(s.byRole.agent.status).toBe('read');
    expect(s.byRole.mechanic.status).toBe('unreviewed');
  });
});

describe('the variants of the review grid', () => {
  it('only the dev bundle has them, and the content hash is the same without', () => {
    const d = JSON.parse(dev.bundle!);
    const p = JSON.parse(plain.bundle!);
    expect(p.variants).toBeUndefined();
    expect(d.content_hash).toBe(p.content_hash);
    expect(Object.keys(d.variants).sort()).toEqual([...FLOWS].sort());
  });

  it('each flow: every test bike it covers, in every holding option, with facts, answers and tools', () => {
    const v = JSON.parse(dev.bundle!).variants;
    expect(v['adjust-rear-shifting'].start).toEqual({ tutorial: 'adjust-rear-shifting' });
    const ids = v['adjust-rear-shifting'].variants.map((x: any) => x.id);
    for (const hold of ['stand', 'hang', 'upside_down', 'ground']) {
      expect(ids).toContain(`road-bike-stand/${hold}`);
      expect(ids).toContain(`city-derailleur-no-stand/${hold}`);
    }
    // the hub gear bike is not covered by the shifting content
    expect(ids.some((x: string) => x.startsWith('e-trekking-hub-gear'))).toBe(false);
    const road = v['adjust-rear-shifting'].variants.find((x: any) => x.id === 'road-bike-stand/stand');
    expect(road).toMatchObject({ profile: 'road-bike-stand', tools: ['bike-stand'], choices: { hold_bike: 'stand' }, answers: { 'drive.barrel_adjuster': 'derailleur' } });
    expect(road.facts['drive.gear_type']).toBe('derailleur');
    expect(v['gears-shift-badly'].variants.map((x: any) => x.id)).toContain('unknown-bike');
    expect(v['routine-check'].variants.map((x: any) => x.id)).toContain('road-bike-stand');
  });
});
