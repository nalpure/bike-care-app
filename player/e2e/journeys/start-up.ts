// start-up: the built app opens on a phone, loads bundle.json, shows the home screen and the build's version.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, click, view, shot_fail, type E2eTest, type Result } from '../lib.js';

/** The built app opens on a phone, loads bundle.json, shows the home screen, and logs no error. */
async function startUp(browser: Browser): Promise<Result> {
  const id = 'start-up';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const dir = join(SHOTS, 'portrait', 'start-up');
  mkdirSync(dir, { recursive: true });
  try {
    const bundleResponse = page.waitForResponse((r) => r.url().split('?')[0].endsWith('/bundle.json'), { timeout: 15000 });
    await page.goto(URL);
    const res = await bundleResponse;
    if (!res.ok()) errors.push(`bundle.json answered ${res.status()}`);
    await page.waitForFunction(() => !!(window as any).__app, null, { timeout: 15000 });
    await page.screenshot({ path: join(dir, '00-notice.png') });
    await click(page, 'notice-ok');
    if ((await view(page)) !== 'home') errors.push(`the first screen is not home (${await view(page)})`);
    await page.screenshot({ path: join(dir, '01-home.png') });
    // The Notes tab says which build this is: commit, "+" for changes not committed, date.
    await page.locator('.tabbar [data-tab="notes"]').click();
    const version = (await page.locator('[data-test="app-version"]').innerText()).trim();
    if (!/^Version [0-9a-f]{7,}\+? · \d{4}-\d\d-\d\d$/.test(version)) errors.push(`the Notes tab does not show the build's version (${version})`);
    await page.screenshot({ path: join(dir, '02-notes.png') });
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: [String(e?.message ?? e).split('\n')[0], ...errors].join('; ') };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'start-up', run: startUp }];
