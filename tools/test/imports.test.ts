// Which area may import which. Scans every .ts file of catalog/, core/, tools/ and player/src/ and checks each
// import specifier (import, import type, export ... from, side-effect import, dynamic import()).
// The rules are in RULES below; the failure lists each offending file and specifier, one per line.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO } from './helpers.js';

const ROOTS = ['catalog', 'core', 'tools', 'player/src'];
const SKIP_DIRS = new Set(['node_modules', 'scratch']);

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsFiles(path));
    else if (entry.name.endsWith('.ts')) out.push(path);
  }
  return out;
}

type Spec = { spec: string; typeOnly: boolean }; // typeOnly: `import type` / `export type`, gone at run time

/** Every import specifier in a source text, comments left out. */
function specifiers(source: string): Spec[] {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
  const found: Spec[] = [];
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g, // import x from, import type {..} from, export * from, export {..} from
    /\bimport\s*['"]([^'"]+)['"]/g, // import 'x'
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // import('x')
  ];
  for (const re of patterns) for (const m of text.matchAll(re)) found.push({ spec: m[1], typeOnly: /^(?:import|export)\s+type\s/.test(m[0]) });
  return found;
}

type Target = { kind: 'package' | 'repo'; path: string }; // path: repo-relative, forward slashes ('' for a package)

function target(file: string, spec: string): Target {
  if (!spec.startsWith('.')) return { kind: 'package', path: spec };
  return { kind: 'repo', path: relative(REPO, resolve(dirname(file), spec)).replaceAll('\\', '/') };
}

const inside = (path: string, folder: string) => path === folder || path.startsWith(folder + '/');

/** The dev probe and the parts tools, which read the 3D code of the app. */
const TOOLS_MAY_IMPORT_PLAYER = (from: string) => from === 'tools/stage-digest.ts' || inside(from, 'tools/assets');

/** One rule per area: returns why `spec` is not allowed in `from`, or null. */
const RULES: Array<(from: string, spec: string, to: Target, typeOnly: boolean) => string | null> = [
  (from, _spec, to) => {
    if (!inside(from, 'core')) return null;
    if (to.kind === 'package') return 'core imports no package and no node: module';
    return inside(to.path, 'core') ? null : 'core imports nothing outside core/';
  },
  (from, _spec, to) => {
    if (!inside(from, 'tools') || to.kind !== 'repo') return null;
    if (inside(to.path, 'player/src') && !TOOLS_MAY_IMPORT_PLAYER(from)) return 'tools imports nothing from player/src/ (only stage-digest.ts and tools/assets/ may)';
    return null;
  },
  (from, _spec, to) => {
    if (!inside(from, 'player/src') || to.kind !== 'repo') return null;
    return inside(to.path, 'tools') ? 'player/src imports nothing from tools/' : null;
  },
  (from, _spec, to) => {
    if (!inside(from, 'player/src/stage') || to.kind !== 'repo') return null;
    if (inside(to.path, 'core')) return 'the 3D view (player/src/stage/) does not import core/';
    if (inside(to.path, 'player/src/ui')) return 'the 3D view (player/src/stage/) does not import player/src/ui/';
    return null;
  },
  // the engine runs no flow logic: the screens call core/ and hand the engine plain data
  (from, _spec, to, typeOnly) =>
    inside(from, 'player/src/engine') && to.kind === 'repo' && inside(to.path, 'core') && !typeOnly
      ? 'the engine (player/src/engine/) imports only types from core/ (import type)'
      : null,
  // catalog/ is plain data: it imports nothing at all (no relative path, no package). Any area may import it.
  (from, _spec, _to) => (inside(from, 'catalog') ? 'catalog/ imports nothing at all' : null),
];

describe('import boundaries', () => {
  it('every area imports only what it may', () => {
    const offences: string[] = [];
    for (const root of ROOTS) {
      for (const abs of tsFiles(join(REPO, root))) {
        const from = relative(REPO, abs).replaceAll('\\', '/');
        for (const { spec, typeOnly } of specifiers(readFileSync(abs, 'utf8'))) {
          const to = target(abs, spec);
          for (const rule of RULES) {
            const why = rule(from, spec, to, typeOnly);
            if (why) offences.push(`${from}: '${spec}' (${why})`);
          }
        }
      }
    }
    expect(offences.join('\n')).toBe('');
  });

  it('finds an import in every form', () => {
    const source = [
      "import a from './a.js';",
      "import type { B } from './b.js';",
      "export * from './c.js';",
      "export { d } from './d.js';",
      "import './e.js';",
      "const f = await import('./f.js');",
      "import {\n  g,\n  h,\n} from './g.js';",
      "// import x from './commented.js';",
    ].join('\n');
    expect(specifiers(source).map((s) => s.spec).sort()).toEqual(['./a.js', './b.js', './c.js', './d.js', './e.js', './f.js', './g.js']);
    expect(specifiers(source).filter((s) => s.typeOnly).map((s) => s.spec)).toEqual(['./b.js']);
  });
});

describe('the 3D catalog', () => {
  it('is one file of plain data that lists every 3D name content may use', () => {
    expect(existsSync(join(REPO, 'catalog/3d.ts'))).toBe(true);
  });
});
