// The app's colours live in one file, player/src/palette.css (owner, 2026-12-07: a limited palette,
// changeable in one place). Every other file uses its roles; text stays readable on its background.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const PALETTE = join(ROOT, 'src', 'palette.css');

/** Files that may hold a colour value, and why: a bike's own paint is not an app colour. */
const PAINT = new Set(['src/ui/bike.ts', 'src/stage/bike.ts']);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|css|html)$/.test(n) ? [p] : [];
  });
}

/** #rgb, #rrggbb, rgb(), hsl(); black or white with alpha (shadows, sheen) is allowed. */
const COLOUR = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|\b(?:rgba?|hsla?)\((?!\s*(?:0\s*,\s*0\s*,\s*0|255\s*,\s*255\s*,\s*255)\s*,)/g;

/** The custom properties of palette.css's :root, with var() references resolved. */
function vars(): Map<string, string> {
  const css = readFileSync(PALETTE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? '';
  const raw = new Map([...root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const resolve = (v: string, depth = 0): string => (depth > 5 ? v : v.replace(/var\((--[\w-]+)\)/g, (_, n) => resolve(raw.get(n) ?? '', depth + 1)));
  return new Map([...raw].map(([k, v]) => [k, resolve(v)]));
}

function kinds(): Map<string, string> {
  const css = readFileSync(PALETTE, 'utf8');
  const all = vars();
  return new Map([...css.matchAll(/\[data-kind="(\w+)"\]\s*\{\s*--kind:\s*var\((--[\w-]+)\)/g)].map((m) => [m[1], all.get(m[2])!]));
}

function lum(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe('palette', () => {
  it('no file but palette.css holds a colour value', () => {
    const stray: string[] = [];
    for (const f of [...files(join(ROOT, 'src')), join(ROOT, 'index.html')]) {
      const rel = relative(ROOT, f).replace(/\\/g, '/');
      if (f === PALETTE || PAINT.has(rel)) continue;
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        // index.html: the browser bar's colour is checked against the background below
        if (rel === 'index.html' && line.includes('theme-color')) return;
        for (const m of line.matchAll(COLOUR)) stray.push(`${rel}:${i + 1} ${m[0]}`);
      });
    }
    expect(stray).toEqual([]);
  });

  it('the browser bar has the background colour', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html.match(/name="theme-color" content="([^"]+)"/)?.[1].toLowerCase()).toBe(vars().get('--bg')!.toLowerCase());
  });

  it('Care is the app\'s own colour: outside a flow the main colour is Care', () => {
    const v = vars();
    expect(v.get('--care')).toMatch(/^#[0-9a-f]{6}$/i);
    expect(v.get('--kind')).toBe(v.get('--care'));
    expect(new Set([v.get('--care'), ...kinds().values()]).size).toBe(4);
  });

  it('each kind has its colour, and text reads on its background (4.5 : 1)', () => {
    const v = vars();
    const k = kinds();
    expect([...k.keys()].sort()).toEqual(['diagnosis', 'routine', 'tutorial']);
    const pairs: Array<[string, string, string]> = [];
    for (const bg of ['--bg', '--panel']) {
      for (const fg of ['--ink', '--ink-body', '--ink2', '--bad', '--care']) pairs.push([`${fg} on ${bg}`, v.get(fg)!, v.get(bg)!]);
      for (const [name, c] of k) pairs.push([`${name} on ${bg}`, c, v.get(bg)!]);
    }
    for (const [name, c] of k) pairs.push([`--on-kind on ${name}`, v.get('--on-kind')!, c]);
    pairs.push(['--on-kind on --kind (outside a flow)', v.get('--on-kind')!, v.get('--kind')!]);
    pairs.push(['--on-bad on --bad', v.get('--on-bad')!, v.get('--bad')!]);
    const low = pairs.filter(([, a, b]) => !/^#[0-9a-f]{6}$/i.test(a) || !/^#[0-9a-f]{6}$/i.test(b) || contrast(a, b) < 4.5).map(([n, a, b]) => `${n}: ${a} / ${b}`);
    expect(low).toEqual([]);
  });
});
