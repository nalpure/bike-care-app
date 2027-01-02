// What the finder makes of a scrap (core/find-part.ts): a made-up list with the traps of the real one, then every real
// derailleur. A row: what was typed or tapped -> the answer.

import { describe, expect, it } from 'vitest';
import { findPart, textOf, type Answer, type Coverage, type Evidence, type PartData } from '../../core/find-part.js';
import type { ComponentEntry } from '../../core/known.js';
import { Content } from '../../core/content.js';
import { runCheck } from '../lib/run.js';
import { REPO } from './helpers.js';

const RD = 'drive.rear_derailleur_model';
const part = (id: string, brand: string, words: string, codes: string, sprockets: number[], family?: string): ComponentEntry =>
  ({ id, slot: RD, name: `${brand} ${words} ${codes}`, brand, words: [words], codes: codes.split(' '), ...(sprockets.length ? { sprockets } : {}), family });
const fam = (id: string, shifting = 'mechanical', more: object = {}) => ({ id, name: id, facts: { 'drive.shifting': shifting }, drawing: { body: 'slim', cable: 'front', mount: 'hanger' }, ...more });

const PARTS = [
  part('ty300', 'Shimano', 'Tourney', 'RD-TY300', [6, 7], 'plain'),
  part('tx35', 'Shimano', 'Tourney TX', 'RD-TX35', [6, 7], 'plain'),
  part('m310', 'Shimano', 'Altus', 'RD-M310', [7, 8], 'plain'),
  part('m2000', 'Shimano', 'Altus', 'RD-M2000', [9], 'plain'),
  part('m3020', 'Shimano', 'Acera', 'RD-M3020', [7, 8], 'plain'),
  part('2400', 'Shimano', 'Claris', 'RD-2400', [8], 'plain'),
  part('m591', 'Shimano', 'Deore', 'RD-M591', [9], 'plain'),
  part('m530', 'Shimano', 'Deore', 'RD-M530', [9], 'reverse'),
  part('m610', 'Shimano', 'Deore', 'RD-M610', [10], 'plain'),
  part('m6000', 'Shimano', 'Deore', 'RD-M6000', [10], 'switch'),
  part('m6100', 'Shimano', 'Deore', 'RD-M6100', [12], 'switch'),
  part('m8100', 'Shimano', 'Deore XT', 'RD-M8100', [12], 'switch'),
  part('m8150', 'Shimano', 'Deore XT Di2', 'RD-M8150', [], 'battery'),
  part('105-9', 'Shimano', '105', 'RD-5500', [9]),
  part('105-10', 'Shimano', '105', 'RD-5700', [10], 'plain'),
  part('105-11', 'Shimano', '105', 'RD-R7000', [11], 'plain'),
  part('r8000', 'Shimano', 'Ultegra', 'RD-R8000', [11], 'plain'),
  part('r8150', 'Shimano', 'Ultegra Di2', 'RD-R8150', [], 'battery'),
  part('r3000', 'Shimano', 'Sora', 'RD-R3000', [9], 'plain'),
  part('3400', 'Shimano', 'Sora', 'RD-3400', [9]),
  part('9000', 'Shimano', 'Dura-Ace', 'RD-9000', [11], 'plain'),
  part('sx', 'SRAM', 'SX Eagle', 'RD-SX-1-A1 RD-SX-1-B1', [12], 'sram'),
  part('gx', 'SRAM', 'GX Eagle', 'RD-GX-1-B1', [12], 'sram'),
  part('gx11', 'SRAM', 'GX', 'RD-GX-1-A1', [11], 'sram'),
  part('gx-axs', 'SRAM', 'GX Eagle AXS', 'RD-GX-1E-A1', [12], 'battery'),
  part('90', 'SRAM', 'Eagle 90', 'RD-90-A1', [12], 'axle'),
  part('x01', 'SRAM', 'X01 Eagle', 'RD-X0-1-B1', [12], 'sram'),
  part('x0', 'SRAM', 'X0', 'RD-X0-A1', [9], 'sram'),
  part('x5-9', 'SRAM', 'X5', 'RD-X5-A1', [7, 8, 9], 'sram'),
  part('x5-10', 'SRAM', 'X5', 'RD-X5-A1', [10], 'sram'),
  part('3.0', 'SRAM', '3.0', 'RD-3.0', [], 'sram'),
  part('rival', 'SRAM', 'Rival', 'RD-RIV-A1', [10], 'sram'),
  part('rival22', 'SRAM', 'Rival 22', 'RD-RIV-B1', [11], 'sram'),
  part('advent', 'microSHIFT', 'Advent', 'RD-M619M', [9], 'micro'),
  part('marvo', 'microSHIFT', 'Marvo', 'RD-M46L', [8, 9], 'micro'),
  part('m2', 'SunRace', 'M2', 'RDM2T', [6, 7]),
  part('t700', 'L-Twoo', 'T', 'RD-T700-L', [7]),
  part('orion', 'Tektro', 'Orion', 'RD-M6000-L', [10, 11]),
];
const pair = (family: string) => [{ family, at: 'mount', ask: 'Which?', mine: 'This', other: 'That' }];
const DATA: PartData = {
  slot: RD, parts: PARTS, all: [...PARTS, { id: 'vague', slot: RD, name: 'Shimano Altus 9-speed' }],
  families: [
    fam('plain'), fam('switch', 'mechanical', { confused_with: pair('plain') }), fam('reverse'), fam('battery', 'electronic'),
    fam('sram', 'mechanical', { confused_with: pair('axle') }), fam('axle'), fam('micro'),
  ],
  kinds: [
    { id: 'shifter', title: 'That is your shifter', prefixes: ['SL', 'ST'], words: ['shifter', 'Grip Shift', 'Revoshift', 'Schalthebel'] },
    { id: 'sprockets', title: 'Those are your sprockets', prefixes: ['CS', 'MF', 'PG'], words: ['cassette', 'Kassette'], teeth: true },
    { id: 'front', title: 'That is your front derailleur', prefixes: ['FD'], words: ['front derailleur', 'Umwerfer'] },
    { id: 'hub', title: 'That is a hub gear', prefixes: ['SG'], words: ['Nexus', 'Alfine', 'Sturmey Archer', 'hub gear'], not_covered: 'Hub gears are not covered yet.' },
    { id: 'old', title: 'That is an older derailleur', words: ['STX', 'Deore DX', 'Campagnolo'], not_covered: 'Not compared yet.' },
  ],
  complete: [],
  models: [
    { id: 'allez', brand: 'Specialized', model: 'Allez', version: 'Elite', years: [2020], components: { [RD]: 'vague' } },
    { id: 'como', brand: 'Specialized', model: 'Turbo Como', version: '3.0 IGH', years: [2022], components: {} },
  ],
};
const COVER: Coverage = [
  ...['plain', 'switch', 'sram', 'micro'].map((family) => ({ family })),
  { family: 'battery', not_covered: 'Battery.' },
  { family: 'axle', not_covered: 'No screws.' },
  { family: 'reverse', not_covered: 'Reverse spring.' },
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


const SHIFT = 'ask shifting: mechanical, electronic';
const SHIFTER = 'wrong: That is your shifter';
const SPROCKETS = 'wrong: Those are your sprockets';
const HUB = 'not covered: Hub gears are not covered yet.';
const SEVEN = 'ask word: Acera, Altus, Tourney, Tourney TX';

describe('finding a part from scraps', () => {
  /** several ways to write one thing, and the answer to each */
  const rows: Array<[Array<Evidence | string>, string]> = [
    [[{}, '', '  '], 'start'],
    // names: typos, glued, cut in two, upper and lower case, with words around them
    [['altus', 'ALTUS', 'alltus', 'atlus', 'shimanoaltus', 'shimano-altus', 'altus blub', 'my altus derailleur', 'Schaltwerk Altus', 'altus 2015'], 'fits plain'],
    [['tourney', 'tourny', 'turney', 'Tourney TX', 'tourney tx 35', 'shimano tourney 7 speed', 'dura ace', 'duraace', 'DURA-ACE', 'acerra', 'clarris'], 'fits plain'],
    [['sx eagle', 'SX EAGEL', 'sxeagle', 'sx', 'x01', 'x.0', 'X-0', 'x 0', '3.0', 'sram 3.0', 'rival 22', 'rival22', 'rival 1x11'], 'fits sram'],
    [['advent', 'microshift marvo', 'micro shift advent'], 'fits micro'],
    [['gx eagle', 'gxeagle', 'gx', { word: 'GX' }, 'xt', 'deorext', 'eagle', 'sram eagle 1x12', 'shimno doere', 'ultegra'], SHIFT],
    [[{ word: 'GX', shifting: 'mechanical' }, 'gx cable', 'gx seilzug'], 'fits sram'],
    [['deore t'], SHIFT],
    [[{ word: 'GX Eagle AXS' }], 'not covered: Battery.'],
    // codes
    [['m6100', 'RD M61OO-SGS', 'rd-m6100 gs', 'M6100SGS', 'rdm6100', 'rd m 6100', 'deore m6100', 'xt m8100', 'deore xt-m8100'], 'fits switch'],
    [['ty300', 'TY 300', 'rd ty 300', 'RD-TY3OO', 'M3020-8', 'RD-M3020-8', '2400', 'claris 2400', 'altus rd-m310 7/8-speed'], 'fits plain'],
    [['RD-X5-A1', 'x5 9 speed', 'X0 9'], 'fits sram'],
    [['m46', 'rd-m46l'], 'fits micro'],
    [['6100', 'deore 6100', 'deore6100', 'rd-m6100-sgsl'], 'near RD-M6100'],
    [['m6110'], 'near RD-M6100, RD-M610'],
    [['ty300d'], 'near RD-TY300'],
    [['xt 8100', 'xt8100'], 'near RD-M8100'],
    [['m61', 'rd-m61'], 'typing RD-M610, RD-M6100, RD-M619M'],
    [['deore m61'], 'typing RD-M610, RD-M6100'],
    [['rd-ty', 'ty'], 'typing RD-TY300'],
    [['m6000'], 'ask word: Shimano, Tektro'],
    [['m2'], 'typing RD-M2000'],
    [['sunrace m2', 'l-twoo t', { text: 'L-Twoo', word: 'T' }], 'not covered: '],
    // counts
    [['3x7 shimano cable'], SEVEN],
    [['altus 8 fach', 'Altus 24 gang', 'altus 3 x 8', 'altus 11-34', { text: 'altus', count: 9 }], 'fits plain'],
    [['altus 12', { text: 'altus', count: 12 }], 'clash 7, 8, 9'],
    [['105'], 'ask count: 9, 10, 11'],
    [['105 11 speed', 'ultegra cable'], 'fits plain'],
    [['105 9'], 'not covered: '],
    [['sora', 'sora 9'], 'ask code: RD-R3000, RD-3400'],
    [[{ text: 'deore', count: 9, shifting: 'mechanical' }], 'ask code: RD-M591, RD-M530'],
    [['deore 10 cable', { text: 'deore', count: 10, shifting: 'mechanical' }], 'ask compare: plain, switch'],
    [[{ text: 'deore', count: 10, shifting: 'mechanical', look: 'switch' }], 'fits switch'],
    [['eagle 12-speed cable', { word: 'Eagle', shifting: 'mechanical' }], 'ask compare: axle, sram'],
    [[{ word: 'Eagle', shifting: 'mechanical', look: 'sram' }], 'fits sram'],
    [[{ word: 'Eagle', shifting: 'mechanical', look: 'axle' }], 'not covered: No screws.'],
    // another part, another kind of gears, another maker
    [['SL-M6100'], `${SHIFTER}, try Deore`],
    [['SL-M315-8R', 'ST-EF500', 'altus shifter', 'schalthebel', 'revoshift', 'grip shift', 'gripshift'], SHIFTER],
    [['CS-HG400', 'CS-HG200-9', 'PG-1130', 'MF-TZ21', '11-51', '11-34t', '11/34', 'casette', 'kassette'], SPROCKETS],
    [['FD-M6000'], 'wrong: That is your front derailleur, try Deore'],
    [['front derailleur', 'umwerfer'], 'wrong: That is your front derailleur'],
    [['Nexus 8', 'nexus', 'shimano nexus 7 gang', 'Alfine', 'alfine 11', 'SG-C6001', 'sturmey archer', 'hub gear'], HUB],
    [['stx', 'shimano stx', 'deore dx', 'campagnolo'], 'not covered: Not compared yet.'],
    [['Di2', 'AXS', 'gx axs', 'deore xt di2', 'ultegra elektronisch', 'ultegra electronic', 'claris di2', 'etap', { word: 'GX', shifting: 'electronic' }], 'not covered: Battery.'],
    [['Eagle 90', 'eagle90'], 'not covered: No screws.'],
    [['m530'], 'not covered: Reverse spring.'],
    [['tektro orion', 'orion'], 'not covered: '],
    // bikes
    [['specialized allez', 'specialised allez', 'allez 2020'], 'bike allez'],
    [['turbo como 3.0'], 'bike como'],
    [[{ model: 'allez' }, { part: 'm2000' }], 'fits plain'],
    // nothing to go by
    [['xyzzy', '???', 'fahrrad', 'gear', 'trek marlin 5', 'deore di9', 'altus q77', 'deore gx', 'm999', '36t'], 'unknown'],
  ];
  for (const [list, want] of rows) for (const ev of list) it(`${typeof ev === 'string' ? ev : JSON.stringify(ev)} -> ${want}`, () => expect(say(ev)).toBe(want));

  it('a count with a brand asks for the word, in any language, those with that count first', () => {
    for (const text of ['shimano 21 speed', 'shimano 7 speed', 'shimano 21 gang', 'shimano 7-fach', 'shimano 7fach', 'shimano 7 G\u00e4nge', 'shimano 7 vitesses', '7v shimano', 'shimano 3 x 7', 'sis 7 speed']) {
      expect(say(text), text).toMatch(new RegExp(`^${SEVEN}`));
    }
    for (const text of ['shimano', 'sram', 'microshift', 'sram 30 speed', '21 gang']) expect(say(text), text).toMatch(/^ask word: /);
  });

  it('a brand and a count alone fit only where the list is complete, and then not surely', () => {
    const ev: Evidence = { nothing: true, word: 'Shimano', count: 7, shifting: 'mechanical' };
    expect(say(ev)).toBe('unknown');
    expect(say(ev, { ...DATA, complete: [{ brand: 'Shimano', sprockets: 7 }] })).toBe('fits plain (not sure)');
  });

  it('two comparisons are never taken for one: with a third family left it asks for the code', () => {
    const ev: Evidence = { word: 'Deore', shifting: 'mechanical', look: 'plain' };
    expect(say(ev)).toBe('ask count: 9, 10, 12');
    expect(say({ ...ev, nothing: true })).not.toMatch(/^fits/);
  });

  it('says what it read and what it skipped', () => {
    const a = findPart(DATA, COVER, { text: 'shimno altus blub' });
    expect([a.read, a.skipped]).toEqual([['Shimano', 'Altus'], ['blub']]);
  });

  it('a stored text finds the same parts again', () => {
    for (const ev of [{ text: 'RD-X5-A1', count: 9 }, { text: 'sx eagle' }, { word: 'GX', shifting: 'mechanical', count: 12 }, { text: '105', count: 10 }, { text: 'ultegra', shifting: 'mechanical' }] as Evidence[]) {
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
  const isCovered = (p: ComponentEntry) => covered.has(p.family ?? '');
  const find = (ev: Evidence) => findPart(data, cover, ev);

  it('each is found by its name, its codes and its words, and one that is not covered never fits', () => {
    expect(data.parts.length).toBeGreaterThan(200);
    for (const p of data.parts) {
      for (const text of [p.name, ...p.codes!, ...p.words!.map((w) => `${p.brand} ${w}`)]) {
        const a = find({ text });
        expect(a.parts, text).toContain(p.id);
        if (a.kind === 'fits') expect(a.family, text).toBe(p.family);
      }
      // the full name is what a bike stores
      expect(find({ text: p.name }).kind, p.name).toBe(isCovered(p) ? 'fits' : 'not-covered');
      expect(find({ part: p.id }).kind, p.id).toBe(isCovered(p) ? 'fits' : 'not-covered');
    }
  });

  /** A rider who owns this part and answers every question truthfully: the last answer and the questions on the way. */
  const ask = (p: ComponentEntry, count: number, start: Evidence): { ev: Evidence; a: Answer; asked: string[] } => {
    const asked: string[] = [];
    for (let ev = start; ; ) {
      const a = find(ev);
      if (a.kind !== 'ask' || a.what === 'code') return { ev, a, asked: a.kind === 'ask' ? [...asked, a.what] : asked };
      asked.push(a.what);
      if (asked.length > 9) return { ev, a, asked };
      ev = { ...ev,
        ...(a.what === 'shifting' ? { shifting: p.family === 'electronic' ? 'electronic' : 'mechanical' } : {}),
        ...(a.what === 'count' ? { count } : {}),
        ...(a.what === 'compare' ? { look: p.family! } : {}),
        ...(a.what === 'word' ? { word: p.words!.find((w) => a.options.includes(w)) ?? p.brand! } : {}) };
    }
  };

  it('true answers never lead to a wrong family, take at most 4 questions, and a kept text finds the same parts', () => {
    let riders = 0, codes = 0;
    for (const p of data.parts) for (const n of p.sprockets ?? [8]) {
      for (const text of [...p.words!.flatMap((w) => [`${p.brand} ${w}`, `${p.brand} ${w} ${n} speed`]), p.brand!, `${p.brand} ${n}-speed`, `${n} speed`]) {
        const { ev, a, asked } = ask(p, n, { text });
        const who = `${p.name}, ${n}: ${text} -> ${a.kind} ${asked}`;
        riders++;
        expect(asked.length, who).toBeLessThanOrEqual(4);
        expect(a.parts, who).toContain(p.id);
        if (a.kind === 'ask') { codes++; continue; }
        expect(a.kind, who).toBe(isCovered(p) ? 'fits' : 'not-covered');
        if (a.kind !== 'fits') continue;
        expect(a.family, who).toBe(p.family);
        const kept = textOf(data, cover, ev, a);
        if (kept !== null) expect(find({ text: kept }).parts, `${who}, kept as ${kept}`).toEqual(a.parts);
      }
    }
    // the code is small and dirty: few may be sent to look for it
    expect(codes / riders, `${codes} of ${riders} asked for the code`).toBeLessThan(0.1);
  }, 60_000);

  const rows: Array<[string[], string]> = [
    [['Shimano Altus', 'altus 8-fach', 'alivio 27 gang', 'acera rd-m3020-8', 'claris', 'tourney 21 gang', 'TX-35', 'Shimano XT-T780 SGS 10 speed', 'Shimano Shadow Deore RD-M593', 'Shimano 105 RD-5700GS', '105 11 speed'], 'fits shimano-plain'],
    [['SHIMANO Deore RD-M6100 shadow+', 'Shimano CUES RD-U6000-11', 'rx812', 'saint'], 'fits shimano-switch'],
    [['sx eagle', 'SRAM Eagle SX', 'x.5', 'x7 9 speed', 'rival 22', 'apex 1'], 'fits sram'],
    [['microshift r9', 'advent x', 'marvo'], 'fits microshift'],
    [['m530', 'deore rd-m530'], 'not-covered'],
    [['campagnolo', 'sunrace m9', 'ltwoo a7', 'sensah', 'deore dx', 'eagle 90', 'sram force axs', 'ultegra di2', 'nexus 8', 'Nabenschaltung Shimano Nexus, 7-Gang'], 'not-covered'],
    [['SL-M315-8R', 'ST-M310', 'Shimano SL-RS41 Revo Shifter, 7-speed', 'CS-HG200-9', '11-36', 'FD-M6000', 'grip shift'], 'wrong'],
    [['m2', 'm61', 'rd-'], 'typing'],
    [['Kettenschaltung', 'trek marlin 5', 'qwertz', 'hg50'], 'unknown'],
  ];
  for (const [list, want] of rows) for (const text of list) it(`${text} -> ${want}`, () => {
    const a = find({ text });
    expect(a.kind === 'fits' ? `fits ${a.family}` : a.kind).toBe(want);
  });

  it('a half-typed code offers one code per part, the maker with the most parts first', () => {
    const a = find({ text: 'm61' });
    const codes = a.kind === 'typing' ? a.codes : [];
    expect(codes.slice(0, 3)).toEqual(['RD-M610', 'RD-M615', 'RD-M6100']);
    expect(new Set(codes.map((x) => data.parts.find((p) => p.codes!.includes(x))!.id)).size).toBe(codes.length);
  });

  it('a letter that begins several names is not shown as one of them', () => {
    expect(find({ text: 's' })).toMatchObject({ kind: 'ask', what: 'word', read: [] });
  });

  it('the wall holds words that lead somewhere', () => {
    for (const word of c.bundle.wall) expect(find({ word }).parts.length, word).toBeGreaterThan(0);
  });
});
