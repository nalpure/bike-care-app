// start-up: the built app opens on a phone, loads bundle.json, shows the home screen and the build's version.
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, click, view, watchErrors, shot_fail, type E2eTest, type Result } from '../lib.js';

/** The built app opens on a phone, loads bundle.json, shows the home screen, and logs no error. */
async function startUp(browser: Browser): Promise<Result> {
  const id = 'start-up';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  watchErrors(page, errors);
  // Nothing may be requested from another origin (a font host, a CDN): no visitor's address goes to a third party.
  const foreign = new Set<string>();
  const fontFiles: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(URL) && !/^(data|blob):/.test(r.url())) foreign.add(r.url().split('/').slice(0, 3).join('/')); });
  page.on('response', (r) => { if (r.request().resourceType() === 'font') fontFiles.push(r.url()); });
  const dir = join(SHOTS, 'portrait', 'start-up');
  mkdirSync(dir, { recursive: true });
  try {
    const bundleResponse = page.waitForResponse((r) => r.url().split('?')[0].endsWith('/bundle.json'), { timeout: 15000 });
    const doc = await page.goto(URL);
    // The server sends the test build's headers (player/public/_headers), so the tests run under its policy.
    const head = (await doc?.allHeaders()) ?? {};
    if (!head['content-security-policy']?.includes("frame-ancestors 'none'")) errors.push(`the page has no Content-Security-Policy that forbids frames (${head['content-security-policy']})`);
    if (head['x-content-type-options'] !== 'nosniff') errors.push(`the page is not sent with X-Content-Type-Options: nosniff (${head['x-content-type-options']})`);
    const res = await bundleResponse;
    if (!res.ok()) errors.push(`bundle.json answered ${res.status()}`);
    await page.waitForFunction(() => !!(window as any).__app, null, { timeout: 15000 });
    // The fonts are the app's own files (public/fonts/): each weight the CSS names loads, from the app's address.
    const loaded = await page.evaluate(
      (faces) => Promise.all(faces.map((f) => document.fonts.load(f, 'Aäöüß').then((l) => `${f}: ${l.length}`))),
      ['600 16px "Barlow Condensed"', '700 16px "Barlow Condensed"', '500 16px "JetBrains Mono"', '400 16px "Source Sans 3"', '600 16px "Source Sans 3"'],
    );
    for (const l of loaded) if (!l.endsWith(': 1')) errors.push(`a font weight did not load from the app (${l})`);
    for (const name of ['barlow-condensed', 'jetbrains-mono', 'source-sans-3']) {
      if (!fontFiles.some((u) => u.startsWith(URL) && u.includes(name))) errors.push(`no font file of ${name} came from the app (${fontFiles.join(', ') || 'none'})`);
    }
    await page.screenshot({ path: join(dir, '00-notice.png') });
    // Every model the 3D parts come from (one line each in the parts' CREDITS.txt) is credited on the notice: title and link.
    const credits = await page.locator('[data-test="credits"]').innerText();
    for (const line of readFileSync(join(import.meta.dirname, '../../public/parts/CREDITS.txt'), 'utf8').trim().split('\n')) {
      const [, title, link] = /^"([^"]+)" \(([^)]+)\)/.exec(line) ?? [];
      if (!title || !credits.includes(title) || !credits.includes(link)) errors.push(`the notice does not credit ${title ?? line} (${link})`);
    }
    // and the model the rigid fork's shape follows, though none of it ships (stage/fork.ts)
    for (const part of ['Road Bike', 'tanity', 'https://sketchfab.com/3d-models/road-bike-cb03b0657fbc4693b59194124ba713db']) if (!credits.includes(part)) errors.push(`the notice does not credit the rigid fork's model (${part})`);
    await click(page, 'notice-ok');
    if ((await view(page)) !== 'home') errors.push(`the first screen is not home (${await view(page)})`);
    await page.screenshot({ path: join(dir, '01-home.png') });
    // The Notes tab says which build this is: commit, "+" for changes not committed, date.
    await page.locator('.tabbar [data-tab="notes"]').click();
    const version = (await page.locator('[data-test="app-version"]').innerText()).trim();
    if (!/^Version [0-9a-f]{7,}\+? · \d{4}-\d\d-\d\d$/.test(version)) errors.push(`the Notes tab does not show the build's version (${version})`);
    await page.screenshot({ path: join(dir, '02-notes.png') });
    if (foreign.size) errors.push(`the page requested other origins: ${[...foreign].join(', ')}`);
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: [String(e?.message ?? e).split('\n')[0], ...errors].join('; ') };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'start-up', run: startUp }];
