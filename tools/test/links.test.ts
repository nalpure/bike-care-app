// The check of the manuals' links (npm run links), with a made-up internet: no test goes online.

import { describe, expect, it } from 'vitest';
import { checkLinks } from '../lib/links.js';

const PDF = { 'content-type': 'application/pdf' };
const answers: Record<string, () => Response> = {
  'https://a.example/ok.pdf': () => new Response('x', { headers: PDF }),
  'https://a.example/gone.pdf': () => new Response('', { status: 404 }),
  'https://a.example/now-a-page.pdf': () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
  'https://a.example/refused.pdf': () => new Response('', { status: 403 }),
  'https://a.example/broken.pdf': () => new Response('', { status: 503 }),
  'https://a.example/web': () => new Response('<html>', { headers: { 'content-type': 'text/html' } }),
};

describe('npm run links', () => {
  it('asks once per document, with a pause between, and takes a refusal as "could not check"', async () => {
    const log: string[] = [];
    const ask = async (url: any, init: any) => {
      log.push(String(url));
      expect(init.headers['user-agent']).not.toMatch(/mozilla|chrome|safari/i);
      const a = answers[String(url)];
      if (!a) throw new Error('no such host');
      return a();
    };
    const urls = ['ok.pdf', 'gone.pdf', 'now-a-page.pdf', 'refused.pdf', 'broken.pdf', 'web', 'no-host'].map((x) => `https://a.example/${x}`);
    const manuals = [...urls, 'https://a.example/ok.pdf#page=3'].map((url, i) => ({ id: `m${i}`, url }));
    const r = await checkLinks(manuals, ask as typeof fetch, async () => void log.push('pause'));

    expect(log).toEqual(urls.flatMap((u, i) => (i ? ['pause', u] : [u])));
    expect(Object.fromEntries(r.map((x) => [x.url.split('/').pop(), x.state]))).toEqual({
      'ok.pdf': 'ok', 'gone.pdf': 'gone', 'now-a-page.pdf': 'gone', 'refused.pdf': 'could not check', 'broken.pdf': 'could not check', web: 'ok', 'no-host': 'could not check',
    });
    expect(r[0].manuals).toEqual(['m0', 'm7']);
    expect(r[3].note).toContain('403');
  });
});
