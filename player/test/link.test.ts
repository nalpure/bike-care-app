// The link of a journey state: the page's address plus #r=<the recording>. See src/engine/link.ts.

import { describe, expect, it } from 'vitest';
import type { Recording } from '../src/engine/journey.js';
import { decodeLink, encodeLink } from '../src/engine/link.js';

const rec: Recording = {
  world: {
    bike: { id: 'b1', name: 'Rad für Änne 🚲', facts: { gears: 9, brake: 'disc' }, findings: [], added: '2026-01-15', done: {} },
    tools: ['hex-key'],
    session: { answers: { 'chain-wear': 'worn' }, unknown: [] },
    date: '2026-01-15',
  },
  start: { tutorial: 'adjust-rear-shifting', params: {} },
  log: [['startTutorial'], ['tap', 'derailleur'], ['next']],
};

const HASH = 'abc123';

describe('the link of a journey state', () => {
  it('encode, then decode gives back the same recording and content hash', () => {
    const link = encodeLink('https://example.org/app/', rec, HASH);
    expect(link).toContain('#r=');
    expect(decodeLink(new URL(link).hash)).toEqual({ hash: HASH, recording: rec });
    // the part after # alone also decodes
    expect(decodeLink(link.slice(link.indexOf('#')))).toEqual({ hash: HASH, recording: rec });
  });

  it('keeps non-ASCII text intact and writes only URL-safe characters', () => {
    const link = encodeLink('https://example.org/', rec, HASH);
    expect(link.slice(link.indexOf('#r=') + 3)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeLink(new URL(link).hash)?.recording.world.bike?.name).toBe('Rad für Änne 🚲');
  });

  it('leaves out the query string (?dev must not travel) and an old hash, and keeps the path', () => {
    const link = encodeLink('https://example.org/sub/dir/index.html?dev&x=1#r=old', rec, HASH);
    expect(link.startsWith('https://example.org/sub/dir/index.html#r=')).toBe(true);
    expect(link).not.toContain('?');
    expect(link.split('#')).toHaveLength(2);
  });

  it('a malformed link decodes to null', () => {
    const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64url');
    const good = { v: 1, h: HASH, world: rec.world, start: rec.start, log: rec.log };
    const bad = [
      '', '#', '#r=', '#x=abc', '#r=%%%', '#r=!!!', '#r=bm90IGpzb24',
      `#r=${b64('{"v":2,"h":"a","world":{},"start":{},"log":[]}')}`,
      `#r=${b64(JSON.stringify({ ...good, h: 5 }))}`,
      `#r=${b64(JSON.stringify({ ...good, world: null }))}`,
      `#r=${b64(JSON.stringify({ ...good, start: 'x' }))}`,
      `#r=${b64(JSON.stringify({ ...good, log: 'next' }))}`,
      `#r=${b64(JSON.stringify({ ...good, log: [['next'], 7] }))}`,
      `#r=${b64(JSON.stringify({ ...good, log: [[3]] }))}`,
      `#r=${b64('[]')}`,
    ];
    for (const hash of bad) expect([hash, decodeLink(hash)]).toEqual([hash, null]);
    // and the unbroken one still decodes
    expect(decodeLink(`#r=${b64(JSON.stringify(good))}`)).not.toBeNull();
  });
});
