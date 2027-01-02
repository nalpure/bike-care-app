// What the finder makes of a scrap (core/find-part.ts): a made-up list with the traps of the real one, then every real
// derailleur. A row: what was typed or tapped -> the answer.

import { describe, expect, it } from 'vitest';
import { findPart, textOf, type Coverage, type Evidence, type PartData } from '../../core/find-part.js';
import type { ComponentEntry } from '../../core/known.js';
import { Content } from '../../core/content.js';
import { runCheck } from '../lib/run.js';
import { REPO } from './helpers.js';

const RD = 'drive.rear_derailleur_model';
const part = (id: string, brand: string, words: string, codes: string, sprockets: number[], family?: string): ComponentEntry =>
  ({ id, slot: RD, name: `${brand} ${words} ${codes}`, brand, words: [words], codes: codes.split(' '), ...(sprockets.length ? { sprockets } : {}), family });
const fam = (id: string, shifting = 'mechanical', more: object = {}) => ({ id, name: id, facts: { 'drive.shifting': shifting }, drawing: { body: 'slim', cable: 'front', mount: 'hanger' }, ...more });

const PARTS = [
  part('m6100', 'Shimano', 'Deore', 'RD-M6100', [12], 'marks'),
  part('m8100', 'Shimano', 'Deore XT', 'RD-M8100', [12], 'marks'),
  part('m530', 'Shimano', 'Deore', 'RD-M530', [9], 'reverse'),
  part('m591', 'Shimano', 'Deore', 'RD-M591', [9], 'barrel'),
  part('m2000', 'Shimano', 'Altus', 'RD-M2000', [9], 'barrel'),
  part('ty300', 'Shimano', 'Tourney', 'RD-TY300', [6, 7], 'tourney'),
  part('m8150', 'Shimano', 'Deore XT Di2', 'RD-M8150', [], 'battery'),
  part('sx', 'SRAM', 'SX Eagle', 'RD-SX-1-A1 RD-SX-1-B1', [12], 'eagle'),
  part('gx', 'SRAM', 'GX Eagle', 'RD-GX-1-B1', [12], 'eagle'),
  part('gx11', 'SRAM', 'GX', 'RD-GX-1-A1', [11], 'one-by'),
  part('gx-axs', 'SRAM', 'GX Eagle AXS', 'RD-GX-1E-A1', [12], 'battery'),
  part('90', 'SRAM', 'Eagle 90', 'RD-90-A1', [12], 'axle'),
  part('x5-9', 'SRAM', 'X5', 'RD-X5-A1', [7, 8, 9], 'one-to-one'),
  part('x5-10', 'SRAM', 'X5', 'RD-X5-A1', [10], 'exact'),
  part('105', 'Shimano', '105', 'RD-R7000', [11]),
];
const DATA: PartData = {
  slot: RD, parts: PARTS, all: [...PARTS, { id: 'vague', slot: RD, name: 'Shimano Altus 9-speed' }],
  families: [
    fam('marks'), fam('reverse'), fam('barrel'), fam('tourney'), fam('battery', 'electronic'), fam('one-by'), fam('axle'), fam('one-to-one'), fam('exact'),
    fam('eagle', 'mechanical', { confused_with: [{ family: 'axle', at: 'mount', ask: 'What does it hang on?', mine: 'Metal piece', other: 'Axle' }] }),
  ],
  kinds: [
    { id: 'shifter', title: 'That is your shifter', prefixes: ['SL', 'ST'], words: ['shifter'] },
    { id: 'sprockets', title: 'Those are your sprockets', prefixes: ['CS'], teeth: true },
    { id: 'front', title: 'That is your front derailleur', prefixes: ['FD'] },
    { id: 'hub', title: 'That is a hub gear', words: ['Nexus', 'Alfine'], not_covered: 'Hub gears are not covered yet.' },
  ],
  complete: [],
  models: [
    { id: 'allez', brand: 'Specialized', model: 'Allez', version: 'Elite', years: [2020], components: { [RD]: 'vague' } },
    { id: 'epic', brand: 'Specialized', model: 'Epic', years: [2025], components: {} },
  ],
};
const COVER: Coverage = [
  ...['marks', 'barrel', 'tourney', 'eagle', 'one-to-one', 'exact'].map((family) => ({ family })),
  { family: 'battery', not_covered: 'It shifts with a battery.' },
  { family: 'axle', not_covered: 'It has no screws.' },
];
/** the answer in a few words: the kind and what it carries */
const say = (ev: Evidence | string, data = DATA): string => {
  const a = findPart(data, COVER, typeof ev === 'string' ? { text: ev } : ev);
  switch (a.kind) {
    case 'fits': return `fits ${a.family}${a.sure ? '' : ' (not sure)'}`;
    case 'ask': return `ask ${a.what}: ${a.options.join(', ')}`;
    case 'typing': case 'near': return `${a.kind} ${a.codes.join(', ')}`;
    case 'bike': return `bike ${a.models.join(', ')}`;
    case 'clash': return `clash ${a.counts.join(', ')}`;
    case 'wrong': return `wrong: ${a.is}${a.tryWord ? `, try ${a.tryWord}` : ''}`;
    case 'not-covered': return `not covered: ${a.why}`;
    default: return a.kind;
  }
};

describe('finding a part from scraps', () => {
  const rows: Array<[Evidence | string, string]> = [
    [{}, 'start'],
    ['sx eagle', 'fits eagle'],
    ['SX EAGEL', 'fits eagle'],
    ['gx eagle', 'ask shifting: mechanical, electronic'],
    [{ word: 'GX' }, 'ask shifting: mechanical, electronic'],
    [{ word: 'GX', shifting: 'mechanical' }, 'ask count: 11, 12'],
    [{ word: 'GX', shifting: 'mechanical', count: 12 }, 'fits eagle'],
    [{ word: 'GX', shifting: 'electronic' }, 'not covered: It shifts with a battery.'],
    ['RD-X5-A1', 'ask count: 7, 8, 9, 10'],
    [{ text: 'RD-X5-A1', count: 9 }, 'fits one-to-one'],
    [{ text: 'RD-X5-A1', count: 10 }, 'fits exact'],
    ['shimno doere', 'ask shifting: mechanical, electronic'],
    ['m6100', 'fits marks'],
    ['RD M61OO-SGS', 'fits marks'],
    ['rd-m6100 gs', 'fits marks'],
    [{ text: 'deore', count: 9, shifting: 'mechanical' }, 'ask code: RD-M530, RD-M591'],
    ['m6110', 'near RD-M6100'],
    ['m61', 'typing RD-M6100'],
    ['Shimano 21 speed', 'ask shifting: mechanical, electronic'],
    ['3x7 shimano cable', 'ask word: Tourney'],
    ['SL-M6100', 'wrong: That is your shifter, try Deore'],
    ['CS-HG400', 'wrong: Those are your sprockets'],
    ['11-51', 'wrong: Those are your sprockets'],
    ['FD-M6000', 'wrong: That is your front derailleur'],
    ['Nexus 8', 'not covered: Hub gears are not covered yet.'],
    ['Alfine', 'not covered: Hub gears are not covered yet.'],
    ['Di2', 'not covered: It shifts with a battery.'],
    ['Eagle 90', 'not covered: It has no screws.'],
    ['105', 'not covered: '],
    ['specialized allez', 'bike allez'],
    [{ model: 'allez' }, 'fits barrel'],
    [{ text: 'altus', count: 12 }, 'clash 9'],
    ['altus 12', 'clash 9'],
    ['xyzzy', 'unknown'],
    [{ text: 'SRAM', count: 12, shifting: 'mechanical', word: 'Eagle' }, 'ask compare: axle, eagle'],
    [{ word: 'Eagle', shifting: 'mechanical', look: 'eagle' }, 'fits eagle'],
    [{ part: 'gx' }, 'fits eagle'],
  ];
  for (const [ev, want] of rows) it(`${typeof ev === 'string' ? ev : JSON.stringify(ev)} -> ${want}`, () => expect(say(ev)).toBe(want));

  it('a token with a digit it could not read never fits', () => {
    expect(say('deore di9')).not.toMatch(/^fits/);
    expect(say('altus q77')).not.toMatch(/^fits/);
  });

  it('a brand and a count alone fit only where the list is complete, and then not surely', () => {
    const ev: Evidence = { nothing: true, word: 'Shimano', count: 7, shifting: 'mechanical' };
    expect(say(ev)).toBe('unknown');
    expect(say(ev, { ...DATA, complete: [{ brand: 'Shimano', sprockets: 7 }] })).toBe('fits tourney (not sure)');
  });

  it('says what it read and what it skipped', () => {
    const a = findPart(DATA, COVER, { text: 'shimno altus blub' });
    expect([a.read, a.skipped]).toEqual([['Shimano', 'Altus'], ['blub']]);
  });

  it('a stored text finds the same parts again', () => {
    for (const ev of [{ text: 'RD-X5-A1', count: 9 }, { text: 'sx eagle' }, { word: 'GX', shifting: 'mechanical', count: 12 }, { text: 'deore xt', shifting: 'mechanical' }] as Evidence[]) {
      const a = findPart(DATA, COVER, ev);
      const text = textOf(DATA, COVER, ev, a);
      expect(a.kind, JSON.stringify(ev)).toBe('fits');
      expect(text, JSON.stringify(ev)).toBeTruthy();
      const again = findPart(DATA, COVER, { text: text! });
      expect([again.kind, again.parts], text!).toEqual(['fits', a.parts]);
    }
  });
});

describe('the real rear derailleurs', () => {
  const c = new Content(JSON.parse(runCheck(REPO, { write: false }).bundle!));
  const data = c.partData(RD);
  const cover = c.coverage('adjust-rear-gears');
  const covered = new Set(cover.filter((x) => !x.not_covered).map((x) => x.family));

  it('each is found by its name, its codes and its words, and one that is not covered never fits', () => {
    expect(data.parts.length).toBeGreaterThan(30);
    for (const p of data.parts) {
      for (const text of [p.name, ...p.codes!, ...p.words!.map((w) => `${p.brand} ${w}`)]) {
        const a = findPart(data, cover, { text });
        expect(a.parts, text).toContain(p.id);
        if (a.kind === 'fits') expect(covered.has(p.family ?? ''), `${text} fits ${a.family}`).toBe(true);
      }
      const a = findPart(data, cover, { part: p.id });
      expect(a.kind, p.id).toBe(covered.has(p.family ?? '') ? 'fits' : 'not-covered');
    }
  });

  it('the wall holds words that lead somewhere', () => {
    for (const word of c.bundle.wall) expect(findPart(data, cover, { word }).parts.length, word).toBeGreaterThan(0);
  });
});
