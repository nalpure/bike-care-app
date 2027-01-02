// The parts a tutorial is admitted by: families, manuals and the derailleurs that name them, as the check reads them.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { knownBike } from '../../core/known.js';
import { errorsOf, REPO, Sandbox, show } from './helpers.js';

describe('families of parts', () => {
  let box: Sandbox;
  afterEach(() => box?.dispose());

  it('a family and a manual that do not exist', () => {
    const of = (d: any, id: string) => d.components.find((x: any) => x.id === id);
    box = new Sandbox()
      .edit('content/derailleurs/sram.yaml', (d) => {
        of(d, 'sram-rd-nx-1-b1').family = 'sram-egale';
        of(d, 'sram-rd-sx-1-b1').manual = 'no-manual';
      })
      .edit('content/families.yaml', (d) => (d.families.find((f: any) => f.confused_with).confused_with[0].family = 'nobody'));
    const r = box.run();
    expect(errorsOf(r, 'part-refs').map((e) => e.id).sort(), show(r)).toEqual(['component sram-rd-nx-1-b1', 'component sram-rd-sx-1-b1', 'family shimano-switch']);
  });

  it("a part's bike knows the family's facts and its one sprocket count", () => {
    const data = {
      systems: [{ parts: [{ fact: 'drive.rd' }] }],
      components: [{ id: 'x1', slot: 'drive.rd', name: 'Velmar X1', family: 'x', sprockets: [12] }, { id: 'x2', slot: 'drive.rd', name: 'Velmar X2', family: 'x', sprockets: [6, 7] }],
      families: [{ id: 'x', name: 'X', facts: { 'drive.shifting': 'mechanical' }, drawing: { body: 'slim', cable: 'front', mount: 'hanger' } }],
    };
    expect(knownBike(data, { facts: { 'drive.rd': 'Velmar X1' } }).values).toEqual({ 'drive.rd': 'Velmar X1', 'drive.shifting': 'mechanical', 'drive.rear_speeds': 12 });
    expect(knownBike(data, { facts: { 'drive.rd': 'velmar x2' } }).values).toEqual({ 'drive.rd': 'velmar x2', 'drive.shifting': 'mechanical' });
  });
});

describe('the real rear derailleurs', () => {
  const yaml = (rel: string) => YAML.parse(readFileSync(join(REPO, 'content', rel), 'utf8'));
  const parts: any[] = ['shimano', 'sram', 'microshift', 'other-makers'].flatMap((f) => yaml(`derailleurs/${f}.yaml`).components);
  const coded = parts.filter((p) => p.codes);
  const manuals = new Map<string, any>(yaml('manuals.yaml').manuals.map((m: any) => [m.id, m]));
  const covered = new Set(yaml('coverage/adjust-rear-gears.yaml').coverage.filter((x: any) => !x.not_covered).map((x: any) => x.family));
  /** the families of a maker's code */
  const familyOf = (brand: string, code: string) => coded.filter((p) => p.brand === brand && p.codes.includes(code)).map((p) => p.family).sort();

  it('are in these families, in these numbers', () => {
    const n: Record<string, number> = {};
    for (const p of parts) n[p.family ?? 'none'] = (n[p.family ?? 'none'] ?? 0) + 1;
    expect(n).toEqual({
      'shimano-plain': 93, 'shimano-switch': 30, sram: 44, microshift: 23,
      'shimano-reverse': 5, 'sram-transmission': 2, electronic: 24, campagnolo: 3, 'spring-unknown': 8, 'not-compared': 45,
      none: 2, // the two vague names, known only as the parts of a bike
    });
    expect([...covered].sort()).toEqual(['microshift', 'shimano-plain', 'shimano-switch', 'sram']);
  });

  it('no code stands twice, but for the four SRAM parts that only the count tells apart and two codes of two makers', () => {
    const seen = new Map<string, string[]>();
    for (const p of coded) for (const c of p.codes) seen.set(c, [...(seen.get(c) ?? []), p.brand]);
    expect(Object.fromEntries([...seen].filter(([, b]) => b.length > 1).map(([c, b]) => [c, b.sort().join(', ')]))).toEqual({
      'RD-X5-A1': 'SRAM, SRAM', 'RD-X7-A1': 'SRAM, SRAM', 'RD-X9-A1': 'SRAM, SRAM', 'RD-X0-A1': 'SRAM, SRAM',
      'RD-M6000': 'Shimano, Tektro', 'RD-T6000': 'Shimano, Tektro',
    });
    // and the count does tell them apart
    for (const c of ['RD-X5-A1', 'RD-X7-A1', 'RD-X9-A1', 'RD-X0-A1']) {
      const counts = coded.filter((p) => p.codes.includes(c)).flatMap((p) => p.sprockets);
      expect(new Set(counts).size, c).toBe(counts.length);
    }
  });

  it('every covered one names its manual and a chapter of it; only SRAM Apex is without a chapter', () => {
    const without: string[] = [];
    for (const p of parts.filter((x) => covered.has(x.family))) {
      expect(manuals.has(p.manual), p.id).toBe(true);
      if (!p.chapter) without.push(p.id);
    }
    for (const p of parts.filter((x) => x.chapter)) expect(manuals.get(p.manual).chapters.map((c: any) => c.id), p.id).toContain(p.chapter);
    expect(without).toEqual(['sram-rd-apx-a1']);
  });

  it('a manual stands once, every one is used, and chapters do not overlap', () => {
    const urls = [...manuals.values()].map((m) => m.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const m of manuals.values()) {
      expect(parts.some((p) => p.manual === m.id), m.id).toBe(true);
      if (m.chapters.length > 1) for (const c of m.chapters) expect(c.title, `${m.id} ${c.id}`).toBeTruthy();
      m.chapters.forEach((c: any, i: number) => {
        if (c.first) expect(c.first, `${m.id} ${c.id}`).toBeLessThanOrEqual(c.last);
        if (i && c.first) expect(c.first, `${m.id} ${c.id}`).toBeGreaterThan(m.chapters[i - 1].last);
      });
    }
  });

  it.each([
    ['Shimano', 'RD-TY300', 'shimano-plain'], ['Shimano', 'RD-M310', 'shimano-plain'], ['Shimano', 'RD-M3020', 'shimano-plain'], ['Shimano', 'RD-R7000', 'shimano-plain'], ['Shimano', 'RD-U4000', 'shimano-plain'], ['Shimano', 'RD-M7200', 'shimano-plain'],
    ['Shimano', 'RD-M6100', 'shimano-switch'], ['Shimano', 'RD-M8000', 'shimano-switch'], ['Shimano', 'RD-RX400', 'shimano-switch'], ['Shimano', 'RD-U6000', 'shimano-switch'],
    ['SRAM', 'RD-SX-1-A1', 'sram'], ['SRAM', 'RD-X3-A1', 'sram'], ['SRAM', 'RD-FRC-1-A2', 'sram'],
    ['microSHIFT', 'RD-M21L', 'microshift'], ['microSHIFT', 'RD-M6205AM', 'microshift'],
    // outside: a reversed spring, no screws, a battery, a manual nobody read
    ['Shimano', 'RD-M530', 'shimano-reverse'], ['Shimano', 'RD-M770', 'shimano-reverse'], ['Shimano', 'RD-T300', 'shimano-reverse'],
    ['SRAM', 'RD-90-A1', 'sram-transmission'], ['SRAM', 'RD-GX-1E-A1', 'electronic'], ['Shimano', 'RD-R7150', 'electronic'],
    ['Shimano', 'RD-3400', 'not-compared'], ['Shimano', 'RD-4600', 'not-compared'], ['Shimano', 'RD-T400', 'not-compared'], ['SRAM', 'RD-XX-A1', 'not-compared'], ['L-Twoo', 'RD-A701-L', 'not-compared'],
    ['Tektro', 'RD-M6000', 'spring-unknown'], ['Campagnolo', 'RD21-EK13', 'campagnolo'],
  ])('%s %s is %s', (brand, code, family) => expect(familyOf(brand, code)).toEqual([family]));

  it('a name fits a line on a phone and is not used twice', () => {
    for (const p of parts) expect(p.name.length, p.name).toBeLessThanOrEqual(36);
    expect(new Set(parts.map((p) => p.name)).size).toBe(parts.length);
  });
});
