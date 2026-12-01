// Vite config for the player. The content bundle is not compiled in: the app fetches ./bundle.json
// at start. The plugin below makes it from content/ with the check (tools/lib/run.ts) itself, so
// no `npm run check` is needed first: the dev server serves it from memory and rebuilds it when
// content/, profiles/ or schema/ change; `vite build` emits it next to index.html.
// (This is a config file, not player/src, so it may import the build tool.)

import { relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { formatIssue } from '../tools/lib/issues.js';
import { runCheck } from '../tools/lib/run.js';

const repo = resolve(import.meta.dirname, '..');
const WATCHED = ['content', 'profiles', 'schema'];

/** Runs the check without writing anything: the bundle text, or the error lines. `dev`: with the review grid's variants (dev server only). */
function makeBundle(dev = false): { bundle: string } | { errors: string } {
  const r = runCheck(repo, { write: false, dev });
  if (r.bundle) return { bundle: r.bundle };
  const lines = r.issues.errors.map(formatIssue);
  return { errors: lines.length ? lines.join('\n') : r.summary.join('\n') };
}

function contentBundle(): Plugin {
  return {
    name: 'content-bundle',
    configureServer(server) {
      // The served bundle carries the variants of each flow (card links, the review grid); `vite build` does not (owner, 2026-11-30).
      let current = makeBundle(true);
      let lastGood = 'bundle' in current ? current.bundle : null;
      if ('errors' in current) console.error(`\nThe content has errors, no bundle:\n${current.errors}\n`);

      server.middlewares.use('/bundle.json', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        if (lastGood) {
          res.setHeader('Content-Type', 'application/json');
          res.end(lastGood);
        } else {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('The content has errors, so there is no bundle:\n' + ('errors' in current ? current.errors : ''));
        }
      });

      const rebuild = (file: string) => {
        if (!WATCHED.includes(relative(repo, file).split(/[\\/]/)[0])) return;
        current = makeBundle(true);
        if ('bundle' in current) {
          if (current.bundle === lastGood) return;
          lastGood = current.bundle;
          server.ws.send({ type: 'full-reload' });
        } else {
          console.error(`\nThe content has errors, still serving the last good bundle:\n${current.errors}\n`);
          server.ws.send({ type: 'error', err: { message: `The content has errors:\n${current.errors}`, stack: '' } });
        }
      };
      server.watcher.add(WATCHED.map((d) => resolve(repo, d)));
      for (const event of ['change', 'add', 'unlink'] as const) server.watcher.on(event, rebuild);
    },
    generateBundle() {
      const r = makeBundle();
      if ('errors' in r) this.error(`The content has errors, so there is no bundle:\n${r.errors}`);
      this.emitFile({ type: 'asset', fileName: 'bundle.json', source: r.bundle });
      // A test build is not for search engines.
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: 'User-agent: *\nDisallow: /\n' });
      // Netlify and Cloudflare Pages read _headers: no indexing, and a new bundle shows on reload.
      this.emitFile({ type: 'asset', fileName: '_headers', source: '/*\n  X-Robots-Tag: noindex, nofollow\n/bundle.json\n  Cache-Control: no-cache\n' });
    },
  };
}

export default defineConfig({
  root: resolve(repo, 'player'),
  base: './',
  plugins: [contentBundle()],
  server: { fs: { allow: [repo] }, host: true },
  // three.js alone is about 600 kB minified (150 kB gzipped); one chunk is fine for a test build.
  // stage-dev.html: the developer page with two 3D views side by side (src/stage/dev-views.ts); not linked from the app.
  build: {
    outDir: resolve(repo, 'dist'), emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: resolve(repo, 'player/index.html'), stageDev: resolve(repo, 'player/stage-dev.html') } },
  },
});
