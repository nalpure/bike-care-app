// The backdrop of every 3D view and of the garage list's bike pictures: a soft neutral light behind the bike, the same
// in and outside a flow, so dark parts (the black saddle, the tyres) stand out from the dark background. The flow's
// colour stays on the highlighted part only; a tinted glow behind it would take that colour's contrast away.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { vars } from './palette-css.js';

const css = readFileSync(join(import.meta.dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** every rule as [selector, body] */
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]] as const);
const background = (selector: string) => rules.filter(([s]) => s.split(',').map((x) => x.trim()).includes(selector)).map(([, b]) => b.match(/background:([^;]+)/)?.[1] ?? '').join(' ');

describe('the backdrop behind the bike', () => {
  it('palette.css has the glow as white with a little alpha', () => {
    const glow = vars().get('--stage-glow') ?? '';
    const a = Number(glow.match(/^rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\s*\)$/)?.[1]);
    expect(a > 0 && a <= 0.2, `--stage-glow is "${glow}"`).toBe(true);
  });

  it('every 3D view has the glow', () => {
    expect(background('.stage')).toContain('var(--stage-glow)');
  });

  it('a garage picture has the glow and nothing else behind it: it is gone before the edge, so no box shows', () => {
    const bg = background('.bikerow .thumb');
    expect(bg).toContain('var(--stage-glow)');
    expect(bg.match(/gradient\(/g)).toHaveLength(1);
    expect(bg).not.toMatch(/--stage2|--panel/);
    const [rx, ry, x, y] = bg.match(/ellipse ([\d.]+)% ([\d.]+)% at ([\d.]+)% ([\d.]+)%/)!.slice(1).map(Number);
    expect(bg.trim()).toMatch(/transparent 100%\)$/);
    expect(rx <= Math.min(x, 100 - x) && ry <= Math.min(y, 100 - y), `the glow reaches the edge: ${bg}`).toBe(true);
  });

  it('"soon" is a filled dot in the Care orange', () => {
    expect(background('.dot.yellow')).toContain('var(--care)');
  });

  it('no 3D view is tinted in the flow\'s colour', () => {
    const tinted = rules.filter(([s, b]) => /\.stage\b/.test(s) && /background[^;]*var\(--kind\)/.test(b)).map(([s]) => s);
    expect(tinted).toEqual([]);
  });
});
