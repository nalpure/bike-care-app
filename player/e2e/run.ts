// Browser tests: builds the player, serves dist/ and drives it in headless Chromium (or WebKit) on a phone-sized
// screen. Small tests, each there because only a real browser can show what it checks (the
// walker tests in `npm test` cover the content and the flow logic).
//
// This file is only the runner. Each test is a file in journeys/ that exports `tests` (an id and a function,
// see `E2eTest` in lib.ts); the runner plays every file there, in file-name order. A new test goes in the file of
// its topic, or in a new file when it has none. The helpers they share are in lib.ts.
//
//   journeys/start-up.ts         the built app opens, bundle.json loads, the home screen shows, no console or page error,
//                                no request to another origin, the fonts load from the app
//   journeys/navigation.ts       menu, doors, assistant button, the card screen, answers, swipes, back
//   journeys/profile-journey.ts  one profile journey with the 3D view, portrait and landscape; it must end
//                                where the check (run in memory, nothing read from build/) says it ends
//   journeys/two-views.ts        two 3D views sharing one renderer (stage-dev.html)
//   journeys/link.ts             a link to a card opens it read-only; a link made with other content warns
//   journeys/tutorial.ts         a tutorial card with a mouse: the pager, the hint, the answers' sheet and the fix;
//                                "Made for your bike" and parts that disagree
//   journeys/turn-helper.ts      turning a control: the arrow, the test, the chain that came off, an ending with what to
//                                put back, on three screen sizes (a made-up job, tools/test/turn-job.ts)
//   journeys/quick-swipe.ts      quick swipes in a row, before the column comes to rest, each go one card on
//   journeys/full-screen.ts      a card's 3D view: turned in place, the next card flies from there, full screen
//                                covers the screen with its help and Focus / Bike, closing it resets the view
//   journeys/ends.ts             a problem answer: a diagnosis's most likely cause, the routine check's two ways on
//   journeys/garage.ts           the garage list: one row per bike with its service light, swipe to delete, narrow and landscape
//   journeys/bike-page.ts        the bike page: its main screen fits, systems and the sheet of a fact, numbered dots, Back at
//                                every level, geometry by finger and keys, without a picture; adding and removing
//                                what only some bikes have
//   journeys/bike-service.ts     service: done, undone, history, a check's to-do, the first questions; the km graph
//   journeys/find-part.ts        the guide that asks for its part: each family from the menu to the last card, the stops,
//                                the part remembered on the bike
//   journeys/add-bike.ts         adding a bike by name, field by field, in the garage and before a flow
//
// The server (`vite preview`) sends the headers the test build's host sends (dist/_headers), and anything their
// Content-Security-Policy blocks in the app fails the test. CSS a test adds: `addStyle` in lib.ts.
//
// Screenshots of every screen go to scratch/shots/e2e/ (npm run shots uses scratch/shots/slow/).
//
//   npm run test:e2e                  all of the above
//   npm run test:e2e -- --no-build    reuse dist/
//   npm run test:e2e -- --only nav    only the tests whose id contains one of the comma-separated
//                                     words (`start-up`, `navigation`, `road-bike-stand/`), for re-runs while fixing
//   npm run test:e2e -- --skip quick  all but the tests whose id contains one of the words (printed as skipped);
//                                     for CI, where a test is known to fail for a reason outside the app
//   npm run test:e2e -- --shard 1/3   every third test, from the first (2/3: from the second); CI runs the parts on
//                                     a machine each. Leaves the other parts' screenshots alone.
//                                     On one machine it does not help Chromium: its 3D view, drawn in software,
//                                     already takes every core. WebKit's parts can run side by side (--no-build)
//   npm run test:e2e -- --browser webkit
//                                     the same tests in Playwright's WebKit, the engine of Safari (once per machine:
//                                     `npx playwright install webkit`); screenshots in scratch/shots/e2e-webkit/
//
// WebKit here is the desktop WebKit for Windows with an iPhone's user agent, screen, pixel ratio and touch
// (phone-sized pages; wider ones stay a laptop with a mouse). It shows what WebKit's engine does differently from
// Chromium: CSS, animations, layout, events (it has `scrollend`), missing APIs (no element full screen, as on an
// iPhone). It is not iOS Safari: no touch scrolling or momentum, no iOS snapping at the end of a swipe (a swipe is
// played by the page, see `finger` in lib.ts), no lost scroll writes while a finger is down (`extras/quick-swipe`
// plays those), another compositor, and the 3D view drawn at about 14 frames a second. A test that cannot run there
// says why in `notInWebkit`.
//
// The 3D view is drawn in software here (no graphics card), which is what makes this slow and
// keeps the machine busy. So the profile journey is the only walk that keeps the 3D view.
// When to run it: the `verify` skill.

import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit, devices, type Browser } from 'playwright';
import { REPO, SHOTS, PORT, URL, BROWSER, type E2eTest, type Result } from './lib.js';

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
  const si = args.indexOf('--skip');
  const skip = si >= 0 ? (args[si + 1] ?? '').split(',').filter(Boolean) : [];
  const wanted = (id: string) => !only || only.some((w) => id.includes(w));
  const hi = args.indexOf('--shard');
  const [part, parts] = hi >= 0 ? (args[hi + 1] ?? '').split('/').map(Number) : [1, 1];
  if (!Number.isInteger(part) || !Number.isInteger(parts) || part < 1 || part > parts) {
    console.error('--shard needs a part, e.g. --shard 1/3');
    process.exit(2);
  }
  const engine = BROWSER;
  if (engine !== 'chromium' && engine !== 'webkit') {
    console.error('--browser is chromium (the default) or webkit');
    process.exit(2);
  }
  const skipped: string[] = [];
  if (!args.includes('--no-build')) {
    const b = spawnSync(process.execPath, [join(REPO, 'node_modules/vite/bin/vite.js'), 'build', '--config', 'player/vite.config.ts', '--logLevel', 'warn'], { cwd: REPO, stdio: 'inherit' });
    if (b.status) process.exit(b.status);
  }
  const tests = (await loadTests()).filter((_, i) => i % parts === part - 1);
  const server = spawn(process.execPath, [join(REPO, 'node_modules/vite/bin/vite.js'), 'preview', '--config', 'player/vite.config.ts', '--port', String(PORT), '--strictPort'], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  // Kept to explain a server that does not start (a missing dist/, a taken port); otherwise never printed.
  let serverSays = '';
  server.stdout.on('data', (d) => { serverSays += d; });
  server.stderr.on('data', (d) => { serverSays += d; });
  const serverDown = () => {
    console.error(`The test server did not start on ${URL}. It said:\n${serverSays.trim() || '(nothing)'}`);
    server.kill();
    process.exit(1);
  };
  server.once('exit', () => { if (!up) serverDown(); });
  let up = false;
  let browser: Browser;
  if (engine === 'webkit') {
    browser = await webkit.launch();
    // A phone-sized page is an iPhone: its user agent, pixel ratio, touch and mobile viewport, under the test's own
    // options (its screen size stays). Wider pages stay a laptop with a mouse, like Safari on a Mac.
    const { defaultBrowserType: _, ...iphone } = devices['iPhone 13'];
    // WebKit knows no clipboard-write permission (writing needs only the tap).
    const plain = browser.newContext.bind(browser);
    browser.newContext = (o = {}) => {
      const opts = { ...o, permissions: o.permissions?.filter((p) => p !== 'clipboard-write') };
      return plain(o.isMobile || (o.viewport?.width ?? 1280) <= 500 ? { ...iphone, ...opts } : opts);
    };
  } else {
    // Software WebGL, so the 3D stage renders in headless Chromium on any machine.
    browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  }
  // The server sends the test build's headers (player/public/_headers): whatever its Content-Security-Policy blocks
  // in the app fails the test it happened in. A violation without a source file is not the app's (its code and pages
  // are files) but Playwright's or the browser's: WebKit's screenshots add a <style>, its text viewer a style="".
  // The console's CSP errors are left to this (`watchErrors` in lib.ts).
  const blocked: string[] = [];
  const open = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const ctx = await open(o);
    await ctx.exposeBinding('__cspBlocked', (_, what: string) => { blocked.push(what); });
    await ctx.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => e.sourceFile &&
      (window as any).__cspBlocked(`${e.effectiveDirective}: ${e.blockedURI || 'inline'} on ${(e.target as Element).outerHTML?.slice(0, 80) ?? 'the page'} (${e.sourceFile}:${e.lineNumber}:${e.columnNumber}) ${e.sample}`.trim())));
    return ctx;
  };
  const results: Result[] = [];
  if (!only && parts === 1) rmSync(SHOTS, { recursive: true, force: true });
  try {
    for (let i = 0; i < 50 && !up; i++) {
      try {
        up = (await fetch(URL)).ok;
      } catch { /* not up yet */ }
      if (!up) await new Promise((r) => setTimeout(r, 200));
    }
    if (!up) serverDown();
    for (const t of tests) {
      if (!wanted(t.id)) continue;
      if (skip.some((w) => t.id.includes(w))) skipped.push(`skip ${t.id}: --skip`);
      else if (engine === 'webkit' && t.notInWebkit) skipped.push(`skip ${t.id}: ${t.notInWebkit}`);
      else {
        blocked.length = 0;
        const t0 = performance.now();
        const rs = [await t.run(browser)].flat();
        // Printed at once: a run that hangs shows where, and the times show what to split or speed up.
        console.log(`${((performance.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${t.id}`);
        const csp = [...new Set(blocked)];
        if (csp.length) for (const r of rs) r.error = [r.error, `the Content-Security-Policy blocked ${csp.join('; ')}`].filter(Boolean).join('; ');
        results.push(...rs);
      }
    }
  } finally {
    await browser.close();
    server.kill();
  }
  let failed = 0;
  for (const s of skipped) console.log(s);
  for (const r of results) {
    const ok = r.ending === r.expected && !r.error;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.id}: ${r.ending}${ok ? '' : ` (expected: ${r.expected})${r.error ? ` error: ${r.error}` : ''}`}`);
  }
  console.log(`\n${results.length - failed} of ${results.length} browser tests pass in ${engine}${parts > 1 ? ` (part ${part} of ${parts})` : ''}. Screenshots in ${relative(REPO, SHOTS).replaceAll('\\', '/')}/.`);
  if (only) console.log(`Only the tests matching ${only.join(', ')}: run the whole set once before you commit.`);
  if (!results.length) {
    console.log('No test matched.');
    process.exit(1);
  }
  process.exit(failed ? 1 : 0);
}

main();
