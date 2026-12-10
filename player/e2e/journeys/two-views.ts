// extras/two-views: two 3D views sharing one renderer (stage-dev.html).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, watchErrors, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * Two 3D views on one page share one renderer (stage-dev.html, player/src/dev-views.ts): each view's
 * canvas gets its own picture of its own bike, and each view's framing numbers work.
 */
async function twoViews(browser: Browser): Promise<Result> {
  const id = 'extras/two-views';
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  watchErrors(page, errors);
  const dir = join(SHOTS, 'laptop', 'extras');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  try {
    await page.goto(`${URL}stage-dev.html`);
    await page.waitForFunction(() => (window as any).__views?.length === 2, null, { timeout: 15000 });
    // software WebGL is slow: wait until each view has drawn its bike (the checks below say what is missing)
    await page.waitForFunction(() => (window as any).__views.every((s: any) => {
      const c = s.el.querySelector('canvas') as HTMLCanvasElement;
      const px = c.width && c.height ? c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data : undefined;
      let drawn = 0;
      if (px) for (let i = 3; i < px.length; i += 4) if (px[i] > 0) drawn++;
      return drawn > c.width * c.height * 0.02 && (s.framing()?.parts.length ?? 0) > 10;
    }), null, { timeout: 20000, polling: 250 }).catch(() => undefined);
    const views = await page.evaluate(() => (window as any).__views.map((s: any) => {
      const c = s.el.querySelector('canvas') as HTMLCanvasElement;
      const c2 = c.getContext('2d');
      let drawn = 0;
      if (c2 && c.width && c.height) {
        const px = c2.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < px.length; i += 4) if (px[i] > 0) drawn++;
      }
      return { copy: !!c2, drawn, size: c.width * c.height, picture: c2 ? c.toDataURL() : '', parts: s.framing()?.parts.length ?? 0 };
    }));
    await page.screenshot({ path: join(dir, '01-two-views.png') });
    views.forEach((v: any, i: number) => {
      expect(v.copy, `view ${i + 1}: its canvas is not a copy of the shared renderer's picture`);
      expect(v.drawn > v.size * 0.02, `view ${i + 1}: almost nothing drawn (${v.drawn} of ${v.size} pixels)`);
      expect(v.parts > 10, `view ${i + 1}: framing sees ${v.parts} parts drawn`);
    });
    expect(views[0].picture !== views[1].picture, 'both views show the same picture');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'extras/two-views', run: twoViews }];
