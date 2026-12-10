// extras/quick-swipe: quick swipes in a row, each one card on (also like Safari).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { SHOTS, view, cardNow, columnRests, openTutorialCard, finger, inWebkit, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * Swiping on quickly: every swipe goes one card on, however quickly it follows the last one,
 * without waiting for the column to come to rest. Played here, and like Safari on iOS as far as known: no `scrollend`
 * event, each swipe's snap lands on the card before the next swipe starts (before the column counts it as resting),
 * and the page cannot set the scroll position while a finger is down. Like Safari also three quick swipes up in a
 * row, then three down, and the same on a slow device (`slowDown`).
 */
async function quickSwipe(browser: Browser): Promise<Result> {
  const id = 'extras/quick-swipe';
  const errors: string[] = [];
  const dir = join(SHOTS, 'portrait', 'quick-swipe');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const cases = [
    { safari: false, up: 2, down: 0, slow: false },
    { safari: true, up: 2, down: 0, slow: false },
    { safari: true, up: 3, down: 3, slow: false },
    { safari: true, up: 3, down: 3, slow: true },
  ];
  for (const { safari, up, down, slow } of cases) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    if (safari) {
      await ctx.addInitScript(() => {
        delete (Window.prototype as any).onscrollend;
        window.addEventListener('scrollend', (e) => e.stopImmediatePropagation(), true);
        // While a finger is down the page's own scroll writes are lost (iOS scrolls outside the page then). In WebKit
        // the test's finger scrolls with scrollBy (lib.ts, `finger`), which stays.
        let fingers = 0;
        for (const ev of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(ev, (e) => { fingers = (e as TouchEvent).touches.length; }, { capture: true, passive: true });
        const top = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
        Object.defineProperty(Element.prototype, 'scrollTop', { ...top, set(v: number) { if (!fingers) top.set!.call(this, v); } });
        const to = Element.prototype.scrollTo;
        Element.prototype.scrollTo = function (...a: any[]) { if (!fingers) (to as any).apply(this, a); };
      });
    }
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    const like = (safari ? ' (like Safari)' : '') + (slow ? ' (slow device)' : '');
    try {
      const want = await openTutorialCard(page);
      expect(await view(page) === want, `the link did not open its card (${await view(page)}, wanted ${want})`);
      if (slow) await slowDown(page);
      const n0 = (await cardNow(page)).position?.n ?? 0;
      const g = (await page.locator('.guide').boundingBox())!;
      const x = g.x + g.width / 2;
      const f = await finger(page);
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => f.touch(type, y === undefined ? undefined : [x, y]);
      /**
       * Quick swipes, each as soon as the last finger lifts (before the column comes to rest). Returns the step the
       * journey is on once it is `want` and the column rests, or after 5 s.
       */
      const swipes = async (count: number, dirUp: boolean, want: number) => {
        for (let k = 0; k < count; k++) {
          const [y0, y1] = dirUp ? [g.y + g.height - 20, g.y + 20] : [g.y + 20, g.y + g.height - 20];
          await touch('touchStart', y0);
          for (let i = 1; i <= 8; i++) await touch('touchMove', y0 + ((y1 - y0) * i) / 8);
          // The finger stops before it lifts. Chromium flings on after a finger that lifts while moving, and headless
          // it does not snap after that: on a machine that sends the touches quickly (GitHub's Linux runner) the
          // fling went on about 250 px, more than half a card past the snap, and the column then rested on the card
          // after. A phone's browser ends its momentum on the next card (scroll-snap-stop).
          await page.waitForTimeout(100); // on purpose, see above
          await touch('touchEnd');
          // Safari's snap lands on the nearest card (the tests' touches get no snap, lib.ts `finger`).
          if (safari) {
            await page.evaluate(() => {
              const gd = document.querySelector<HTMLElement>('.guide')!;
              const tops = [...gd.querySelectorAll<HTMLElement>(':scope > .slot:not(.locked)')].map((s) => s.offsetTop);
              gd.scrollTop = tops.reduce((a, b) => (Math.abs(b - gd.scrollTop) < Math.abs(a - gd.scrollTop) ? b : a));
            });
          }
        }
        await page.waitForFunction((w) => {
          const s = (window as any).__app.journey?.screen();
          return s?.kind === 'card' && s.card.position?.n === w;
        }, want, { timeout: 5000 }).catch(() => undefined);
        await columnRests(page).catch(() => undefined);
        return (await cardNow(page))?.position?.n ?? 0;
      };
      const n = await swipes(up, true, n0 + up);
      expect(n === n0 + up, `${up} quick swipes up${like} did not go on ${up} steps (step ${n0} -> ${n})`);
      await page.screenshot({ path: join(dir, `01-after-${up}-swipes${safari ? '-safari' : ''}${slow ? '-slow' : ''}.png`) });
      if (down) {
        const m = await swipes(down, false, n - down);
        expect(m === n - down, `${down} quick swipes down${like} did not go back ${down} steps (step ${n} -> ${m})`);
      }
      await f.done();
    } catch (e: any) {
      await shot_fail(page, dir);
      return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
    } finally {
      await ctx.close();
    }
  }
  return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
}

/**
 * A slow phone, from the card on: in Chromium the page's CPU runs 4 times slower (CDP). WebKit has no such switch,
 * so there the page's main thread is kept busy 30 ms of every 50 (timers and scroll events come late).
 */
async function slowDown(page: Page): Promise<void> {
  if (!inWebkit(page)) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    return;
  }
  await page.evaluate(() => {
    window.setInterval(() => {
      const end = performance.now() + 30;
      while (performance.now() < end);
    }, 50);
  });
}

export const tests: E2eTest[] = [{ id: 'extras/quick-swipe', run: quickSwipe }];
