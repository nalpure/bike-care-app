// Reads player/src/palette.css for the tests that check its colours (palette.test.ts, stage/finishes.test.ts):
// its custom properties, each flow's colour, and the contrast of two colours as WCAG measures it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const PALETTE = join(__dirname, '..', 'src', 'palette.css');

/** The custom properties of palette.css's :root, with var() references resolved. */
export function vars(): Map<string, string> {
  const css = readFileSync(PALETTE, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const root = css.match(/:root\s*\{([^}]*)\}/)?.[1] ?? '';
  const raw = new Map([...root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const resolve = (v: string, depth = 0): string => (depth > 5 ? v : v.replace(/var\((--[\w-]+)\)/g, (_, n) => resolve(raw.get(n) ?? '', depth + 1)));
  return new Map([...raw].map(([k, v]) => [k, resolve(v)]));
}

/** Each flow kind's colour (routine, diagnosis, tutorial), from the [data-kind] rules. */
export function kinds(): Map<string, string> {
  const css = readFileSync(PALETTE, 'utf8');
  const all = vars();
  return new Map([...css.matchAll(/\[data-kind="(\w+)"\]\s*\{\s*--kind:\s*var\((--[\w-]+)\)/g)].map((m) => [m[1], all.get(m[2])!]));
}

/** #rrggbb as three channels 0..1 */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const linear = (s: number) => (s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);

/** Relative luminance of #rrggbb or of channels 0..1. */
export function lum(c: string | number[]): number {
  const ch = (typeof c === 'string' ? rgb(c) : c).map(linear);
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** WCAG contrast of two colours (#rrggbb or channels 0..1), 1 to 21. */
export function contrast(a: string | number[], b: string | number[]): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
