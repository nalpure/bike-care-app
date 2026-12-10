// Browser tests: builds the player, serves dist/ and drives it in headless Chromium on a phone-sized
// screen. Small tests, each there because only a real browser can show what it checks (the
// walker tests in `npm test` cover the content and the flow logic).
//
// This file is only the runner. Each test is a file in journeys/ that exports `tests` (an id and a function,
// see `E2eTest` in lib.ts); the runner plays every file there, in file-name order. A new test goes in the file of
// its topic, or in a new file when it has none. The helpers they share are in lib.ts.
//
//   journeys/start-up.ts         the built app opens, bundle.json loads, the home screen shows, no console or page error
//   journeys/navigation.ts       menu, doors, assistant button, the card screen, answers, swipes, back
//   journeys/profile-journey.ts  one profile journey with the 3D view, portrait and landscape; it must end
//                                where the check (run in memory, nothing read from build/) says it ends
//   journeys/two-views.ts        two 3D views sharing one renderer (stage-dev.html)
//   journeys/link.ts             a link to a card opens it read-only; a link made with other content warns
//   journeys/tutorial.ts         a tutorial card with a mouse: the pager, the hint, the answers' sheet and the fix
//   journeys/quick-swipe.ts      quick swipes in a row, before the column comes to rest, each go one card on
//   journeys/full-screen.ts      a card's 3D view: turned in place, the next card flies from there, full screen
//                                covers the screen with its help and Focus / Bike, closing it resets the view
//   journeys/ends.ts             a problem answer: a diagnosis's most likely cause, the routine check's two ways on
//
// Screenshots of every screen go to scratch/shots/e2e/ (npm run shots uses scratch/shots/slow/).
//
//   npm run test:e2e                  all of the above
//   npm run test:e2e -- --no-build    reuse dist/
//   npm run test:e2e -- --only nav    only the tests whose id contains one of the comma-separated
//                                     words (`start-up`, `navigation`, `road-bike-stand/`), for re-runs while fixing
//
// The 3D view is drawn in software here (no graphics card), which is what makes this slow and
// keeps the machine busy. So the profile journey is the only walk that keeps the 3D view.
// When to run it: the `verify` skill.

import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { REPO, SHOTS, PORT, URL, type E2eTest, type Result } from './lib.js';

/** Every test of every file in journeys/. */
async function loadTests(): Promise<E2eTest[]> {
  const dir = join(import.meta.dirname, 'journeys');
  const tests: E2eTest[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts')).sort()) {
    tests.push(...(await import(pathToFileURL(join(dir, f)).href)).tests as E2eTest[]);
  }
  return tests;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--only');
  const only = oi >= 0 ? (args[oi + 1] ?? '').split(',').filter(Boolean) : null;
  if (only && !only.length) {
    console.error('--only needs a word, e.g. --only navigation');
    process.exit(2);
  }
  const wanted = (id: string) => !only || only.some((w) => id.includes(w));
  if (!args.includes('--no-build')) {
    const b = spawnSync(process.execPath, [join(REPO, 'node_modules/vite/bin/vite.js'), 'build', '--config', 'player/vite.config.ts', '--logLevel', 'warn'], { cwd: REPO, stdio: 'inherit' });
    if (b.status) process.exit(b.status);
  }
  const tests = await loadTests();
  const server = spawn(process.execPath, [join(REPO, 'node_modules/vite/bin/vite.js'), 'preview', '--config', 'player/vite.config.ts', '--port', String(PORT), '--strictPort'], { cwd: REPO, stdio: 'ignore' });
  // Software WebGL, so the 3D stage renders in headless Chromium on any machine.
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const results: Result[] = [];
  if (!only) rmSync(SHOTS, { recursive: true, force: true });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(URL)).ok) break;
      } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    for (const t of tests) if (wanted(t.id)) results.push(...[await t.run(browser)].flat());
  } finally {
    await browser.close();
    server.kill();
  }
  let failed = 0;
  for (const r of results) {
    const ok = r.ending === r.expected && !r.error;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.id}: ${r.ending}${ok ? '' : ` (expected: ${r.expected})${r.error ? ` error: ${r.error}` : ''}`}`);
  }
  console.log(`\n${results.length - failed} of ${results.length} browser tests pass. Screenshots in scratch/shots/e2e/.`);
  if (only) console.log(`Only the tests matching ${only.join(', ')}: run the whole set once before you commit.`);
  if (!results.length) {
    console.log('No test matched.');
    process.exit(1);
  }
  process.exit(failed ? 1 : 0);
}

main();
